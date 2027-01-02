# Atlas Coach, Accounts & Sync Worker (`v1.13.0`)

Single-file ES module Cloudflare Worker (`worker/worker.js`, zero external dependencies, no build step) powering Atlas Coach, verified exercise illustrations, photo identification, optional Atlas Accounts, Cloudflare D1 training sync, and client error telemetry.

- Script name: `ppl-coach`
- URL: `https://api.atlasco.workers.dev/`
- Shape: ES module Worker (`export default { async fetch(request, env, ctx) }`)
- Origin policy: Strict CORS allowlist (`https://atlasfit.pages.dev` and `https://ppl-recomp.pages.dev`, each with its `*.<host>` preview subdomains, plus `Authorization` in `Access-Control-Allow-Headers` and `Vary: Origin`). Local Playwright QA may opt in via `ALLOW_LOCALHOST_ORIGIN="1"`.

## Endpoints

### Accounts & authentication
- `GET /auth/providers` — Returns `{ "password": true, "google": Boolean, "apple": Boolean, "verificationRequired": Boolean, "verificationBlocked": Boolean, "verifyExistingAccounts": Boolean, "mailDelivery": "brevo" | "stub" }`. `verificationBlocked` is true when the gate is asked for but no sender is configured, so it is inert. `apple` is `true` only when all four `APPLE_*` secrets (`APPLE_SERVICES_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`) are present.
- `POST /auth/signup` — Creates an email/password account (`v1.pbkdf2-sha256.100000.<salt>.<hash>`, WebCrypto PBKDF2-HMAC-SHA256, 16-byte random salt, 100,000 iterations), issues a session token (stored as SHA-256 base64url in `sessions.token_hash`; 90-day rolling expiry, hard-capped 180 days from creation), and returns `201 { token, expiresAt, user }`. Rate-limited to `5` attempts per IP per hour, successes included (`429 rate_limited`), and confirmation mail is capped at one per address per minute / five per day across signup and resend.
- `POST /auth/login` — Verifies email/password in constant time (running a request-scoped dummy 100k PBKDF2 derivation when the user or password hash is absent), automatically re-hashes `< 100,000` iteration hashes on success, and returns `200 { token, expiresAt, user }`. Rate-limited to `10` failed attempts per email/hr and `30` per IP/hr (`429 rate_limited`).
- `POST /auth/logout` — Revokes the presented `Bearer` token (`204`).
- `POST /auth/password` — Sets or changes the account password and revokes all other sessions for that user (`204`). Re-authentication required: the current password, or — for a social-only account setting its first password — a session minted by a provider sign-in within the last 10 minutes (`403 reauth_required` otherwise; password attempts throttled to 10/hr per account).
- `POST /auth/verify/request` — `{ email }` sends a confirmation link to that address when it belongs to an account whose address is not yet proven. Always answers `200 { ok: true, delivery, message }` with the same sentence and the same status whether or not the address exists. Rate-limited to 3 per address per hour and 10 per IP per hour; the per-address limit answers normally rather than disclosing anything.
- `GET /auth/verify/confirm?token=` — Opened from the mail client, so it is handled ahead of the browser-origin guard. Spends the token once, sets `users.email_proven = 1`, then `303` redirects to `${APP_ORIGIN}/?verified=1` (or `?verify_error=expired` / `?verify_error=server`). Tokens live 24 hours.
- `POST /auth/reset/request` — `{ email }` sends a password-reset link to that address when it belongs to an account. Same generic `200` as above, same throttle buckets.
- `POST /auth/reset/confirm` — `{ token, password }` validates the password before spending the token, sets the new hash, marks the address proven, and revokes **every** session for the user (`200 { ok: true }`), or `400 invalid_token` when the link is spent or expired. Tokens live 30 minutes.
- `POST /auth/signup` (1.13.0) — also sends the confirmation mail and reports `verificationSent` and `delivery` (`"brevo"` or `"stub"`). With `REQUIRE_VERIFIED_EMAIL` on it answers `202 { verificationRequired: true, proofRequired: true }` and issues no session; with it off (the default) the account is signed in as before.
- `POST /auth/signup` — signing up again with a still-pending address only resends the confirmation mail (under the per-address caps); the pending account's password is never replaced, so the address cannot be pre-hijacked. Only after the pending row expires (7 days) can the address be registered fresh. A confirmed address, and an unconfirmed account that predates the gate (which may be in daily use), both still answer `409 email_taken`.
- `POST /auth/login` (1.13.0) — with `REQUIRE_VERIFIED_EMAIL` on, an unproven address is refused with `403 email_unverified` **after** the password check, so a wrong password still only ever says `401 bad_credentials`. The sentence names the waiting email ("This account is waiting on its confirmation email...") and the body carries `{ email, resendable: true }`.
- `POST /auth/start` — Generates a 10-minute `oauth_states` row (state stored as SHA-256) with PKCE `S256` (`code_verifier` + `code_challenge`) and returns `200 { url }` for Google or Apple OAuth (`mode: "signin"` or `"link"`). The attempt must carry a per-attempt binding secret — `nativeNonce` from the iPhone shell or `webNonce` from the page's `sessionStorage` — whose hash is stored with the state and later with the handoff code.
- `GET /auth/google/callback` — Exchanges Google's code + PKCE `code_verifier`, verifies the ID token claims, resolves/links the user account, stores a 60-second single-use `handoff_codes` row, and responds `303 See Other` to `${returnOrigin}/?handoff=<code>`.
- `POST /auth/apple/callback` — Handles Apple's `response_mode=form_post`, signs an ES256 client-secret JWT with `APPLE_PRIVATE_KEY`, exchanges the code at `https://appleid.apple.com/auth/token`, verifies the RS256 `id_token` signature against Apple's JWKS (`https://appleid.apple.com/auth/keys`), resolves/links the user account, and responds `303 See Other` to `${returnOrigin}/?handoff=<code>`.
- `POST /auth/handoff` — Redeems a 60-second single-use handoff code once (code stored as SHA-256, consumed with `DELETE ... RETURNING`) and returns `200 { token, expiresAt, user }`. Redemption must present the attempt secret (`nativeNonce`/`webNonce`) bound at `/auth/start`, so a handoff link opened in another browser cannot sign that browser in. The callback redirect carries `Referrer-Policy: no-referrer`.
- `GET /account` — Returns `{ user, identities, hasPassword, snapshot }` (metadata only, no training blob). Sessions rolling-renew to 90 days, never past 180 days from creation.
- `POST /account/unlink` — Removes `"password"`, `"google"`, or `"apple"` (`204`), refusing with `400 last_credential` (`"That is the only way you can sign in."`) if it is the user's sole sign-in method. Re-authentication required, as for `/auth/password`.
- `POST /account/delete` — Requires re-authentication (current password, or a provider-fresh session plus `confirm: "DELETE"` if social-only), then deletes all rows for the user across `handoff_codes`, `oauth_states`, `snapshots`, `sessions`, `identities`, and `users` (`204`).

