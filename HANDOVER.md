# Atlas 1.12.0 — Handover (`Accounts, Sign-In and Server Sync` + `1.12.0 Addendum`)

## 1. Build artifacts & release pins

| Artifact / Pin | Value |
| --- | --- |
| App & Worker version | `1.12.0` |
| `index.html` size | `1,916,416` bytes |
| `index.html` SHA-256 | `6309379b6a916857f0b2cf9d185a5ced025acc0fc02c9369a136d35966017d96` |
| `worker/worker.js` size | `308,139` bytes |
| `worker/worker.js` SHA-256 | `15dadcd56dee205ac101d68f55028dc26308e0efadc04ea716e6c48c1ec9398f` |
| `worker/migrations/0001_accounts_sync.sql` | `1,877` bytes (`7` tables + `5` indexes) |
| `privacy.html` | `3,968` bytes |
| `coach-shell.swift` (untouched) | `27,313` bytes (`eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd`) |
| iOS `.github/workflows/ios.yml` & `widget/Info.plist` | `APP_VERSION: '1.12.0'`, `BUILD_NUMBER: '79'` |
| Android `android/app/build.gradle` & `.github/workflows/android.yml` | `versionName "1.12.0"`, `versionCode 72` |
| Automated QA suite (`qa/`) | `22` spec files, `155` unique checks (`[1]`–`[148]` + `[S1]`–`[S7]`) |

## 2. Cloudflare D1 binding, Worker secrets & OAuth redirect URIs

### Exact D1 binding name
- **`DB`** — Bind your Cloudflare D1 database to the `ppl-coach` Worker under the variable name **`DB`**.

### Database migration (`worker/migrations/0001_accounts_sync.sql`)
Apply the schema migration before routing traffic to `1.12.0`:

```bash
wrangler d1 migrations apply <your-d1-database-name> --remote
```

Full schema (`worker/migrations/0001_accounts_sync.sql`):

```sql
-- Atlas 1.12.0 — Accounts, Sign-In and Server Sync (Cloudflare D1 / SQLite)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email_proven INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
  provider_sub TEXT NOT NULL,
  provider_email TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (provider, provider_sub)
);

CREATE INDEX IF NOT EXISTS idx_identities_user_id ON identities(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS snapshots (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  taken_at TEXT NOT NULL,
  app_version TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  session_count INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
  mode TEXT NOT NULL CHECK (mode IN ('signin', 'link')),
  link_user_id TEXT,
  code_verifier TEXT NOT NULL,
  return_origin TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires_at ON oauth_states(expires_at);

CREATE TABLE IF NOT EXISTS handoff_codes (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_handoff_codes_expires_at ON handoff_codes(expires_at);

CREATE TABLE IF NOT EXISTS auth_throttle (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_end INTEGER NOT NULL
);
```

### Exact Worker bindings & secrets

| Name | Type | Required | Notes |
| --- | --- | --- | --- |
| `DB` | D1 database | Yes | Stores `users`, `identities`, `sessions`, `snapshots`, `oauth_states`, `handoff_codes`, and `auth_throttle`. |
| `GEMINI_API_KEY` | Secret | Yes | Existing Gemini API key for Atlas Coach and photo identification. |
| `ERRORS` | KV namespace | Yes | Existing KV namespace for 30-day scrubbed error reports and daily coach caps. |
| `ERRORS_READ_KEY` (or `ERRORS_READ_TOKEN`) | Secret / text | Yes | Existing secret for `GET /errors` (`x-atlas-errors-key`). |
| `GOOGLE_CLIENT_ID` | Secret | For Google Sign-In | Google OAuth 2.0 Web Client ID. |
| `GOOGLE_CLIENT_SECRET` | Secret | For Google Sign-In | Google OAuth 2.0 Web Client Secret. |
| `APPLE_SERVICES_ID` | Secret | Optional (gated) | Apple Services ID (`client_id`). `apple` in `GET /auth/providers` stays `false` and `Continue with Apple` stays completely hidden until all four `APPLE_*` secrets are set. |
| `APPLE_TEAM_ID` | Secret | Optional (gated) | 10-character Apple Developer Team ID (`iss` in client-secret JWT). |
| `APPLE_KEY_ID` | Secret | Optional (gated) | Apple Sign-In private key ID (`kid`). |
| `APPLE_PRIVATE_KEY` | Secret | Optional (gated) | PKCS#8 PEM (`-----BEGIN PRIVATE KEY-----...`) ES256 private key. |

