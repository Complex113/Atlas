# Atlas — iOS & Android Native Wrappers (`v1.9.16`)

Unsigned iOS Capacitor build and Android Health Connect WebView wrapper for the Atlas Liquid Glass gym app (`https://ppl-recomp.pages.dev`).

## Version pins

| File | Key | Value now |
| --- | --- | --- |
| `.github/workflows/ios.yml` | `APP_VERSION` | `1.9.16` |
| `.github/workflows/ios.yml` | `BUILD_NUMBER` | `44` |
| `.github/workflows/ios.yml` | `EXPECTED` (`index.html` SHA-256) | `7be803469e5c4e4aed151ccd93040d340b9e81973a7d738e5a70ee2833c0868b` |
| `index.html` | `<meta id="meta-app-version">` | `1.9.16` |
| `widget/Info.plist` | `CFBundleShortVersionString` | `1.9.16` |
| `widget/Info.plist` | `CFBundleVersion` | `44` |
| `android/app/build.gradle` | `applicationId` | `com.ahmedkassab.atlas` |
| `android/app/build.gradle` | `namespace` | `com.ahmedkassab.pplrecomp` |
| `android/app/build.gradle` | `versionName` | `1.9.16` |
| `android/app/build.gradle` | `versionCode` | `37` |

## Architecture

- **iOS (`index.html`, `coach-shell.swift`, `widget/`)**:
  - `index.html` is bundled inside the Capacitor 9 `WKWebView` shell (`EXPECTED=e478b2fe6d900729f68941dce69e13e2e8c7d7d0d905daae801d82ddda98b7b4` SHA-256 and `app-version` `1.9.16` sync verified at build time in `.github/workflows/ios.yml`).
  - `App.entitlements` and `widget/AtlasWidget.entitlements` declare the base App Group `group.com.ahmedkassab.pplrecomp`, while `AtlasWidgetSnapshot.resolvedAppGroupId` probes `ALTAppGroups` first so the widget works when re-signed on a free Apple ID by SideStore or AltStore.
  - `coach-shell.swift` remains untouched (`27,313` bytes, SHA-256 `eae2f4c10bc0bf0afb491c371c90b9f065c5c8b3b830acd8fc602c180f588ecd`) and registers `pplCoachProxy`, `atlasRest`, `atlasIcon`, `atlasHaptics`, and `atlasWidget`.
  - Built unsigned (`CODE_SIGNING_ALLOWED=NO`) on `macos-26` by `.github/workflows/ios.yml` as `Atlas.ipa` (`v1.9.16`, build `58`).
- **Android (`android/`, `.github/workflows/android.yml`)**:
  - Gradle `8.11.1` / AGP `8.9.1` Kotlin wrapper (`applicationId "com.ahmedkassab.atlas"`, `namespace 'com.ahmedkassab.pplrecomp'`, `compileSdk 36`, `minSdk 24`, `targetSdk 34`, `versionCode 51`, `versionName "1.9.16"`).
  - Registers `AtlasAndroid` and `AtlasHealthNative` (`HealthBridge.kt`) backed by `androidx.health.connect:connect-client:1.1.0` with read-only permissions for heart rate, resting heart rate, active calories, total calories, distance, and exercise sessions (31-day window cap, 10-second timeout, on-device only).

## Future iOS HealthKit Activation (Paid Apple Developer Account Only)

Free Apple ID signing via SideStore or AltStore cannot grant the `com.apple.developer.healthkit` entitlement, so `1.9.16` leaves `coach-shell.swift` and `App.entitlements` untouched and states that limit directly in `Tools -> Body & profile`. Because the web app's `window.AtlasHealth` facade already auto-detects `window.webkit.messageHandlers.atlasHealth`, enabling native iOS HealthKit later requires only four native-side additions (zero web app edits):

1. Add `com.apple.developer.healthkit` (`true`) to `App.entitlements` under a paid Apple Developer provisioning profile.
2. Add `NSHealthShareUsageDescription` to `Info.plist` explaining that Atlas reads heart rate, active energy, distance, and workouts on-device for your local cardio log.
3. Register a `WKScriptMessageHandler` named `atlasHealth` on the `WKUserContentController` in `coach-shell.swift` handling `{ id, method, params }` for `capabilities`, `requestPermissions`, `read`, and `sessions` via `HKHealthStore`.
4. Settle each request back into the existing web promise registry via `window.AtlasHealthBridge.resolve(id, json)` or `window.AtlasHealthBridge.reject(id, json)`.
