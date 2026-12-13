# API

[← Volver al README](../README.md)

El navegador llama a `/api/...` en el mismo origen del frontend y Next.js lo reenvía al backend Flask por la red interna de Docker. Todas las respuestas son JSON; los errores de validación llegan como `{"errors": {"campo": "mensaje"}}`.

Todas las rutas, salvo `/api/health`, `/api/auth/register` y `/api/auth/login`, requieren sesión (si no, responden 401). Un recurso de otro usuario responde 404.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/health` | Estado del servicio |
| POST | `/api/auth/register` | Crea una cuenta `{email, password}` e inicia sesión |
| POST | `/api/auth/login` | Inicia sesión `{email, password}` |
| POST | `/api/auth/logout` | Cierra la sesión |
| GET | `/api/auth/me` | Usuario de la sesión actual `{id, email, name, created_at}` |
| GET | `/api/profile` | Perfil del usuario con estadísticas (`stats`: gastos, ingresos y categorías) |
| PATCH | `/api/profile` | Actualiza el nombre y/o la moneda `{name, currency}` (nombre vacío = sin nombre; `currency` es opcional, si no se manda no se toca) |
| PUT | `/api/profile/password` | Cambia la contraseña `{current_password, new_password}`; cierra las demás sesiones |
| GET | `/api/expenses?month=YYYY-MM&category_id=N&account_id=N&limit=N&q=texto&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&min_amount=N&max_amount=N` | Lista de gastos, más recientes primero. Filtros opcionales y combinables: `q` busca en la descripción y el nombre de la categoría (sin distinguir mayúsculas, máx. 100 caracteres); fechas y montos incluyen ambos extremos; `limit` de 1 a 100. Un filtro inválido da 400 con todos los errores juntos |
| GET | `/api/expenses/export?…` | Los mismos filtros que el listado (sin `limit`: trae todo lo que cumple los filtros), como descarga CSV para Excel en español: UTF-8 con BOM, separador `;`, coma decimal, fechas `dd/mm/aaaa`. Columnas: Fecha, Descripción, Categoría, Cuenta, Monto (moneda del usuario) y Detalle (`Recurrente` o `Cuota k/N`). Los textos que empiezan con `=`, `+`, `-` o `@` llevan un apóstrofo adelante para que Excel no los ejecute como fórmula. Nombre del archivo: `gastos-YYYY-MM.csv`, `gastos-<desde>_a_<hasta>.csv` o `gastos-todos.csv`. Un filtro inválido da el mismo 400 |
| POST | `/api/expenses` | Crea un gasto `{amount, description, date, category_id, account_id}` (`account_id` opcional: sin él va a la cuenta más antigua del usuario) |
| PUT | `/api/expenses/<id>` | Edita un gasto |
| DELETE | `/api/expenses/<id>` | Borra un gasto; 409 si es una cuota de una compra en cuotas (se borra la compra entera) |
| GET | `/api/incomes?month=YYYY-MM&category_id=N&account_id=N&limit=N&q=texto&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&min_amount=N&max_amount=N` | Lista de ingresos, más recientes primero. Filtros opcionales y combinables: `q` busca en la descripción y el nombre de la categoría (sin distinguir mayúsculas, máx. 100 caracteres); fechas y montos incluyen ambos extremos; `limit` de 1 a 100. Un filtro inválido da 400 con todos los errores juntos |
| GET | `/api/incomes/export?…` | Los mismos filtros que el listado (sin `limit`: trae todo lo que cumple los filtros), como descarga CSV para Excel en español: UTF-8 con BOM, separador `;`, coma decimal, fechas `dd/mm/aaaa`. Columnas: Fecha, Descripción, Categoría, Cuenta, Monto (moneda del usuario) y Detalle (`Recurrente`). Los textos que empiezan con `=`, `+`, `-` o `@` llevan un apóstrofo adelante para que Excel no los ejecute como fórmula. Nombre del archivo: `ingresos-YYYY-MM.csv`, `ingresos-<desde>_a_<hasta>.csv` o `ingresos-todos.csv`. Un filtro inválido da el mismo 400 |
| POST | `/api/incomes` | Crea un ingreso `{amount, description, date, category_id, account_id}` (`account_id` opcional, igual que en gastos) |
| PUT | `/api/incomes/<id>` | Edita un ingreso |
| DELETE | `/api/incomes/<id>` | Borra un ingreso |
| GET | `/api/categories?kind=expense\|income` | Lista de categorías (filtro opcional por tipo) |
| POST | `/api/categories` | Crea una categoría `{name, kind}` (`kind` por defecto: `expense`) |
| PUT | `/api/categories/<id>` | Edita `{name}` y/o `{budget}`: solo cambia lo que venga. `budget` pone o quita (`null`) el presupuesto mensual, solo en categorías de gasto; un `name` repetido del mismo tipo da 409 |
| DELETE | `/api/categories/<id>` | Borra una categoría (si no tiene movimientos, plantillas recurrentes ni compras en cuotas) |
| GET | `/api/recurring?kind=expense\|income` | Lista de plantillas recurrentes (activas y pausadas) |
| POST | `/api/recurring` | Crea una plantilla `{amount, description, category_id, day_of_month, kind, active, account_id}` (`active` por defecto: `true`; `account_id` opcional, es la cuenta donde se cargan los movimientos que genera); genera de una el mes actual |
| PUT | `/api/recurring/<id>` | Edita una plantilla (mismos campos); si queda activa, pone al día lo que falte |
| DELETE | `/api/recurring/<id>` | Borra una plantilla; los movimientos que ya generó no se borran, quedan sueltos |
| GET | `/api/installments` | Compras en cuotas: primero las que tienen cuotas pendientes. Cada una trae `generated` (cuotas ya cargadas como gastos), `pending`, `pending_amount`, `installment_amount` y `next_date` |
| POST | `/api/installments` | Crea una compra en cuotas `{total_amount, installments, description, first_date, category_id, account_id}` (`installments` de 2 a 72; `first_date` = fecha de compra y de la 1.ª cuota; `account_id` opcional). Cada cuota se genera como gasto cuando llega su mes (las ya vencidas, de una); los centavos del redondeo van en la primera. Los gastos que son cuotas traen `installment: {plan_id, number, total}` |
| PUT | `/api/installments/<id>` | Edita la compra (mismos campos) y recalcula desde cero las cuotas ya generadas |
| DELETE | `/api/installments/<id>` | Borra la compra y todas sus cuotas ya generadas |
| GET | `/api/accounts` | Cuentas del usuario (efectivo, banco, tarjeta…) con su saldo: saldo inicial + ingresos - gastos + transferencias recibidas - enviadas |
| POST | `/api/accounts` | Crea una cuenta `{name, kind, initial_balance}` (`kind`: `cash`, `bank`, `card`, `wallet` u `other`; `initial_balance` puede ser negativo); un nombre repetido da 409 |
| PUT | `/api/accounts/<id>` | Edita `{name}`, `{kind}` y/o `{initial_balance}`: solo cambia lo que venga |
| DELETE | `/api/accounts/<id>` | Borra una cuenta; 409 si es la única o si tiene movimientos, plantillas, compras en cuotas o transferencias |
| GET | `/api/transfers?month=YYYY-MM&account_id=N` | Transferencias entre cuentas, más recientes primero (filtros opcionales; `account_id` = origen o destino) |
| POST | `/api/transfers` | Crea una transferencia `{from_account_id, to_account_id, amount, date, description}` (descripción opcional, por defecto "Transferencia"); no cuenta como gasto ni ingreso |
| PUT | `/api/transfers/<id>` | Edita una transferencia (mismos campos) |
| DELETE | `/api/transfers/<id>` | Borra una transferencia |
| GET | `/api/summary?month=YYYY-MM` | Gastos, ingresos y balance del mes, con desglose por categoría de ambos |
| GET | `/api/summary/history?granularity=month&periods=6&end=YYYY-MM-DD` | Ingresos, gastos y balance por periodo (`granularity`: `day`, `week`, `month` u `year`; `periods` según el máximo de cada una: 90/52/24/10), con ceros en los periodos sin datos |

