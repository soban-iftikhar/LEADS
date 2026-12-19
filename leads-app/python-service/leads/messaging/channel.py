"""The one MessageChannel interface every outbound message goes through (DR-12, SPEC_00 4.4).

The admin picks the channel in Settings > General (`whatsapp.channel`):
- WA_API, WhatsApp Cloud API: the worker sends on its own (wa_cloud.py).
- WA_LINK, wa.me link: the message waits in the admin send queue and a person sends it from their
  own WhatsApp, then marks it sent (wa_link.py).
No number rotation, ever (project rule 9).
"""

import logging
from dataclasses import dataclass, field
from typing import Protocol

from leads.settings import Settings

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class TemplateCall:
    """An approved Cloud API template and its named body parameters, in order."""
    name: str
    language: str
    params: list[tuple[str, str]] = field(default_factory=list)


@dataclass(frozen=True)
class SendResult:
    status: str  # SENT (went out) | PENDING_STAFF (waits for a person)
    wa_message_id: str | None = None


class SendError(Exception):
    """The provider refused the message. `fatal`: every later send will fail too (bad token).
    `retry`: nothing is wrong with the message, the provider just can't take it now."""

    def __init__(self, message: str, fatal: bool = False, retry: bool = False):
        super().__init__(message)
        self.fatal = fatal
        self.retry = retry


class MessageChannel(Protocol):
    name: str  # stored in app.messages.channel
    automatic: bool  # True: the worker sends it; False: a person sends it from the send queue

    def send(self, phone: str, body: str, template: TemplateCall | None) -> SendResult: ...


def cloud_configured(s: Settings) -> bool:
    return bool(s.whatsapp_token and s.whatsapp_phone_number_id)


def channel_for(choice: str, s: Settings) -> MessageChannel:
    """The channel the admin picked. Cloud API without its keys can't send, so its messages wait for
    a person instead of being lost."""
    from leads.messaging.wa_cloud import WaCloudChannel
    from leads.messaging.wa_link import WaLinkChannel

    if choice == "WA_API":
        if cloud_configured(s):
            return WaCloudChannel(s.whatsapp_token, s.whatsapp_phone_number_id, s.whatsapp_api_version)
        log.warning("whatsapp.channel is WA_API but WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID are not set; "
                    "messages go to the send queue")
    return WaLinkChannel()
