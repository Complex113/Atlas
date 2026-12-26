# Atlas `1.11.1` Handover

Base build: `1.11.0` (`dba709c4088fca982ca96e883317c36d4e2b7ee8`, `index.html` SHA-256 `cf7ac27174c711b692a42fc259c9b91a77187337daacbd4978c463b423ee6336`, `1,694,370` bytes)

## Version & Build Pin Matrix

| File | Key | Value |
| :--- | :--- | :--- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.1` |
| `index.html` | `WHATS_NEW[0].version` | `"1.11.1"` |
| `index.html` | Byte size | `1,709,682` bytes |
| `index.html` | SHA-256 (`EXPECTED` in `.github/workflows/ios.yml`) | `86502f48c8922bc28052edb083a1238698635c96bbc6cb70a1396c692fbc54c0` |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.11.1` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` | `'1.11.1'` / `'69'` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.11.1` / `69` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.11.1"` / `62` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.11.1'` / `'62'` |

## Summary of `1.11.1` Changes

1. **Paused Session `Reset` Control (`#train-quick-strip` + `#modal-portal`)**:
   - Added `#train-reset-btn` (`data-action="open-reset-session"`) beside `Resume` strictly while `state.sessionStartedAt && state.sessionPausedAt` (absent before `Start` and absent while running), keeping `#train-quick-strip` on a single non-overflowing row at `390`, `375`, and `320` px in both unit systems while preserving `.is-session-pill` geometry at `390` px (`[66]`, `[67]`).
   - Added in-app confirmation modal `reset-session-confirm` (same `#modal-portal` architecture as `finish-confirm`, zero `window.confirm()`). Confirming clears only `sessionStartedAt`, `sessionPausedAt`, and `sessionPausedMs` (returning `#hdr-live-timer` to `00:00` and restoring `Start`) while leaving `state.logs`, done ticks, and `Prev` untouched. Cancelling leaves the paused clock and pills unchanged.
2. **Animated Mid-Workout Launch-Resume Scroll**:
   - Replaced the instant `scrollIntoView` jump with a `450 ms` cubic ease-out `requestAnimationFrame` scroll animation landing with the target `.set-row` centred in the viewport (`prefers-reduced-motion: reduce` jumps immediately).
   - Fixed splash-dismiss tap cancellation (ignoring the initial tap that dismisses `#welcome-splash` while immediately stopping on any post-splash `pointerdown`, `touchstart`, `touchmove`, `wheel`, or `keydown` interaction) and set `history.scrollRestoration = "manual"` when a valid today-candidate exists.
3. **Prescribed-Target Autofill & Switch Rename**:
   - Updated `toggle-set` so ticking a row with `isFeatureVisible("autoFillPrev")` enabled fills empty Load and empty Reps strictly from that set's grey prescribed target (`linear`, `wave`, `deload`, or the card's numeric rep target) and leaves any field without a grey number empty—never copying from `Prev`. When the switch is off, zero autofill occurs across all modes.
   - Renamed the `autoFillPrev` Visible Features switch to **Auto-fill Sets from Target** (*"Checking an empty set fills load and reps from the grey target"*) and aligned the Worker coach system prompt.
4. **Deterministic In-App `ATLAS REVIEW` Card**:
   - Removed the post-session Worker network request from `commitSessionLog` and replaced it with canonical structured review state (`structured: true`) built synchronously from `state.logs` and the committed history entry (including flushing `pendingPickWorkoutId` when finishing a workout opened via the cycle panel and subtracting paused time from `durationMin`).
   - Rendered the five deterministic parts at display time from canonical kilograms (`<Workout> · <done> of <total> sets[ · <min> min]`, programme-order exercise lines or `<Exercise>: no complete sets`, optional `Also logged:` half-logged count clause, `Session volume: <total> <unit> from <N> <set|sets>.` from complete sets only, and fixed closing line `Saved to your training log.`), preserving exact typed pound values (`40 lb` -> `40 lb`) and instant unit switching while retaining legacy prose/parts fallback (`[69]`).
5. **QA Gate & Checklist Fixes (`[61]`, `[67]`, `[78]`)**:
   - Fixed `[67]` (`0 px` `.rx-pill` overflow by removing `-2px` horizontal pseudo-element bleed on `.rx-pill::after` and scoping `::after` strictly to `button.rx-pill::after`).
   - Fixed `[78]` (`>= 44×44 pt` effective tap area across `manual-card-rest`, `toggle-ex-note`, `jump-plates`, `.note-box`, `.how-to-btn`, `.set-num-btn`, `button.prev-btn`, `.swap-btn`, `.edit-ex-btn`, `#island-toast .toast-close-btn`, and inline banner actions) and updated the `1.11.0` `WHATS_NEW` line to accurately state `"with 44-point tap areas across every control."`
   - Updated `[61]` (plus `[54]`, `[56]`, `[57]`, `[58]`, `[59]`, `[75]`) in `qa/tests/v1106.spec.js` and added `qa/tests/v1111.spec.js` (`[80]`–`[83]`).

## Out-of-Scope Single-Pass Observations (Recorded per `1.11.1` Rule — Untouched in Code)

Per Ahmed's scope rule for `1.11.1`, the following items were reported by only a single pass (or deliberately kept) and were left untouched in code for future investigation:
- **Second coach question typing indicator**: One pass observed a second question in the same session leaving the reply bubble on a typing indicator at 2, 9, 24, and 30 s with no console error.
- **840 px Warm-Up pill overlap**: One pass observed at exactly `840 px` viewport width that the right `14 px` of the Warm-Up pill (`x: 245..344`) sat under the left edge of the first exercise card (`x: 330`), while `600 px` and `1200 px` were clear.
- **`Prev` half-logged formatting asymmetry (deliberately kept)**: Load-only sets display as `88.2×-` and reps-only sets display as `5` with no separator; stored canonical values are accurate in both cases.