### OAuth redirect URIs to register
- **Google Cloud Console** (Authorized redirect URI): `https://ppl-coach.ahmedkassab2009.workers.dev/auth/google/callback`
- **Apple Developer Portal** (Services ID Return URL, when Apple Sign-In is enabled): `https://ppl-coach.ahmedkassab2009.workers.dev/auth/apple/callback`

## 3. Files changed and added

- **`index.html`** (`1,916,416` bytes, single-file ES5 app, zero external dependencies):
  - Bumped `<meta id="meta-app-version">` to `1.12.0` and prepended the verbatim `1.12.0` `WHATS_NEW` `features` entry.
  - Kept `ppl_ab_recomp_state_v8` (version `8`), metric canonical units, `.JSON` export shape, and the 5-slot `atlas_snap_1..5` + `atlas_snap_index` device snapshot ring untouched. With no account, zero requests are made to `/auth/*`, `/account*`, or `/sync/*`.
  - Added separate account persistence under `ppl_ab_recomp_account_v1` (absent when signed out, never embedded in `ppl_ab_recomp_state_v8` or `.JSON` exports, ignored on `.JSON` restore, and cleared locally on `Reset All` without deleting the server account).
  - Added the `Atlas Account` top row in `Settings` (with all seven live status subtitles) and the `Settings > Atlas Account` (`Sync` / `Atlas Account`) screen covering signed-out explainer, `Create account`, `Sign in`, `Continue with Google`, gated `Continue with Apple`, signed-in `Last synced` + `In your account` (`{N} sessions • {M} exercise entries • {K} KB`) + `Sync now` + `Sign out`, `Ways to sign in` (`Set a password` / `Change password`, `Connect` / `Unlink`), and `Your data` (verbatim privacy note, `/privacy.html` link, and `Delete account` confirmation modal), plus the home footer `/privacy.html` link.
  - Implemented single-snapshot optimistic-concurrency sync (`20` s debounce / `60` s minimum auto-push interval, immediate push on `commitSessionLog` and before `Sign out`, `visibilitychange` / `pagehide` `keepalive` push when `<= 60` KB, `"before first sync"` and `"before account sync"` Backup Vault snapshots, open-workout pull hold & release, `This phone has newer training` conflict dialog, restored `.JSON` backup prompt while signed in, `5`-failure offline banner, and `1.9` MB size notice).
  - **Addendum A**: In onboarding step 5 (`Change` → programme chooser), choosing a programme whose schedule day count differs from the `weeklyGoal` chosen on step 2 no longer silently overwrites `weeklyGoal` or closes onboarding; it opens a centered confirmation card (`onboard-days-confirm`) naming both day counts so the user can either adopt the programme's schedule or keep their step 2 day count and return to the chooser. Choosing a programme whose day count matches applies immediately and closes onboarding without an extra prompt.
- **`worker/worker.js`** (`308,139` bytes, single-file ES module Worker, zero external dependencies, no build step):
  - Bumped Worker `VERSION` to `1.12.0` and added `Authorization` to `Access-Control-Allow-Headers` with strict `Origin` allowlisting (`https://ppl-recomp.pages.dev` and `https://*.ppl-recomp.pages.dev`) and `Vary: Origin`.
  - Implemented WebCrypto PBKDF2-HMAC-SHA256 (`v1.pbkdf2-sha256.100000.<salt>.<hash>`, 16-byte salt, 100,000 iterations, automatic `< 100,000` rehash on login, request-scoped dummy PBKDF2 verify for timing parity, constant-time byte comparison), 32-byte random Bearer session tokens stored only as SHA-256 base64url in `sessions.token_hash` (90-day expiry, rolling renewal within 30 days), and password-change session revocation.
  - Implemented `/auth/providers`, `/auth/signup`, `/auth/login`, `/auth/logout`, `/auth/password`, `/auth/start` (PKCE `S256`), `/auth/google/callback`, `/auth/apple/callback` (ES256 client-secret JWT + RS256 Apple JWKS verification), `/auth/handoff` (60-second single-use code), `/account`, `/account/unlink` (`last_credential` guard), `/account/delete`, `/sync/push` (byte-for-byte raw `snapshot` JSON substring extraction without re-serializing `state`, `1,900,000`-byte cap, `409 conflict`), `/sync/pull`, and SHA-256-hashed `auth_throttle` rate limits (`5`/hr IP signup, `10`/hr email failed login, `30`/hr IP failed login).
