FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Sin privilegios de root: si alguien llegara a ejecutar código en el contenedor,
# no podría modificar la aplicación ni el sistema
RUN useradd --system --no-create-home app
USER app

ENV FLASK_APP=wsgi.py
EXPOSE 5000

# Aplica migraciones y arranca el servidor.
# --no-control-socket: desde gunicorn 25.1 abre un socket de control (para
# `gunicornc`) en $HOME/.gunicorn/, pero el usuario app no tiene home y no
# usamos esa herramienta: sin la opción, cada arranque loguea "Permission denied".
CMD ["sh", "-c", "flask db upgrade && gunicorn -b 0.0.0.0:5000 --no-control-socket wsgi:app"]
