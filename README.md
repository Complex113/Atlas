# Atlas (`v1.11.10`)

Single-file offline-first strength, progression, and conditioning tracker (`index.html`), paired with an unsigned iOS Capacitor 9 + WidgetKit Live Activity wrapper, an Android WebView + Health Connect wrapper, a Cloudflare Worker (`worker/worker.js`) for Atlas Coach and Gemini vision photo matching, and a Playwright QA gate (`qa/`).

Live web app: `https://atlasfit.pages.dev` (previous address `https://ppl-recomp.pages.dev` is still served)
Coach & photo-match Worker: `https://ppl-coach.ahmedkassab2009.workers.dev/`

## Version pins

| File | Key | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.10` |
| `worker/worker.js` | `service: "ppl-coach", version` | `1.11.10` |
| `.github/workflows/ios.yml` | `APP_VERSION` | `1.11.10` |
| `.github/workflows/ios.yml` | `BUILD_NUMBER` | `78` |
| `.github/workflows/ios.yml` | `EXPECTED` (`index.html` SHA-256) | `aab5f50652f1a78aa54f621f6119ac88a5e0a02aaf2a23e8db8cca7f367ecdb4` |
| `widget/Info.plist` | `CFBundleShortVersionString` | `1.11.10` |
| `widget/Info.plist` | `CFBundleVersion` | `78` |
| `android/app/build.gradle` | `applicationId` / `namespace` | `com.ahmedkassab.atlas` / `com.ahmedkassab.pplrecomp` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `1.11.10` / `71` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `1.11.10` / `71` |

## Repository layout

- `index.html` — Complete single-file web application (10 training programmes, Standard & Low-Fatigue Day tracks, linear and 5/3/1 wave progression, 2011 Compendium Cardio logger, Zone 2 LISS finisher synced to Cardio, closed-set and open-set photo identification, Tools suite, Backup Vault, and single-writer numeric field engine). Persists state locally under `ppl_ab_recomp_state_v8`.
- `worker/worker.js` — Deployed ES module Cloudflare Worker (`ppl-coach`) serving verified exercise illustrations (`media`), closed-set exercise & cardio photo matching (`identify`), LISS equipment naming (`identify-machine`), live set notes (`note`), coach chat, and scrubbed client error telemetry (`error` / `GET /errors`).
- `coach-shell.swift`, `capacitor.config.json`, `App.entitlements`, `widget/` — iOS Capacitor 9 bridge (`CoachBridgeViewController`) and WidgetKit Live Activity extension (`AtlasWidgetExtension`). `coach-shell.swift` is locked at `27,313` bytes (SHA-256 `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd`) and registers `pplCoachProxy`, `atlasRest`, `atlasIcon`, `atlasHaptics`, and `atlasWidget`.
- `android/` — Kotlin WebView wrapper (`compileSdk 36`, `minSdk 24`, `targetSdk 34`) registering `AtlasAndroid` and `AtlasHealthNative` (`HealthBridge.kt`) backed by `androidx.health.connect:connect-client:1.1.0` for on-device heart rate, calories, distance, and workout reads.
- `qa/` — Playwright test gate run at `390x844` on every push by `.github/workflows/qa.yml` (`npm test` inside `qa/`).

## Running & verifying locally

1. **Web app**: Serve the repository root over HTTP (for example `npx serve .`) and open `http://localhost:3000`.
2. **Playwright QA suite**:
   ```bash
   cd qa
   npm ci
   npx playwright install chromium
   npm test
   ```
3. **iOS unsigned IPA**: Built automatically on `macos-26` by `.github/workflows/ios.yml` after verifying `index.html` SHA-256 (`EXPECTED`), `app-version`, and `widget/Info.plist`. Re-sign with SideStore or AltStore before installing.
4. **Android signed APK**: Built on `ubuntu-latest` by `.github/workflows/android.yml` (`gradle :app:assembleRelease`) after verifying `versionCode` and `versionName` against `android/app/build.gradle`.

## Future iOS HealthKit activation (paid Apple Developer account only)

Free Apple ID signing via SideStore or AltStore cannot grant `com.apple.developer.healthkit`, so `coach-shell.swift` and `App.entitlements` keep HealthKit disabled and `Tools -> Body & profile` explains that boundary on iOS. Because `window.AtlasHealth` already probes `window.webkit.messageHandlers.atlasHealth`, enabling HealthKit under a paid Apple Developer profile requires only native additions:

1. Add `com.apple.developer.healthkit` (`true`) to `App.entitlements`.
2. Add `NSHealthShareUsageDescription` to `Info.plist`.
3. Register `atlasHealth` on the `WKUserContentController` in `coach-shell.swift` handling `{ id, method, params }` for `capabilities`, `requestPermissions`, `read`, and `sessions` via `HKHealthStore`.
4. Resolve promises back to the web layer via `window.AtlasHealthBridge.resolve(id, json)` or `window.AtlasHealthBridge.reject(id, json)`.
