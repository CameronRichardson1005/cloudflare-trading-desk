# Manipulation opening signals

Scheduled Workers module with a separate Worker name and the existing trading-desk D1 database. The scheduler prepares prior-session ATR, warms Google authentication at 09:44 ET, and attempts publication from 09:45 ET. Acknowledgement time measures elapsed time from the candle close. Minute callbacks retry the same session through 09:55 ET. A committed D1 payload freezes the rows across retries. Conflicting historical sheets are never overwritten. Each completed date receives one small dated worksheet in the configured spreadsheet. Refresh the published NYSE calendar before 2029 and for extraordinary closures.

The only Webull route is the v3 stock bars endpoint. Required Worker secrets are WEBULL_APP_KEY, WEBULL_APP_SECRET, GOOGLE_SERVICE_ACCOUNT_JSON, GOOGLE_SPREADSHEET_ID, DASHBOARD_INGEST_KEY and the dashboard's CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET. WEBULL_ACCESS_TOKEN is optional when required by the entitlement. Token lifecycle and batch size require verification against the actual account. Never store credentials in git.

Before production, verify the account plan and existing quotas. Apply schema.sql to the intended D1 database. Validate first with a test spreadsheet shared with the service account, cloud Webull authentication, the original historical inputs, and actual scheduled timing and CPU measurements. Keep dashboard validation isolated during this check. Promote only after Sheets readback, replay, and cloud timing pass. The included Wrangler configuration activates cron upon deployment.

Run node --test publication.test.mjs and run parity.py with the original project's Python environment and its project root as the argument.
