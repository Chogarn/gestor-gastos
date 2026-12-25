"""Usuario de Postgres con permisos mínimos para la app publicada.

Las migraciones necesitan al dueño de las tablas; la app solo leer y escribir filas. Con un
usuario aparte, quien lograra vulnerar la app no podría borrar tablas, crear usuarios ni leer
archivos del servidor de la base. Se corre con `flask preparar-usuario-app` conectado como dueño,
después de las migraciones; repetirlo no hace daño (y cambia la clave si cambió).
"""

MIN_LENGTH = 16


def check_credentials(name, password):
    if not name or not password:
        raise ValueError("Faltan APP_DB_USER y APP_DB_PASSWORD")
    if len(password) < MIN_LENGTH:
        raise ValueError(f"APP_DB_PASSWORD debe tener al menos {MIN_LENGTH} caracteres")


def prepare_app_role(connection, name, password):
    """Crea (o actualiza) el usuario y le da solo SELECT/INSERT/UPDATE/DELETE.

    `connection` es la conexión de psycopg del dueño; quien llama hace el commit.
    """
    from psycopg import sql  # aquí y no arriba: con SQLite psycopg puede no estar instalado

    check_credentials(name, password)
    owner, database = connection.execute("SELECT current_user, current_database()").fetchone()
    if name == owner:
        raise ValueError("APP_DB_USER tiene que ser distinto del dueño de la base")
    role, db_name = sql.Identifier(name), sql.Identifier(database)

    row = connection.execute(
        "SELECT rolsuper OR rolcreaterole OR rolcreatedb FROM pg_roles WHERE rolname = %s", (name,)
    ).fetchone()
    if row and row[0]:
        raise ValueError(f"El usuario {name} ya existe y tiene permisos de administración")
    verb = sql.SQL("ALTER" if row else "CREATE")
    connection.execute(
        sql.SQL("{} ROLE {} LOGIN PASSWORD {}").format(verb, role, sql.Literal(password))
    )

    for statement in (
        "GRANT CONNECT ON DATABASE {db} TO {role}",
        "GRANT USAGE ON SCHEMA public TO {role}",
        "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {role}",
        "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {role}",
        # Para las tablas que se creen después (una restauración las borra y las recrea)
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public "
        "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {role}",
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO {role}",
        # La versión del esquema es asunto de las migraciones
        "REVOKE ALL ON TABLE alembic_version FROM {role}",
    ):
        connection.execute(sql.SQL(statement).format(db=db_name, role=role))
