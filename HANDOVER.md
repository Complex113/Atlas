# Atlas `1.11.9` Handover

## Version & Integrity Pins

| File | Pin / Field | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.9` |
| `index.html` | `WHATS_NEW[0].version` | `"1.11.9"` |
| `index.html` | Byte size | `1799537` bytes |
| `index.html` | SHA-256 | `b5c84415a7b126f11ca766dd2babf95368549a69860420492abceb53d4e2b2aa` |
| `coach-shell.swift` | SHA-256 (locked, untouched) | `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd` (`27,313` bytes) |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.11.9` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` / `EXPECTED` | `'1.11.9'` / `'77'` / `b5c84415a7b126f11ca766dd2babf95368549a69860420492abceb53d4e2b2aa` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.11.9` / `77` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.11.9"` / `70` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.11.9'` / `'70'` |

## Summary of `1.11.9` Changes

1. **Coach Grounding for Progress, Best-Set, and Generic Movement (`"press"`) Questions (`index.html`, `worker/worker.js`, `qa/tests/v1118.spec.js` `[123]`)**:
   - Enriched `buildCoachSnapshot()` with per-lift `best set today` facts (comparing load and set volume `load x reps` in the active unit) and replaced misleading `trend: no history yet` when sets are ticked `done` in the open workout with `trend: active session logged today (no earlier saved session before today to compare against)`.
   - Extended `extractSnapshotLoggedHistory`, `matchLoggedEntriesForQuestion`, `analyzeCoachQuestion`, `extractQuestionGuardContextNote`, and `evaluateCoachReplyGuard` in `worker/worker.js` so progress, best-set, and generic movement-word queries (`"press"`) read active-session logged sets alongside saved history, prioritise logged presses over unlogged slots, state today's logged weights and reps before noting when no earlier session exists to compare against (never claiming no history or baseline when sets are logged), and name the actual best set (`1,022.5 lb x 12`). Extended existing check `[123]` in `qa/tests/v1118.spec.js`.
2. **Persisted Statistics Time Range Across Reloads & Restores (`index.html`, `qa/tests/v1119.spec.js` `[124]`)**:
   - Added `statsRangeDays` (`0` = All Time, `30` = Last 30 Days, `7` = Last 7 Days) to `createDefaultToolPrefs()` and `sanitizeToolPrefs()`, saved on tap in `[data-action="stats-range"]`, and synced across boot, `renderStatsView()`, backup restores, and factory resets while preserving `All Time` default on fresh profiles and exact single `aria-pressed="true"` state.
3. **Backup Vault `Last backup:` Reflects On-Device Snapshots & File Exports (`index.html`, `qa/tests/v1119.spec.js` `[125]`)**:
   - Added `resolveLatestBackupInfo()` checking both `state.lastBackupAt` (JSON file exports) and verified on-device snapshot slots in `SNAP_INDEX_KEY` (manual snapshots, pre-factory-reset snapshots, post-session/restore/import snapshots) so `Last backup:` reads `Never` only when no backups exist, and immediately names the most recent backup with its timestamp before and after reload.
4. **Reserved Live Session Clock Line in `.brand-stats` (`index.html`, `qa/tests/v1119.spec.js` `[126]`)**:
   - Reserved `#hdr-live-timer`'s layout line from launch (`#hdr-live-timer.hidden { display: block !important; visibility: hidden !important; pointer-events: none; }`) matching `#hdr-eta`, eliminating the `+2.39 px` (`390px`) to `+11.3 px` (`320px`) header card growth on the first set tick so tapped set rows move `0.00 px` at `390`, `375`, and `320` pixels (and `[84]`, `[117]`, and `[121]` all pass with `0 px` drift).

## Gate Suite (`133` Checks Across `20` Spec Files)

- Numbered checks `[1]` through `[126]` plus standing surface checks `[S1]` through `[S7]` (`133` total).
- Run per file from `qa/` against `http://127.0.0.1:8811`:
  `cd qa && npx playwright test tests/v1119.spec.js tests/v1118.spec.js tests/v1112.spec.js tests/v1106.spec.js --reporter=list`
