from psycopg.types.json import Jsonb

from .connection import get_conn


def get_campaign(key):
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM campaigns WHERE key = %s", (key,)
        ).fetchone()
        return row


def list_campaigns():
    with get_conn() as conn:
        return conn.execute("SELECT * FROM campaigns ORDER BY id").fetchall()


def get_accounts(campaign_id):
    with get_conn() as conn:
        return conn.execute(
            "SELECT * FROM accounts WHERE campaign_id = %s AND active = true "
            "ORDER BY sort_order, id",
            (campaign_id,),
        ).fetchall()


def get_templates(campaign_id):
    with get_conn() as conn:
        return conn.execute(
            "SELECT * FROM templates WHERE campaign_id = %s ORDER BY sort_order, id",
            (campaign_id,),
        ).fetchall()


def count_contacts(campaign_id):
    with get_conn() as conn:
        row = conn.execute(
            "SELECT "
            "  count(*) AS total, "
            "  count(*) FILTER (WHERE status = 'sent') AS sent "
            "FROM contacts WHERE campaign_id = %s",
            (campaign_id,),
        ).fetchone()
        return row["total"], row["sent"]


def next_pending_contact(campaign_id):
    with get_conn() as conn:
        return conn.execute(
            "SELECT * FROM ("
            "  SELECT c.*, row_number() OVER (ORDER BY sort_order, id) AS position "
            "  FROM contacts c WHERE campaign_id = %s"
            ") t WHERE status = 'pending' ORDER BY position LIMIT 1",
            (campaign_id,),
        ).fetchone()


def has_pending_contacts(campaign_id):
    with get_conn() as conn:
        row = conn.execute(
            "SELECT EXISTS (SELECT 1 FROM contacts WHERE campaign_id = %s AND status = 'pending') AS p",
            (campaign_id,),
        ).fetchone()
        return row["p"]


def mark_contact(contact_id, status):
    with get_conn() as conn:
        conn.execute(
            "UPDATE contacts SET status = %s, sent_at = now() WHERE id = %s",
            (status, contact_id),
        )


def log_send(campaign_id, account_id, contact_id, template_id, status, message,
             token=None, recipient=None, sender=None, subject=None, links=None):
    """Records one send attempt. token/links are set only for emails that carry tracking."""
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO send_logs (campaign_id, account_id, contact_id, template_id, status, message, "
            "token, recipient, sender, subject, links) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (campaign_id, account_id, contact_id, template_id, status, message,
             token, recipient, sender, subject, Jsonb(links or [])),
        )


def accounts_with_recent_sends(campaign_id, days=3):
    """Active sender accounts that delivered at least one email in the last `days` days (their inbox may hold bounces)."""
    with get_conn() as conn:
        return conn.execute(
            "SELECT a.* FROM accounts a "
            "WHERE a.campaign_id = %s AND a.active = true AND EXISTS ("
            "  SELECT 1 FROM send_logs s WHERE s.account_id = a.id AND s.status = 'success' "
            "  AND s.created_at > now() - make_interval(days => %s)) "
            "ORDER BY a.sort_order, a.id",
            (campaign_id, days),
        ).fetchall()


def mark_bounced(campaign_id, sender, recipient, reason, bounced_at):
    """Turns the email this bounce belongs to from 'sent' into 'failed'.

    Matches the latest successful send from `sender` to `recipient` made before the bounce arrived
    (5 min slack for clock differences) and at most 3 days earlier. Already-failed sends are not
    touched, so reading the same bounce again changes nothing. Returns True when a send was updated.
    """
    with get_conn() as conn:
        row = conn.execute(
            "UPDATE send_logs SET status = 'error', message = %s "
            "WHERE id = ("
            "  SELECT id FROM send_logs "
            "  WHERE campaign_id = %s AND status = 'success' AND lower(sender) = lower(%s) "
            "    AND lower(recipient) = lower(%s) "
            "    AND created_at <= %s + interval '5 minutes' AND created_at >= %s - interval '3 days' "
            "  ORDER BY created_at DESC LIMIT 1) "
            "RETURNING contact_id",
            (f"Bounced: {reason}" if reason else "Bounced: address could not receive the email",
             campaign_id, sender, recipient, bounced_at, bounced_at),
        ).fetchone()
        if not row:
            return False
        if row["contact_id"]:
            conn.execute(
                "UPDATE contacts SET status = 'failed' WHERE id = %s AND status = 'sent'",
                (row["contact_id"],),
            )
        return True


def start_run(campaign_id):
    with get_conn() as conn:
        row = conn.execute(
            "INSERT INTO runs (campaign_id) VALUES (%s) RETURNING id",
            (campaign_id,),
        ).fetchone()
        return row["id"]


def end_run(run_id, status):
    with get_conn() as conn:
        conn.execute(
            "UPDATE runs SET ended_at = now(), status = %s WHERE id = %s",
            (status, run_id),
        )
