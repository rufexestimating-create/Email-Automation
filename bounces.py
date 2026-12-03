"""Finds emails that Gmail accepted but could not deliver (bounces).

Gmail's SMTP server accepts almost every message, even to an address that does not exist.
The real failure arrives a few seconds/minutes later as a "Delivery Status Notification (Failure)"
email from mailer-daemon in the sender's own inbox. This module reads those notifications over IMAP
(same Gmail app password) and returns which recipient failed and why. It only reads: nothing in the
inbox is changed or marked as read.
"""
import email
import imaplib
import re
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

IMAP_HOST = "imap.gmail.com"
_ADDR_RE = re.compile(r"[\w.+'-]+@[\w-]+(?:\.[\w-]+)+")


def _clean(text, limit=300):
    return re.sub(r"\s+", " ", text or "").strip()[:limit]


def _parse_dsn_fields(payload):
    """A message/delivery-status part: one block per recipient with Final-Recipient, Action, Status, Diagnostic-Code."""
    results = []
    if isinstance(payload, list):  # email lib splits the part into header blocks
        blocks = payload
    else:
        blocks = [email.message_from_string(b) for b in str(payload).split("\n\n")]
    for block in blocks:
        rcpt = block.get("Final-Recipient") or block.get("Original-Recipient")
        action = (block.get("Action") or "").strip().lower()
        if not rcpt:
            continue
        m = _ADDR_RE.search(rcpt)
        if not m:
            continue
        reason = _clean(block.get("Diagnostic-Code") or block.get("Status") or "")
        results.append((m.group(0).lower(), action, reason))
    return results


def parse_bounce(msg):
    """Returns [(recipient, reason)] for recipients that permanently failed. Delays/warnings are ignored."""
    failed = {}
    for part in msg.walk():
        if part.get_content_type() == "message/delivery-status":
            for rcpt, action, reason in _parse_dsn_fields(part.get_payload()):
                if action == "failed":
                    failed[rcpt] = reason
    if not failed:
        # Gmail also names the failed address in this header (only set on real failures).
        for rcpt in _ADDR_RE.findall(msg.get("X-Failed-Recipients") or ""):
            failed[rcpt.lower()] = ""
    if not failed:
        return []

    # Human-readable reason from the notification text when the DSN had no diagnostic code.
    text = ""
    for part in msg.walk():
        if part.get_content_type() == "text/plain":
            try:
                text = part.get_payload(decode=True).decode(part.get_content_charset() or "utf-8", "replace")
            except Exception:
                text = ""
            break
    fallback = _clean(text.split("\n\n")[0] if text else "") or _clean(msg.get("Subject"))
    return [(rcpt, reason or fallback) for rcpt, reason in failed.items()]


def fetch_bounces(account_email, app_password, days=3):
    """Logs into the account's inbox and returns [(recipient, reason, bounced_at)] from the last `days` days."""
    since = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%d-%b-%Y")
    out = []
    imap = imaplib.IMAP4_SSL(IMAP_HOST, 993, timeout=30)
    try:
        imap.login(account_email, app_password)
        imap.select("INBOX", readonly=True)
        uids = set()
        for sender in ("mailer-daemon", "postmaster"):
            typ, data = imap.uid("SEARCH", None, f'(SINCE "{since}" FROM "{sender}")')
            if typ == "OK" and data and data[0]:
                uids.update(data[0].split())
        for uid in sorted(uids, key=int):
            typ, data = imap.uid("FETCH", uid, "(BODY.PEEK[])")
            if typ != "OK" or not data or not isinstance(data[0], tuple):
                continue
            msg = email.message_from_bytes(data[0][1])
            try:
                bounced_at = parsedate_to_datetime(msg.get("Date"))
                if bounced_at.tzinfo is None:
                    bounced_at = bounced_at.replace(tzinfo=timezone.utc)
            except Exception:
                bounced_at = datetime.now(timezone.utc)
            for rcpt, reason in parse_bounce(msg):
                out.append((rcpt, reason, bounced_at))
    finally:
        try:
            imap.logout()
        except Exception:
            pass
    return out
