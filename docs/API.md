# API

[← Volver al README](../README.md)

El navegador llama a `/api/...` en el mismo origen del frontend y Next.js lo reenvía al backend Flask por la red interna de Docker. Los movimientos, plantillas recurrentes y compras en cuotas traen `category` y `category_icon` (el emoji de su categoría, o `null`). Todas las respuestas son JSON (salvo las exportaciones a CSV); los errores de validación llegan como `{"errors": {"campo": "mensaje"}}`.

Todas las rutas, salvo `/api/health`, `/api/config` y las de `/api/auth/` (menos `me`), requieren sesión (si no, responden 401). Un recurso de otro usuario responde 404.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/health` | Estado del servicio |
| GET | `/api/config` | Configuración pública `{demo, registration, contact, owner}` (`registration`: `open`, `invite` o `closed`; `contact` y `owner`: correo y responsable que muestra la página de privacidad, o `null`) |
| POST | `/api/auth/register` | Crea una cuenta `{email, password}`. Sin verificación de correo inicia sesión (201; 409 si el email ya existe, 403 si no está invitado). Con verificación manda el enlace y responde siempre 202 `{verification_pending: true}`, exista o no la cuenta. 403 si el registro está cerrado |
| POST | `/api/auth/resend-verification` | Vuelve a mandar el enlace de confirmación `{email}`. Siempre 202 |
| POST | `/api/auth/verify-email` | Confirma el correo con el `{token}` del enlace (vence en 24 h). 204 sin iniciar sesión; 400 si no es válido |
| POST | `/api/auth/forgot-password` | Manda el enlace para crear una contraseña nueva `{email}`. Siempre 202 |
| POST | `/api/auth/reset-password` | Cambia la contraseña `{token, password}` (el enlace vence en 30 min y sirve una vez), confirma el correo y cierra todas las sesiones. 204; 400 si algo no es válido |
| POST | `/api/auth/login` | Inicia sesión `{email, password}`. 403 con `errors.unverified` si falta confirmar el correo |
| POST | `/api/auth/logout` | Cierra la sesión |
| GET | `/api/auth/me` | Usuario de la sesión actual `{id, email, name, created_at}` |
| GET | `/api/profile` | Perfil del usuario con estadísticas (`stats`: gastos, ingresos y categorías) |
| PATCH | `/api/profile` | Actualiza `{name, currency, dollar_rate}` (nombre vacío = sin nombre; `currency` y `dollar_rate` son opcionales, si no se mandan no se tocan). `currency` es la moneda principal: si todas las cuentas están en ella, cambiarla las cambia también (sin convertir montos); si hay cuentas en otra moneda da 409. `dollar_rate` (`blue`, `oficial`, `bolsa` o `tarjeta`, por defecto `blue`) es qué dólar se usa para convertir pesos argentinos |
| GET | `/api/rates?from=ARS&to=EUR&date=YYYY-MM-DD` | Cotización: cuánto vale 1 `from` en `to` ese día (`to` por defecto la moneda principal, `date` por defecto hoy). Responde `{from, to, date, rate}`, con `rate` `null` si no se pudo obtener. Monedas válidas: EUR, USD, ARS y la principal |
| PUT | `/api/profile/password` | Cambia la contraseña `{current_password, new_password}`; cierra las demás sesiones |
| GET | `/api/profile/export` | Descarga un JSON con todos los datos del usuario |
| POST | `/api/profile/delete` | Elimina la cuenta y todos sus datos `{password}`, sin vuelta atrás. 204; 400 si la contraseña no es correcta |
| GET | `/api/expenses?month=YYYY-MM&category_id=N&account_id=N&limit=N&q=texto&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&min_amount=N&max_amount=N` | Lista de gastos, más recientes primero. Filtros opcionales y combinables: `q` busca en la descripción y el nombre de la categoría (sin distinguir mayúsculas, máx. 100 caracteres); fechas y montos incluyen ambos extremos; `limit` de 1 a 100. Un filtro inválido da 400 con todos los errores juntos |
| GET | `/api/expenses/export?…` | Los mismos filtros que el listado (sin `limit`: trae todo lo que cumple los filtros), como descarga CSV para Excel en español: UTF-8 con BOM, separador `;`, coma decimal, fechas `dd/mm/aaaa`. Columnas: Fecha, Descripción, Categoría, Cuenta, Monto (en la moneda principal), Detalle (`Recurrente` o `Cuota k/N`), Monto original y Moneda (la de la cuenta). Los textos que empiezan con `=`, `+`, `-` o `@` llevan un apóstrofo adelante para que Excel no los ejecute como fórmula. Nombre del archivo: `gastos-YYYY-MM.csv`, `gastos-<desde>_a_<hasta>.csv` o `gastos-todos.csv`. Un filtro inválido da el mismo 400 |
| POST | `/api/expenses` | Crea un gasto `{amount, description, date, category_id, account_id, exchange_rate}` (`account_id` opcional: sin él va a la cuenta más antigua del usuario). `amount` va en la moneda de la cuenta; si no es la principal, `exchange_rate` (cuánto vale 1 unidad de la cuenta en la principal) es opcional: sin él se usa la del día del gasto, y si no hay ninguna da 400. La respuesta trae `currency`, `exchange_rate` y `base_amount` (el monto en la moneda principal, que es lo que suman el resumen, los presupuestos y los filtros de monto) |
| PUT | `/api/expenses/<id>` | Edita un gasto |
| DELETE | `/api/expenses/<id>` | Borra un gasto; 409 si es una cuota de una compra en cuotas (se borra la compra entera) |
| GET | `/api/incomes?month=YYYY-MM&category_id=N&account_id=N&limit=N&q=texto&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&min_amount=N&max_amount=N` | Lista de ingresos, más recientes primero. Filtros opcionales y combinables: `q` busca en la descripción y el nombre de la categoría (sin distinguir mayúsculas, máx. 100 caracteres); fechas y montos incluyen ambos extremos; `limit` de 1 a 100. Un filtro inválido da 400 con todos los errores juntos |
| GET | `/api/incomes/export?…` | Los mismos filtros que el listado (sin `limit`: trae todo lo que cumple los filtros), como descarga CSV para Excel en español: UTF-8 con BOM, separador `;`, coma decimal, fechas `dd/mm/aaaa`. Columnas: Fecha, Descripción, Categoría, Cuenta, Monto (en la moneda principal), Detalle (`Recurrente`), Monto original y Moneda (la de la cuenta). Los textos que empiezan con `=`, `+`, `-` o `@` llevan un apóstrofo adelante para que Excel no los ejecute como fórmula. Nombre del archivo: `ingresos-YYYY-MM.csv`, `ingresos-<desde>_a_<hasta>.csv` o `ingresos-todos.csv`. Un filtro inválido da el mismo 400 |
| POST | `/api/incomes` | Crea un ingreso `{amount, description, date, category_id, account_id}` (`account_id` opcional, igual que en gastos) |
| PUT | `/api/incomes/<id>` | Edita un ingreso |
| DELETE | `/api/incomes/<id>` | Borra un ingreso |
| GET | `/api/categories?kind=expense\|income` | Lista de categorías (filtro opcional por tipo), cada una con su `icon` y su `budget` |
| POST | `/api/categories` | Crea una categoría `{name, kind, icon}` (`kind` por defecto: `expense`; `icon` opcional: un emoji, máx. 16 caracteres, sin letras ASCII ni espacios) |
| PUT | `/api/categories/<id>` | Edita `{name}`, `{budget}` y/o `{icon}`: solo cambia lo que venga, y si algo es inválido no se aplica nada. `budget` pone o quita (`null`) el presupuesto mensual, solo en categorías de gasto; `icon` `null` o vacío lo quita; un `name` repetido del mismo tipo da 409 |
| DELETE | `/api/categories/<id>` | Borra una categoría (si no tiene movimientos, plantillas recurrentes ni compras en cuotas) |
| GET | `/api/recurring?kind=expense\|income` | Lista de plantillas recurrentes (activas y pausadas), ordenadas por `next_date` (próxima fecha; `null` y `finished: true` si ya terminó) |
| GET | `/api/recurring/upcoming?days=30` | Próximos vencimientos de hoy a `days` días (1 a 366): repeticiones de las plantillas activas y cuotas, con `source` (`recurring` o `installment`), fecha, monto, categoría, cuenta y `installment` (`"k/N"` o `null`) |
| POST | `/api/recurring` | Crea una plantilla `{amount, description, category_id, kind, frequency, active, account_id, start_date, end_date, max_occurrences}`. `frequency` (por defecto `monthly`): `weekly` con `day_of_week` (0 = lunes), `monthly` con `day_of_month`, o `yearly` con `month_of_year` + `day_of_month` (el 29 de febrero cae el 28 en años no bisiestos). `start_date` por defecto es el inicio del período actual; el fin es `end_date` o `max_occurrences` (1 a 1000), nunca los dos. `account_id` opcional. Genera de una el período actual |
| PUT | `/api/recurring/<id>` | Edita una plantilla (mismos campos; sin `start_date` conserva el que tenía); si queda activa, pone al día lo que falte sin duplicar el período en curso |
| DELETE | `/api/recurring/<id>` | Borra una plantilla; los movimientos que ya generó no se borran, quedan sueltos |
| GET | `/api/installments` | Compras en cuotas: primero las que tienen cuotas pendientes. Cada una trae `generated` (cuotas ya cargadas como gastos), `pending`, `pending_amount`, `installment_amount` y `next_date` |
| POST | `/api/installments` | Crea una compra en cuotas `{total_amount, installments, description, first_date, category_id, account_id}` (`installments` de 2 a 72; `first_date` = fecha de compra y de la 1.ª cuota; `account_id` opcional). Cada cuota se genera como gasto cuando llega su mes (las ya vencidas, de una); los centavos del redondeo van en la primera. Los gastos que son cuotas traen `installment: {plan_id, number, total}` |
| PUT | `/api/installments/<id>` | Edita la compra (mismos campos) y recalcula desde cero las cuotas ya generadas |
| DELETE | `/api/installments/<id>` | Borra la compra y todas sus cuotas ya generadas |
| GET | `/api/accounts` | Cuentas del usuario (efectivo, banco, tarjeta…) con su saldo en su moneda (`balance`: saldo inicial + ingresos - gastos + transferencias recibidas - enviadas) y `base_balance`, ese saldo en la moneda principal con la cotización de hoy (`null` si no hay cotización) |
| POST | `/api/accounts` | Crea una cuenta `{name, kind, initial_balance, currency}` (`currency`: EUR, USD, ARS o la principal; por defecto la principal) (`kind`: `cash`, `bank`, `card`, `wallet` u `other`; `initial_balance` puede ser negativo); un nombre repetido da 409 |
| PUT | `/api/accounts/<id>` | Edita `{name}`, `{kind}`, `{initial_balance}` y/o `{currency}`: solo cambia lo que venga. Cambiar la moneda de una cuenta con movimientos, plantillas, cuotas o transferencias da 409 |
| DELETE | `/api/accounts/<id>` | Borra una cuenta; 409 si es la única o si tiene movimientos, plantillas, compras en cuotas o transferencias |
| GET | `/api/transfers?month=YYYY-MM&account_id=N` | Transferencias entre cuentas, más recientes primero (filtros opcionales; `account_id` = origen o destino) |
| POST | `/api/transfers` | Crea una transferencia `{from_account_id, to_account_id, amount, date, description, to_amount}` (descripción opcional, por defecto "Transferencia"); no cuenta como gasto ni ingreso. `amount` va en la moneda de la cuenta de origen; entre cuentas de monedas distintas, `to_amount` es lo que entra en la de destino (opcional: sin él se calcula con la cotización del día, y si no hay da 400) |
| PUT | `/api/transfers/<id>` | Edita una transferencia (mismos campos) |
| DELETE | `/api/transfers/<id>` | Borra una transferencia |
| GET | `/api/goals` | Metas de ahorro: primero las que faltan (por fecha objetivo), después las cumplidas. Cada una trae `saved`, `remaining`, `progress` (0–100), `completed`, `overdue` y `monthly_needed` (cuánto ahorrar por mes para llegar a la fecha) |
| POST | `/api/goals` | Crea una meta `{name, target_amount, target_date, account_id}` (`target_date` y `account_id` opcionales). Sin cuenta, lo ahorrado es la suma de sus aportes; con cuenta, es el saldo de esa cuenta. Un nombre repetido da 409 |
| PUT | `/api/goals/<id>` | Edita una meta (mismos campos); vincular a una cuenta una meta con aportes da 409 |
| DELETE | `/api/goals/<id>` | Borra la meta y sus aportes (no mueve plata: los aportes son virtuales) |
| GET | `/api/goals/<id>/contributions` | Aportes y retiros de una meta, más recientes primero |
| POST | `/api/goals/<id>/contributions` | Aporte (monto positivo) o retiro (negativo) `{amount, date, note}`; devuelve la meta actualizada. 409 si la meta sigue una cuenta; 400 si el retiro deja lo ahorrado en negativo. No cuenta como gasto ni ingreso |
| DELETE | `/api/goals/<id>/contributions/<id>` | Borra un aporte; 400 si sin él lo ahorrado quedaría en negativo |
| GET | `/api/summary?month=YYYY-MM` | Gastos, ingresos y balance del mes, con desglose por categoría de ambos (cada fila con `category_id`, nombre, `icon` y total) |
| GET | `/api/summary/history?granularity=month&periods=6&end=YYYY-MM-DD` | Ingresos, gastos y balance por periodo (`granularity`: `day`, `week`, `month` u `year`; `periods` según el máximo de cada una: 90/52/24/10), con ceros en los periodos sin datos |

