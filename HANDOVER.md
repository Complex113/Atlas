# Atlas `1.11.6` Handover

## Version & Integrity Pins

| File | Pin / Field | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.6` |
| `index.html` | `WHATS_NEW[0].version` | `"1.11.6"` |
| `index.html` | Byte size | `1773217` bytes |
| `index.html` | SHA-256 | `ea3aa0cba42d14c9d036bbce8c3a89191062d42b5d9b5d65bb1a180d87378879` |
| `coach-shell.swift` | SHA-256 (locked, untouched) | `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd` (`27,313` bytes) |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.11.6` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` / `EXPECTED` | `'1.11.6'` / `'74'` / `ea3aa0cba42d14c9d036bbce8c3a89191062d42b5d9b5d65bb1a180d87378879` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.11.6` / `74` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.11.6"` / `67` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.11.6'` / `'67'` |

## Summary of `1.11.6` Changes

1. **What's New history track-wording cleanup (`index.html`, `v1104.spec.js`, `v1106.spec.js`, `v1116.spec.js`)**:
   - Rewrote the only two historical `WHATS_NEW` lines still containing `"shift"` (`1.10.3` `"The edit sheet no longer moves when a message appears."` and `1.4.7` `"Switching tracks mid-session no longer shows zero sets."`), leaving every other changelog entry untouched and prepending `1.11.6` (`December 27, 2026`). Zero occurrences of `"shift"` remain anywhere in `WHATS_NEW`.
2. **Deterministic app-written Atlas note (`index.html`, `worker/worker.js`, `v1116.spec.js`)**:
   - Replaced model-written coach notes with synchronous, deterministic on-device templates in `buildAppCoachNote()` / `buildWeeklyCoachNote()` (`source: "local"`), removing all `COACH_ENDPOINT` `/note` calls from `evaluateCoachNotes()` (and making `worker/worker.js` `action === "note"` deterministic as well while keeping `DAILY_CAPS.note` harmless).
   - Covered every weekly schedule state on session finish (`on-track`, `goal-impossible` at `0` days and `> 0` days clamped to `Math.min(shortfall, daysRemaining)`, `goal-met`, and `above-goal`) plus `loadjump`, `pr`, `stall`, `missed`, `deloaddue`, and `liss` with calm second-person gym-floor prose, exact singular/plural agreement, zero praise, zero exclamation marks, zero `"missed"` shaming, and updates on **every** finished session (`1st`, `2nd`, `3rd`, `4th`, `5th+`) without stopping after 3 finishes.
3. **Coach answers the actual question asked (`worker/worker.js`, `v1116.spec.js`)**:
   - Added `analyzeCoachQuestion()`, `extractQuestionGuardContextNote()`, `evaluateCoachReplyGuard()`, and `buildCoachRetryPrompt()` plus strengthened `SYSTEM_PROMPT` rules so multi-part questions answer every part, unsolicited form/setup paragraphs on non-form questions trigger an automatic 1-time re-ask with the lifter's exact question restated, and zero-history progress questions never stop at `"there is no history"` (explaining how to use today's prescribed sets, rep range, and `1 to 2 RIR` target to establish the baseline benchmark).
4. **Exercise card top hierarchy, compact pills & `320px` `Prev` column width (`index.html`, `v1113.spec.js`, `v1114.spec.js`, `v1115.spec.js`, `v1116.spec.js`)**:
   - Recomposed `.exercise-card` top into a clear hierarchy: exercise title largest (`16px` / `15px`), muscle & equipment metadata beneath it (`11px`), horizontal top-right `Swap` (`.swap-count` strictly inside `.swap-btn`) + `Edit` (`>= 44×44`), a single-line quiet prescription band (`.rx-row.rx-meta-row`: `sets × reps`, `rest`, `RIR` at `26px`/`28px` height), and a single-line compact interactive tools band (`.rx-row.card-tools-row`: `Ask Atlas`, `Plates`, `+ Note` at `28px` visual height) with unobstructed `>= 44×44` `::after` hit areas down to `320px`.
   - Restored compact `.set-num-btn` visual badge (`26×28` / `24×28` / `22×28` with `>= 44×44` `::after` hit area) and widened `Prev` (`minmax(72px/68px/64px, 1fr)`) so `"1022.5×12"` fits unclipped at `390`, `375`, and `320px` in `lb` (resolving `v1106.spec.js:476` `[63]` directly in app CSS), and fixed `#modal-header` in `v1115.spec.js:236` (`[111]`).
