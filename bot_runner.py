import os
import smtplib
import sys
import threading
import time
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bounces import fetch_bounces
from db import repo
from mailer import build_email, is_local_url, normalize_base_url

if len(sys.argv) < 2:
    print("[ERROR] Usage: python bot_runner.py <campaign_key>")
    sys.exit(1)
CAMPAIGN_KEY = sys.argv[1]


def build_signature(sender_name, title, company, phone):
    """Sender name, then title, then 'Company | Phone' - empty parts are left out."""
    lines = [p.strip() for p in (sender_name, title) if p and p.strip()]
    tail = " | ".join(p.strip() for p in (company, phone) if p and p.strip())
    if tail:
        lines.append(tail)
    return "\n".join(lines)


def tracking_settings(campaign):
    """(base_url, track_opens, track_clicks). base_url is None when tracking cannot work."""
    base = normalize_base_url(os.environ.get("TRACKING_BASE_URL"))
    opens = bool(campaign.get("track_opens"))
    clicks = False  # link-click tracking was removed: links in a template are always sent exactly as written
    if not opens:
        return None, False, False
    if not base:
        return None, opens, clicks
    if is_local_url(base) and os.environ.get("TRACKING_ALLOW_LOCAL") != "1":
        return None, opens, clicks
    return base, opens, clicks


def describe_tracking(campaign):
    base, opens, clicks = tracking_settings(campaign)
    if not (opens or clicks):
        return "Tracking: OFF (disabled in Settings) - emails go out as plain text."
    raw = normalize_base_url(os.environ.get("TRACKING_BASE_URL"))
    if not raw:
        return "[WARNING] Tracking: OFF - TRACKING_BASE_URL is not set, so emails go out as plain text and opens are NOT recorded."
    if not base:
        return (f"[WARNING] Tracking: OFF - {raw} is a local address that recipients cannot reach. "
                "Use a public https address (see Tracking page).")
    parts = [n for n, on in (("opens", opens), ("clicks", clicks)) if on]
    return f"Tracking: ON ({' + '.join(parts)}) via {base}"


def parse_hhmm(s):
    h, m = s.split(":")
    return int(h), int(m)


def load_campaign():
    campaign = repo.get_campaign(CAMPAIGN_KEY)
    if not campaign:
        print(f"[ERROR] Unknown campaign '{CAMPAIGN_KEY}'")
        sys.exit(1)
    return campaign


def campaign_tz(campaign):
    """The timezone the user's schedule times are written in (their own clock, not the server's)."""
    name = (campaign.get("timezone") or "").strip() or "UTC"
    try:
        return ZoneInfo(name), name
    except (ZoneInfoNotFoundError, ValueError):
        print(f"[WARNING] Unknown timezone '{name}', using UTC instead. Fix it in Settings.")
        return ZoneInfo("UTC"), "UTC"


def next_schedule_label(schedule, tz):
    if not schedule:
        return "none (add a time in Settings)"
    now = datetime.now(tz).strftime("%H:%M")
    upcoming = [t for t in sorted(schedule) if t > now]
    return upcoming[0] if upcoming else f"{sorted(schedule)[0]} (tomorrow)"


