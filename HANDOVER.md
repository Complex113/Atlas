# Atlas `1.11.7` Handover

## Version & Integrity Pins

| File | Pin / Field | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.7` |
| `index.html` | `WHATS_NEW[0].version` | `"1.11.7"` |
| `index.html` | Byte size | `1780126` bytes |
| `index.html` | SHA-256 | `5fd044a1b9f3f87de0ed68ae2754ad0de2e5be530695d7590a025f6f2b2503ec` |
| `coach-shell.swift` | SHA-256 (locked, untouched) | `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd` (`27,313` bytes) |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.11.7` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` / `EXPECTED` | `'1.11.7'` / `'75'` / `5fd044a1b9f3f87de0ed68ae2754ad0de2e5be530695d7590a025f6f2b2503ec` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.11.7` / `75` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.11.7"` / `68` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.11.7'` / `'68'` |

## Summary of `1.11.7` Changes

1. **Unclamped Session Volume & Clean 5-Digit+ Header Layout (`index.html`, `v1117.spec.js` `[117]`)**:
   - Decoupled session/exercise volume formatting (`kgVolumeToUnitDisplayNum`) from single-set `MAX_LOAD_DISPLAY = 9999` load clamping (`kgNumToLbDisplayNum`), so five- and six-digit pound totals (`1022.5 lb × 12 = 12,270 lb`) render in full with thousands separators while single-set Load caps and canonical `463.7982` kg storage remain untouched.
   - Tightened `.brand-top` / `.brand-left` / `.brand-title-row` (`flex-wrap: nowrap`) and `<=389px` / `<=359px` header spacing so five-digit+ volumes stay on one line without wrapping, overflowing, or changing header height at `390`, `375`, and `320` pixels.
2. **Single Full-Precision Session Volume Function Across All Three Surfaces (`index.html`, `v1111.spec.js` `[83]`, `v1117.spec.js` `[118]`)**:
   - Removed intermediate integer kilogram rounding (`Math.round(w * r)`) in `collectWorkoutPerformedExercises` and per-set rounded display multiplication in `buildStructuredReviewLines`.
   - Routed Train header (`#hdr-vol`), Finish confirmation modal, and `ATLAS REVIEW` card through one shared `computeSessionVolumeFromSets(setRows, unit)` function that sums canonical `kg × reps` at full precision and rounds once at the end for display (`100 lb × 10` prints `1,000 lb` on all three surfaces; `1022.5 lb × 12` prints `12,270 lb` on all three surfaces).
3. **Four-Digit Load (`1022.5`) Fits Load Input Focused and Blurred at 390 / 375 / 320 (`index.html`, `v1117.spec.js` `[119]`)**:
   - Widened the `Load` grid track (`76px` at `>=390px`, `74px` at `<=389px`, `70px` at `<=359px`) and set `.set-row .glass-input { padding: 0 2px; font-size: 16px; letter-spacing: -0.015em; }`, keeping `1022.5` unclipped (`scrollWidth <= clientWidth + 1`) while focused and blurred at `390`, `375`, and `320` while keeping `44px` row height, `>=16px` input font floor, and unclipped `1022.5×12` `Prev` at `320`.
4. **Onboarding `weeklyGoal` Preserved on Skip (`index.html`, `v1115.spec.js` `[104]`)**:
   - Tracked `daysChosen`, `expChosen`, and `equipChosen` in `onboardingDraft`, persisting chosen `weeklyGoal` immediately on Step 2 and preserving all answered steps inside `skipOnboardingToDefaultPpl()` while keeping all-Skip Step 1 defaults (`General fitness`, `4` days/week, `ppl`) intact.
5. **Cardio `Finish & save` Disabled Under 1 Minute When Activity Selected (`index.html`, `v1117.spec.js` `[120]`)**:
   - When an activity is selected on a new session (`< 60s`), `#cardio-derived-banner` displays `"A cardio session needs at least a minute"` immediately from `00:00`, and `#cardio-save-btn` renders in a quiet disabled state (`disabled`, `aria-disabled="true"`, no `data-action` bound). At `01:00` (`>= 60s`), the banner clears and `#cardio-save-btn` enables cleanly as `Finish & save • 01:00`. The no-activity message `"Choose an exercise above to finish and save."` remains intact.
6. **44×44 Hit Areas on Plain Prescription Chips and Set Numbers (`index.html`, `v1115.spec.js` `[106]`, `v1116.spec.js` `[116]`)**:
   - Added `min-width: 46px` and `span.rx-pill::after` (`top: -12px; bottom: -10px; left: 0; right: 0`) so both plain `26px`-tall prescription chips (`4 × 6-8` and `1-2 RIR`) clear `>= 44 × 44` hit dimensions without changing drawn `26px` height or triggering `scrollWidth` overflow.
   - Compensated `.set-num-btn::after` for its `1px` border (`padding-box` containing block) across `390`, `375`, and `320` (`46–48px × 48px` unclipped hit area while keeping `26.0px` drawn width at `390`).
