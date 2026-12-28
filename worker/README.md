# Atlas Coach Worker (`v1.10.2`)

The Cloudflare Worker behind Atlas Coach, verified exercise illustrations, photo identification, and client error telemetry.

- Script name: `ppl-coach`
- URL: `https://ppl-coach.ahmedkassab2009.workers.dev/`
- Shape: ES module Worker (`export default { async fetch(request, env) }`)
- Origin policy: CORS-checked against `https://atlasfit.pages.dev` and `https://ppl-recomp.pages.dev` (each including its `*.<host>` preview subdomains) plus native shell requests.

## Endpoints & actions

- `GET /health` (or `GET /`) — Returns `{"ok":true,"service":"ppl-coach","version":"1.10.2","model":"gemini-3-flash-preview"}`.
- `POST /` with `{"action":"media","exerciseId":"...","exerciseName":"..."}` (or `GET /media?id=...&name=...`) — Looks up a verified illustration/frame sequence from `VERIFIED_EXERCISE_MEDIA` and `VARIANT_ID_TO_MEDIA`, or returns `match: null`.
- `POST /` with `{"action":"identify","installId":"...","image":"<base64 jpeg>","names":[...]}` — Closed-set Gemini vision match (`gemini-3.5-flash-lite`, 20 s timeout, `<= 700,000` base64 chars, `1..400` candidate names). Drops any returned name not present verbatim in `names` and returns up to 3 matches (`{ ok: true, matches, notInCatalogue, model }`). Used by Add Exercise, Change Exercise, and Cardio photo match.
- `POST /` with `{"action":"identify-machine","installId":"...","image":"<base64 jpeg>"}` — Open-set cardio machine naming (`gemini-3.5-flash-lite`, 20 s timeout, `maxOutputTokens: 40`, `<= 700,000` base64 chars) for the Zone 2 LISS `Cardio Equipment` dialog. Sanitizes the label to 2–28 plain characters and returns `{ ok: true, name, nothingClose, model }`.
- `POST /` with `{"action":"review","installId":"...","session":{...}}` — Generates structured post-session coaching review cards.
- `POST /` with `{"action":"note","installId":"...","trigger":{...}}` — Generates a short contextual set or session note when noteworthy.
- `POST /` with `{"action":"error", ...}` & `GET /errors?since=...&limit=...` — Stores scrubbed client crash/error reports in `ERRORS` KV (30-day TTL, `204` response) and reads them back when `x-atlas-errors-key` matches `ERRORS_READ_KEY`.
- Default `POST /` — Conversational Atlas Coach chat backed by Gemini (`MODELS` fallback chain).

## Per-install daily caps & rate limits

In-memory burst protection caps any client key at `20` requests per `60` seconds (`429 rate_limited`). Per-install UTC daily caps stored in `ERRORS` KV (`cap:<installId>:<YYYY-MM-DD>`):

| Scope | Daily cap | Actions sharing scope |
| --- | --- | --- |
| `chat` | `60` / day | Default coach chat `POST /` |
| `review` | `40` / day | `action: "review"` |
| `note` | `12` / day | `action: "note"` |
| `identify` | `20` / day | `action: "identify"` and `action: "identify-machine"` |

## Bindings

| Name | Type | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | secret | Gemini API authentication for chat, review, note, and vision identify routes. Never stored in source. |
| `ERRORS` | KV namespace | Client error reports and per-install daily quota counters (`2b784896c1a9458ebe26f227c6774193`). |
| `ERRORS_READ_KEY` | plain text | Required in `x-atlas-errors-key` for `GET /errors`. Never stored in source. |
| `AI` | Workers AI | Retained binding on the script metadata; generation calls go to Gemini over HTTPS. |

## Deploying

Always upload `meta.json` alongside `worker.js` so `keep_bindings` preserves `GEMINI_API_KEY` and `ERRORS_READ_KEY` and `observability` remains enabled:

```bash
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/<account>/workers/scripts/ppl-coach" \
  -H "Authorization: Bearer <api token>" \
  -F 'metadata=@meta.json;type=application/json' \
  -F 'worker.js=@worker.js;filename=worker.js;type=application/javascript+module'
```

`meta.json`:

```json
{
  "main_module": "worker.js",
  "compatibility_date": "2026-12-20",
  "compatibility_flags": [],
  "bindings": [
    { "type": "ai", "name": "AI" },
    { "type": "kv_namespace", "name": "ERRORS", "namespace_id": "2b784896c1a9458ebe26f227c6774193" }
  ],
  "keep_bindings": ["secret_text", "plain_text"],
  "observability": {
    "enabled": true,
    "head_sampling_rate": 1,
    "logs": { "enabled": true, "head_sampling_rate": 1, "persist": true, "invocation_logs": true }
  }
}
```

## Post-deploy smoke checks

1. `GET /health` returns `version: "1.10.2"` and `ok: true`.
2. `POST {"action":"media","exerciseId":"pa_1_std"}` returns a verified media match.
3. `POST {"action":"identify", ...}` with a small JPEG and 3 catalogue names returns closed-set `matches` or `notInCatalogue: true`.
4. `POST {"action":"identify-machine", ...}` with a small JPEG returns `{ "ok": true, "name": "...", "nothingClose": false }` (or `nothingClose: true` on non-equipment).
5. `POST {"action":"error", ...}` returns `204` and appears in `GET /errors` with `x-atlas-errors-key`.
