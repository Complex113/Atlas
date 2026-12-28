# Atlas (`v1.13.6`)

Single-file offline-first strength, progression, and conditioning tracker (`index.html`), paired with optional Atlas Accounts & Cloudflare D1 Server Sync (`worker/worker.js` + `worker/migrations/0001_accounts_sync.sql`), a root privacy policy page (`privacy.html`), an unsigned iOS Capacitor 9 + WidgetKit Live Activity wrapper, an Android WebView + Health Connect wrapper, and a 171-check Playwright QA gate (`qa/`).

Live web app: `https://atlasfit.pages.dev` (previous address `https://ppl-recomp.pages.dev` is still served)
Privacy policy: `https://atlasfit.pages.dev/privacy.html` (also at `https://ppl-recomp.pages.dev/privacy.html`)
Coach, account, sync & photo-match Worker: `https://ppl-coach.ahmedkassab2009.workers.dev/`

## Version pins

| File | Key | Value |
| --- | --- | --- |
| `index.html` | `<meta id="meta-app-version">` | `1.13.6` |
| `worker/worker.js` | `service: "ppl-coach", version` | `1.13.6` |
| `.github/workflows/ios.yml` | `APP_VERSION` | `1.13.6` |
| `.github/workflows/ios.yml` | `BUILD_NUMBER` | `89` |
| `.github/workflows/ios.yml` | `EXPECTED` (`index.html` SHA-256) | `443f1e840263f21521fbdfc73c42cbe9e0ad583a348e2cec1806f5d443a0dcac` |
| `widget/Info.plist` | `CFBundleShortVersionString` | `1.13.6` |
| `widget/Info.plist` | `CFBundleVersion` | `89` |
| `android/app/build.gradle` | `applicationId` / `namespace` | `com.ahmedkassab.atlas` / `com.ahmedkassab.pplrecomp` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `1.13.6` / `82` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `1.13.6` / `82` |

## Repository layout

- `index.html` — Complete single-file web application (10 training programmes, Standard & Low-Fatigue Day tracks, linear and 5/3/1 wave progression, 2011 Compendium Cardio logger, Zone 2 LISS finisher synced to Cardio, closed-set and open-set photo identification, Tools suite, Backup Vault, optional Atlas Account sign-in & server sync, and single-writer numeric field engine). Training state stays under `ppl_ab_recomp_state_v8`; optional account credentials and sync metadata live separately under `ppl_ab_recomp_account_v1`.
- `privacy.html` — Public root privacy page (`https://atlasfit.pages.dev/privacy.html`, also served at `https://ppl-recomp.pages.dev/privacy.html`) linked from `Settings > Atlas Account > Your data` and the home footer.
- `worker/worker.js` & `worker/migrations/` — Single-file ES module Cloudflare Worker (`ppl-coach`) and its Cloudflare D1 SQLite schema (`DB` binding: `0001_accounts_sync.sql`, `0002_handoff_nonce.sql`, `0003_email_tokens.sql`) serving Atlas Accounts (`/auth/*`, `/account*`, email proof and password reset), single-snapshot optimistic-concurrency training sync (`/sync/push`, `/sync/pull`), verified exercise illustrations (`media`), closed-set and open-set photo matching (`identify`, `identify-machine`), coach chat, and scrubbed client error telemetry (`error` / `GET /errors`).
- `coach-shell.swift`, `capacitor.config.json`, `App.entitlements`, `widget/` — iOS Capacitor 9 bridge (`CoachBridgeViewController`) and WidgetKit Live Activity extension (`AtlasWidgetExtension`). `coach-shell.swift` is locked at `27,313` bytes (SHA-256 `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd`).
- `android/` — Kotlin WebView wrapper (`compileSdk 36`, `minSdk 24`, `targetSdk 34`) registering `AtlasAndroid` and `AtlasHealthNative` (`HealthBridge.kt`).
- `qa/` — Playwright test gate (`22` spec files, `155` checks: `[1]`–`[148]` + `[S1]`–`[S7]`) run at `390x844` on every push by `.github/workflows/qa.yml`.
