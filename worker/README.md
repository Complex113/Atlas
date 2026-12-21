# Atlas coach Worker

The Cloudflare Worker behind the coach sheet and the exercise pictures.

- Script name: `ppl-coach`
- URL: `https://ppl-coach.ahmedkassab2009.workers.dev/`
- Shape: an ES module Worker (`export default { async fetch(request, env) }`)
- `worker.js` here is the script that is actually running. It was read back from Cloudflare on 22 Dec 2026, so it is the deployed source, not a copy of an old handover.

## What it serves

- `POST /` with `{"action":"media","exerciseId":"...","exerciseName":"..."}` returns the verified picture entry for an exercise option, or `match: null` when there is none. The catalogue is `VERIFIED_EXERCISE_MEDIA`, mapped to option ids by `VARIANT_ID_TO_MEDIA`.
- `GET /media?id=...&name=...` is the same lookup for a plain link.
- `POST /` with `{"action":"error", ...}` writes one scrubbed report to the `ERRORS` KV namespace with a 30-day TTL and returns 204.
- `GET /errors?since=...&limit=...` reads those reports back. It needs the `x-atlas-errors-key` header and is refused with 401 without it.
- Any other `POST` is coach chat: it calls the Gemini API with `GEMINI_API_KEY` and returns the reply.
- Requests are origin-checked against `https://ppl-recomp.pages.dev` (any `*.ppl-recomp.pages.dev` subdomain is allowed), so the page can call it and other sites cannot.

## Bindings, by name

| Name | Type | What it is for |
| --- | --- | --- |
| `GEMINI_API_KEY` | secret | Coach chat. Never in this file. |
| `ERRORS` | KV namespace | Error reports. Namespace `2b784896c1a9458ebe26f227c6774193`. |
| `ERRORS_READ_KEY` | plain text | The value `GET /errors` must receive in `x-atlas-errors-key`. Not in this file. |
| `AI` | Workers AI | Declared on the script, but the current code does not reference it. Chat goes to Gemini over HTTPS. |

Nothing in `worker.js` contains a key, token or namespace id. If a future change needs one, add a binding rather than a literal.

## Deploying

Observability is part of the deploy, not a setting that survives on its own: a script upload without it in the metadata turns the logs off.

```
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

`keep_bindings` is what preserves `GEMINI_API_KEY` and `ERRORS_READ_KEY` across an upload; without it they are dropped. The `AI` and `ERRORS` bindings are listed explicitly because `keep_bindings` does not cover them.

After deploying, check in this order: `POST {"action":"media","exerciseId":"pa_1_std"}` returns a match, a coach question answers, an `action:"error"` post returns 204 and shows up in `GET /errors`, and the deploy response echoes `observability` back as enabled.