### Server sync
- `POST /sync/push` — Optimistic-concurrency single-snapshot push (`baseRevision` vs current `snapshots.revision`). Validates the envelope (`<= 1,900,000` UTF-8 bytes, otherwise `400 too_large`), extracts the raw `snapshot` JSON substring byte-for-byte without re-serializing `state`, increments `revision`, and returns `200 { revision, takenAt, updatedAt }` or `409 { error: "conflict", server }`.
- `GET /sync/pull` — Returns `204` when no snapshot exists yet, or `200` with `{ revision, takenAt, updatedAt, snapshot }` embedding the stored snapshot JSON verbatim.

### Coach, vision & telemetry (unchanged)
- `GET /health` (or `GET /`), `POST /` (`media`, `identify`, `identify-machine`, `review`, `note`, `estimate`, `error`, default coach chat), and `GET /errors`.

## Per-workout time estimate (1.14.0)

`POST /` with `{ "action": "estimate", "installId", "workout": { id, name, exercises[], warmup, finisher } }`.

- `exercises[]` carries `{ name, sets, reps, restSec, equipment }`, with `restSec` already scaled by the user's rest setting. `warmup` is `{ minutes, steps[] }`. `finisher` is `{ mode, minutes }` for the cardio finisher set on that workout, or `null` when it is switched off.
- The Worker estimates that one workout from its own contents, in minutes, and returns `200 { ok, minutes, reason, model, cached }`. `minutes` is always an integer in `5..240`; `reason` is one short sentence.
- Failures: `400 bad_estimate_payload`, `429 rate_limited` / `quota_exceeded` / `daily_cap`, `502 model_error` / `empty_estimate`. The app keeps its local estimate on any of them and retries later.
- Cache: `sha256(JSON.stringify(normalizedWorkout))` is the key. It is looked up in D1 `workout_estimates` (migration `0004_workout_estimates.sql`) and falls back to the Cache API when the table is not there yet, so a repeat of the same workout composition never spends a model call. The client also caches per hash in local storage, so the Worker is only called when a workout's composition changes.
- Daily cap: 40 per install per day (`DAILY_CAPS.estimate`).

## Unconfirmed accounts (1.13.7)

`users.email_proven` carries three states, not two:

