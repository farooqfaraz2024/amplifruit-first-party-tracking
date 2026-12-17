"""Single-process durable outbox worker; run separately from Uvicorn."""
import argparse
import json
import time
from . import config
from .collector import db, utc_now
from .destinations import ADAPTERS, DeliveryError

MAX_ATTEMPTS = 5

def drain_once(limit=100):
    enabled = config.destinations()
    if not enabled:
        return 0
    placeholders = ",".join("?" for _ in enabled)
    with db() as c:
        jobs = c.execute(f"""SELECT d.*, e.payload, e.received_at FROM deliveries d JOIN events e ON e.id=d.event_id
            WHERE d.status='pending' AND d.next_attempt<=? AND d.destination IN ({placeholders})
            ORDER BY e.rowid, d.destination LIMIT ?""", (time.time(), *enabled, limit)).fetchall()
    # Intentionally single worker only. No network request inside SQLite transaction.
    for job in jobs:
        attempt = job["attempts"] + 1
        status, error, when, delivered_at = "delivered", None, 0, utc_now()
        try:
            ADAPTERS[job["destination"]](json.loads(job["payload"]), job["received_at"])
        except Exception as exc:
            retryable = exc.retryable if isinstance(exc, DeliveryError) else True
            error = str(exc) if isinstance(exc, DeliveryError) else type(exc).__name__
            status = "pending" if retryable and attempt < MAX_ATTEMPTS else "failed"
            when = time.time() + min(60, 2 ** attempt) if status == "pending" else 0
            delivered_at = None
        with db() as c:
            c.execute("UPDATE deliveries SET status=?,attempts=?,next_attempt=?,last_error=?,delivered_at=? WHERE event_id=? AND destination=?",
                      (status, attempt, when, error, delivered_at, job["event_id"], job["destination"]))
        print(f'{job["destination"]}: {job["event_id"]} {status}' + (f" ({error})" if error else ""), flush=True)
    return len(jobs)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--retry-failed", action="store_true", help="Reset terminal failures after correcting config")
    args = parser.parse_args()
    if args.retry_failed:
        with db() as c:
            c.execute("UPDATE deliveries SET status='pending',attempts=0,next_attempt=0,last_error=NULL WHERE status='failed'")
    print("Enabled destinations:", ", ".join(config.destinations()) or "none", flush=True)
    if args.once:
        drain_once()
        return
    try:
        while True:
            if not drain_once():
                time.sleep(1)
    except KeyboardInterrupt:
        pass

if __name__ == "__main__":
    main()
