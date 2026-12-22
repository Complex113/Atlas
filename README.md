# Atlas - iOS wrapper (`v1.6.3`)

Unsigned iOS build of the Atlas Liquid Glass gym dashboard (`https://ppl-recomp.pages.dev`).

## Version pins

| File | Key | Value now |
| --- | --- | --- |
| `.github/workflows/ios.yml` | `APP_VERSION` | `1.6.3` |
| `.github/workflows/ios.yml` | `BUILD_NUMBER` | `34` |
| `.github/workflows/ios.yml` | `EXPECTED` (`index.html` SHA-256) | `c9a48371a379949cf2165508fa1d19034bbd9eb49dabe607a488cd9a21b6ce8f` |
| `index.html` | `<meta id="meta-app-version">` | `1.6.3` |
| `widget/Info.plist` | `CFBundleShortVersionString` | `1.6.3` |
| `widget/Info.plist` | `CFBundleVersion` | `34` |

## Architecture

- `index.html` is bundled inside the Capacitor 9 `WKWebView` shell (`EXPECTED=c9a48371a379949cf2165508fa1d19034bbd9eb49dabe607a488cd9a21b6ce8f` SHA-256 and `app-version` `1.6.3` sync verified at build time in `.github/workflows/ios.yml`).
- `App.entitlements` and `widget/AtlasWidget.entitlements` declare the base App Group `group.com.ahmedkassab.pplrecomp`, while `AtlasWidgetSnapshot.resolvedAppGroupId` in both `coach-shell.swift` and `widget/Sources/AtlasWidgetSnapshot.swift` probes `ALTAppGroups` via `FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:)` first so the widget works when re-signed on a free Apple ID by SideStore or AltStore.
- `icons/render-icons.mjs` renders all 7 `1024x1024` opaque RGB Home Screen icons (`icon.png` + `icons/<id>.png` and `.svg`) and all `512x512` opaque RGB WidgetKit marks (`widget/Resources/atlas-icon.png` + `widget/Resources/Atlas*.png`) directly from `ATLAS_ICON_SPECS` and `renderAtlasIconSVG` in `index.html`.
- `coach-shell.swift` is appended to `ios/App/App/CapacitorView.swift` at build time and swaps `CAPBridgeViewController()` for `CoachBridgeViewController()` (`pplCoachProxy`, `atlasRest`, `atlasIcon`, `atlasHaptics`, and `atlasWidget`).
- `widget/` builds `AtlasWidgetExtension.appex` via `xcodegen`, exposing both `RestTimerLiveActivity` (Lock Screen & Dynamic Island) and `AtlasNextWidget` (`AtlasNext`, `systemMedium` Home Screen widget).

Built unsigned (`CODE_SIGNING_ALLOWED=NO`) on `macos-26` by `.github/workflows/ios.yml` and packaged as `Atlas.ipa` (`v1.6.3`, build `34`). Sign weekly on-device with SideStore or AltStore using a free Apple ID.
