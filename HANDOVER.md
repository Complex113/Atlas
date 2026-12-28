# Atlas `1.11.8` Handover

## Version & Integrity Pins

| File | Pin / Field | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.8` |
| `index.html` | `WHATS_NEW[0].version` | `"1.11.8"` |
| `index.html` | Byte size | `1791449` bytes |
| `index.html` | SHA-256 | `17c5fd045b2946ad06135b62cf1752d1139422ac1f6a7124d120b11f142a6512` |
| `coach-shell.swift` | SHA-256 (locked, untouched) | `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd` (`27,313` bytes) |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.11.8` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` / `EXPECTED` | `'1.11.8'` / `'76'` / `17c5fd045b2946ad06135b62cf1752d1139422ac1f6a7124d120b11f142a6512` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.11.8` / `76` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.11.8"` / `69` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.11.8'` / `'69'` |

## Summary of `1.11.8` Changes

1. **Coach Grounding on User's Own Log (`index.html`, `worker/worker.js`, `v1118.spec.js` `[123]`)**:
   - Added a top-anchored `Current session logged lifts` block in `buildCoachSnapshot()` listing every exercise (including swapped variants) with ticked `done` sets, set counts, and exact `S1 <load> x <reps>` values, recorded full per-set `sets` arrays on `state.history[].setDetails` in `finishSession`, enriched `Recent sessions (newest first):` with per-lift set details, and removed the 14-day cutoff and 0-set noise from `buildRecentLiftsSnapshotBlock()`.
   - Updated `SYSTEM_PROMPT` and Worker log-recall guardrails (`extractSnapshotLoggedHistory`, `analyzeCoachQuestion`, `extractQuestionGuardContextNote`, `evaluateCoachReplyGuard`) so sets ticked in the active session and saved sessions are treated as real logged history across exact lift names and movement families (`"bench"` -> barbell, dumbbell, machine, or Smith horizontal/incline/decline chest presses), reporting actual weights, rep counts, set counts, lift titles, and session/date without claiming no prior session or baseline while preserving `NUMBERS: TARGET VS HISTORY` (`[72]`, `[74]`) and zero-history / multi-part guards (`[115]`).
2. **Unified `aria-pressed` State Across Every Segmented Control (`index.html`, `v1118.spec.js` `[122]`)**:
   - Standardized every segmented control and mutually exclusive option track across Guided Setup, Train (`pick-workout`, `liss-mode`, `liss-dur`, `select-variant`, `choose-cycle`, Plate sheet `set-bar-kg`), Cardio (`cardio-pick-tier`, `cardio-history-range`, `cardio-quick-pick-draft`), Statistics (`stats-range`, `stats-lift-filter`, `log-filter`), Tools (`set-bar-kg`, `interval-preset`, `hrz-mode`, `set-profile-sex`, `set-health-flag`), CSV conflict policy, and Settings (`set-theme-preset`, `set-glass`, `set-app-icon`, `set-unit-system`, `set-lifter-goal`, `set-shift`, `set-density`, `set-weekly-goal`, `set-rest-scale`, `set-quick-rest`) on `aria-pressed="true"` / `"false"`, synced immediately inside `animateSeg` and all in-place DOM updaters and persisted across reloads with zero visual changes.
3. **Full-Width Workout Subtitle Row in `.brand-card` Header (`index.html`, `v1118.spec.js` `[121]`)**:
   - Converted `.brand-top` to a deterministic 2-row CSS Grid (`minmax(0, 1fr) auto`) placing `#hdr-brand-sub` on its own full-width row (`grid-column: 1 / -1`) below the single-line `Atlas + PWA` and `.brand-stats` row, rendering workout titles (`Push A • Standard Track`, `Push A • Low-Fatigue Day`, etc.) whole without truncation alongside five-digit pound totals (`12,270 lb`) across `390`, `375`, and `320` pixels with invariant header height across `0 lb`, `1,000 lb`, and `12,270 lb`.
