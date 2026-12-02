import os
import re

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


def get_conn():
    return psycopg.connect(
        DATABASE_URL,
        row_factory=dict_row,
        autocommit=True,
        options=f"-c search_path={DB_SCHEMA},public",
    )
