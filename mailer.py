"""Builds the outgoing email, optionally with open / click tracking.

Plain mode  : a normal text-only email (best for inbox placement).
Tracked mode: text + HTML versions. The HTML carries
              - a 1x1 pixel      {base}/api/t/o/<token>.gif      -> "opened"
              - rewritten links  {base}/api/t/c/<token>/<index>  -> "clicked", then redirects to the real URL
The token is random per email, so a tracking URL only identifies that single send.
"""
import html
import re
import secrets
from email.message import EmailMessage
from urllib.parse import urlparse

_URL_RE = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
_TRAILING = ".,;:!?)]}"
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "0.0.0.0"}


def normalize_base_url(raw):
    """Returns 'https://host[:port][/path]' without a trailing slash, or None if unusable."""
    raw = (raw or "").strip().strip("\"'").rstrip("/")
    if not raw:
        return None
    parsed = urlparse(raw)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    return raw


def is_local_url(url):
    host = (urlparse(url).hostname or "").lower()
    return host in _LOCAL_HOSTS or host.endswith(".local") or host.startswith("192.168.") or host.startswith("10.")


def _split_trailing(url):
    """'https://a.com/x).' -> ('https://a.com/x', ').')  so punctuation is not part of the link."""
    tail = ""
    while url and url[-1] in _TRAILING:
        tail = url[-1] + tail
        url = url[:-1]
    return url, tail


def _to_html(body, signature, base, token, track_clicks, links):
    """Escapes the text, turns URLs into links (tracked or plain) and keeps line breaks."""
    out = []
    last = 0
    for m in _URL_RE.finditer(body):
        url, tail = _split_trailing(m.group(0))
        if not url:
            continue
        out.append(html.escape(body[last:m.start()]))
        if track_clicks and token:
            links.append(url)
            href = f"{base}/api/t/c/{token}/{len(links) - 1}"
        else:
            href = url
        out.append(f'<a href="{html.escape(href, quote=True)}">{html.escape(url)}</a>{html.escape(tail)}')
        last = m.end()
    out.append(html.escape(body[last:]))
    content = "".join(out).replace("\r\n", "\n").replace("\n", "<br>\n")
    sig = html.escape(signature).replace("\n", "<br>\n") if signature else ""
    return content, sig


def build_email(*, sender_name, sender_email, to, subject, body, signature="",
                base_url=None, track_opens=False, track_clicks=False):
    """Returns (message, token, links).

    token is None and links is [] when the email is sent without any tracking.
    """
    base = normalize_base_url(base_url)
    tracking = bool(base) and (track_opens or track_clicks)

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{sender_name} <{sender_email}>"
    msg["To"] = to

    text = body + (f"\n\n{signature}" if signature else "")
    if not tracking:
        msg.set_content(text)
        return msg, None, []

    token = secrets.token_urlsafe(16)
    links = []
    content, sig = _to_html(body, signature, base, token, track_clicks, links)
    pixel = ""
    if track_opens:
        pixel = (f'<img src="{html.escape(base, quote=True)}/api/t/o/{token}.gif" width="1" height="1" alt="" '
                 'style="display:block;border:0;width:1px;height:1px;overflow:hidden">')
    html_doc = (
        '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">'
        f"{content}"
        + (f"<br><br>\n{sig}" if sig else "")
        + f"</div>{pixel}"
    )

    msg.set_content(text)                      # plain-text version: original links, no tracking
    msg.add_alternative(html_doc, subtype="html")
    return msg, token, links
