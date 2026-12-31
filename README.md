# WishMate backend

Local scheduling uses fictional data and fake delivery only. Email returns accepted and WhatsApp requests manual action. Neither result proves delivery. No external timer runs automatically.

## Quick test

Run `npm.cmd test` on Node 22.13.1. These tests use the built-in test runner and an in-memory store, so no installation is needed.

## PostgreSQL smoke test

Use a fresh local demo database, Docker Compose, Node 22.13.1 and npm access. Run in PowerShell once to create the local configuration. Keep .env private.

```powershell
npm.cmd ci
$secret = node -p "require('node:crypto').randomBytes(32).toString('hex')"
(Get-Content .env.example).Replace('TICK_SECRET=',"TICK_SECRET=$secret").Replace('# SIM_TIME','SIM_TIME') | Set-Content -Encoding ascii .env
docker compose up -d
docker compose exec db pg_isready -U wishmate
npm.cmd run db
npm.cmd run check
npm.cmd test
npm.cmd run integration
npm.cmd run seed
npm.cmd start
```

Wait for PostgreSQL readiness before running db. In a second terminal run `node --env-file=.env smoke.mjs 4`. Restart the API and run `node --env-file=.env smoke.mjs 0` to verify persistence. Stop the API with Ctrl+C and use `docker compose down` to retain the volume.

The simulated date is fictional, including Eid. Remove SIM_TIME for wall time. POST /internal/tick uses real milliseconds and a unique nonce signed as shown in smoke.mjs. The scheduler checks the latest birthday and a confirmed shared date per assignment. Local dates use YYYY-MM-DD and minutes count from midnight. Interrupted sends remain unknown for manual reconciliation. This prototype scans assignments and assumes static fixtures during a tick.

## Feasibility checklist

- [x] Verify the database smoke test, duplicate prevention under load and API restart recovery.
- [ ] Verify free hosting quotas, five-minute ticks, cold starts, idle recovery and alerts without paid resources.
- [ ] Evaluate phone pairing and session restoration with a separate test account only after reviewing account risks. Keep manual sending available.
- [ ] Before live use add owner authorization, transactional pause/date checks, provider reconciliation, persistent attempt history and backup restore tests.

Later phases cover React Native with Expo, Google sign-in, private accounts, system/light/dark themes and Roman Urdu, Urdu and English templates. AI remains optional.


## Verified locally on 2026-12-30

Node 22.13.1, Prisma 6.19.0 and Docker Compose PostgreSQL 16. Migration 20261230000000_phase0 applied. TypeScript passed and all 8 unit tests passed.

Run `npm.cmd run integration` after database setup. It migrates a temporary schema on the local Compose database, starts the real HTTP server on an ephemeral loopback port and removes that schema afterward.

- Twenty concurrent signed requests produced two wishes and four distinct deliveries with one attempt each. Repeating the tick produced zero attempts. Missing and stale credentials returned 401. A repeated nonce returned 409 even after API restart.
- The test injected an error after mock acceptance before recording completion. A fresh API process left the uncertain delivery alone and completed the other channel once.
- Database-backed scheduler tests simulated a WhatsApp timeout and temporary email failures. Email retried at 5 and 15 minutes and stopped at three attempts. The timeout remained unknown.
- The seeded API on port 3000 passed smoke checks with four initial attempts and zero on repeat. Use zero for subsequent runs with the same fixtures and simulated time.

These checks use mock providers. Hosting and live WhatsApp pairing remain untested.



## Phase 1 accounts

