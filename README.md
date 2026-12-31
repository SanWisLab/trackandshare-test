# TrackAndShare — initial PWA testing starter

Brand: **TrackAndShare** · **Track. Share. Settle.** · **Created by San**

## What this starter contains
- Installable PWA shell for Android and iOS (manifest, service worker, app icons).
- Responsive first-test UI for private family expenses, shared events, per-event reminder preferences, and print-to-PDF reports.
- Browser-local sample data so the interface can be tested before connecting a real backend.
- Google Apps Script workbook provisioner and event reminder scheduler template.

## Important status
This is an **initial UI/testing starter, not a production-ready multi-user financial service**. The browser demo saves data only in the current browser's localStorage. It does not yet authenticate users, synchronize Google Sheets, generate real invitation links, send emails from the UI, or enforce server-side access control. Do not enter real financial or personal data yet.

The Apps Script file creates the proposed Sheets tabs and an hourly reminder trigger. The reminder sender expects correctly populated EventParticipants, EventExpenses, EventSplits, EventPayments and ReminderSettings rows. The PWA-to-backend API and trusted Google sign-in are the next implementation milestone before real family use.

## First UI test (no Google setup)
1. Unzip the package.
2. Deploy the folder to an HTTPS static host (Cloudflare Pages, Firebase Hosting, or GitHub Pages).
3. Open the HTTPS link on Android Chrome or iPhone Safari.
4. Add the app to the home screen.
5. Add personal expenses, create an event, configure its reminder options, and add event expenses.
6. Open Reports and choose **Export / Print PDF**; select Save as PDF in the browser print dialog.

For a quick desktop-only preview, run a local static server from this folder, e.g. `python -m http.server 8000`, then open `http://localhost:8000`. Service workers require HTTPS or localhost.

## Google Sheets preparation (backend template)
1. Create a dedicated Google Spreadsheet for TrackAndShare.
2. Open **Extensions → Apps Script**.
3. Replace the editor contents with `apps-script/Code.gs`.
4. Save, select `setupTrackAndShare`, and Run.
5. Approve the requested Google Sheets and email permissions.
6. Check that the workbook tabs have been created.
7. In Apps Script Project Settings, set the project time zone to the event's operating time zone (e.g. Europe/Vienna) if that is your default.

The hourly trigger checks each event's own reminder settings. Daily and weekly schedules are evaluated using the event time zone; the reminder log prevents repeated sends within a cycle. Gmail/MailApp quotas and sender identity apply. Test with addresses you control before inviting anyone.

## Before production launch
The next build must add and test:
- Google Sign-In / verified account identity and family ownership.
- Server-side API connecting PWA actions to the spreadsheet.
- Invitation code generation, expiry, acceptance and access checks.
- Separate personal/event data authorization on every read/write.
- Robust multi-family, multi-currency allocation, refunds, partial payments and settlement rounding.
- Receipt upload to private Drive storage and OCR review flow.
- Reminder preferences UI connected to ReminderSettings; debtor-only email and admin statement.
- Audit log, backups, rate limits, concurrency protection and recovery handling.

Never put Google service-account credentials, OAuth client secrets or spreadsheet edit credentials in frontend JavaScript. Share the spreadsheet only with the backend identity once the final server integration is selected.

## v1.1 currency preference update
- EUR is the initial personal default currency.
- Each user can change their preferred personal default currency in Settings.
- Each newly created shared event can select its own reporting currency.
- The Currency Converter can fetch a current provider-published rate while online, cache the last successful rate in this browser, and use a manually entered rate when needed.
- Cached rates are labelled with their retrieval/reference date; manual rates are labelled as user supplied and are not independently verified.
- The converter is currently a testing utility. It does **not yet** convert expense records, freeze conversion snapshots into expense rows, or feed converted values into settlement calculations. Do not mix currencies in test events and rely on the current settlement figures.

## Safer deployment and test sequence

