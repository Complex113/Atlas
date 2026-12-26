# Atlas `1.11.3` Handover

## Version & Integrity Pins

| File | Pin / Field | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.3` |
| `index.html` | `WHATS_NEW[0].version` | `"1.11.3"` |
| `index.html` | Byte size | `1739872` bytes |
| `index.html` | SHA-256 | `8a7a1845a938ce453bcd1700d0c69c99195a0ee25fa61d810452ca005c8dd13e` |
| `coach-shell.swift` | SHA-256 (locked) | `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd` (`27,313` bytes) |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.11.3` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` / `EXPECTED` | `'1.11.3'` / `'71'` / `8a7a1845a938ce453bcd1700d0c69c99195a0ee25fa61d810452ca005c8dd13e` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.11.3` / `71` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.11.3"` / `64` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.11.3'` / `'64'` |

## Summary of `1.11.3` Changes

0. **Four-Second Welcome Splash Restored (`4.0 s` / `1.4 s` Reduced Motion)**:
   - Restored the `4.0 s` (`4040 ms` fallback timer) `#welcome-splash` choreography (`1.4 s` / `1420 ms` under `prefers-reduced-motion: reduce`), while keeping the reopen scroll synced to start ~`50 ms` after `#welcome-splash` leaves (whether automatically after `4 s` or immediately upon user tap).
1. **Splash-Dismissal Taps Never Cancel Reopen Scroll**:
   - Decoupled launch reopen-scroll cancellation from tap gestures: tapping `#welcome-splash` at any point (early, mid-hold, or during the final fade) only dismisses the splash while `animateLaunchScrollToElement` glides to `state.lastInput`.
   - Reopen-scroll cancellation now arms only after `launchScrollAnimActive` has begun and `#welcome-splash` is completely gone (`welcomeFullyGone`), responding strictly to real user scroll/drag intent (`wheel`, `>= 8 px` vertical / `>= 12 px` horizontal touch or pointer drag started post-splash, or scroll keys).
2. **Splash Consumes Taps Throughout Its Entire Hold & Dismissal Fade**:
   - Kept `#welcome-splash` active in `isWelcomeSplashCurrentlyUp()` across the entire keyframe fade and `.is-fast-exit` transition until `.is-gone` is applied, holding capture-phase gesture swallowing across `pointerdown`, `touchstart`, `mousedown`, `pointerup`, `touchend`, `mouseup`, and `click` so no tap can reach `Start`, `#trig-workout`, or any control underneath.
3. **Confirmations and Warnings Open as Centred Pop-Ups (Not Bottom Sheets)**:
   - Added `isConfirmModalKind()` and `#modal-portal.is-confirm-dialog` styling (`align-items: center; justify-content: center; background: rgba(3, 7, 15, 0.54); backdrop-filter: blur(4px)`), keeping the underlying screen clearly visible and gently dimmed with a centred pop-up card (`max-width: min(400px, calc(100vw - 24px))`) and side-by-side `>= 44 px` action buttons fitting completely inside `320 px` viewports.
   - Removed legacy `.classList.remove("is-centered")` overrides on `swap-confirm`, `edit-confirm`, and `cycle-switch-confirm`, and converted inline 2-tap destructive warnings (`clear-day-confirm`, `restore-day-confirm`, `restore-program-confirm`, `delete-snapshots-confirm`, `reset-all-confirm`, `discard-cardio-draft-confirm`, `cancel-cardio-confirm`) into centred confirmation pop-up cards while leaving full pickers and sheets untouched.
4. **Remaining 11 Controls Raised to `>= 44 × 44` (Real `elementFromPoint` Hit Areas & Zero Scale Shrink)**:
   - `.set-num-btn` (`z-index: 3`, `::after { inset: -8px -16px }`), `.how-to-btn` (`28 px` pill, `14 px` corner gap, `::after { inset: -10px -4px }`), `.glass-close-btn` (`44 × 44` across `#coach-close`, `#sheet-workout` close, and `.modal-hdr` close, including `<= 359 px`), `#island-toast-close`, `#scroll-top-btn`, `#sheet-deload-btn`, `.liss-equip-manage-btn` (`+ Add Machine`), `.seg-track.liss-mode-track .seg-btn`, and `[data-action="liss-dur"]` (`15m` / `20m` / `Custom`) all clear `>= 44 × 44` from frame 1.
5. **Coach Rest Answers Match the Card's Printed Rest Badge**:
   - Updated `buildCoachSnapshot()` in `index.html` to emit `Math.round(ex.restSec * state.restScale)` in every `SLOT` header and added `extractSlotRestContextNote()` + `SYSTEM_PROMPT` rules in `worker/worker.js` so rest questions for today's lifts lead with the exact printed card rest figure without contradictory `"two to three minutes"` general ranges.
6. **Single-Row Paused Quick-Strip at `840 px` Wide**:
   - Styled `#view-train.is-active .train-command-stack #train-quick-strip[data-paused="1"]` at `840–1199 px` with `flex-wrap: nowrap`, `gap: 4px`, `84 px` `Resume`, `>= 48 px` `Reset`, `>= 44 px` `Track` and `Warm-Up`, and `11 px` (`--fs-caption2`) labels — fitting all 4 controls on 1 row clear of `#exercise-deck`.