def send_batch(campaign):
    campaign_id = campaign["id"]
    accounts = repo.get_accounts(campaign_id)
    templates = repo.get_templates(campaign_id)
    emails_per_account = campaign["emails_per_account"]
    delay_seconds = campaign["delay_seconds"]
    sig_title = campaign["signature_title"]
    sig_company = campaign["label"]
    sig_phone = campaign["phone"]

    track_base, track_opens, track_clicks = tracking_settings(campaign)
    print(describe_tracking(campaign))

    if not accounts:
        print("[ERROR] No sender accounts configured. Skipping batch.")
        return 0
    if not templates:
        print("[ERROR] No templates configured. Skipping batch.")
        return 0

    sent_in_cycle = 0
    for acc in accounts:
        if not repo.has_pending_contacts(campaign_id):
            break
        try:
            print(f"\nConnecting via {acc['email']}...")
            server = smtplib.SMTP_SSL("smtp.gmail.com", 465)
            server.login(acc["email"], acc["app_password"])
            print(f"Connected: {acc['email']}")
        except Exception as e:
            print(f"[LOGIN ERROR] {acc['email']}: {e}")
            continue

        sent_by_acc = 0
        while sent_by_acc < emails_per_account:
            contact = repo.next_pending_contact(campaign_id)
            if not contact:
                break

            template = templates[(contact["position"] - 1) % len(templates)]
            signature = build_signature(acc["name"], sig_title, sig_company, sig_phone)
            msg, token, links = build_email(
                sender_name=acc["name"], sender_email=acc["email"], to=contact["email"],
                subject=template["subject"], body=template["body"], signature=signature,
                base_url=track_base, track_opens=track_opens, track_clicks=track_clicks,
            )
            log_info = dict(recipient=contact["email"], sender=acc["email"], subject=template["subject"])

            # One attempt only: if Gmail refuses the email, it counts as Failed straight away (no hidden retry).
            # A dropped connection is re-opened first, so that alone does not fail an email.
            error = None
            try:
                try:
                    server.noop()
                except Exception:
                    server = smtplib.SMTP_SSL("smtp.gmail.com", 465)
                    server.login(acc["email"], acc["app_password"])
                refused = server.send_message(msg)
                if refused:  # Gmail accepted the message but rejected this recipient
                    error = smtplib.SMTPRecipientsRefused(refused)
            except Exception as e:
                error = e

            if error is None:
                print(f"[SUCCESS] Sent via {acc['email']} to: {contact['email']}")
                repo.mark_contact(contact["id"], "sent")
                repo.log_send(campaign_id, acc["id"], contact["id"], template["id"], "success", None,
                              token=token, links=links, **log_info)
                sent_by_acc += 1
                sent_in_cycle += 1
                time.sleep(delay_seconds)
            else:
                reason = describe_send_error(error)
                print(f"[FAILED] {contact['email']}: {reason}")
                repo.mark_contact(contact["id"], "failed")
                repo.log_send(campaign_id, acc["id"], contact["id"], template["id"], "error", reason, **log_info)
                if not isinstance(error, smtplib.SMTPRecipientsRefused):
                    # The problem is this sender account (daily limit, blocked, connection), not the recipient.
                    # Stop using it for this batch so the rest of the list is not marked failed for nothing.
                    print(f"[WARNING] {acc['email']} cannot send right now. Moving to the next account.")
                    break

        try:
            server.quit()
        except Exception:
            pass
        print(f"Closed {acc['email']}. Sent {sent_by_acc} emails.")

    return sent_in_cycle


def describe_send_error(error):
    """Short, readable reason shown on the Tracking page when an email failed."""
    if isinstance(error, smtplib.SMTPRecipientsRefused):
        parts = []
        for rcpt, (code, text) in error.recipients.items():
            msg = text.decode("utf-8", "replace") if isinstance(text, bytes) else str(text)
            parts.append(f"{code} {msg}")
        return ("Recipient refused: " + "; ".join(parts))[:300]
    if isinstance(error, smtplib.SMTPResponseException):
        text = error.smtp_error.decode("utf-8", "replace") if isinstance(error.smtp_error, bytes) else str(error.smtp_error)
        return f"{error.smtp_code} {' '.join(text.split())}"[:300]
    return f"{type(error).__name__}: {' '.join(str(error).split())}"[:300]


BOUNCE_CHECK_EVERY = 300  # seconds


def check_bounces(campaign_id):
    """Reads mailer-daemon notifications in each sender's inbox and marks those emails as Failed."""
    for acc in repo.accounts_with_recent_sends(campaign_id):
        try:
            bounces = fetch_bounces(acc["email"], acc["app_password"])
        except Exception as e:
            print(f"[WARNING] Could not check bounces for {acc['email']}: {' '.join(str(e).split())[:160]}", flush=True)
            continue
        for rcpt, reason, bounced_at in bounces:
            if repo.mark_bounced(campaign_id, acc["email"], rcpt, reason, bounced_at):
                print(f"[FAILED] {rcpt} bounced (sent via {acc['email']}): {reason[:160]}", flush=True)


def safe_check_bounces(campaign_id):
    try:
        check_bounces(campaign_id)
    except Exception as e:
        print(f"[WARNING] Bounce check skipped: {type(e).__name__}: {' '.join(str(e).split())[:160]}", flush=True)


