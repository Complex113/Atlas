# Atlas `1.11.10` Handover

## Version & Integrity Pins

| File | Pin / Field | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.10` |
| `index.html` | `WHATS_NEW[0].version` | `"1.11.10"` |
| `index.html` | Byte size | `1805842` bytes |
| `index.html` | SHA-256 | `aab5f50652f1a78aa54f621f6119ac88a5e0a02aaf2a23e8db8cca7f367ecdb4` |
| `coach-shell.swift` | SHA-256 (locked, untouched) | `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd` (`27,313` bytes) |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.11.10` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` / `EXPECTED` | `'1.11.10'` / `'78'` / `aab5f50652f1a78aa54f621f6119ac88a5e0a02aaf2a23e8db8cca7f367ecdb4` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.11.10` / `78` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.11.10"` / `71` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.11.10'` / `'71'` |

## Summary of `1.11.10` Changes

1. **Coach Typed-Question Fix, Call-Site Verification & Send Resilience (`index.html`, `qa/tests/v11110.spec.js` `[127]`)**:
   - Replaced the undefined `addThousandsCommas(formatCleanNumber(volRounded))` call in `formatSnapshotBestSetSummary` with the existing `formatCleanWithCommas(volRounded)` helper (and replaced the latent undefined `formatMMSS(cdSec)` call in `cancel-cardio-confirm` with `formatCardioLiveClock(cdSec)` so every helper call site across `index.html` resolves cleanly), keeping the `best set today` snapshot summary shape intact (`S3 1,022.5 lb x 12 (heaviest load 1,022.5 lb, set volume 12,270 lb)`).
   - Wrapped `coachSend` in a synchronous `try/catch` and unified asynchronous `settleCoachSend` handler so any exception in payload construction or network/server failure clears `coachBusy = false`, removes `.coach-typing`, replaces it with a single plain error coach bubble (`"The message could not be sent. Try again."`), and re-enables `#coach-send` so subsequent messages send immediately without reloading.
2. **Exercise Card Setup Note Auto-Commit & Storage Failure Guard (`index.html`, `qa/tests/v11110.spec.js` `[128]`)**:
   - Added `commitExerciseNote` and wired `#note-inp-<variantId>` to commit on `focusout` (`blur`), on `Enter`, on the `Save` button, and when closing via the `Note` pill, persisting `state.exerciseNotes` across reloads without silently discarding typed notes.
   - Guarded storage failures (`!saveState()`) so an uncommittable note never looks committed: `.note-editor` remains open with the user's typed text intact and renders an inline `role="alert"` status line (`"Note could not be saved — device storage is full."`).
3. **Unified Statistics `VOLUME LIFTED`, `Avg`, and `Best` Path (`index.html`, `qa/tests/v11110.spec.js` `[129]`)**:
   - Removed the premature integer-kilogram `Math.round(totalTonnage / filtered.length)` in `computeAnalytics` and routed `VOLUME LIFTED`, `Avg`, and `Best` in `renderStatsView` through the single `formatSessionTonnage` conversion and rounding path (`kgVolumeToUnitDisplayNum` -> `formatCleanWithCommas`), guaranteeing character-for-character equality on single-session logs (`12,270 lb` in American, `5,565.6 kg` in Metric) and exact multi-session means in both unit systems.

## Gate Suite (`136` Checks Across `21` Spec Files)

- Numbered checks `[1]` through `[129]` plus standing surface checks `[S1]` through `[S7]` (`136` total).
- Run per file from `qa/` against `http://127.0.0.1:8811`:
  `cd qa && npx playwright test tests/v11110.spec.js tests/v1119.spec.js tests/v1118.spec.js tests/v1117.spec.js tests/v1106.spec.js --reporter=list`