- **`worker/migrations/0001_accounts_sync.sql`** (new): D1 SQLite schema defining `users`, `identities`, `sessions`, `snapshots`, `oauth_states`, `handoff_codes`, `auth_throttle`, and their indexes.
- **`privacy.html`** (new): Public static privacy policy page at the site root containing the verbatim privacy note and matching Atlas dark glass typography.
- **`qa/tests/helpers/d1-sqlite.js`** (new): Zero-dependency in-memory Cloudflare D1 SQLite adapter for automated tests (`node:sqlite` on Node 22+ with automatic `python3` `sqlite3` stdio fallback on Node 18/20).
- **`qa/tests/v1120.spec.js`** (new): `19` Playwright checks (`[130]`–`[148]`) testing all 17 Section 17 accounts, sync, OAuth/PKCE, linking, Apple gating, deletion, offline/size limits, rate limits, security boundaries, and `390`/`375`/`320` px layout/tap-target/font-size requirements against the real `worker/worker.js` + SQLite D1 adapter, plus `[147]` & `[148]` for Addendum A onboarding day-count mismatch and match flows.
- **`qa/tests/v1119.spec.js`** (modified — **Addendum B test-only fixes**, zero app behaviour change):
  - `[125]`: Seeds `atlas_snap_index` with `{ next: 1, lastAppVersion, slots: [] }` alongside clearing `atlas_snap_1..5` so `reloadAndClearSplash` does not trigger an automatic `"before an upgrade"` snapshot, and verifies agreement between the Settings menu `Backup Vault` row subtitle and `#vault-last-backup-row strong` across `Never`, manual snapshot, pre-reset snapshot, delete-all, and `.JSON` export.
  - `[126]`: Measures set-row vertical offset relative to its enclosing `.exercise-card` (`row.top - exCard.top`) alongside `.brand-card` and `.brand-stats` heights across the 10×100 ms first-tick samples and second tick at `390`, `375`, and `320` px, decoupling the header height check from `#app-shell`'s scroll-container mode switch on the first tick.
- **`qa/tests/v1106.spec.js`** (modified): Updated `[61]` for the `1.12.0` top `WHATS_NEW` entry; `[74]` remains byte-identical to baseline.
- **`qa/global-setup.js` & `qa/tests/surfaces.spec.js`** (modified): Added `'account'` / `'page:settings:account'` to `SETTINGS_PAGES` and `[S4]`.
- **`.github/workflows/ios.yml`, `widget/Info.plist`, `android/app/build.gradle`, `.github/workflows/android.yml`, `README.md`, `worker/README.md`** (modified): Updated release version to `1.12.0`, iOS build number to `79` (with updated `EXPECTED` `index.html` SHA-256 and `www/privacy.html` copy), Android `versionCode` to `72`, and Worker/repo documentation.

## 4. Design & operational notes