### A. Keep the first UI test isolated
1. Unzip the package and keep the folder `trackandshare_v1` intact.
2. Publish only this folder to a private/unlisted test site or a test GitHub Pages repository. GitHub Pages sites are publicly reachable; do not put real personal, receipt, or financial data in this browser-only demo.
3. Open the HTTPS address on a desktop first. Then test Android Chrome and iPhone Safari installation.
4. Use invented family names, test email addresses you control, and sample amounts only.
5. Test personal expense entry, event creation, reminder preference controls, report printing, default currency preference, event reporting currency, online rate refresh, offline cached rate, and manual rate entry.
6. To test offline currency behaviour: refresh a rate while online; then enable airplane mode and refresh again. The app should show the cached timestamp and an outdated/cached warning. If no rate has ever been cached for that pair, it must ask for a manual rate rather than invent one.
7. Clear site data only after exporting/recording any test observations; this demo stores data in that browser's localStorage.

### B. Keep the database separate from your personal Google account
1. Create a dedicated Google account for the TrackAndShare service (or a dedicated managed Workspace account). Do not use your personal Google Drive as the application data owner.
2. Sign in to that dedicated account and create a new, private spreadsheet named `TrackAndShare-Test-Database`.
3. Keep spreadsheet sharing restricted. Do not enable “Anyone with the link”. Do not share it with participating families.
4. Use a separate test Apps Script project and test spreadsheet. The provided `apps-script/Code.gs` provisions the proposed tabs and reminder trigger only; it is a template, not the completed authenticated API.
5. Do not deploy an unauthenticated Apps Script web app or expose a spreadsheet ID, edit URL, OAuth secret, API key, or service credential in `app.js` or any browser file.
6. Do not connect real users until a backend has been implemented with verified sign-in, server-side family/event authorization on every read and write, input validation, concurrency protection, audit logging, backups, and tested invitation expiry/acceptance.

### C. Production gate — must pass before real data
- [ ] Verified account sign-in and account recovery.
- [ ] Personal records can only be read/written by their owning family.
- [ ] Event records can only be read/written by accepted participants with the correct role.
- [ ] Invitation codes are random, hashed at rest, expiring, single-use or safely revocable, and bound to the intended event.
- [ ] Event splits support any number of families and per-expense overrides; percentages validate to 100%.
- [ ] Currency conversion snapshots are stored per expense (original amount/currency, reporting amount/currency, exact rate, source, timestamp, and manual/cached/online status).
- [ ] Settlements use integer minor units or decimal-safe arithmetic; rounding remainder is assigned deterministically; partial payments/refunds are tested.
- [ ] No settlement combines currencies without a recorded conversion into the event reporting currency.
- [ ] Debtor reminder emails contain only that debtor's balance; administrator email contains the full event summary; duplicate reminders are prevented.
- [ ] Private receipt storage, deletion/retention policy, export, backup and restore are tested.
- [ ] Security review and privacy notice are completed.

**Do not describe this starter as production-ready.** The current PWA is a local-browser UI test. Google Sheets sync, authentication, secure invitations, live reminder delivery and transaction-grade multi-currency settlement are not connected yet.


## Family administrator and membership UI prototype (feature branch)
- The Family & members screen models a single family administrator, normal members, administrator succession, a local demo invitation token, and a test-profile switcher.
- Only the current administrator sees family administration controls and the Create event button. The event creation handler also checks the current demo role.
- Administrator transfer records a local history entry and immediately changes the role shown in this browser.
- The test-profile switcher is deliberately a simulation. The family list, invitation token, role changes and events remain in this browser's localStorage; they are not shared across browsers or devices.
- The generated invitation URL is a demo token only. It does not allow a second person to securely join. Do not send it to real family members.
- Production completion still requires verified sign-in plus a server-side API/database. The backend must enforce the same authorization on every event-create, invitation-create/send, membership-change and admin-transfer request. Frontend visibility is not a security boundary.

