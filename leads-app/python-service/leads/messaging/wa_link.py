"""wa.me link channel: nothing leaves the server.

The message is stored as PENDING_STAFF. The admin send queue decrypts the number, shows a wa.me
button with the text filled in, and the person who sends it marks it sent; replies they get on
their phone are logged there too and classified like any other reply (SPEC_00 4.4).
"""

from leads.messaging.channel import SendResult, TemplateCall


class WaLinkChannel:
    name = "WA_LINK"
    automatic = False

    def send(self, phone: str, body: str, template: TemplateCall | None) -> SendResult:
        return SendResult(status="PENDING_STAFF")
