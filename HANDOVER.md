# Atlas `1.10.6` Handover

Base build: `1.10.5` (`index.html` SHA-256 `043d0c5be3f184a6e2caef6c016d2d8a5497b3f1282834108600acd741880077`)

## Version & Integrity Pins

| File | Pin | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.10.6` |
| `index.html` | Byte size | `1658869` |
| `index.html` | SHA-256 (`EXPECTED` in `.github/workflows/ios.yml`) | `a2c7e21386e0d746e27a38e1ab5c424d0b7f63dc44fd9b642c3cb17a81e6f5dc` |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.10.6` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` | `'1.10.6'` / `'67'` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.10.6` / `67` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.10.6"` / `60` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.10.6'` / `'60'` |

## Summary of `1.10.6` Changes

1. **Start button and live elapsed timer on the Train screen**:
   - Removed the `90s` quick-rest pill from `#train-quick-strip` while keeping `#rest-dock`, per-card rest buttons, and Settings `Quick-Rest` untouched.
   - Added `#train-start-btn` (`data-action="start-workout"`) at the far left of `#train-quick-strip` before `Fresh Track` when `!state.sessionStartedAt`; once `state.sessionStartedAt` is set (by pressing Start or checking a set), the Start pill is omitted completely.
   - Added `#hdr-live-timer` in `.brand-stats` above `#hdr-eta`, counting up every second from `state.sessionStartedAt` via `formatIntervalPlanClock` (`MM:SS` under 1h, `HH:MM:SS` at 1h+), while `#hdr-eta` (`~Nm left` / `Lift Complete`) sits directly beneath it and stays visible.
   - `syncSessionLiveTimerLoop()` runs a single `1000 ms` interval only while `state.sessionStartedAt` is active, `activeTab === "train"`, and `!document.hidden`, halting immediately when the workout finishes/clears, the user switches tabs, or the page hides, and resuming accurately from `state.sessionStartedAt` on tab return, `visibilitychange`, `pageshow`, or full reload.

2. **Reopen a workout where you left off (`state.lastInput`)**:
   - Added `lastInput: null` to `createDefaultState()` and `sanitizeLastInput(p.lastInput)` in `hydrateState()` (`{ variantId, idx, kind, at, workoutId, cycleId, dateKey }`), keeping `state.version` at `8` under `ppl_ab_recomp_state_v8`.
   - `recordLastInputForSet` updates `state.lastInput` inside the set row `input`, `change`, `copy-prev` (`kind: "typed"`), and `toggle-set` (`kind: "ticked"`) handlers, and clears `lastInput = null` on `commitSessionLog`, `clear-day`, `applyCommittedOnboardingPayload(..., true)`, `executeCycleSwitch(..., true)`, and `reset-all`.
   - On launch after `renderAll()`, once `#welcome-splash` is gone (via `onWelcomeSplashFinished` or `MutationObserver`), if `lastInput` belongs to today's active cycle and workout, no user interaction (`pointerdown`/`touchstart`/`wheel`/`keydown`) occurred first, and no overlay/scroll-lock is active, a bounded `requestAnimationFrame` check (`<= 650 ms`) scrolls the target `.set-row` cleanly into view once (`block: "center", behavior: "auto"`) and never touches scroll again. Stale or mismatched `lastInput` records are silently cleared.

3. **Checking an empty set fills load and reps from last time**:
   - Unlogged set rows initialize empty (`{ kg: "", reps: "", done: false }`) in `getLogsForVariant` and clear cleanly after `commitSessionLog` while preserving `Prev` chips and placeholders from `state.benchmarks`.
   - When `toggle-set` transitions `done: false -> true` and `isFeatureVisible("autoFillPrev")` is enabled, empty `kg` and `reps` fields fill independently from `pvT[tIdx]` (or `pvT[pvT.length - 1]` if Set `tIdx` exceeds last session's set count) through `applyCanonicalValueThroughSetField` — converting canonical `kg` to the exercise's effective display unit (`kg` or `lb`) on screen while keeping canonical `kg` in `state.logs`. Typed values are never overwritten, exercises with no previous session never invent values, and unchecking a set leaves the filled numbers intact and editable.

4. **Visible Features switch (`autoFillPrev`)**:
   - Added `autoFillPrev` (`"Auto-fill Sets from Last Time"`) to `VISIBLE_FEATURE_DEFS` under `"Train Screen"` and `createDefaultVisibleFeatures()` (`true` by default for new and existing saves), persisted in `state.visibleFeatures.autoFillPrev`.

5. **What's New & QA Gate (`qa/tests/v1106.spec.js`)**:
   - Prepended the `1.10.6` `WHATS_NEW` entry under `features` with the three exact sentences.
   - Added `qa/tests/v1106.spec.js` covering `[54]`–`[61]`.

## Verification & Local Gate Commands

All inline scripts in `index.html`, `worker/worker.js`, and every Playwright spec (`checklist-a`, `checklist-b`, `photo-id`, `surfaces`, `v1101`–`v1106`) passed syntax, behavioral (`[1]`–`[61]`, `[S1]`–`[S7]`), mutation (`[54]`–`[61]` fail when reverted), NUL-byte, and SHA-256 pin verification.

To run the full headless Chromium Playwright gate and coverage report locally before pushing:

```bash
cd qa
npm ci
npx playwright install chromium
npm test
npm run coverage
```

To deploy the updated Cloudflare Worker (`1.10.6`):

```bash
cd worker
npx wrangler deploy
```
