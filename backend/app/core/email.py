from __future__ import annotations

import logging
import smtplib
from dataclasses import dataclass, field
from email.message import EmailMessage

from app.core.config import get_settings

logger = logging.getLogger("savera.email")


@dataclass
class DispatchedEmail:
    """Represents a transactional email dispatched by SAVERA."""

    to_email: str
    subject: str
    body_text: str
    metadata: dict = field(default_factory=dict)


class EmailService:
    """Transactional email sender using SMTP in production and dev outbox fallback."""

    def __init__(self) -> None:
        self.dev_outbox: list[DispatchedEmail] = []

    def clear_dev_outbox(self) -> None:
        self.dev_outbox.clear()

    def send_email(
        self,
        to_email: str,
        subject: str,
        body_text: str,
        metadata: dict | None = None,
    ) -> None:
        settings = get_settings()
        if settings.smtp_host:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = settings.smtp_from_email
            msg["To"] = to_email
            msg.set_content(body_text)

            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                if settings.smtp_use_tls:
                    server.starttls()
                if settings.smtp_user and settings.smtp_password:
                    server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
            return

        if settings.allow_dev_email_log and settings.app_env in {"development", "test"}:
            entry = DispatchedEmail(
                to_email=to_email,
                subject=subject,
                body_text=body_text,
                metadata=metadata or {},
            )
            self.dev_outbox.append(entry)
            logger.info("DEV EMAIL OUTBOX -> to=%s subject=%s", to_email, subject)
            return

        raise RuntimeError("SMTP_HOST is not configured for transactional email delivery.")


email_service = EmailService()