- **Password hashing cost on Cloudflare Workers**: `100,000` PBKDF2-HMAC-SHA256 iterations via WebCrypto (`crypto.subtle.deriveBits`) runs cleanly inside Workers CPU limits (~15–30 ms per request). Dummy verification material for timing-safe unknown-user logins is initialized lazily inside request scope (zero top-level `crypto.getRandomValues` calls at module evaluation time, matching `workerd`'s global scope rules).
- **Zero-mutation snapshot storage**: `/sync/push` locates the exact `snapshot` JSON object span in the raw UTF-8 request body and stores that verbatim JSON substring in `snapshots.payload` without re-serializing `snapshot.state`, guaranteeing byte-for-byte round-trip fidelity on `/sync/pull`.

## 5. Verification summary

- End-to-end Worker + SQLite D1 + Two-Phone Live VM Runtime + Addendum A Onboarding VM Runtime suite (`audit_1120.mjs`): **100% passed**.
- Static web-app validator (`check_web_app.py --previous`): **0 errors**, **0 `REMOVED_FEATURE`** regressions, **0 unresolved function identifiers** across all inline `<script>` blocks.
- QA suite syntax & integrity check: all **22** `.spec.js` files and helpers pass `node --input-type=module --check`, **155** unique test IDs (`[1]`–`[148]` + `[S1]`–`[S7]`), `[74]` in `v1106.spec.js` verified byte-identical to baseline, `coach-shell.swift` verified byte-identical (`27,313` bytes), and zero control bytes in any text file.

## 6. Found, not fixed

- None.

## 7. Unfinished items

- None. All `1.12.0` specification items and `1.12.0` addendum items (Part A & Part B) are complete and ready to deploy.

## Direct fix applied outside the Gemini pass (1.12.0 → 1.12.1)

`worker/worker.js` line 69 of the system prompt stated "A tick on a row with no load and no reps is refused" unconditionally, which contradicted line 73 ("a blank row is not a refusal when a grey target number is shown"). The model followed 69 and told users a blank row is refused, while the app at `index.html:27478-27522` fills from the grey prescription and refuses only when the row still has no load and no reps afterwards (`if (row.done && row.kg === "" && row.reps === "")`, line 27514). All four QA passes confirmed the app accepts the set. Line 69 now reads: "A tick is refused only when the row still has no load and no reps after that fill: the row does not read as done and you are told to log the load or the reps first. With a prescribed rep or load on the row it is never refused." Check [72] now asserts both halves against the app as well as the coach.

## For the 1.12.1 pass: signing in with Google inside the iPhone app

Tapping Continue with Google in the iPhone app does not sign anyone in. The Google screen opens in the phone's browser, and nothing brings the result back, so someone can finish signing in and return to Atlas still signed out. Make the whole trip work inside the app.

What it should do: tapping Continue with Google presents the sign-in over Atlas, so the user never has to switch apps by hand. Google will not show its sign-in inside an app's own page, so the sign-in has to run in the phone's secure system session rather than in the page itself. When the user finishes, Atlas comes back to the front already signed in, the account row shows their email, and sync starts, with no extra taps. If they already have training on the phone, signing in keeps it and puts it into the account, the same way signing in with an email and password does today, and nothing is lost. If they cancel or it fails, they land back on the account screen with a plain message and no half-signed-in state. Signing in with Google on the website and on Android keeps working exactly as it does now. The phone has to be able to tell that Google's reply belongs to Atlas and bring the app forward with it.

This is the only place in the app where the user leaves the page during a sign-in, so nothing else about accounts should change.

The request side and the session already work: the app now sends a return address the account service accepts when it runs inside the shell, and the shell forwards the session token, so an email-and-password sign-in syncs from the phone. What is missing is only the trip out to Google and back.

## For the 1.12.1 pass: icons for the three account buttons

The account screen's three buttons — Create account, Sign in and Continue with Google — need icons. Choose them, but they have to look like they belong: same visual language as the rest of Atlas, the same line weight and corner treatment the app already uses, sitting comfortably beside the existing controls rather than arriving from another app.

One constraint is not yours to choose. The Google button carries Google's own mark, drawn to Google's branding rules for a "Sign in with Google" button, not an invented icon or a rough approximation of the G. A wrong Google mark is the kind of thing that gets an app flagged in review. The other two are your judgement within the design language above.

## For the next pass: making an account real — no fake sign-ups, and a proven email

Right now anyone can type any address and get a working account, and the address never has to exist. Two things change, and neither should cost an honest person anything beyond opening their inbox.

What it should do:

- A sign-up from a script or a bot must fail. A person signing up on a phone must not have to solve anything they can see or tap — no puzzle, no tick box, no "prove you are human" step. Whatever check runs has to be invisible to a real person on a normal phone, and it must not make the form feel slower.
- A made-up address must not end up with a working account. After someone signs up, a message goes to the address they gave. Until they open it, the account exists but is not real, and the app says plainly what to do next and offers to send the message again.
- An unverified account must not sync. No upload, no download, and the app must not claim their training is "in your account". Their training stays on the phone exactly as it does today for someone with no account, so nothing is lost either way.
- Once they confirm, the account behaves as it does now: this phone's training uploads and signing in on another phone brings it back.
- Signing in with Google counts as confirmed with no email step, because Google has already proved that address.
- If someone never confirms, the account and anything stored with it go away after a reasonable period, and the app stops asking them long before that.
- The account screen is honest about which state it is in: waiting for confirmation, confirmed, and what that means for syncing.

Two things already exist to build on: the users table carries an `email_proven` flag, and the sign-in code already treats a verified Google address as proven. Do not add a second notion of "verified" beside it.

## For the same pass: forgetting a password should not mean losing the account

People forget passwords. Right now there is no way back in for someone who does, and that is the difference between a real product and a demo. Add a reset link by email, sent by the same sender as the verification mail.

What it should do:

- On the sign-in screen there is a plain "Forgot password?" route. Someone types their email and is told to check their inbox, and that is all they see.
- **The screen never reveals whether an address has an account.** The same message, in the same words, whether the address is registered or not, so nobody can use it to find out who is here.
- The link is **single use and expires quickly**. Once it has been used, or once the time is up, it stops working, and the screen says so in plain words with a way to ask for a new one.
- Opening the link asks for a new password, with the same rules as signup, and confirms it.
- **A completed reset signs out every existing session on every device.** If someone's account was being used by somebody else, resetting the password must end that, everywhere, immediately. They then sign in again with the new password and their training is exactly where it was.
- Google-only accounts are handled honestly: if the address has no password, the screen still says to check the inbox, and the message that arrives explains that they sign in with Google and can set a password from inside the app if they want one.

**Done in 1.13.0, by hand.** The verification mail and the reset mail both leave through the same sender, `atlasfitcoach@gmail.com`, and the transport is one Cloudflare secret: `BREVO_API_KEY` present means real mail through Brevo, absent means a stub that reports success and sends nothing, so the whole flow was built and tested before Brevo approved the account. The app says which of the two it is rather than implying a mail is coming.

What exists now: `/auth/verify/request` and `/auth/reset/request` answer the same sentence and the same status whether or not the address has an account; `GET /auth/verify/confirm` spends its token once, marks `users.email_proven` and redirects to `/?verified=1`; `/auth/reset/confirm` checks the new password before it spends the link, then revokes every session for the account. Reset links are 30 minutes, verification links 24 hours, both single use, and only the SHA-256 of each is stored (`email_tokens`, migration `0003`). A Google-only account gets a mail that explains it signs in with Google and how to set a password in the app, not a reset link. The sign-in screen carries *Forgot password?*, the sent screen carries the spam-folder warning, and an unconfirmed account shows a banner with a resend control.

Not done in this pass, deliberately: the invisible bot check at sign-up (Turnstile) is still absent, and nothing yet deletes an account that is never confirmed. Both belong to the same section above and are still open.

## For the same pass: workout history and statistics belong under Performance intelligence

The history and statistics live too far down in Settings — his words were that he found it "way under there". Move them under **Performance intelligence**, where someone looking at how they are progressing will actually go, and leave a way to reach them from Settings that does not duplicate the whole thing.

What it should do:

- Performance intelligence is where a lifter goes to see progress, so history and statistics sit there, together, not scattered.
- The move changes where they are, not what they are: every figure, chart, filter and unit toggle behaves exactly as it does today.
- Anything that links to them from elsewhere in the app points at the new home, with no dead ends and no second copy that can drift out of step.
- Settings keeps a single pointer to the new home rather than the whole screen again.

**Done in 1.12.2, by hand.** The Tools menu opens with a *Performance intelligence* group holding one row, *History & statistics*, and the old bottom *After the session* group is gone, so there is no second copy. The screen behind it is untouched. Settings carries one pointer row, *Performance intelligence — History, statistics and timeline*, which opens the same screen from the Tools tab.

## For the same pass: no automatic scroll until a session has actually started

Opening a workout currently scrolls the deck on its own. If the lifter has not pressed start, that scroll is an unasked-for movement: they are looking at the top of the workout, and the app slides them somewhere else.

What it should do:

- Opening a workout without starting a session leaves the scroll exactly where it is. Nothing moves on its own.
- Once a session is actually running, the automatic scroll behaves as it does today — it is helpful then, because there is a set to be on.
- The rule is about whether a session is running, not about how long the screen has been open or how many times it has been drawn.

**Done in 1.12.2, by hand.** The launch resume scroll now needs `state.sessionStartedAt`, so a set typed without pressing start no longer pulls the deck anywhere; the auto-scroll itself is unchanged once a session is running.
