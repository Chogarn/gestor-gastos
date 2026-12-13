"""Recurrentes semanales/anuales, con inicio y fin, y próximos vencimientos."""
import calendar
from datetime import date, timedelta

from helpers import cat

from app import db
from app.models import RecurringTransaction
from app.recurring import generate_for_template
from app.schedule import occurrences


def create(client, **overrides):
    body = {
        "amount": "50",
        "description": "Plantilla",
        "category_id": cat(client, "Ocio"),
        "day_of_month": 15,
        "kind": "expense",
    }
    body.update(overrides)
    return client.post("/api/recurring", json=body)


def run_until(app, template_id, today):
    """Simula que la app se abre recién el día `today` (genera lo atrasado hasta ahí)."""
    with app.app_context():
        template = db.session.get(RecurringTransaction, template_id)
        generate_for_template(template, today=today)
        db.session.commit()


def expense_dates(client):
    return sorted(e["date"] for e in client.get("/api/expenses").json)


def add_months(d, n):
    month = d.month - 1 + n
    year, month = d.year + month // 12, month % 12 + 1
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


TODAY = date.today()
MONDAY = TODAY - timedelta(days=TODAY.weekday())


# --- Semanales ---------------------------------------------------------------------------


def test_weekly_generates_this_weeks_occurrence(client):
    response = create(client, frequency="weekly", day_of_week=4, day_of_month=None)
    assert response.status_code == 201
    assert response.json["frequency"] == "weekly"
    assert response.json["day_of_month"] is None
    assert response.json["start_date"] == MONDAY.isoformat()
    # El viernes de esta semana, aunque ya haya pasado o todavía no llegue
    assert expense_dates(client) == [(MONDAY + timedelta(days=4)).isoformat()]


def test_weekly_backfills_missed_weeks(client, app):
    template_id = create(client, frequency="weekly", day_of_week=0).json["id"]
    run_until(app, template_id, TODAY + timedelta(weeks=3))
    assert expense_dates(client) == [
        (MONDAY + timedelta(weeks=n)).isoformat() for n in range(4)
    ]


def test_weekly_requires_day_of_week(client):
    response = create(client, frequency="weekly", day_of_week=7)
    assert response.status_code == 400
    assert "day_of_week" in response.json["errors"]
    response = create(client, frequency="weekly")  # sin day_of_week
    assert "day_of_week" in response.json["errors"]


# --- Anuales -----------------------------------------------------------------------------


def test_yearly_in_current_month_is_generated_now(client):
    response = create(client, frequency="yearly", month_of_year=TODAY.month, day_of_month=1)
    assert response.status_code == 201
    assert expense_dates(client) == [TODAY.replace(day=1).isoformat()]


def test_yearly_in_another_month_waits_for_its_month(client, app):
    other = add_months(TODAY.replace(day=1), 2)
    response = create(client, frequency="yearly", month_of_year=other.month, day_of_month=10)
    assert expense_dates(client) == []
    assert response.json["next_date"] == other.replace(day=10).isoformat()

    run_until(app, response.json["id"], other)
    assert expense_dates(client) == [other.replace(day=10).isoformat()]


def test_yearly_validates_day_for_the_month(client):
    response = create(client, frequency="yearly", month_of_year=4, day_of_month=31)
    assert response.status_code == 400
    assert response.json["errors"]["day_of_month"] == "Abril tiene 30 días"
    # El 29 de febrero vale (en los años no bisiestos cae el 28)
    assert create(client, frequency="yearly", month_of_year=2, day_of_month=29).status_code == 201


def test_feb_29_falls_on_feb_28_in_non_leap_years():
    template = RecurringTransaction(
        frequency="yearly",
        month_of_year=2,
        day_of_month=29,
        start_date=date(2027, 1, 1),
        end_date=None,
        max_occurrences=2,
    )
    assert list(occurrences(template)) == [date(2027, 2, 28), date(2028, 2, 29)]


def test_unknown_frequency_is_rejected(client):
    response = create(client, frequency="daily")
    assert response.status_code == 400
    assert "frequency" in response.json["errors"]


# --- Inicio ------------------------------------------------------------------------------


def test_future_start_generates_nothing_until_then(client, app):
    start = add_months(TODAY.replace(day=1), 2)
    response = create(client, day_of_month=5, start_date=start.isoformat())
    assert response.status_code == 201
    assert expense_dates(client) == []
    assert response.json["next_date"] == start.replace(day=5).isoformat()

    run_until(app, response.json["id"], start)
    assert expense_dates(client) == [start.replace(day=5).isoformat()]


def test_past_start_backfills_from_start(client):
    start = add_months(TODAY.replace(day=1), -2)
    create(client, day_of_month=1, start_date=start.isoformat())
    assert expense_dates(client) == [
        add_months(start, n).isoformat() for n in range(3)
    ]


def test_start_day_skips_earlier_date_in_that_month(client):
    """Con inicio explícito, una fecha anterior al inicio no se genera (aunque sea del mismo
    mes). El inicio por defecto (día 1) sí incluye el mes actual entero."""
    start = add_months(TODAY.replace(day=1), -1).replace(day=20)
    create(client, day_of_month=10, start_date=start.isoformat())
    assert expense_dates(client) == [TODAY.replace(day=10).isoformat()]


def test_edit_without_start_keeps_the_existing_one(client):
    start = add_months(TODAY.replace(day=1), -2)
    template = create(client, day_of_month=1, start_date=start.isoformat()).json
    body = {
        "amount": "70",
        "description": "Plantilla",
        "category_id": template["category_id"],
        "day_of_month": 1,
        "kind": "expense",
    }
    response = client.put(f"/api/recurring/{template['id']}", json=body)
    assert response.json["start_date"] == start.isoformat()
    assert len(expense_dates(client)) == 3  # no regeneró nada


