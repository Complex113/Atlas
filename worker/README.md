# Atlas Coach, Accounts & Sync Worker (`v1.12.0`)

Single-file ES module Cloudflare Worker (`worker/worker.js`, zero external dependencies, no build step) powering Atlas Coach, verified exercise illustrations, photo identification, optional Atlas Accounts, Cloudflare D1 training sync, and client error telemetry.

- Script name: `ppl-coach`
- URL: `https://ppl-coach.ahmedkassab2009.workers.dev/`
- Shape: ES module Worker (`export default { async fetch(request, env, ctx) }`)
- Origin policy: Strict CORS allowlist (`https://atlasfit.pages.dev` and `https://ppl-recomp.pages.dev`, each with its `*.<host>` preview subdomains, plus `Authorization` in `Access-Control-Allow-Headers` and `Vary: Origin`). Local Playwright QA may opt in via `ALLOW_LOCALHOST_ORIGIN="1"`.

## Endpoints

### Accounts & authentication
- `GET /auth/providers` — Returns `{ "password": true, "google": Boolean, "apple": Boolean }`. `apple` is `true` only when all four `APPLE_*` secrets (`APPLE_SERVICES_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`) are present.
- `POST /auth/signup` — Creates an email/password account (`v1.pbkdf2-sha256.100000.<salt>.<hash>`, WebCrypto PBKDF2-HMAC-SHA256, 16-byte random salt, 100,000 iterations), issues a 90-day session token (stored as SHA-256 base64url in `sessions.token_hash`), and returns `201 { token, expiresAt, user }`. Rate-limited to `5` per IP per hour (`429 rate_limited`).
- `POST /auth/login` — Verifies email/password in constant time (running a request-scoped dummy 100k PBKDF2 derivation when the user or password hash is absent), automatically re-hashes `< 100,000` iteration hashes on success, and returns `200 { token, expiresAt, user }`. Rate-limited to `10` failed attempts per email/hr and `30` per IP/hr (`429 rate_limited`).
- `POST /auth/logout` — Revokes the presented `Bearer` token (`204`).
- `POST /auth/password` — Sets or changes the account password and revokes all other sessions for that user (`204`).
- `POST /auth/start` — Generates a 10-minute `oauth_states` row with PKCE `S256` (`code_verifier` + `code_challenge`) and returns `200 { url }` for Google or Apple OAuth (`mode: "signin"` or `"link"`).
- `GET /auth/google/callback` — Exchanges Google's code + PKCE `code_verifier`, verifies the ID token claims, resolves/links the user account, stores a 60-second single-use `handoff_codes` row, and responds `303 See Other` to `${returnOrigin}/?handoff=<code>`.
- `POST /auth/apple/callback` — Handles Apple's `response_mode=form_post`, signs an ES256 client-secret JWT with `APPLE_PRIVATE_KEY`, exchanges the code at `https://appleid.apple.com/auth/token`, verifies the RS256 `id_token` signature against Apple's JWKS (`https://appleid.apple.com/auth/keys`), resolves/links the user account, and responds `303 See Other` to `${returnOrigin}/?handoff=<code>`.
- `POST /auth/handoff` — Redeems a 60-second single-use handoff code once (`DELETE ... RETURNING`) and returns `200 { token, expiresAt, user }`.
- `GET /account` — Returns `{ user, identities, hasPassword, snapshot }` (metadata only, no training blob). Rolling-renews sessions within 30 days of expiry out to 90 days.
- `POST /account/unlink` — Removes `"password"`, `"google"`, or `"apple"` (`204`), refusing with `400 last_credential` (`"That is the only way you can sign in."`) if it is the user's sole sign-in method.
- `POST /account/delete` — Requires current password (if `hasPassword`) or `confirm: "DELETE"` (if social-only), then deletes all rows for the user across `handoff_codes`, `oauth_states`, `snapshots`, `sessions`, `identities`, and `users` (`204`).

### Server sync
- `POST /sync/push` — Optimistic-concurrency single-snapshot push (`baseRevision` vs current `snapshots.revision`). Validates the envelope (`<= 1,900,000` UTF-8 bytes, otherwise `400 too_large`), extracts the raw `snapshot` JSON substring byte-for-byte without re-serializing `state`, increments `revision`, and returns `200 { revision, takenAt, updatedAt }` or `409 { error: "conflict", server }`.
- `GET /sync/pull` — Returns `204` when no snapshot exists yet, or `200` with `{ revision, takenAt, updatedAt, snapshot }` embedding the stored snapshot JSON verbatim.

### Coach, vision & telemetry (unchanged)
- `GET /health` (or `GET /`), `POST /` (`media`, `identify`, `identify-machine`, `review`, `note`, `error`, default coach chat), and `GET /errors`.

## D1 database & bindings

Apply `worker/migrations/0001_accounts_sync.sql` to your Cloudflare D1 database and bind it to the Worker under the exact name **`DB`**:

```bash
wrangler d1 migrations apply <d1-database-name> --remote
```

| Binding / Secret | Kind | Required | Purpose |
| --- | --- | --- | --- |
| `DB` | D1 database | Yes | Accounts, identities, sessions, snapshots, OAuth states, handoff codes, and hashed auth rate-limit buckets. |
| `GEMINI_API_KEY` | Secret | Yes | Gemini API key for Atlas Coach and photo identification. |
| `ERRORS` | KV namespace | Yes | Scrubbed 30-day crash telemetry and per-install daily coach caps. |
| `ERRORS_READ_KEY` / `ERRORS_READ_TOKEN` | Secret / plain text | Yes | Key checked on `GET /errors`. |
| `GOOGLE_CLIENT_ID` | Secret | For Google Sign-In | Google OAuth 2.0 Web Client ID (redirect URI `https://ppl-coach.ahmedkassab2009.workers.dev/auth/google/callback`). |
| `GOOGLE_CLIENT_SECRET` | Secret | For Google Sign-In | Google OAuth 2.0 Web Client Secret. |
| `APPLE_SERVICES_ID` | Secret | Optional (gated) | Apple Services ID (`client_id`); Apple Sign-In is hidden until all 4 `APPLE_*` secrets are set. |
| `APPLE_TEAM_ID` | Secret | Optional (gated) | 10-character Apple Developer Team ID. |
| `APPLE_KEY_ID` | Secret | Optional (gated) | Sign in with Apple Key ID (`kid`). |
| `APPLE_PRIVATE_KEY` | Secret | Optional (gated) | PKCS#8 PEM (`-----BEGIN PRIVATE KEY-----...`) P-256 private key for Sign in with Apple. |
