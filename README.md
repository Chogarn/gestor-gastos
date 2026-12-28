# Gestor de gastos

[![CI](https://github.com/Chogarn/gestor-gastos/actions/workflows/ci.yml/badge.svg)](https://github.com/Chogarn/gestor-gastos/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-149eca?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3-000?logo=flask)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker_Compose-2496ed?logo=docker&logoColor=white)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-green)](LICENSE)

Aplicación web multiusuario para registrar ingresos y gastos y ver, mes a mes, el balance, en qué categorías se va el dinero, cómo vas contra tu presupuesto y cómo evolucionan tus finanzas. Pensada para usarse cómoda desde el celular.

**[Ver la app en línea](https://gestor-gastos-pi.vercel.app)**: el botón "Probar la demo" entra sin registrarse, con seis meses de datos de ejemplo.

> **Proyecto personal de estudio.** Lo hago para practicar y para mostrar cómo pienso y construyo un producto completo. Se puede usar de verdad, pero puede cambiar o dejar de estar disponible, y la versión pública no tiene copias de seguridad.

<p align="center">
  <img src="docs/capturas/gastos-grafico.png" alt="Gastos del mes por categoría, con gráfico circular" width="49%">
  <img src="docs/capturas/evolucion-oscuro.png" alt="Evolución de ingresos y gastos en modo oscuro" width="49%">
</p>
<p align="center">
  <img src="docs/capturas/presupuestos.png" alt="Presupuestos por categoría del mes, en Cuentas" width="49%">
  <img src="docs/capturas/movimientos-oscuro.png" alt="Lista de movimientos agrupados por día, modo oscuro" width="49%">
</p>
<p align="center">
  <img src="docs/capturas/cuentas.png" alt="Cuentas con su saldo, cada una como una tarjeta según su tipo" width="49%">
  <img src="docs/capturas/movil-resumen.png" alt="Resumen del mes en el celular" width="24%">
  <img src="docs/capturas/movil-presupuestos.png" alt="Presupuestos en el celular, en Cuentas" width="24%">
</p>

## Funcionalidades

- **Cuentas de usuario** con registro (abierto, por invitación o cerrado), confirmación del correo y recuperación de la contraseña; cada persona solo ve sus propios datos.
- **Gastos e ingresos** con categorías propias (separadas para gastos e ingresos, con su emoji, se pueden renombrar), búsqueda por texto y filtros por mes, categoría, rango de fechas y monto, edición y borrado con "Deshacer", y exportación a CSV para Excel de lo que muestra la lista. En el gráfico por categoría, tocar una categoría abre la lista de sus movimientos. También se puede importar el resumen del banco (CSV o Excel): detecta repetidos y pagos entre cuentas, sugiere categorías y deja revisar todo antes de guardar.
- **Resumen mensual**: balance con comparación contra el mes anterior (en los totales y en cada categoría), proyección a fin de mes, próximos vencimientos de los siguientes 30 días (recurrentes y cuotas), totales y desglose por categoría con gráfico circular.
- **Evolución** de ingresos y gastos por día, semana, mes o año, con el detalle de cada punto al pasar el mouse; al pulsar un punto del gráfico se filtra ese mes.
- **Presupuestos por categoría** (en Cuentas, junto a las metas de ahorro, con su propio selector de mes) con barra de progreso que pasa de verde a ámbar (80 %) y a rojo al llegar al tope, y **alertas**: el Balance lista las categorías que ya usaron el 80 % o más, y al guardar un gasto que cruza el 80 % o el 100 % aparece un aviso ("Te pasaste del presupuesto de Ocio por 11,82 US$").
- **Cuentas** (efectivo, banco, tarjeta, billetera virtual), cada una como una tarjeta del color de su tipo con su saldo, y **transferencias** entre ellas que no cuentan como gasto ni ingreso.
- **Multimoneda**: cada cuenta puede estar en euros, dólares o pesos argentinos. Los movimientos se pasan a la moneda principal con la cotización del día (automática, de argentinadatos.com y Frankfurter, y editable al cargarlos); el dólar para los pesos (blue, oficial, MEP o tarjeta) se elige en el perfil. Las transferencias entre monedas registran cuánto salió y cuánto entró.
- **Metas de ahorro** con anillo de progreso y cuánto ahorrar por mes para llegar a la fecha: con aportes y retiros propios o siguiendo el saldo de una cuenta.
- **Movimientos recurrentes** (sueldo, alquiler, gimnasio, seguro anual…) semanales, mensuales o anuales, con fecha de inicio y de fin (o una cantidad de repeticiones), que se generan solos, con pausa y reanudación.
- **Compras en cuotas**: una compra de 1.200 en 6 cuotas se carga una vez y cada mes aparece su cuota como gasto, con lo que falta pagar y la próxima cuota a la vista.
- **Perfil**: nombre, moneda principal (10 monedas), tipo de dólar, estadísticas, cambio de contraseña, descarga de todos tus datos (JSON) y eliminación de la cuenta.
- **Navegación en dos niveles**: arriba las páginas (Resumen, Gastos, Ingresos, Cuentas, con la actual marcada como una solapa) y abajo una barra fija con las secciones de cada una; la sección elegida queda en la dirección, así que recargar o volver atrás la conserva.
- **Modo claro/oscuro** sin parpadeo al cargar, y diseño responsive con botón flotante "+" para cargar rápido en el móvil.
- **Instalable en el celular o la compu** (PWA), con su ícono y a pantalla completa. Sin conexión muestra un aviso propio, y nunca guarda datos de la cuenta en el dispositivo.

## Stack

| Capa | Tecnologías |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Backend | Python 3.12, Flask 3, SQLAlchemy, Alembic (Flask-Migrate), Flask-Limiter, Gunicorn |
| Base de datos | PostgreSQL 16 (los tests corren en SQLite y en PostgreSQL) |
| Infraestructura | Docker Compose, Caddy (HTTPS automático con Let's Encrypt) para producción |
| Calidad | Pytest (más de 400 tests), ESLint, `tsc`, GitHub Actions, Dependabot, `pip-audit` / `npm audit` |

## Criterios y decisiones

Tres ideas guían el proyecto:

1. **Menos piezas.** Antes de sumar un servicio, ver si alcanza con lo que ya hay. El límite de intentos de acceso iba a usar Redis; una tabla en PostgreSQL resolvió lo mismo, compartida entre instancias y sin otra cuenta ni otra clave que cuidar.
2. **Seguridad pensada desde el abuso.** Antes de abrir el registro busqué cómo romperlo. Un solo pedido con un gasto recurrente que empezaba en el año 1 creaba más de 100.000 filas: ahora hay un límite de antigüedad y topes por usuario. También se podía bloquear a otra persona fallando su contraseña a propósito: ahora el navegador que ya entró tiene su propio contador.
3. **Decir lo que falta.** Lo que no está resuelto figura en [Limitaciones conocidas](#limitaciones-conocidas-y-siguientes-pasos).

Y las decisiones concretas:

- **Límites de intentos en PostgreSQL.** Cada intento es una sola operación atómica, así que el tope se respeta aunque lleguen muchos a la vez a varias instancias. Se guarda una huella (HMAC), nunca el correo ni la IP.
- **Permisos mínimos.** Publicada, la app se conecta con un usuario de PostgreSQL que solo lee y escribe filas: no puede crear ni borrar tablas.

- **Sesiones con cookie firmada, sin tabla de sesiones ni JWT.** La cookie lleva el id de usuario, una huella del hash de la contraseña y una versión de sesión. Cambiar la contraseña invalida al instante las demás sesiones, y cerrar sesión invalida *todas* las copias de la cookie (incluida una robada), sin guardar estado en el servidor.
- **Proxy de mismo origen.** El navegador solo habla con Next.js, que reenvía `/api/*` al backend por la red interna de Docker. El backend nunca se expone a internet y la cookie es de un único origen (`HttpOnly`, `SameSite=Lax`).
- **Enlaces por correo sin tabla de tokens.** Los de confirmar el email y recuperar la contraseña van firmados, vencen y llevan una huella de la contraseña: al cambiarla dejan de servir, así que el de recuperar es de un solo uso. Las respuestas no revelan qué correos tienen cuenta o están invitados.
- **Recurrentes y cuotas sin scheduler.** No hay cron ni Celery: los movimientos recurrentes y las cuotas se generan de forma perezosa al entrar a la app (como mucho una vez al día por sesión), poniéndose al día aunque el servidor haya estado apagado varios meses. Los tests simulan el paso del tiempo inyectando la fecha.
- **Aislamiento por usuario y sin filtrar existencia.** Todas las consultas filtran por el usuario de la sesión, y un recurso ajeno responde 404 (no 403), para no revelar que existe.
- **Migraciones portables escritas a mano** (Alembic con `batch_alter_table` y restricciones con nombre explícito), para que funcionen igual en PostgreSQL y en SQLite.
- **Seguridad**: contraseñas con scrypt y rechazo de contraseñas comunes, límite de intentos por cuenta, CSP y cabeceras de seguridad, contenedores sin root, dependencias fijadas y auditadas en CI, y scripts de copia de seguridad y restauración de la base de datos.

## Arrancar en local

Requisitos: Docker Desktop (o Docker Engine con Compose).

```bash
cp .env.example .env
# Edita .env: cambia POSTGRES_PASSWORD y define SECRET_KEY, por ejemplo con:
#   python -c "import secrets; print(secrets.token_hex(32))"
docker compose up --build
```

Abre http://localhost:3000 y pulsa **Crear cuenta**.

**Datos de ejemplo:** con el stack en marcha, `python scripts/datos_demo.py` crea una cuenta de demostración con seis meses de movimientos, presupuestos, recurrentes, varias cuentas con una transferencia, una compra en cuotas y metas de ahorro (es lo que se ve en las capturas). Imprime al final el email y la contraseña para entrar.

### Tests y verificaciones

```bash
docker compose run --rm --no-deps backend pytest   # backend con SQLite; el CI los corre también en PostgreSQL
cd frontend && npm run lint && npx tsc --noEmit    # frontend
```

El backend también se puede probar sin Docker (usa SQLite):

```bash
cd backend
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # Linux/Mac: .venv/bin/pip
SECRET_KEY=x .venv/Scripts/python -m pytest -q
```

### Desarrollo sin Docker

```bash
# Backend (SQLite si no defines DATABASE_URL)
cd backend
export SECRET_KEY=una-clave-de-desarrollo        # PowerShell: $env:SECRET_KEY = "..."
flask --app wsgi db upgrade
flask --app wsgi run --port 5000

# Frontend (reenvía /api/* a http://localhost:5000; cámbialo con BACKEND_URL)
cd frontend
npm install
npm run dev
```

## Estructura

```
backend/        API Flask
  app/          modelos, rutas (blueprints), autenticación, generación de recurrentes
  migrations/   migraciones de Alembic
  tests/        tests de pytest
frontend/       Next.js
  app/          rutas (App Router); (app)/ agrupa las páginas con sesión
  components/   componentes de interfaz
  lib/          cliente de la API, formato de moneda, contexto de usuario
deploy/         Caddyfile e instrucciones de despliegue con HTTPS
scripts/        copias de seguridad, restauración y datos de ejemplo
docs/           referencia de la API y capturas
```

## Más documentación

- [Referencia de la API](docs/API.md): todas las rutas, parámetros y respuestas.
- [Despliegue con HTTPS](deploy/README.md): servidor con Caddy y certificado automático.
- [Demo pública en Vercel + Neon](deploy/VERCEL.md): la instancia de muestra, gratis y sin servidor propio.
- **Copias de seguridad:** `scripts/backup.sh` vuelca la base de datos comprimida (opcionalmente cifrada con gpg) y borra las antiguas; `scripts/restore.sh <archivo>` la restaura (sobrescribe la base de datos, pide confirmación).

## Cómo funciona por dentro

- **Cuentas de usuario:** al registrarse se crean las categorías por defecto (Comida, Transporte, Hogar, Ocio, Otros; Salario, Freelance, Inversiones, Otros) y una cuenta "Cuenta principal". La sesión vence tras 7 días sin uso; cambiar `SECRET_KEY` cierra todas las sesiones.
- **Monedas:** cada usuario tiene una moneda principal, en la que se suman totales, presupuestos y gráficos, y cada cuenta tiene la suya. Un movimiento guarda su monto, la cotización usada y el equivalente en la moneda principal, que queda fijo aunque la cotización cambie después; los saldos de las cuentas se llevan en su moneda y solo el saldo total se convierte, con la cotización de hoy. Las cotizaciones se guardan en la base, así que sin internet se usa la última conocida (o se escribe a mano).
- **Recurrentes:** pausar una plantilla deja de generar sin borrar nada; al reanudarla se pone al día de una vez. Editar o borrar una plantilla no toca los movimientos que ya generó, y cambiarle el día o la frecuencia no duplica el período en curso. Las anuales aparecen al empezar su mes, no antes.
- **Metas de ahorro:** los aportes a mano son plata apartada de forma virtual (no mueven el saldo de ninguna cuenta ni cuentan como gasto); una meta vinculada a una cuenta sigue su saldo, y para ahorrar se transfiere a esa cuenta.
- **Cuotas:** a diferencia de las recurrentes, una compra en cuotas es una sola compra: editarla recalcula las cuotas ya cargadas y borrarla las borra todas. Una cuota suelta se puede editar (por ejemplo, para sumarle intereses) pero no borrar.
- **Categorías:** borrar una pide confirmación, y el servidor lo rechaza si tiene movimientos o plantillas asociadas. Las categorías por defecto vienen con un emoji, que se puede cambiar o quitar; es solo decorativo (los colores del gráfico se asignan por ranking).
- **Borrar un movimiento** no pregunta: desaparece al instante y un aviso ofrece "Deshacer" durante 5 segundos; recién al irse el aviso se borra de verdad. Lo demás (cuentas, metas, recurrentes, cuotas) pide confirmación antes.
- **Datos:** viven en el volumen `pgdata` y sobreviven a `docker compose down` (`docker compose down -v` los borra).

## Configuración

Variables del archivo `.env` (ver `.env.example`):

- `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`: credenciales de la base de datos.
- `SECRET_KEY` (obligatoria): firma las cookies de sesión.
- `SESSION_COOKIE_SECURE`: `true` cuando la app se sirve por HTTPS (en producción se fuerza).
- `DOMAIN`: dominio público, solo para `docker-compose.prod.yml`.
- `REGISTRATION`: quién puede crear una cuenta: `open` (cualquiera; por defecto en local), `invite` (solo los emails de `INVITED_EMAILS`, separados por comas; por defecto en producción) o `closed` (por defecto con `DEMO_MODE`).
- `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`: servidor de correo para confirmar el email y recuperar la contraseña. Sin `SMTP_HOST` no se manda nada: el correo, con su enlace, sale en `docker compose logs backend`.
- `EMAIL_VERIFICATION`: pide confirmar el correo antes de entrar. Por defecto, solo si hay `SMTP_HOST`; en producción, siempre.
- `APP_URL`: dirección pública, para los enlaces de los correos (en producción se arma con `DOMAIN`).
- `CONTACT_EMAIL`, `CONTACT_NAME`: correo y nombre del responsable que se muestran en la página de privacidad (`/privacy`).
- `EXCHANGE_RATES_ONLINE`: `false` para no consultar cotizaciones en internet (solo se usan las guardadas o las escritas a mano).
- `DEMO_MODE`: `true` en la instancia pública, nunca en la que tiene tus propios datos. La portada muestra "Probar la demo", que crea un usuario temporal con seis meses de datos de ejemplo y entra sin registrarse; cada visitante tiene su propia copia. El registro queda cerrado salvo que se defina `REGISTRATION`: con `open` conviven la demo y las cuentas de verdad. Los usuarios demo se borran al cerrar sesión y, pasadas `DEMO_TTL_HOURS` (24), la próxima vez que alguien entra a la demo; `flask limpiar-demos` los borra a mano. `DEMO_MAX_USERS` (200) limita cuántos hay a la vez.

`BACKEND_URL` es un argumento de *build* del frontend (ver `docker-compose.yml`): cambiarlo requiere reconstruir la imagen.

## Limitaciones conocidas y siguientes pasos

- Con Docker, el límite de intentos de acceso es por cuenta, no por IP: el proxy de Next.js no reenvía la IP real del visitante (en Vercel sí se conoce).
- No hay verificación en dos pasos.
- Quien administra el servidor puede leer los movimientos: no están cifrados en la base.
- Ideas pendientes: importar resúmenes bancarios en PDF y gastos compartidos.

## Licencia

[MIT](LICENSE)
