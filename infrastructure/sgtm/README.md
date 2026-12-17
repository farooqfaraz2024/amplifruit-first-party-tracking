# Server-side GTM lab (configuration required)

The Python adapter is implemented, but a deployed GTM server container and successful tag execution must be verified in your account.

1. In Google Tag Manager create a **Server** container. Provision a tagging server on Cloud Run (follow the billing and capacity guidance; turn down resources after testing).
2. In server container Templates > Client Templates > New, create a required text field named `collectorToken`, then paste the code from `first-party-client.js` into Code. Review permissions for reading path, method, header and body; claiming requests; running the container; and writing/returning responses. Save the template.
3. Create a Client from the template, set a privately generated test token (never commit it), and give it an appropriate priority.
4. Create a Tag template from `qa-tag.js`, allow reading event_name/analytics_consent and preview logging. Create a tag; trigger on custom events (all consented events using a condition on Event Data analytics_consent). Preview before publishing.
5. Set `SGTM_ENABLED=true`, `SGTM_URL=https://YOUR-SERVER/collect`, and `SGTM_TOKEN=YOUR-TOKEN` in your **local** .env. Restart collector and worker. For preview mode, copy the relevant preview header from GTM's preview configuration and use a manual test request privately if required. Confirm the Client claims the request and the QA Tag fires in preview.
6. Publish only a lab configuration when ready; generate one new consented browser event, then check `/api/stats` and preview/logs. HTTP success means the client completed the container; it does not guarantee a specific downstream tag succeeded. Verify that independently.

This route is an analytics demonstration, not an ads/conversion tag. The backend only sends opted-in events; there is no separate marketing consent, so keep marketing tags disabled. Add authentication, rate limiting, destination-specific consent and stronger validation before production deployment.

Official references:
- https://developers.google.com/tag-platform/tag-manager/server-side/intro
- https://developers.google.com/tag-platform/tag-manager/server-side/api
- https://developers.google.com/tag-platform/tag-manager/server-side/custom-client
