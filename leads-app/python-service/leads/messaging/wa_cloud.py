"""WhatsApp Cloud API channel (Meta Graph API).

A first message to a person must be an approved template; free text is only allowed within 24 hours
of their last message (rules.in_service_window). Delivery receipts and replies come back through the
web app's webhook (POST /api/webhooks/whatsapp).
"""

import requests

from leads.messaging.channel import SendError, SendResult, TemplateCall
from leads.messaging.rules import wa_recipient

TIMEOUT_SECONDS = 15


def payload(to: str, body: str, template: TemplateCall | None) -> dict:
    """The JSON body for one message: a template with named parameters, or plain text."""
    if template:
        message: dict = {"type": "template", "template": {"name": template.name, "language": {"code": template.language}}}
        if template.params:
            message["template"]["components"] = [{
                "type": "body",
                "parameters": [{"type": "text", "parameter_name": k, "text": v or "-"} for k, v in template.params],
            }]
    else:
        message = {"type": "text", "text": {"body": body, "preview_url": True}}
    return {"messaging_product": "whatsapp", "recipient_type": "individual", "to": wa_recipient(to), **message}


class WaCloudChannel:
    name = "WA_API"
    automatic = True

    def __init__(self, token: str, phone_number_id: str, api_version: str = "v20.0", session: requests.Session | None = None):
        self._url = f"https://graph.facebook.com/{api_version}/{phone_number_id}/messages"
        self._headers = {"Authorization": f"Bearer {token}"}
        self._http = session or requests.Session()

    def send(self, phone: str, body: str, template: TemplateCall | None) -> SendResult:
        try:
            r = self._http.post(self._url, headers=self._headers, json=payload(phone, body, template), timeout=TIMEOUT_SECONDS)
        except requests.RequestException as e:
            # no connection: it can't have gone out. After a timeout it may have, so it isn't sent twice
            raise SendError(f"WhatsApp unreachable: {type(e).__name__}", retry=isinstance(e, requests.ConnectionError)) from e
        if r.status_code >= 400:
            # 401/403: the token is wrong or expired, so every other send would fail the same way
            raise SendError(f"WhatsApp API {r.status_code}: {r.text[:300]}", fatal=r.status_code in (401, 403),
                            retry=r.status_code == 429 or r.status_code >= 500)
        msg_id = ((r.json() or {}).get("messages") or [{}])[0].get("id")
        if not msg_id:
            raise SendError(f"WhatsApp API answered without a message id: {r.text[:200]}")
        return SendResult(status="SENT", wa_message_id=msg_id)
