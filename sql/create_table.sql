-- Replace YOUR_PROJECT and ensure tracking_demo dataset exists in your chosen location.
CREATE TABLE IF NOT EXISTS `YOUR_PROJECT.tracking_demo.events` (
  event_id STRING NOT NULL,
  event_type STRING NOT NULL,
  event_time TIMESTAMP NOT NULL,
  received_at TIMESTAMP NOT NULL,
  device_id STRING NOT NULL,
  user_id STRING,
  session_id INT64 NOT NULL,
  schema_version STRING NOT NULL,
  analytics_consent BOOL NOT NULL,
  event_properties STRING NOT NULL,
  user_properties STRING
)
PARTITION BY DATE(event_time)
CLUSTER BY event_type, device_id;