def startup_login_test(accounts):
    """Tries every sender account once and reports. A bad account is only a warning: the bot keeps running."""
    ok = 0
    print(f"--- RUNNING LOGIN TEST FOR ALL {len(accounts)} ACCOUNTS ---")
    for acc in accounts:
        try:
            print(f"Testing {acc['email']}...")
            srv = smtplib.SMTP_SSL("smtp.gmail.com", 465)
            srv.login(acc["email"], acc["app_password"])
            srv.quit()
            print(f"[SUCCESS] {acc['email']} OK")
            ok += 1
        except Exception as e:
            print(f"[LOGIN ERROR] {acc['email']}: {e}")
            print("   -> Check the app password on the Accounts page. This account is skipped until it works.")
    if ok == len(accounts):
        print(f"--- ALL {len(accounts)} LOGINS SUCCESSFUL ---")
    else:
        print(f"--- {ok} of {len(accounts)} LOGINS WORK (the bot keeps running) ---")


def startup():
    """Prints the status, tests the logins and opens a run record. Returns what the main loop needs."""
    campaign = load_campaign()
    campaign_id = campaign["id"]
    accounts = repo.get_accounts(campaign_id)

    if accounts:
        startup_login_test(accounts)
    else:
        print("[WARNING] No sender accounts yet. Add one on the Accounts page. The bot keeps running and will use it at the next batch.")
    if not repo.get_templates(campaign_id):
        print("[WARNING] No templates yet. Add one on the Templates page.")

    total, sent = repo.count_contacts(campaign_id)
    print(f"Loaded {total} contacts from database. Already sent: {sent}.")
    if not repo.has_pending_contacts(campaign_id):
        print("[INFO] No pending contacts right now. Add emails on the Contacts page: the bot keeps running and sends them at the next scheduled time.")
    print(describe_tracking(campaign))
    tz, tz_name = campaign_tz(campaign)
    if not campaign.get("timezone"):
        print("[WARNING] No timezone saved yet: times are read as UTC. Open the dashboard once so it can set yours.")
    print(f"Timezone: {tz_name} | time now there: {datetime.now(tz).strftime('%H:%M')}")
    print(f"Scheduler active. Schedule: {campaign['schedule']} | Next batch: {next_schedule_label(campaign['schedule'], tz)}")
    print("The bot will stop automatically after all scheduled times are done.")

    run_id = repo.start_run(campaign_id)
    return campaign, campaign_id, tz, tz_name, run_id


class DayPlan:
    """Which of today's scheduled times this run still has to fire.

    Only the times still ahead when the user pressed Start Bot (or ahead when they were added while
    running) belong to this run. Once a time belongs to the run it always fires, even late: a batch
    that runs past the next time never makes the bot skip it or stop early. When the last one has
    fired the run is over, and tomorrow's times wait for the user to press Start Bot again.
    """

    def __init__(self, started_at, tz):
        self.started_at = started_at.replace(second=0, microsecond=0)  # a time in the start minute still counts
        self.day = started_at.astimezone(tz).date()  # the day the user started the bot on
        self.done = set()   # "HH:MM" already fired, or already past when it was added: never fires again
        self.fired = []     # the times this run actually fired, in order
        self.known = set()  # times seen so far, so a time added later can be told apart
        self.first = True

    def at(self, hhmm, tz):
        h, m = parse_hhmm(hhmm)
        return datetime(self.day.year, self.day.month, self.day.day, h, m, tzinfo=tz)

    def update(self, schedule, tz, now):
        """Takes in the current schedule. Returns the times that were already past and are skipped."""
        skipped = []
        # At start the cut is the minute Start Bot was pressed; later it is the minute a time was added.
        cutoff = self.started_at if self.first else now.replace(second=0, microsecond=0)
        self.first = False
        for t in sorted(set(schedule) - self.known):
            if t not in self.done and self.at(t, tz) < cutoff:
                self.done.add(t)
                skipped.append(t)
        self.known = set(schedule)
        return skipped

    def fire(self, hhmm):
        self.done.add(hhmm)
        self.fired.append(hhmm)

    def pending(self, schedule):
        return sorted(t for t in set(schedule) if t not in self.done)

    def next_due(self, schedule, tz, now):
        """The earliest pending time that has arrived (it may be late), or None."""
        for t in self.pending(schedule):
            if self.at(t, tz) <= now:
                return t
        return None

    def seconds_until_next(self, schedule, tz, now):
        upcoming = self.pending(schedule)
        return (self.at(upcoming[0], tz) - now).total_seconds() if upcoming else None


