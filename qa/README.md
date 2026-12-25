# Atlas checklist gate

The deterministic half of QA. Every item on the standing checklist is one Playwright test that drives the real app at 390 px and checks three things: the value in the field, the exact sentence the app shows, and where that sentence painted.

It adds tests and CI only. It never changes the app, bumps a version or deploys anything, and it is a separate workflow from the iOS and Android builds so a red test cannot block a binary.

## Run it

```bash
cd qa
npm install
npx playwright install chromium      # once
npx playwright test
```

Local runs use the machine's Chrome if you set `PW_CHANNEL=chrome`; CI uses Playwright's own Chromium.

## Read the result

- The console prints one line per checklist item: `PASS  [14] set rows: the warning sits under the row he is in`.
- On GitHub: **Actions → QA Checklist → the run → Summary**. That table has the item number, the check and pass/fail, and the coverage count.
- `qa/coverage/coverage.md` and `coverage.json` list every control in the app against whether any test asserts on it. The gap list is the point: a control with no assertion is where the next regression will live.

## Layout

| Path | What it is |
| --- | --- |
| `tests/checklist-a.spec.js` | checklist items 1–10 |
| `tests/checklist-b.spec.js` | checklist items 11–20 |
| `tests/surfaces.spec.js` | coach switches, interval timer, onboarding, console, units, coach drawer, set check |
| `tests/helpers/atlas.js` | the only place that drives the UI |
| `global-setup.js` | enumerates every control in the app into `coverage/universe.json` |
| `reporters/atlas-reporter.js` | per-item lines, the job summary, and the coverage report |
| `tools/serve.mjs` | static server for the repo root, no dependencies |

## Writing a new test

Follow the conventions in the existing files: the checklist number in the title, `cover(info, [...])` for the controls you assert on, and assertions on value + sentence text + sentence geometry. Never loosen an assertion to make a red test green; `TABLE` and `messageFor` in `index.html` decide which side is wrong.