def test_changing_frequency_does_not_duplicate_current_period(client):
    """Mensual con el movimiento de este mes ya generado → semanal: arranca después de la
    semana de ese movimiento, no repite."""
    template = create(client, day_of_month=TODAY.day).json
    body = {
        "amount": "50",
        "description": "Plantilla",
        "category_id": template["category_id"],
        "frequency": "weekly",
        "day_of_week": TODAY.weekday(),
        "kind": "expense",
    }
    assert client.put(f"/api/recurring/{template['id']}", json=body).status_code == 200
    assert expense_dates(client) == [TODAY.isoformat()]


# --- Fin ---------------------------------------------------------------------------------


def test_max_occurrences_stops_generation(client, app):
    response = create(client, day_of_month=1, max_occurrences=2)
    assert response.json["max_occurrences"] == 2
    run_until(app, response.json["id"], add_months(TODAY, 5))
    first = TODAY.replace(day=1)
    assert expense_dates(client) == [first.isoformat(), add_months(first, 1).isoformat()]

    listed = client.get("/api/recurring?kind=expense").json[0]
    assert listed["finished"] is (TODAY > add_months(first, 1))
    assert listed["next_date"] == (
        None if listed["finished"] else add_months(first, 1).isoformat()
    )


def test_end_date_is_inclusive(client, app):
    first = TODAY.replace(day=1)
    end = add_months(first, 1)  # el día 1 del mes que viene: entra
    response = create(client, day_of_month=1, end_date=end.isoformat())
    run_until(app, response.json["id"], add_months(TODAY, 6))
    assert expense_dates(client) == [first.isoformat(), end.isoformat()]


def test_finished_template_reports_no_next_date(client):
    start = add_months(TODAY.replace(day=1), -3)
    response = create(client, day_of_month=1, start_date=start.isoformat(), max_occurrences=2)
    assert response.json["finished"] is True
    assert response.json["next_date"] is None
    assert len(expense_dates(client)) == 2


def test_end_date_and_max_occurrences_are_exclusive(client):
    response = create(client, end_date="2030-01-01", max_occurrences=3)
    assert response.status_code == 400
    assert "end_date" in response.json["errors"]


def test_end_before_start_is_rejected(client):
    response = create(client, start_date="2027-05-01", end_date="2027-04-01")
    assert response.status_code == 400
    assert "end_date" in response.json["errors"]
    # También contra el inicio por defecto (el comienzo del mes actual)
    response = create(client, end_date=(TODAY.replace(day=1) - timedelta(days=1)).isoformat())
    assert response.status_code == 400
    assert "end_date" in response.json["errors"]


def test_invalid_dates_and_counts(client):
    response = create(client, start_date="ayer", end_date="13/12/2026")
    assert set(response.json["errors"]) >= {"start_date", "end_date"}
    response = create(client, max_occurrences=0)
    assert "max_occurrences" in response.json["errors"]


# --- Lista y próximos vencimientos -------------------------------------------------------


def test_list_is_sorted_by_next_date_with_finished_last(client):
    past = add_months(TODAY.replace(day=1), -3)
    create(client, description="Terminada", start_date=past.isoformat(), max_occurrences=1)
    create(client, description="Lejana", frequency="yearly", month_of_year=add_months(TODAY, 3).month, day_of_month=1)
    create(client, description="Semanal", frequency="weekly", day_of_week=TODAY.weekday())
    names = [r["description"] for r in client.get("/api/recurring?kind=expense").json]
    assert names == ["Semanal", "Lejana", "Terminada"]


def test_upcoming_lists_recurring_and_installments_in_window(client):
    create(client, description="Gimnasio", frequency="weekly", day_of_week=TODAY.weekday())
    paused = create(client, description="Pausada", frequency="weekly", day_of_week=TODAY.weekday())
    body = {**{k: v for k, v in paused.json.items() if k in (
        "amount", "description", "category_id", "frequency", "day_of_week", "kind"
    )}, "active": False}
    assert client.put(f"/api/recurring/{paused.json['id']}", json=body).status_code == 200
    client.post(
        "/api/installments",
        json={
            "description": "Heladera",
            "total_amount": "300",
            "installments": 3,
            "first_date": TODAY.isoformat(),
            "category_id": cat(client, "Hogar"),
        },
    )

    items = client.get("/api/recurring/upcoming?days=14").json
    gym = [i for i in items if i["description"] == "Gimnasio"]
    assert [i["date"] for i in gym] == [
        (TODAY + timedelta(weeks=n)).isoformat() for n in range(3)
    ]
    assert all(i["source"] == "recurring" and i["installment"] is None for i in gym)
    assert not any(i["description"] == "Pausada" for i in items)
    fridge = [i for i in items if i["description"] == "Heladera"]
    assert fridge == [
        {
            "source": "installment",
            "source_id": fridge[0]["source_id"],
            "kind": "expense",
            "description": "Heladera",
            "amount": "100.00",
            "currency": "USD",
            "base_amount": "100.00",
            "date": TODAY.isoformat(),
            "category": "Hogar",
            "account": fridge[0]["account"],
            "installment": "1/3",
        }
    ]
    assert [i["date"] for i in items] == sorted(i["date"] for i in items)


def test_upcoming_validates_days(client):
    for bad in ("0", "400", "x"):
        response = client.get(f"/api/recurring/upcoming?days={bad}")
        assert response.status_code == 400
        assert "days" in response.json["errors"]


def test_upcoming_is_per_user(client, other_client):
    create(client, frequency="weekly", day_of_week=TODAY.weekday())
    assert other_client.get("/api/recurring/upcoming").json == []
