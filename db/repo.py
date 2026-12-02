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
