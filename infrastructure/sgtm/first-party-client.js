// Paste into a server-side GTM CLIENT template (sandboxed JavaScript).
// Create a required text field collectorToken in the template and set it privately.
// This is a template source snippet, NOT an exported/importable .tpl file.
const getRequestPath = require('getRequestPath');
const getRequestMethod = require('getRequestMethod');
const getRequestHeader = require('getRequestHeader');
const getRequestBody = require('getRequestBody');
const JSON = require('JSON');
const claimRequest = require('claimRequest');
const runContainer = require('runContainer');
const setResponseStatus = require('setResponseStatus');
const setResponseBody = require('setResponseBody');
const setResponseHeader = require('setResponseHeader');
const returnResponse = require('returnResponse');
if (getRequestPath() === '/collect' && getRequestMethod() === 'POST') {
  claimRequest();
  setResponseHeader('content-type','application/json');
  if (!data.collectorToken || getRequestHeader('x-collector-token') !== data.collectorToken) {
    setResponseStatus(401);setResponseBody('{"status":"unauthorized"}');returnResponse();
  } else {
    const event = JSON.parse(getRequestBody());
    if (!event || event.analytics_consent !== true || !event.event_name || !event.event_id) {
      setResponseStatus(400);setResponseBody('{"status":"invalid"}');returnResponse();
    } else {
      runContainer(event, () => {
        setResponseStatus(200);setResponseBody('{"status":"container_completed"}');returnResponse();
      });
    }
  }
}
