import os
import re
import threading
import time

import psycopg
from psycopg.rows import dict_row

try:
    from dotenv import load_dotenv

    BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    # override=True: .env wins over stale values inherited from the terminal
    load_dotenv(os.path.join(BASE_DIR, ".env"), override=True)
except ImportError:
    pass

DATABASE_URL = os.environ["DATABASE_URL"]
# "public" = local Postgres (default); "power_automation" = shared Supabase project.
DB_SCHEMA = re.sub(r"[^a-zA-Z0-9_]", "", os.environ.get("DB_SCHEMA", "public")) or "public"

# Waits (seconds) between attempts when the database / pooler has no free connection right now
# (e.g. Supabase "max clients reached"). Total patience is about a minute.
_RETRY_WAITS = (1, 2, 4, 8, 15, 30)


class _SharedConnection(psycopg.Connection):
    """One long-lived autocommit connection per process.

    * `with get_conn() as conn:` no longer closes it (the repo code uses that pattern for every query,
      which used to open and close a brand-new connection each time and wasted pooler slots).
    * If the connection dropped, a single statement is retried once on a fresh connection.
    """

    def __exit__(self, *exc):  # keep the connection open for the next query
        return None

    def execute(self, *args, **kwargs):
        try:
            return super().execute(*args, **kwargs)
        except (psycopg.OperationalError, psycopg.InterfaceError):
            _drop()
            return get_conn().execute(*args, **kwargs)


_conn = None
_lock = threading.RLock()  # the bot's bounce check runs in a second thread


def _drop():
    global _conn
    with _lock:
        old, _conn = _conn, None
    try:
        if old is not None:
            old.close()
    except Exception:
        pass


def _connect():
    last = None
    for wait in _RETRY_WAITS + (None,):
        try:
            return _SharedConnection.connect(
                DATABASE_URL,
                row_factory=dict_row,
                autocommit=True,
                prepare_threshold=None,  # also safe behind a transaction-mode pooler
                options=f"-c search_path={DB_SCHEMA},public",
            )
        except psycopg.OperationalError as e:
            last = e
            if wait is None:
                break
            print(f"[DB] connection not available ({str(e).splitlines()[0][:110]}), retrying in {wait}s...", flush=True)
            time.sleep(wait)
    raise last


def get_conn():
    """The process-wide connection (opened on first use, reopened if it was lost)."""
    global _conn
    with _lock:
        if _conn is None or _conn.closed or _conn.broken:
            _drop()
            _conn = _connect()
        return _conn
