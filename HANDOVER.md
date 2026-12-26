# Atlas `1.11.2` Handover

## Version & Integrity Pins

| File | Pin / Field | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.2` |
| `index.html` | `WHATS_NEW[0].version` | `"1.11.2"` |
| `index.html` | Byte size | `1718005` bytes |
| `index.html` | SHA-256 | `b5a85246847d7ef6baa6e32da6e725120bbd0ae8535ccf18a2bbb7959d8bf210` |
| `coach-shell.swift` | SHA-256 (locked) | `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd` (`27,313` bytes) |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.11.2` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` / `EXPECTED` | `'1.11.2'` / `'70'` / `b5a85246847d7ef6baa6e32da6e725120bbd0ae8535ccf18a2bbb7959d8bf210` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.11.2` / `70` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.11.2"` / `63` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.11.2'` / `'63'` |

## Summary of `1.11.2` Changes

1. **Set Tick / Untick Holds Scroll Still**:
   - Transfer `window.scrollY` <-> `#app-shell.scrollTop` seamlessly whenever `body.has-active-rest` transitions on or off, preserving exact viewport coordinates for every set row while keeping `#app-shell` bounded above `#rest-dock` (`[27]` & `[43]`).
   - Removed the `scrollBy(deltaScroll)` jump inside `toggle-set` so ticking or unticking a set never moves the page.
2. **Welcome Screen Swallows First Tap While Up**:
   - Removed `pointer-events: none` from `#welcome-splash` while active and added capture-phase event swallowing across `pointerdown`, `touchstart`, `mousedown`, `pointerup`, `touchend`, `mouseup`, `click`, and `keydown` so tapping through the splash dismisses it without firing `Start` or any control underneath, then detaches cleanly once gone.
3. **Full `44 × 44` Touch Targets & Truthful What's New**:
   - Raised `.swap-btn`, `.edit-ex-btn`, `#island-toast-close`, `[data-action="rest-adj"]`, `.rest-min-btn`, compact `closeBtnHTML`, `[data-action="open-snapshot-restore"]`, and banner/modal utility buttons to `>= 44 × 44` hit boxes (and expanded `.set-num-btn::after` to `inset: -8px -15px` so even sub-360px set columns exceed `46 × 48`).
4. **`840 px` Expanded Split Layout Clearance**:
   - Adjusted `@media (min-width: 840px)` Train split to a 10-column left command rail (`1 / span 10`) + 14-column exercise deck (`11 / -1`) and enabled wrapping inside `.train-command-stack #train-quick-strip` so the Warm-Up pill never collides with `#exercise-deck` at `840 px`, while preserving `600 px` and `1200 px` layouts.
5. **Paused Quick-Strip Single-Row Fit (`390`, `375`, `320 px`)**:
   - Compacted paused secondary quick-strip pills (`#train-quick-strip[data-paused="1"]`, hiding decorative secondary SVGs while keeping every pill `>= 44 × 44`) so `Resume`, `Reset`, `Fresh Track` / `12h-Shift ON`, and `Warm-Up` stay on one row with `0 px` overflow at `390`, `375`, and `320 px`.
6. **Immediate Reopen Scroll After Splash & Deterministic Test `[81]`**:
   - Shortened `#welcome-splash` auto-clear from `4.04s` to `1.16s` (`0.66s` under reduced motion), triggered `notifyWelcomeSplashDone()` immediately on early tap-dismiss without `onLaunchUserCancelInput` false-cancelling the scroll, and updated `qa/tests/v1111.spec.js` `[81]` to sample actual `scroll` frames deterministically.

## Out-of-Scope Observation Left Untouched

- Cycle panel "Up Next" advance while a session is running (single-pass observation, deferred per build brief).