Set GOOGLE_CLIENT_ID in .env to the Google OAuth web client ID expected as the ID token audience and restart the API. No Google client secret is needed here. With no ID configured the login route returns 503. See [Google backend verification](https://developers.google.com/identity/sign-in/web/backend-auth). Use HTTPS outside local testing.

- POST /v1/auth/google accepts JSON `{"idToken":"..."}`. The Google library validates the token and the account is keyed by Google subject. The response contains account, accessToken and expires. Sessions last 15 minutes and PostgreSQL stores only token digests. Sign in again after expiry.
- Send `Authorization: Bearer <accessToken>` on GET /v1/me, PATCH /v1/me and POST /v1/auth/logout. Logout revokes only the current session.
- PATCH accepts theme (system, light, dark), language (roman-ur, ur, en) and zone (IANA time zone). Defaults are system, roman-ur and Asia/Karachi. These are account preferences. Existing schedules retain their own zones.
- Demo owners remain separate from Google identities. The six birthday and Eid starter messages are seeded for future message selection. The scheduler still uses its mock text.

Verified on 2026-12-30 with both migrations, TypeScript, eight unit tests, PostgreSQL integration and the running API smoke test. Account HTTP tests inject a test-only identity verifier and cover two accounts, repeat login, invalid input, session expiry, logout and isolation. The running server returned 503 without a client ID. Live Google sign-in remains unverified.

## Phase 2 people and events

Use the bearer token from login on all routes below. The first login provisions default relationships and occasions per account. The scheduler still uses mock providers and the demo clock in .env. Remove SIM_TIME and restart for current dates.

1. GET /v1/relationships and GET /v1/events to collect IDs. POST /v1/relationships accepts a name and optional address style. PATCH /v1/relationships/:id edits it. DELETE removes an unused custom relationship.
2. POST /v1/people with a contact like the example below. Replace relationshipId with a real ID. Email or international phone is required. Each contact detail is unique within the account. Birthday needs both day and month or neither. Year is optional.
3. POST /v1/bulk-assign with an eventId and exactly one selector. Use people (array of IDs), relationshipId, or all set to true. Set preview to true to see existing assignments and missing details. Saving updates matching assignments and rejects the whole batch if required data is missing. Optional channels are email and whatsapp. Set minute from 0 to 1439 in local time. Set active to false to disable. Anniversaries require personalDate in YYYY-MM-DD format.
4. GET /v1/people/:id returns assignments with nextDueAt in UTC and ageAtEvent. This is the next calendar time, independent of delivery history. PATCH the person with paused, favourite, nickname, language, tone, address, zone or birthday fields. For leap birthdays set leapMarch to true to use March 1 in ordinary years. Without a full DOB, ageGroup may be 0-4, 5-9, 10-19, 20-34, 35-49, 50+ or unknown.
5. GET /v1/people supports search, relationshipId, paused and favourite filters. POST /v1/people/import accepts contacts selected by the caller in batches of up to 50 within the 16 KB body limit. It previews duplicates by default. Send preview false to save a clean batch. Phone contact picker UI is deferred to mobile development.
6. DELETE /v1/assignments/:id or DELETE /v1/people/:id also deletes associated mock wish and delivery history. Use pause to retain history.

```json
{"name":"Sam","relationshipId":"replace-with-id","gender":"unknown","email":"sam@example.com","birthMonth":2,"birthDay":29}
```

PATCH /v1/events/:id with date, community and confirmed for Eid or Ramadan. Changing a shared date resets confirmation unless explicitly confirmed again. Corrections retain the occurrence ID. Set newOccurrence true with a different date for the next celebration. POST /v1/events accepts name, kind, date and minute for additional communities or custom events. Custom dates default to one-off. Set annual true when creating a recurring custom event. Default times are copied at assignment. Use bulk assignment to adjust existing times.

Run npm.cmd run check, npm.cmd test and npm.cmd run integration. The latter uses fictional owners and a separate temporary schema.

## Phase 3 messages and delivery

All routes below are under /v1 and require the owner's bearer token. Login provisions 36 editable templates across the six default events in en, roman-ur and ur. Custom events need their own templates. The legacy demo assignments have no associated person and retain their original test text.

- GET /templates accepts an optional eventId. POST /templates requires eventId, language and body. Add relationshipId for a relationship or personId for a personal override. One personal override is allowed per event and language. PATCH /templates/:id updates fields, increments revision and supports active false. Existing selections keep the original body.
- Optional gender, ageGroup, tone and address filters default to all. General templates without a relationship or person must specify both gender and age group or neither. Auto address uses the relationship default. Romantic tone only matches an explicit romantic preference. Label templates accurately because matching uses metadata and does not classify free text.
- PUT /sender accepts senderName as text or null. GET /sender returns it. Supported placeholders are {{FullName}}, {{Nickname}}, {{Age}}, {{Relationship}} and {{SenderName}}. Nickname falls back to the full name. Unavailable values exclude the template.
- POST /preview takes assignmentId, date (local YYYY-MM-DD) and optionally a draft matching the template creation format. The result shows one eligible rendering without reserving it. Selection rotates within the highest matching group. A preview may differ from a later randomized choice.
- GET /history lists 50 wishes at a time with channel results and attempt logs. Filter by personId, eventId or issue=needs_message and paginate with offset. Missing safe text produces a blocked wish without sending. Add a suitable template before the next tick. Past-day work requires approval.
- POST /retry accepts deliveryId from history. Only a failed delivery can be queued again. An unknown result requires reconciliation. The scheduler reuses the saved text across attempts and channels. Mock email reports accepted and mock WhatsApp reports manual. Neither contacts a real provider.

For local verification run npm.cmd run check, npm.cmd test and npm.cmd run integration. Tests use a simulated clock and test-only Google identity verifier.

## Phase 4 mobile testing

React Native with Expo SDK 58 lives in mobile. The quickest local preview uses the same screens via React Native Web. Start Docker Compose PostgreSQL first. From the repository root with dependencies and .env configured, run these commands in PowerShell.

```powershell
npm.cmd --prefix mobile ci
npm.cmd --prefix mobile run preview
npm.cmd run demo
```

Open http://127.0.0.1:3100 on this computer and select Open demo. The preview uses a single shared fictional account and PostgreSQL schema mobile_sandbox. It runs on the actual clock. Use sample data only. Do not expose the demo server to a network. Real Google credentials are never needed in this preview.

To test delivery, add a sample contact with today's birthday in Asia/Karachi and an email ending in @example.invalid. Open the person, assign Birthday at 00:00, review and save. Preview the wish from the person. On Home choose Run demo scheduler and check History. Sending is simulated. To run the automated browser flow with Chrome installed, use node mobile/smoke.mjs from another terminal. It adds and removes a temporary contact and restores system theme.

The separate API on port 3000 uses the normal .env settings. GET /v1/schedule returns the next calendar entries including today. For Android, configure mobile/.env.local with EXPO_PUBLIC_GOOGLE_CLIENT_ID set to the Google web ID and EXPO_PUBLIC_API_URL set to a reachable backend. Do not put secrets in public variables. Register com.wishmate.app with the signing certificate SHA-1 in Google Cloud. Native Google login needs a development build. With the Android SDK and compatible JDK installed, use npx expo run:android from mobile. Use an HTTPS backend for real accounts. The web preview cannot verify native login, contact picking, local reminders or WhatsApp drafts. Reapply reminders in Settings after schedule edits.

Verification on 30 December 2026 included browser testing at 390 x 844, Android JavaScript export, mobile type checks, backend unit and PostgreSQL tests. No APK was installed. Review the outstanding mobile npm audit findings before release.

## Phase 4.1 connections

The local demo at http://127.0.0.1:3100 always disables live Gmail and WhatsApp. Settings → Gmail & WhatsApp shows channel availability. People → Import & sync contacts uses three fictional entries in the demo. Choose a relationship, select entries and import. Use Refresh phone list to review changes. The separate single-contact picker creates an unlinked entry.

### Android contacts

The sync screen asks for permission and reads the list on the phone. Only selected records and previously linked records are uploaded. The first usable phone number and email are used. Local numbers default to Pakistan. Contact photos are previews on the device only. A device identifier plus the native contact ID links a record within an owner account. Auto sync is opt-in per account and device, runs at sign-in and foreground resume, and needs a valid session. It does not run when the app is closed. It does not modify the phone address book.

Existing profile preferences, assignments and saved birthdays are retained. If all identifying details change, auto sync asks for review. Select that row and import again to explicitly replace the linked details. Missing contacts stay in WishMate. Unlink to retain a copy or review the person before deleting. Duplicate contacts are skipped. On a new phone, sign in to view cloud records. Device IDs do not transfer.

### Gmail setup for a native test

1. Enable Gmail API in the same Google Cloud project. Set up the consent screen with the gmail.send scope and add the test sender as a test user if necessary. Configure the Android OAuth client with the app package and signing SHA-1. Keep the web client ID in the server environment and in the mobile public client ID variable.
2. Set GOOGLE_CLIENT_SECRET in the private backend .env locally. Never paste credentials into chat, commit them or put them in Expo public variables. GMAIL_ENCRYPTION_KEY holds 32 random bytes in base64. Retain this key outside PostgreSQL. Generate it once for a new installation. Losing it requires reconnecting the senders.
3. For a controlled live test, review outstanding schedules and recipients first. Remove SIM_TIME, set GMAIL_ENABLED=true and restart the main API. Use HTTPS for a remote backend. Keep simulation and live data separate. The existing mock history is not resent automatically.
4. In the Android development build go to Settings → Gmail & WhatsApp → Connect Gmail. Select the desired Google sender and grant send access. The backend exchanges a one-time authorization code, checks the Google identity and encrypts the refresh token. The self-test sends only to the connected email. Enable automatic sending separately. A running server and scheduled signed ticks are needed for unattended work. Missing sender authorization fails closed in live mode. Reconnect after a revoked or expired grant.
5. Disconnect removes the stored grant and requests Google revocation. If revocation fails, remove WishMate from the sender's Google account permissions. No inbox read permission is requested.

References are [Google server authorization](https://developers.google.com/identity/sign-in/android/offline-access) and [Gmail sending](https://developers.google.com/workspace/gmail/api/guides/sending).

### Personal birthday automation on Render

This single-owner experiment uses the unofficial Baileys client, without Chrome or a personal computer at delivery time. Account restrictions remain possible. Use a secondary number. Run only one backend instance. Render sleep, reconnects and the five-minute cron interval may delay a wish.

1. In the Android app open Settings > Gmail & WhatsApp > Connect personal WhatsApp. The setup screen shows the signed-in WishMate account UUID when integration is disabled.
2. In Render set the server-only secret WHATSAPP_CONFIG to the account UUID, a colon and 64 random hexadecimal digits (32 bytes generated with a secure random generator). Keep the same value across deployments. Never put it in Expo, the repository or chat. Protect a backup separately. Losing or changing it requires unlinking and pairing again. Leave TICK_SECRET unchanged.
3. Save and deploy. Check server setup on the phone. Disconnect any previous desktop test bridge before pairing. Enter the secondary number. Approve the temporary code in WhatsApp under Linked devices > Link a device > Link with phone number instead. Never share the code. Return to WishMate and refresh status.
4. Automatic delivery defaults to off. Select contacts with active WhatsApp birthday assignments and enable future birthdays. A number change requires renewed selection. Other events stay manual. Previously reserved WhatsApp drafts and native schedules are not sent again. In History, accepted means the client returned a message ID, not confirmed delivery. Check WhatsApp before resending an unknown outcome.
5. Pause to stop new sends. Disconnect to delete the server session and check WhatsApp Linked devices for any remaining link. In-flight messages may complete. Signing out of WishMate alone does not stop recurring delivery.

The server encrypts Baileys key material and credentials with AES-256-GCM before storage in PostgreSQL. Account settings, contact numbers and existing WishMate records are separate from encrypted session data. The server has access to the linked account. Do not use a main number. Full chat history sync and application message logging are disabled.

Run node --experimental-strip-types test/personal.mjs against a migrated, isolated localhost PostgreSQL database named wa_test_* via DATABASE_URL. This uses a mocked socket with real database and HTTP operations.

### Schedule ahead on personal WhatsApp

Open History > Schedule in WhatsApp to review eligible wishes up to 14 days ahead. The time shown is the device-local equivalent of the recipient's event time. Open a draft, choose personal WhatsApp if Android asks, and verify the active sender and chat. Press and hold Send, choose the displayed date and time, then confirm in WhatsApp. A short tap sends immediately. See [WhatsApp scheduling instructions](https://faq.whatsapp.com/26520821867570209/?cms_platform=android).

Return to WishMate and tap I scheduled it. WishMate reserves the WhatsApp occurrence before handoff so a cron tick cannot send it again. This is a user report. WishMate cannot read, cancel or verify the native schedule. Check Scheduled messages in WhatsApp after interruption. If the feature is unavailable, restore the wish. To change a scheduled wish, cancel it in WhatsApp before restoring or editing it in WishMate. Disconnect the optional PC bridge first for phone-only use.

### Android WhatsApp queue

Open History > WhatsApp queue. For phone-only use, disconnect any existing PC bridge under Settings > Optional desktop test. The backend and scheduler still need internet access. The queue shows eligible manual drafts across all history pages, oldest queue time first. Open the next draft, verify the WhatsApp account and recipient, tap Send in WhatsApp, then return to WishMate and confirm. Confirmation records your own report, not a WhatsApp delivery receipt. If interrupted, check the chat before restoring a draft. Skip closes that wish without sending it.

Only one draft can be opened at a time for each account. Paused people, inactive assignments, unconfirmed events and jobs already reserved for the PC bridge are excluded. The phone does not send unattended or use Accessibility permissions.

### Personal WhatsApp test on Windows

This optional unofficial bridge may lead to account restrictions. Use a dedicated secondary number and one consenting test recipient. Manual drafts remain available for other numbers. No message is sent by pairing alone.

1. On Android open Settings > Optional desktop test. Enter the secondary sender and test recipient with country codes (for example +923001234567). Enable the test. Keep the private PC code safe. Disconnect and pair again if lost.
2. On a trusted Windows PC with Node 22 and Google Chrome, run bridge/Start.cmd. Paste or type the code and confirm both numbers. On the secondary phone open WhatsApp > Linked devices > Link a device and scan the private QR shown on the PC. Never share the QR or code.
3. Keep the PC awake, online and the terminal open. Refresh status in WishMate. Once online, schedule a new WhatsApp wish for the exact test recipient. Cloudflare checks due work every five minutes and the PC polls every 30 seconds. Timing is approximate. An offline bridge falls back to manual drafts. Check WhatsApp before resending anything marked unknown. Accepted means the client returned a message, not recipient delivery.
4. Stop with Ctrl+C. For full revocation disconnect in WishMate and log out of the linked device on the secondary phone. A send already in progress may finish. The Chrome profile stays under %LOCALAPPDATA%/WishMate/secondary. The backend stores a code digest and the two numbers, never the WhatsApp Web session.

For local integration tests use an isolated migrated PostgreSQL database on localhost with a name starting wa_test_ and run node --experimental-strip-types test/whatsapp.mjs with DATABASE_URL set. The sender is mocked.

### Checks

Run npm.cmd run integration with the local Compose database. The suite disables live email, injects a fake provider and checks encrypted credentials, owner isolation, test recipient restriction, scheduled send deduplication and disconnect. Run node mobile/connections-test.mjs with the demo running to exercise the sample phone book in Chrome. Real Android contacts, Google consent, provider delivery and WhatsApp pairing remain unverified.

## Render deployment and scheduled jobs

Use render.yaml in the repository root to create the free Docker web service. Enter the direct Neon connection URL including TLS parameters in DATABASE_URL and the Google web OAuth client ID in GOOGLE_CLIENT_ID. Use a dedicated empty database for the first deployment. The container applies pending migrations before listening on PORT. It never runs the demo seed. Keep SIM_TIME unset. Gmail is disabled for initial mock testing. Review schedules before enabling live delivery.

Check /health/live and /health/ready on the public service. The readiness check queries PostgreSQL. For a native build set EXPO_PUBLIC_API_URL to the public HTTPS origin without /v1 and disable EXPO_PUBLIC_DEMO. Keep database and scheduler secrets out of mobile builds.

The web Blueprint does not provision a paid Render cron job. To activate the five-minute schedule, use a Cloudflare Workers Free account. From scheduler/ run the following commands with Wrangler. Enter the Render service HTTPS origin for WISHMATE_URL and copy the generated Render TICK_SECRET into the matching Worker secret. Use one scheduler per environment.

    npx wrangler login
    npx wrangler secret put WISHMATE_URL
    npx wrangler secret put TICK_SECRET
    npx wrangler deploy
    npx wrangler tail

The worker signs POST /internal/tick with a timestamp and unique nonce. A manual run with npm run tick requires both variables in the shell and processes due work. Validate with mock delivery first. Check Worker logs for successful attempts, including zero when no wishes are due. Free service sleep, cold starts and provider quotas can delay delivery. Disable the Worker schedule before maintenance. Revert application code only to a schema-compatible commit.
