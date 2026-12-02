"""Copy all Power Automation data from the local Postgres into a Supabase schema.

Usage (from c:\\Power Automation):
    python -m db.migrate_to_supabase

It asks for the Supabase connection string (hidden input, nothing is stored).
Existing Supabase tables outside the `power_automation` schema are never touched.
Safe to re-run: it refuses to copy if the target tables already contain rows.
"""
import getpass
import os
import sys

import psycopg
from psycopg.types.json import Jsonb

from db.connection import BASE_DIR  # noqa: F401  (loads .env)

SCHEMA = "power_automation"
# Parent tables first so foreign keys are satisfied.
TABLES = ["campaigns", "accounts", "templates", "contacts", "runs", "send_logs", "replies", "users"]


def main() -> None:
    source_url = os.environ["DATABASE_URL"]
    if "supabase" in source_url:
        sys.exit("DATABASE_URL in .env already points to Supabase. Point it at the LOCAL db first for the copy.")

    target_url = os.environ.get("TARGET_DATABASE_URL") or getpass.getpass("Supabase connection string (Session pooler): ").strip()
    if not target_url.startswith("postgres"):
        sys.exit("That does not look like a postgres:// connection string.")

    schema_sql = open(os.path.join(os.path.dirname(__file__), "schema.sql"), encoding="utf-8").read()

    with psycopg.connect(source_url) as src, psycopg.connect(target_url, autocommit=True) as dst:
        dst.execute(f'CREATE SCHEMA IF NOT EXISTS "{SCHEMA}"')
        dst.execute(f'SET search_path TO "{SCHEMA}"')
        dst.execute(schema_sql)
        print(f"Schema '{SCHEMA}' ready with tables: {', '.join(TABLES)}")

        existing = 0
        for t in TABLES:
            existing += dst.execute(f'SELECT count(*) FROM "{SCHEMA}"."{t}"').fetchone()[0]
        if existing:
            sys.exit(f"Target already has {existing} rows - not copying again (nothing was changed).")

        with dst.transaction():
            for t in TABLES:
                cur = src.execute(f'SELECT * FROM "{t}" ORDER BY 1')
                cols = [d.name for d in cur.description]
                # jsonb columns come back as Python list/dict; wrap so they are written as JSON
                rows = [tuple(Jsonb(v) if isinstance(v, (list, dict)) else v for v in r) for r in cur.fetchall()]
                if rows:
                    col_list = ", ".join(f'"{c}"' for c in cols)
                    ph = ", ".join(["%s"] * len(cols))
                    with dst.cursor() as c2:
                        c2.executemany(f'INSERT INTO "{SCHEMA}"."{t}" ({col_list}) VALUES ({ph})', rows)
                    # keep SERIAL counters ahead of the copied ids
                    if "id" in cols:
                        dst.execute(
                            f"SELECT setval(pg_get_serial_sequence('\"{SCHEMA}\".\"{t}\"', 'id'), "
                            f'(SELECT max(id) FROM "{SCHEMA}"."{t}"))'
                        )
                print(f"  {t}: {len(rows)} rows copied")

    print("\nDone. Now set in .env AND dashboard/.env.local:")
    print("  DATABASE_URL=<your Supabase Session pooler string>")
    print(f"  DB_SCHEMA={SCHEMA}")


if __name__ == "__main__":
    main()