| Value | Meaning | Can sign in? | Removable automatically? |
| --- | --- | --- | --- |
| `0` | Account made before the gate existed, address never confirmed | Yes, unless `VERIFY_EXISTING_ACCOUNTS` is on | No |
| `1` | Address confirmed | Yes | No |
| `2` | Created while the gate was on, still waiting on its link | No: no session was ever issued | Yes, after a week |

- **Expiry.** A state-`2` row older than `PENDING_ACCOUNT_TTL_MS` (7 days) is removed with its tokens, sessions and identities. Two paths do it: a sign-up with that address replaces it on the spot, and the `scheduled` handler sweeps up to 200 stale rows per run. The sweep wants a Cron Trigger on the Worker (`[triggers] crons = ["17 4 * * *"]` in `wrangler.toml`, or the same in the dashboard). Nothing depends on it; it only keeps the table tidy.
- **Re-registration.** A state-`2` address can be registered again at once, so a typo or a lost mail never squats it. Nothing usable can be taken over that way: the new row starts at state `2`, and the confirmation link still only goes to the address owner.
- **What the gate covers.** No session is issued at sign-up, so nothing that needs an account works: `/account*` and `/sync/*` have no token to accept, and a hand-made session for a state-`2` row is refused by `isProofRequiredForAccount` at `/sync/push`, `/sync/pull` and in the `/account` payload (`proofRequired: true`). The coach, media and photo endpoints never required an account.

## D1 database & bindings

Apply the migrations in order (`0001_accounts_sync.sql`, `0002_handoff_nonce.sql`, `0003_email_tokens.sql`, `0004_workout_estimates.sql`) to your Cloudflare D1 database and bind it to the Worker under the exact name **`DB`**:

```bash
wrangler d1 migrations apply <d1-database-name> --remote
```

| Binding / Secret | Kind | Required | Purpose |
| --- | --- | --- | --- |
| `DB` | D1 database | Yes | Accounts, identities, sessions, snapshots, OAuth states, handoff codes, hashed auth rate-limit buckets, and email verification / password-reset tokens (hashes only). |
| `BREVO_API_KEY` | Secret | For real mail | Brevo API key. Present = transactional mail goes out through `api.brevo.com`; absent = the stub sender, which reports success and sends nothing. This one secret switches delivery on. |
| `MAIL_FROM` | Plain text | Optional | Sender address, default `atlasfitcoach@gmail.com`. The From name is always `Atlas`. |
| `APP_ORIGIN` | Plain text | Optional | Origin used in password-reset links, default `https://atlasfit.pages.dev`. |
| `REQUIRE_VERIFIED_EMAIL` | Plain text | Optional | `1` / `true` holds a new account until its address is confirmed: signup answers `202` with no session, sign-in and sync are refused. Absent or `0` keeps the 1.12.x behaviour. It stays inert while `BREVO_API_KEY` is absent, because a gate with no way to deliver a link would lock the app shut. |
| `VERIFY_EXISTING_ACCOUNTS` | Plain text | Optional | The one switch for accounts that already existed when the gate went on. Absent or `0` (default): only accounts created under the gate are held out, so nobody who could sign in yesterday is locked out today. `1`: every unconfirmed address is held out, old accounts included, at sign-in and at sync. |
| `GEMINI_API_KEY` | Secret | Yes | Gemini API key for Atlas Coach and photo identification. |
| `ERRORS` | KV namespace | Yes | Scrubbed 30-day crash telemetry and per-install daily coach caps. |
| `ERRORS_READ_KEY` | Secret | Yes | Key checked (constant-time, rate-limited) on `GET /errors`. Set with `wrangler secret put ERRORS_READ_KEY`; never commit it as a `[vars]` value. |
| `GOOGLE_CLIENT_ID` | Secret | For Google Sign-In | Google OAuth 2.0 Web Client ID (redirect URI `https://api.atlasco.workers.dev/auth/google/callback`). |
| `GOOGLE_CLIENT_SECRET` | Secret | For Google Sign-In | Google OAuth 2.0 Web Client Secret. |
| `APPLE_SERVICES_ID` | Secret | Optional (gated) | Apple Services ID (`client_id`); Apple Sign-In is hidden until all 4 `APPLE_*` secrets are set. |
| `APPLE_TEAM_ID` | Secret | Optional (gated) | 10-character Apple Developer Team ID. |
| `APPLE_KEY_ID` | Secret | Optional (gated) | Sign in with Apple Key ID (`kid`). |
| `APPLE_PRIVATE_KEY` | Secret | Optional (gated) | PKCS#8 PEM (`-----BEGIN PRIVATE KEY-----...`) P-256 private key for Sign in with Apple. |