### Family administrator UI test
1. Open Family & members. The initial test profile should be San (Administrator).
2. Add Person 2 and Person 3 using test-only email addresses.
3. As San, create a demo invitation token and confirm it is labelled demo-only.
4. Switch the test profile to Person 2. Confirm administrator tools and Create event are hidden.
5. Try opening the event dialog through the UI; the non-admin guard must block it.
6. Switch back to San and transfer administrator rights to Person 2.
7. Confirm San is now a member and Person 2 is the only administrator.
8. Switch to Person 2; confirm Create event and invitation controls are available.
9. Transfer responsibility to Person 3 and repeat the checks. The history should show both transfers.
10. Refresh the page and confirm the demo role and history persist in the same browser.


## Member-based personal expenses and reports (feature branch)
- The family administrator can set the family display name. Personal expense payers are selected from the current registered family-member list; free-text payer entry is removed.
- New personal expense rows store the payer's member ID. Reports display the current family/member identity as `FamilyName/MemberName`, for example `Family1/San`.
- Older sample expenses that only had a free-text payer are preserved and labelled as legacy/unassigned rather than silently attributing them to a member.
- Personal reports include category and member pie charts, member totals, and a month-filtered detailed expense table. Currency selection keeps different currencies separate; no mixed-currency totals are invented.
- The existing shared-event reporting panel and expense-history table remain in place. Personal expenses remain separate from shared events.

### Member-based payer/report test
1. Open Family & members as the current administrator and set the family name to `Family1`.
2. Add a test member named `Sankasank` and another test member if needed.
3. Open My expenses → Add expense. Confirm Paid by is a dropdown containing only `Family1/San`, `Family1/Sankasank`, and the other registered family members.
4. Add sample expenses under different members and categories. Confirm free text cannot be entered as the payer.
5. Check Expense history: Paid by must show the family/member label.
6. Open Reports. Check category pie, member pie, member totals, and detailed expense rows.
7. Change the reporting currency and month filters. Confirm the detailed report follows the filters and currencies are not added together.
8. Rename the family and confirm new reports use the updated family/member label; historical payer IDs remain attached to the same member.


## Family identity, payer dropdown, mobile dialogs and reporting corrections
- Family member records are normalized from older browser storage shapes, including string members and objects with `displayName`, `fullName`, `memberName`, `username`, `userId`, or `memberId` fields. Missing IDs are generated and administrator/current-profile IDs are reconciled by ID, name or email.
- Family name is saved to both canonical `family.name` and compatibility `family.familyName`; payer labels use `FamilyName/MemberName`.
- Personal expense payer is a required dropdown populated only from normalized registered family members. The save handler validates the selected member ID.
- Shared-event expense payer is a dropdown limited to that event's participating families. Shared expense categories are stored for reporting.
- Reports support a date range, personal category/member charts, per-member paid totals and detailed personal expense rows, plus shared-event category/family charts, per-event paid/share/net settlement rows and detailed shared expense rows.
- Dialogs use viewport-based maximum dimensions, vertical scrolling, larger mobile controls and responsive single-column fields.

### Regression test
1. On a browser with existing data, open Family & Members. Confirm the family name field shows the saved name and member rows show the same family/member identity convention.
2. Save family name `Family1`; confirm member labels update to `Family1/MemberName`.
3. Add personal expense. Confirm payer dropdown is populated, has a placeholder, and lists only current family members. Save a test expense and check the history.
4. Try to submit without selecting a payer; it must be blocked.
5. Open the expense dialog on a narrow/mobile viewport and short viewport. Confirm the dialog stays inside the screen and scrolls vertically.
6. Create a shared event with two participating families. Add expenses using the payer dropdown and choose categories.
7. Open Reports. Apply from/to dates. Confirm personal charts and details respond to the date range.
8. Confirm shared category/family charts, settlement paid/share/net rows and detailed shared expenses respond to the same date range.
9. Select a single currency for charts when multiple currencies exist. The app must not combine unlike currencies.
