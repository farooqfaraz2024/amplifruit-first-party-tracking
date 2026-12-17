"""First-party validation and durable local event/outbox storage."""
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import sqlite3
import time
from jsonschema import Draft202012Validator
from . import config

SCHEMA = json.loads((config.ROOT / "schemas" / "event.json").read_text())
VALIDATOR = Draft202012Validator(SCHEMA)

class Conflict(Exception):
    pass

def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False)

def validate(event):
    # Fail closed; do not echo arbitrary payload values in diagnostics.
    errors = list(VALIDATOR.iter_errors(event))
    if errors:
        e = errors[0]
        if e.validator == "allOf" and e.context:
            e = e.context[0]
        return {"path": ".".join(str(x) for x in e.absolute_path) or "$", "rule": e.validator}
    if event["session_id"] > event["timestamp"]:
        return {"path": "session_id", "rule": "session_after_event"}
    if event["timestamp"] > int(time.time()*1000) + 300000:
        return {"path": "timestamp", "rule": "future_timestamp"}
    return None

@contextmanager
def db():
    c = sqlite3.connect(config.db_path(), timeout=10)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    c.execute("PRAGMA journal_mode=WAL")
    c.executescript("""
        CREATE TABLE IF NOT EXISTS events (
          id TEXT PRIMARY KEY, payload TEXT NOT NULL, digest TEXT NOT NULL,
          business_key TEXT UNIQUE, received_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS deliveries (
          event_id TEXT NOT NULL REFERENCES events(id), destination TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
          next_attempt REAL NOT NULL DEFAULT 0, last_error TEXT, delivered_at TEXT,
          PRIMARY KEY(event_id, destination)
        );
        CREATE INDEX IF NOT EXISTS delivery_pending ON deliveries(status, next_attempt);
    """)
    try:
        yield c
        c.commit()
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()

def utc_now():
    return datetime.now(timezone.utc).isoformat()

def business_key(event):
    if event["event_type"] in {"Order Completed", "Order Refunded"}:
        return event["event_type"] + ":" + event["properties"]["order_id"]
    return None

def collect(event):
    if not event["analytics_consent"]:
        return {"status": "discarded", "reason": "analytics_consent_denied"}
    body = canonical(event)
    digest = hashlib.sha256(body.encode()).hexdigest()
    key = business_key(event)
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        existing = c.execute("SELECT digest FROM events WHERE id=?", (event["event_id"],)).fetchone()
        if existing:
            if existing["digest"] != digest:
                raise Conflict("event_id reused with different payload")
            return {"status": "duplicate", "event_id": event["event_id"], "reason": "event_id"}
        if key:
            existing = c.execute("SELECT id FROM events WHERE business_key=?", (key,)).fetchone()
            if existing:
                return {"status": "duplicate", "event_id": existing["id"], "reason": "business_key"}
        c.execute("INSERT INTO events VALUES (?,?,?,?,?)", (event["event_id"], body, digest, key, utc_now()))
        targets = config.destinations()
        c.executemany("INSERT INTO deliveries(event_id,destination) VALUES (?,?)", [(event["event_id"], d) for d in targets])
        return {"status": "accepted", "event_id": event["event_id"], "destinations": {d: "pending" for d in targets}}

def stats():
    with db() as c:
        counts = [dict(r) for r in c.execute("SELECT json_extract(payload,'$.event_type') AS event_type, count(*) AS count FROM events GROUP BY 1 ORDER BY 1")]
        delivery = [dict(r) for r in c.execute("SELECT destination,status,count(*) AS count FROM deliveries GROUP BY 1,2 ORDER BY 1,2")]
        return {"event_count": sum(x["count"] for x in counts), "events": counts, "deliveries": delivery, "enabled_destinations": config.destinations()}
