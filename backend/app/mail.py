"""Envío de correos por SMTP (verificar el email, recuperar la contraseña).

Sin SMTP_HOST no se manda nada: el correo completo, con su enlace, sale en el log del
backend. Así se puede probar todo en local sin contratar ningún proveedor.
"""

import smtplib
import ssl
import threading
from email.message import EmailMessage

from flask import current_app

SMTP_TIMEOUT = 10  # segundos


def send_mail(to, subject, body):
    """Manda un correo de texto. Un fallo queda en el log y no llega a quien lo pidió:
    responder distinto revelaría si ese email tiene cuenta."""
    config = current_app.config
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = config["MAIL_FROM"]
    message["To"] = to
    message.set_content(body)

    if current_app.testing:
        current_app.extensions.setdefault("outbox", []).append(message)
        return
    if not config["SMTP_HOST"]:
        current_app.logger.warning("Correo sin enviar (falta SMTP_HOST)\n%s\n%s", to, body)
        return

    settings = {
        key: config[key] for key in ("SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD")
    }
    if config["MAIL_ASYNC"]:
        # En otro hilo: la respuesta no espera al servidor de correo, y su demora no delata
        # si hubo algo que mandar
        threading.Thread(
            target=_deliver, args=(settings, message, current_app.logger), daemon=True
        ).start()
    else:
        _deliver(settings, message, current_app.logger)


def _deliver(settings, message, logger):
    try:
        host, port = settings["SMTP_HOST"], settings["SMTP_PORT"]
        context = ssl.create_default_context()
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=SMTP_TIMEOUT, context=context)
        else:
            server = smtplib.SMTP(host, port, timeout=SMTP_TIMEOUT)
        with server:
            if port != 465:
                server.starttls(context=context)  # nunca mandar la clave sin cifrar
            if settings["SMTP_USER"]:
                server.login(settings["SMTP_USER"], settings["SMTP_PASSWORD"])
            server.send_message(message)
    except (OSError, smtplib.SMTPException):
        logger.exception("No se pudo enviar un correo")
