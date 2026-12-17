# Verification report

## Executed locally

- **24 Python unittest tests passed**, including validation, consent, event-ID deduplication/conflicts, order deduplication, identity restrictions, payload limits, transformation to Amplitude HTTP V2, mocked Amplitude and sGTM requests, and durable outbox delivery/retry/terminal failure.
- **7 Node.js tests passed** covering first-party transport, opt-in, identity/session persistence, search redaction, sign-in/logout identity transitions and simulator transport.
- The cross-language simulator integration test executes the original simulator logic with a stubbed browser DOM and the actual first-party tracker. **410 generated synthetic events were accepted by the real FastAPI TestClient** across three deterministic 5-user runs. This is a local integration test, not a graphical browser end-to-end test.
- All 13 inline page scripts and both shared JS scripts passed Node syntax checks.
- The vendor SDK file and hardcoded Amplitude project key were excluded from the migrated repository.

## Pending verification

- Full graphical browser smoke test: included as tests/browser_smoke.py; Chromium executable was unavailable in the build environment. Run on your Mac after installing Playwright/Chromium, or follow manual smoke steps.
- Live Amplitude ingestion: needs user-provided project key in local .env.
- BigQuery adapter: external service not configured and cloud dependency not installed in build environment; table DDL/SQL supplied.
- Server-side GTM: requires provisioned server and custom client/QA tag configuration; adapter tested using mocked HTTP response only.
- GitHub Actions workflow provided, not yet run on GitHub; Docker configuration provided but image not built here.

## Manual smoke checklist

1. Open storefront, leave consent disabled, navigate pages and confirm no POST /api/events.
2. Enable consent, browse product, wishlist and add to cart.
3. Create fictional account, check identity is a random demo user ID; follow shipping/payment/review with dummy details and simulate a payment failure.
4. Complete order, confirm one Order Completed event and per-line revenue events; reload confirmation (must not create another order).
5. Open Account, refund fictional order, sign out; verify identity rotation.
6. Query /api/stats; inspect SQLite events and deliveries. Search for text resembling an email; outgoing event should contain query=other.
7. Disable analytics; confirm no new events. Start simulator with five users after re-enabling; verify acceptance and no schema errors.
8. Enable one destination at a time; start worker, generate a new event, verify local status and destination separately.
