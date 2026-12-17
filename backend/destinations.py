"""Server-side adapters. Credentials are read only from the environment."""
import os
from datetime import datetime, timezone
import json
import httpx
from . import config

class DeliveryError(Exception):
    def __init__(self, message, retryable=True):
        super().__init__(message)
        self.retryable = retryable

def enriched(event):
    return {**event["properties"], "application_name": "amplifruit",
            "collection_method": "first_party_http", "event_source": "web",
            "environment": "development", "schema_version": event["schema_version"]}

def amplitude_event(event):
    props = enriched(event)
    result = {"event_type": event["event_type"], "device_id": event["device_id"],
              "time": event["timestamp"], "session_id": event["session_id"],
              "insert_id": event["event_id"], "platform": "Web", "event_properties": props}
    if event.get("user_id"):
        result["user_id"] = event["user_id"]
    if event.get("user_properties"):
        result["user_properties"] = event["user_properties"]
    # Per-line revenue only; Order Completed is an order-level funnel event.
    if event["event_type"] == "revenue_amount":
        result.update({"productId": props["$productId"], "price": props["$price"],
                       "quantity": props["$quantity"], "revenueType": props["$revenueType"],
                       "currency": props["$currency"]})
    return result

def post(url, payload, headers=None):
    try:
        response = httpx.post(url, json=payload, headers=headers, timeout=12)
    except httpx.HTTPError:
        raise DeliveryError("network/timeout") from None
    if not 200 <= response.status_code < 300:
        raise DeliveryError(f"HTTP {response.status_code}", response.status_code in {408, 429} or response.status_code >= 500)
    return response

def amplitude(event, _received_at):
    key = os.getenv("AMPLITUDE_API_KEY")
    if not key:
        raise DeliveryError("AMPLITUDE_API_KEY missing", False)
    r = post(config.amplitude_url(), {"api_key": key, "events": [amplitude_event(event)]})
    try:
        body = r.json()
    except ValueError:
        raise DeliveryError("invalid Amplitude response") from None
    if body.get("code") != 200 or body.get("events_ingested") != 1:
        raise DeliveryError("Amplitude did not acknowledge one event")

def bigquery(event, received_at):
    table = os.getenv("BIGQUERY_TABLE")
    if not table:
        raise DeliveryError("BIGQUERY_TABLE missing", False)
    try:
        from google.cloud import bigquery as bq
    except ImportError:
        raise DeliveryError("install requirements-cloud.txt", False) from None
    row = {"event_id": event["event_id"], "event_type": event["event_type"],
           "event_time": datetime.fromtimestamp(event["timestamp"]/1000, timezone.utc).isoformat(),
           "received_at": received_at, "device_id": event["device_id"], "user_id": event.get("user_id"),
           "session_id": event["session_id"], "schema_version": event["schema_version"],
           "analytics_consent": event["analytics_consent"], "event_properties": json.dumps(enriched(event)),
           "user_properties": json.dumps(event.get("user_properties", {}))}
    try:
        errors = bq.Client().insert_rows_json(table, [row], row_ids=[event["event_id"]])
    except Exception as exc:
        # Exception messages can contain identifiers or request data; report only class.
        raise DeliveryError("BigQuery " + type(exc).__name__) from None
    if errors:
        raise DeliveryError("BigQuery row rejected (inspect table/schema)", False)

def sgtm(event, _received_at):
    url = os.getenv("SGTM_URL", "")
    token = os.getenv("SGTM_TOKEN", "")
    if not url.startswith("https://") or not token:
        raise DeliveryError("SGTM_URL (HTTPS) and SGTM_TOKEN required", False)
    # This destination is for consented analytics QA only, not advertising.
    post(url, {"event_name": event["event_type"], "event_id": event["event_id"],
               "device_id": event["device_id"], "session_id": event["session_id"],
               "timestamp": event["timestamp"], "analytics_consent": True,
               "event_properties": enriched(event)}, {"X-Collector-Token": token})

ADAPTERS = {"amplitude": amplitude, "bigquery": bigquery, "sgtm": sgtm}
