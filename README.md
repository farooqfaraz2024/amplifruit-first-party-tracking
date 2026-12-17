# AmpliFruit | First-party tracking engineering lab

A portfolio migration of the original AmpliFruit SDK-based e-commerce learning site to a company-controlled event pipeline. All shopping pages, checkout, wishlist, local account flows and traffic simulator are retained; the browser's Amplitude SDK is removed.

## Quick start on macOS

Use a **new folder**, not the earlier Paw & Bowl project. Stop Uvicorn in that folder with Ctrl+C so port 8000 is free.

```bash
cd ~/Downloads/amplifruit-first-party
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
python -m uvicorn main:app --reload
```

Open http://127.0.0.1:8000 (do not open the HTML directly from Finder). Enable the analytics checkbox and browse, add to cart, and complete a fictional checkout. Use dummy account/shipping details, never real customer data. Open http://127.0.0.1:8000/api/stats to inspect accepted event counts and delivery states. Open http://127.0.0.1:8000/docs for Swagger / API documentation.

**Local storage first:** SQLite is created automatically as `events.db`. Destination flags default to disabled, so the first local test does not contact any external project. No SDK or API key is sent to the browser.

## Enable Amplitude HTTP V2 API

Reuse your existing **US project** (or create a separate project if you want clean data). Your original implementation's API key must be copied into .env privately; it is intentionally not included. Edit .env:

```ini
AMPLITUDE_ENABLED=true
AMPLITUDE_SERVER_ZONE=US
AMPLITUDE_API_KEY=YOUR_PROJECT_INGESTION_KEY
```

Stop/restart the Uvicorn server after editing .env. Start a second Terminal tab in the same folder, activate .venv, and run:

```bash
python -m backend.worker
```

Perform a **new event** after restarting the collector. Existing local-only events are not automatically queued for newly enabled destinations. Verify that the local debugger says stored, the worker reports delivered, /api/stats shows amplitude/delivered, and Amplitude User Lookup displays the event. In Amplitude filter `collection_method = first_party_http` and `application_name = amplifruit` to distinguish this version from the SDK project. The server maps event_id to insert_id, timestamp to time, preserves user/device/session identity, and maps revenue events into supported HTTP V2 revenue fields. Local acceptance is not equivalent to destination ingestion.

In case of terminal failure, correct the configuration and use `python -m backend.worker --retry-failed`. Never run two workers simultaneously. A test project or filtered events are recommended before running the simulator (start with 5 users). No credentials or real data should be committed.

## BigQuery (optional cloud integration)

1. Create a dataset such as tracking_demo in your project and run sql/create_table.sql after replacing YOUR_PROJECT. Confirm location and costs.
2. Install `python -m pip install -r requirements-cloud.txt`. Configure Application Default Credentials with `gcloud auth application-default login` and authorized BigQuery table write access. Do not place service-account credentials in the repository.
3. Edit .env: `BIGQUERY_ENABLED=true` and `BIGQUERY_TABLE=YOUR_PROJECT.tracking_demo.events`. Restart both collector and worker. Generate one new event; confirm delivery and run sql/data_quality.sql.

The adapter uses insert_rows_json with stable row IDs for best-effort deduplication; SQL checks detect duplicates and validate event quality.

## Server-side GTM (optional cloud integration)

See [server-side GTM lab](infrastructure/sgtm/README.md) for a custom client and QA tag template source, Cloud Run setup and preview validation. The server adapter is available; no container has been provisioned or published here. Enable only the analytics QA route until destination-specific marketing consent/security are implemented.

## Tests

```bash
python -m unittest discover -s tests -v
node --test tests/tracker.test.cjs
```

The backend tests use temporary databases and mocked HTTP responses (no Amplitude/Google credentials). JavaScript tests verify consent and identity behavior with mocked browser APIs. The optional browser smoke test requires Chromium installed: `pip install playwright && python -m playwright install chromium && python tests/browser_smoke.py`. See docs/verification.md for actual verification status.

## GitHub

Commit this **new SDK-free version** to a dedicated repository; keep the original Amplitude SDK project in your separate local folder or a private, sanitized branch. Before publishing:

```bash
git init
git add .
git status
git diff --cached --stat
git commit -m "Build SDK-free first-party e-commerce tracking"
git branch -M main
# Create an empty GitHub repo first; replace YOUR_USERNAME
git remote add origin https://github.com/YOUR_USERNAME/amplifruit-first-party.git
git push -u origin main
```

Check that .env, credentials, SQLite data and .venv are ignored before pushing. GitHub Actions runs automated tests. GitHub Pages cannot host Python FastAPI; deploy the backend separately only after appropriate access controls are implemented.

## Repository guide

- frontend: original storefront, custom tracker, consent control and event log
- backend: config, collector, destination adapters, outbox worker
- schemas and docs: JSON Schema, tracking plan and architecture
- sql: BigQuery table and quality checks
- infrastructure/sgtm: server-side GTM custom client and QA tag snippets
- tests: backend, tracker and optional browser test
- .github/workflows: CI pipeline
- Dockerfile and compose.yaml: optional local containerized collector and worker

## Scope and safety

This project is a local **synthetic learning lab**, not a production commerce system. It does not authenticate requests, verify consent receipts, prevent fraudulent purchases or offer automated historical data deletion. The event log reflects first-party acceptance, not final vendor delivery. Do not expose this demo publicly without authentication, rate limits, data-retention/deletion controls and a security/privacy review. Cloud deployment on ephemeral Cloud Run would require replacing SQLite with durable infrastructure; the optional GTM tagging server can run on Cloud Run separately.

## References

- [Amplitude HTTP V2 API](https://amplitude.com/docs/apis/analytics/http-v2)
- [Amplitude Identify API](https://amplitude.com/docs/apis/analytics/identify)
- [Server-side GTM APIs](https://developers.google.com/tag-platform/tag-manager/server-side/api)
- [BigQuery streaming delivery troubleshooting](https://docs.cloud.google.com/bigquery/docs/troubleshoot-storage-api)
