# Atlas `1.10.2` Handover

Base commit: `a8ee9964bd036236a070d5fae217aeae5687c785` (`1.10.1`)

## Version & Integrity Pins

| File | Pin | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.10.2` |
| `index.html` | SHA-256 (`EXPECTED` in `.github/workflows/ios.yml`) | `8310512220e85bb44d514899a1ae9ccf13c8e85e72aab3a3e7464752f04f502f` |
| `worker/worker.js` | `service: "ppl-coach", version` | `1.10.2` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` | `1.10.2` / `63` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.10.2` / `63` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.10.2"` / `56` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.10.2'` / `'56'` |

## Summary of Changes (`1.10.2`, Second Pass Complete)

1. **`kg` and `lb` across every screen, snapshot, chart, and export (`state.unitSystem` + `variants[mode].unit`)**:
   - Canonical storage remains kilograms everywhere (`logs`, `benchmarks`, `history`, `bodyLog`, `progression`, `plateTargetKg`, `ormWeightKg`), and rankings/comparisons sort in kilograms.
   - Per-exercise displays use the exercise's effective unit (`variants[mode].unit || state.unitSystem`), while session totals, aggregates, 1RM calculator, Plate Calculator target/subtitles, and body weight displays use `state.unitSystem` converted once from canonical kilograms (no metric `"t"` in `"lb"` mode).
   - Converted all 14 first-pass edges plus all 24 second-pass display/export/snapshot sites (`100 kg` -> `220.5 lb`).
   - Updated `worker/worker.js` `SYSTEM_PROMPT` rule `2` (line 60) to quote weights in the unit the user is working in (per-exercise unit for exercise figures, default unit for session totals).
2. **Single reserved validation line per sheet row**:
   - `settleReservedModalRows()` holds one `46px` reserved `[data-num-slot]` per `data-num-row` inside `.modal-card` when silent, hides silent sibling slots when one field speaks, and expands when multiple fields speak simultaneously.
3. **Workout bottom clearance**:
   - Reduced `#app-shell` `padding-bottom` when `#rest-dock` is down to clear `#bottom-bar` without a phantom rest-dock gap.
4. **Photo swap target propagation**:
   - `applyPhotoIdMatch` (`curTarget === "swap"`) and `commitChangeExerciseFromDraft` propagate the matched catalogue entry's `target` onto `ex.target` and clear `ex.target` when empty.
5. **Duplicate exercise name refusal**:
   - Edit Exercise and Change Exercise refuse names already used by another slot in the same workout while allowing the slot's own current name.
6. **Daily photo cap reset message**:
   - `handlePhotoIdFile` distinguishes `429` `error === "daily_cap"` and reports when today's limit resets (`resetsAt` / `00:00 UTC`), keeping `"Atlas is busy right now. Try again in a minute."` for burst `rate_limited` responses.
7. **QA harness & gate updates**:
   - Fixed `boot()` in `qa/tests/helpers/atlas.js` so `page.reload()` preserves live `localStorage` state instead of re-seeding `{ onboardingSeen: true }`.
   - Updated `[32]` in `qa/tests/v1102.spec.js` to use catalogue entry `'Seated Neutral-Grip Cable Row'`, and added `[36]` (all 24 sites `100 kg -> 220.5 lb -> 100 kg`) and `[37]` (mixed-unit session).

## Files Included in This Handover Zip

- `index.html`
- `worker/worker.js`
- `worker/README.md`
- `README.md`
- `.github/workflows/ios.yml`
- `.github/workflows/android.yml`
- `android/app/build.gradle`
- `widget/Info.plist`
- `qa/tests/helpers/atlas.js`
- `qa/tests/v1101.spec.js`
- `qa/tests/v1102.spec.js`
- `HANDOVER.md`
