# Versión pública en Vercel + Neon (gratis)

Alternativa al servidor con Caddy ([README.md](README.md)) pensada para la **versión pública del proyecto**:
Vercel corre el frontend y el backend, Neon pone la base Postgres, y ambos tienen plan
gratuito. No hace falta alquilar un servidor ni comprar un dominio (Vercel da
`<proyecto>.vercel.app` con HTTPS).

> Una sola instancia con la demo y el registro abierto a la vez, y su propia base. Tus datos
> siguen en tu PC con Docker; nunca apuntes esta instancia a esa base.

## Cómo está armado

`vercel.json` (en la raíz) usa **Vercel Services** (en beta): un solo proyecto con dos
servicios que se publican juntos, bajo la misma dirección.

- `/api/...` → servicio `backend`: la app Flask (`backend/wsgi.py`, `wsgi:app`) como función
  Python. Las rutas ya empiezan con `/api`, así que no se reescribe nada.
- Todo lo demás → servicio `frontend`: Next.js.

Al ser el mismo origen, la cookie de sesión funciona igual que con Docker y no hace falta CORS.
`frontend/next.config.ts` detecta Vercel (`VERCEL=1`) y no usa su reenvío de `/api` ni la
salida `standalone` de la imagen Docker. El backend, con `VERCEL=1`:

- convierte la URL de Neon (`postgresql://...`) al driver que usa el proyecto (psycopg 3),
- revisa cada conexión antes de usarla (la función se congela entre peticiones),
- si la URL es la del *pooler* de Neon (`-pooler.` en el host), desactiva las sentencias
  preparadas, que PgBouncer en modo transacción no soporta bien,
- activa la cookie `Secure` (todo es HTTPS) y se niega a arrancar sin `DATABASE_URL`
  (el disco de Vercel no persiste, SQLite no sirve).

Docker no usa nada de esto: `vercel.json` y `.vercelignore` le son indiferentes.

## Pasos

### 1. Base de datos en Neon

1. Crea un proyecto **nuevo** en Neon (por ejemplo `gestor-gastos`), región
   `aws-eu-central-1` (Fráncfort): la misma que `vercel.json` pide para las funciones (`fra1`).
   Si están lejos, cada consulta suma demora. La región de Neon no se puede cambiar después.
2. Copia dos cadenas de conexión desde *Connect*:
   - la **pooled** (host con `-pooler`): la usa la app en Vercel, con el usuario limitado del
     paso 2 en lugar del que viene,
   - la **directa** (sin `-pooler`): solo para correr las migraciones, desde tu PC. Es la del
     dueño de la base: no la cargues en Vercel.

### 2. Migraciones (desde tu PC, una vez y después de cada migración nueva)

Con la imagen del backend de Docker (`--build` la rehace con el código actual) y la cadena **directa**, desde
la raíz del repo. `--no-deps` hace que no levante ninguna base local: solo habla con Neon. `-p gestordemo` usa
una imagen aparte, así no se toca la de tu instalación real (que aplica migraciones al arrancar).

```powershell
docker compose -p gestordemo run --build --rm --no-deps -e DATABASE_URL="postgresql://usuario:clave@ep-xxx.region.aws.neon.tech/neondb?sslmode=require" backend flask db upgrade
```

Después, con la misma cadena directa, crea el usuario con el que se conecta la app: solo puede
leer y escribir filas, no tocar tablas ni usuarios. Genera la clave con
`python -c "import secrets; print(secrets.token_hex(32))"`. Repítelo después de cada migración.

```powershell
docker compose -p gestordemo run --rm --no-deps -e DATABASE_URL="postgresql://usuario:clave@ep-xxx.region.aws.neon.tech/neondb?sslmode=require" -e APP_DB_USER=gastos_app -e APP_DB_PASSWORD="la-clave-nueva" backend flask preparar-usuario-app
```

No se corren en el build de Vercel a propósito: si una migración falla, prefiero verlo en mi
consola antes de que haya una versión publicada a medias.

### 3. Proyecto en Vercel

1. *Add New → Project* e importa el repositorio de GitHub. Deja el *Root Directory* en la raíz:
   Vercel lee `vercel.json` y arma los dos servicios.
2. Variables de entorno (*Settings → Environment Variables*), para *Production*:

   | Variable | Valor |
   | --- | --- |
   | `DATABASE_URL` | la cadena **pooled** de Neon, con `gastos_app` y su clave en lugar del usuario que viene |
   | `SECRET_KEY` | una nueva: `python -c "import secrets; print(secrets.token_hex(32))"` |
   | `DEMO_MODE` | `true` |
   | `REGISTRATION` | `open`: además de la demo, cualquiera puede crear una cuenta (sin esta variable, con `DEMO_MODE` el registro queda cerrado) |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | servidor de correo (puerto 587 o 465). Con el registro abierto, sin él no arranca |
   | `CONTACT_EMAIL`, `CONTACT_NAME` | correo y nombre del responsable en `/privacy` (son públicos) |
   | `APP_URL` | la dirección pública. Opcional si el proyecto expone `VERCEL_PROJECT_PRODUCTION_URL` |
   | `DEMO_TTL_HOURS` | `24` (opcional) |
   | `DEMO_MAX_USERS` | `200` (opcional; mira el límite de espacio de tu plan de Neon) |

3. *Deploy*. Al terminar, abre `https://<proyecto>.vercel.app`: tiene que aparecer
   **"Probar la demo"**. Comprueba también `https://<proyecto>.vercel.app/api/health`.

Cada merge a `main` vuelve a publicar (`main` está protegida: los cambios entran por PR con el CI en verde). Si una versión sale mal, *Deployments → Instant
Rollback* vuelve a la anterior (frontend y backend juntos).

## Variantes

- **Solo demo**, sin cuentas: quita `REGISTRATION` y las variables de correo.
- **Solo con invitación**: `REGISTRATION=invite` e `INVITED_EMAILS` (separados por comas).
- **Cerrar el registro más adelante**: `REGISTRATION=closed` y volver a publicar. Con la demo
  activa la portada también deja de mostrar "Iniciar sesión": quien ya tenga cuenta entra por
  `/login`.

## Diferencias con Docker

- **Límite de intentos de login**: se cuenta en la base (tabla `rate_limits`), igual que en
  Docker, así que es el mismo para todas las instancias de la función. La diferencia es que en
  Vercel se conoce la IP de cada visitante y algunos límites son por IP.
- **Limpieza de demos**: sigue siendo perezosa, al crear una demo nueva (no hay cron). Para
  borrarlas a mano, el mismo comando de las migraciones con `flask limpiar-demos` al final.
- **Primera petición lenta**: Neon gratis suspende la base tras unos minutos sin uso y la
  función de Python también arranca en frío; la primera visita puede tardar unos segundos.
- **Cotizaciones**: igual que en Docker; en la demo todo está en la moneda principal.

## Si Services diera problemas (está en beta)

Plan B: dos proyectos de Vercel desde el mismo repo, uno con *Root Directory* `frontend` y
otro con `backend` (este último con las variables de la tabla). En el del frontend, definir
`BACKEND_URL=https://<proyecto-backend>.vercel.app` y quitar la condición `onVercel` del
reenvío en `next.config.ts`, para que Next siga haciendo de proxy y la cookie siga siendo del
mismo origen.