def main():
    """Fires each scheduled time still ahead today, in order, then stops automatically.
    The user starts the bot each day; it does not carry on into tomorrow's times by itself."""
    started_at = datetime.now(ZoneInfo("UTC"))
    while True:
        try:
            campaign, campaign_id, tz, tz_name, run_id = startup()
            break
        except Exception as e:
            print(f"[ERROR] Could not start yet ({type(e).__name__}: {str(e).splitlines()[0][:160] if str(e) else ''}). Retrying in 30 seconds.", flush=True)
            time.sleep(30)

    run_status = "stopped"
    plan = DayPlan(started_at, tz)
    skipped = plan.update(list(campaign["schedule"]), tz, datetime.now(tz))
    if skipped:
        print(f"Already past when the bot started (skipped today): {', '.join(skipped)}")
    if plan.pending(campaign["schedule"]):
        print(f"This run will send at: {', '.join(plan.pending(campaign['schedule']))}, then stop.")
    last_schedule = list(campaign["schedule"])
    last_tz_name = tz_name
    last_bounce_check = float("-inf")  # first check right after start
    bounce_thread = None

    try:
        while True:
            try:
                campaign = load_campaign()
                schedule = list(campaign["schedule"])
                tz, tz_name = campaign_tz(campaign)
                now = datetime.now(tz)
                if tz_name != last_tz_name:
                    print(f"Timezone is now {tz_name} (time there: {now.strftime('%H:%M')})")
                    last_tz_name = tz_name
                if schedule != last_schedule:
                    skipped = plan.update(schedule, tz, now)
                    left = plan.pending(schedule)
                    print(f"Schedule updated: {schedule} | Still to send in this run: {', '.join(left) if left else 'none'}")
                    if skipped:
                        print(f"Added after its time had passed (not sent today): {', '.join(skipped)}")
                    last_schedule = schedule

                if not schedule:
                    time.sleep(20)
                    continue

                # Bounce check runs in the background so a slow inbox never makes the bot miss a scheduled time.
                if time.monotonic() - last_bounce_check >= BOUNCE_CHECK_EVERY and not (bounce_thread and bounce_thread.is_alive()):
                    last_bounce_check = time.monotonic()
                    bounce_thread = threading.Thread(target=safe_check_bounces, args=(campaign_id,), daemon=True)
                    bounce_thread.start()

                if not plan.pending(schedule):
                    if plan.fired:
                        print(f"\nAll scheduled times for today are done ({', '.join(plan.fired)}). Bot stopping automatically. Press Start Bot to run again.")
                    else:
                        print(f"\nAll {len(schedule)} scheduled times have already passed for today. Bot stopping automatically.")
                    run_status = "completed"
                    return

                due = plan.next_due(schedule, tz, now)
                if due is None:
                    # Wake up right on the next time instead of up to 20 seconds after it.
                    wait = plan.seconds_until_next(schedule, tz, now)
                    time.sleep(max(1, min(20, wait if wait is not None else 20)))
                    continue

                plan.fire(due)
                stamp = now.strftime("%H:%M:%S")
                late = (now - plan.at(due, tz)).total_seconds() >= 60
                label = f"Scheduled time {due}" + (" (starting late: the bot was still busy at that minute)" if late else "")
                if not repo.has_pending_contacts(campaign_id):
                    print(f"\n[{stamp}] {label} reached, but there are no pending emails. Add emails (or Reset some) and the bot sends them at the next scheduled time.")
                else:
                    print(f"\n[{stamp}] {label} reached! Starting batch...")
                    sent_in_cycle = send_batch(campaign)

                    total, sent = repo.count_contacts(campaign_id)
                    print(f"\nBatch done. Sent in cycle: {sent_in_cycle}")
                    print(f"Overall progress: {sent}/{total} emails sent.")
                left = plan.pending(schedule)
                if left:
                    print(f"Waiting for next scheduled time: {left[0]}\n")
            except Exception as e:
                print(f"[ERROR] {type(e).__name__}: {str(e).splitlines()[0][:200] if str(e) else ''} -- the bot keeps running and will retry in 30 seconds.", flush=True)
                time.sleep(30)
    except KeyboardInterrupt:
        run_status = "stopped"
    finally:
        try:
            repo.end_run(run_id, run_status)
        except Exception:
            pass

    print("\nBot stopped.")


if __name__ == "__main__":
    main()
