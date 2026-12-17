-- Replace YOUR_PROJECT. Run in BigQuery console after cloud ingestion.
-- Zero rows expected from the first 3 checks.
-- 1. Duplicate IDs (streaming insertId is only best-effort).
SELECT event_id, COUNT(*) AS count
FROM `YOUR_PROJECT.tracking_demo.events`
GROUP BY event_id HAVING count > 1;

-- 2. Missing/invalid contract or consent.
SELECT event_id,event_type
FROM `YOUR_PROJECT.tracking_demo.events`
WHERE analytics_consent IS NOT TRUE
   OR session_id IS NULL OR schema_version != '1.0'
   OR SAFE.PARSE_JSON(event_properties) IS NULL;

-- 3. Duplicate order-completion events based on business key.
SELECT JSON_VALUE(event_properties,'$.order_id') AS order_id, COUNT(*) AS count
FROM `YOUR_PROJECT.tracking_demo.events`
WHERE event_type = 'Order Completed'
GROUP BY order_id HAVING count > 1 OR order_id IS NULL;

-- 4. Volume/freshness visibility for recent ingest (including historical simulator).
SELECT event_type, COUNT(*) AS records,
       MAX(received_at) AS latest_ingested,
       APPROX_QUANTILES(TIMESTAMP_DIFF(received_at,event_time,SECOND),100)[OFFSET(95)] AS p95_latency_seconds
FROM `YOUR_PROJECT.tracking_demo.events`
WHERE received_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(),INTERVAL 24 HOUR)
GROUP BY event_type ORDER BY records DESC;

-- 5. Checkout funnel by checkout_id. Not a sequential user funnel;
-- gives event-stage counts for checkout IDs observed in each stage.
SELECT COUNT(DISTINCT IF(event_type='Checkout Started',JSON_VALUE(event_properties,'$.checkout_id'),NULL)) AS started,
       COUNT(DISTINCT IF(event_type='Shipping Info Entered',JSON_VALUE(event_properties,'$.checkout_id'),NULL)) AS shipping,
       COUNT(DISTINCT IF(event_type='Payment Info Entered',JSON_VALUE(event_properties,'$.checkout_id'),NULL)) AS payment,
       COUNT(DISTINCT IF(event_type='Order Completed',JSON_VALUE(event_properties,'$.checkout_id'),NULL)) AS completed
FROM `YOUR_PROJECT.tracking_demo.events`;

-- 6. Collected order-level revenue; avoid summing it a second time with per-line revenue_amount.
WITH dedup AS (
  SELECT * FROM `YOUR_PROJECT.tracking_demo.events`
  QUALIFY ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY received_at)=1
)
SELECT DATE(event_time) AS event_date,
       COUNT(DISTINCT JSON_VALUE(event_properties,'$.order_id')) AS orders,
       SUM(SAFE_CAST(JSON_VALUE(event_properties,'$.revenue') AS NUMERIC)) AS order_revenue_aed
FROM dedup WHERE event_type='Order Completed'
GROUP BY event_date ORDER BY event_date;
