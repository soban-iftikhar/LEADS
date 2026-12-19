"""API keys saved in the admin panel (Settings > API keys, config.api_credentials).

The web app seals them with SECRETS_ENC_KEY (src/server/crypto/aead.ts, the layout phone numbers
use). A saved key wins over the environment's, so a key is replaced without touching the server.
"""

import logging

from leads.crypto import decrypt_phone as open_sealed
from leads.settings import get_settings

log = logging.getLogger(__name__)


def stored_key(service: str) -> str | None:
    """The saved key of a service, or None: not saved, deleted, or this worker can't open it."""
    secret = get_settings().secrets_enc_key
    if not secret:
        return None
    from leads.db import get_pool

    try:
        with get_pool().connection() as conn:
            row = conn.execute(
                "SELECT key_enc FROM config.api_credentials WHERE service = %s AND archived_at IS NULL AND key_enc IS NOT NULL",
                (service,)).fetchone()
        return open_sealed(row[0], secret) if row else None
    except Exception as e:  # noqa: BLE001 - never stops outreach: the environment's key is used
        log.warning("the saved %s key can't be read: %s", service, type(e).__name__)
        return None
