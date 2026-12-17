// Paste into a server-side GTM TAG template. Preview-only evidence of tag execution.
// Do not log event properties, user IDs, tokens or full requests.
const getEventData = require('getEventData');
const logToConsole = require('logToConsole');
if (getEventData('analytics_consent') === true) {
  logToConsole('First-party QA tag executed:', getEventData('event_name'));
  data.gtmOnSuccess();
} else {
  data.gtmOnFailure();
}
