# Phase 2 v2.0.0-beta.5

Review branch only. [Acceptance checklist](CHECKLIST.md). Never deploy this branch to the production host. Build with npm ci and npm run build, output dist. Pages Functions run from functions in the repository root. Static checkouts without a build step include the browser domain module and the server verification library. To update the latter after npm ci, install esbuild@0.28.2 locally with --no-save --package-lock=false and run node bundle-access.mjs. Commit the generated module with its license.

## Preview

Use /?demo for disconnected synthetic data. Sample edits stay in memory and reset on reload. The sample panel is illustrative. Opening / requests a verified Cloudflare Access session via /api. A missing API configuration must not silently substitute the sample for real data.

Access authenticates the user. The server validates the Access assertion and supplies the identity to the service. A private Google web app restricted to its owner cannot use that assertion as a Google session. Changing the deployment audience requires a separate decision. No live credentials are included here.

Preview uses ACCESS_ISSUER, ACCESS_AUD, TEST_GAS_URL and an encrypted TEST_BRIDGE_TOKEN only. Protect preview hosts with Access. Leave production secrets and PRODUCTION_ORIGIN unset in Preview. Keep TEST read only. Do not enable mail, triggers or writes. The optional local build:test command requires TEST_SPREADSHEET_ID and writes a server artifact outside dist. Building it does not deploy anything.

## Local checks

Run npm ci, npm test and npm run build with Node 22. Serve dist on loopback and visit /?demo for the disconnected fixture. The Sample label identifies the offline fixture. A reload resets the sample. Use a signed-in IT session for real settings only after separate approval. Keep secrets, service records and workbook exports outside Git.

- [ ] Check layout at 100% browser zoom, Windows scaling and split-screen. Try all three summary densities and the six shortcuts.
- [ ] Create one customer with three different filters. Edit the common note once. Confirm just two filters. Check the third cycle remains unchanged.
- [ ] Try Select due, Notified, undo, a historical date, snooze, approval, archive and restore. Verify both service permissions.
- [ ] Print an A4 landscape PDF. Check status defaults, page breaks, visible notes, numbering and footer.
- [ ] In an isolated integration test, reload during a pending save, reject a stale edit, retry a duplicate create and verify one audit receipt. Test two concurrent admins on the same filter and different fields.
- [ ] Verify Access, role restrictions, logout and mail-link expiration. A GET must never change a filter.
- [ ] Verify email test routing with an approved private test address only. Check holiday exceptions, daylight boundaries in MYT, two independent daily runs, empty reminders, weekly totals and provider fallback.
- [ ] Obtain three-admin feedback before RC1. Update the AI handoff only after final release.

## Numbering review

Verify live schema separately. Preview numbers only through previewNumbering after consent to install and run it. It reads both services and prints the mapping and review tokens in the script execution log. It never writes to the workbooks. RED groups by trimmed, case-insensitive name unless overridden. GREEN uses individual rows. Correct uncertain groups using GROUP_OVERRIDES before regenerating the preview. A number is unique within one service.

Each operation below needs separate explicit approval. A token must never be set on behalf of the user without permission. Each matching Script Property is consumed before its one batch. Never run old ID-based scripts after a numbering change. Freeze edits and preserve a version before an approved cutover. Use the previous sheet version and corresponding GAS deployment together for rollback, reconciling later edits separately.

| Function | Scope | Script Property |
| --- | --- | --- |
| applyRedNumbers | RED Sheet 1, A and appended columns (only Filter ID is hidden) | APPROVE_RED_NUMBERS |
| applyGreenNumbers | GREEN Sheet 1, A and appended columns (only Filter ID is hidden) | APPROVE_GREEN_NUMBERS |
| extendRedAudit | RED _Audit_Log K1:P1 | APPROVE_RED_AUDIT |
| extendGreenAudit | GREEN _Audit_Log K1:P1 | APPROVE_GREEN_AUDIT |

ID migration copies old numbers into Filter ID. Live Sheet 1 columns B through the existing final header stay intact. Blank customer rows retain their original numbers. The new metadata columns are Contacted, Contacted By, Snooze Until and Revision. A missing Approval Status is appended. Historical audit IDs keep their original filter meaning. No automatic config rewrite. During emergency manual additions supply both a customer No. and a unique Filter ID. Avoid sorting a subset of columns.

## Future production integration after approval

The build output directory is dist. Pages Functions needs the jose dependency, Access issuer, audience, private GAS URL and matching server-only bridge secret (PRODUCTION_ORIGIN, ACCESS_ISSUER, ACCESS_AUD, GAS_URL, BRIDGE_TOKEN). Require Access across the origin and staging hosts. GAS needs V8, the advanced Sheets service, matching bridge secret in Script Properties, the existing Graph settings and the Malaysia project timezone. Verify spreadsheet locale and timezone. Do not connect a preview build to production credentials.

Validate the third-party SGR calendar against the official schedule. Validate Graph acceptance and actual inbox delivery separately. Real latency, service quota headroom, date errors, hand-entered IDs, cross-tab editing, trigger ownership and permissions are unverified. Weekly totals and contact history start at v2 events. Direct spreadsheet edits have no app event. IT analytics uses the latest 5,000 events. The browser cannot promise delivery after a device wipe. Reopening the same account and service resumes locally stored pending changes.
