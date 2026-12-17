# Architecture and design decisions

```mermaid
flowchart TD
    A[Existing AmpliFruit website] --> B[Custom JavaScript tracker]
    B -->|consented POST /api/events| C[FastAPI collector]
    C --> D[JSON Schema event contract]
    D --> E[Consent and timestamp checks]
    E --> F[SQLite event audit and outbox]
    F --> G[Independent Python delivery worker]
    G -->|HTTP V2 API| H[Amplitude]
    G -->|JSON streaming inserts| I[BigQuery]
    G -->|HTTPS /collect| J[Server-side GTM client]
    J --> K[Consent-aware QA tag]
    I --> L[SQL data quality checks]
    F --> M[Local collector statistics]
```

## Data model and identity
The tracker creates a random UUID device ID only after explicit analytics opt-in, and a millisecond-based session identifier renewed after 30 minutes of inactivity. The account-specific ID is also randomly generated and associated with a fictional local sign-in account. The same device ID persists at sign-in so anonymous and authenticated events can be associated; signing out or disabling consent rotates identity, with no new tracking ID until needed. The simulator uses independent synthetic identities and historical timestamps. No raw email, phone, name, address, payment details, arbitrary URL or referrer is sent. Search text and coupon values are categorized; fields outside each event's allowlist fail validation. All identifiers remain pseudonymous and this is not a production authentication system.

## Delivery semantics
The collector validates event name, exact allowed properties and types, timestamp ordering and consent. A transaction inserts both the event and destination jobs. Duplicate event IDs are ignored if their body is identical; conflicting bodies return 409. Order Completed and Order Refunded also use a business key to avoid double-counting the same order event. This is not a trusted payment backend; all orders are simulated. The worker sends queued rows to enabled destinations, records status and retries transient failures with backoff up to five attempts; terminal failures can be manually retried. Stable insert IDs support downstream deduplication; BigQuery best-effort dedup is not exactly-once, so SQL checks remain essential. One worker only: multiple workers would require durable leasing/claiming, and production delivery would use a distributed queue and durable cloud storage.

## Governance
`schemas/event.json` is the versioned JSON Schema, and `docs/tracking-plan.md` is the human-readable tracking plan. The API never returns raw submitted values in validation errors. Only events accepted locally are queued. Local consent is a simplified signal, not a GDPR/TDDDG compliance guarantee: demonstrate revocation blocking new collection, but historical data deletion, legal bases, retention, vendor agreements, real CMP, separate marketing consent and security assessment remain production work. Do not use actual customer details.

## Verification boundaries
The collector, schema, outbox and HTTP payload mapping are locally tested. Amplitude live delivery requires your project key; BigQuery needs a dataset/table and Application Default Credentials; server-side GTM requires a provisioned server container and manually configured client/tag templates. Do not describe any of these as live integrations until destination-specific verification is complete.
