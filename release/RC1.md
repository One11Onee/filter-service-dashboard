# v2.0.0-rc.1 · production cutover
Staged for the original dashboard URL. Do not promote before preflight.

1. Pause staff writes including email actions. Reconcile any Sheet 1 edits since split. Keep original spreadsheets, historic audit and V1 code backups.
2. Use the existing RED-bound Apps Script project. Preserve its current Head files privately before editing. Keep exactly one copy of the RC1 definitions. The single-file bundle in this folder includes all required modules. Do not load it alongside legacy .gs code or the modular source. Preserve the original script properties. Enable advanced Sheets and set the project timezone to Asia/Kuala_Lumpur. Keep one existing sendDailyFilterEmails trigger. Head changes affect the trigger before deployment.
3. Set a dedicated private BRIDGE_TOKEN in Script Properties and matching Cloudflare secret. Run verifyRC1 then bindRC1. Neither sends email. The latter records only the RED binding. Stop on mismatch.
4. Edit the active web app deployment, choose New version and retain the same URL. Confirm the access configuration for the server bridge. The previous deployment version is 18. No additional trigger.
5. Production Pages uses main, node build.mjs, dist and functions/api.js. Confirm PRODUCTION_ORIGIN, ACCESS_ISSUER, ACCESS_AUD, GAS_URL, BRIDGE_TOKEN. Keep preview credentials separate. Do not expose any token in client code or Git. Verify login and service roles, audit, print and queue behavior before releasing staff. No live mail tests.
6. To roll back before any RC writes, restore the previous front end, Version 18 and the saved Head code for the timer. After any RC write, pause all clients first and reconcile new changes before reopening V1. Do not overwrite active records with backups.
