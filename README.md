# Atlas - iOS wrapper (`v1.6.4`)

Unsigned iOS build of the Atlas Liquid Glass gym dashboard (`https://ppl-recomp.pages.dev`).

## Version pins

| File | Key | Value now |
| --- | --- | --- |
| `.github/workflows/ios.yml` | `APP_VERSION` | `1.6.4` |
| `.github/workflows/ios.yml` | `BUILD_NUMBER` | `35` |
| `.github/workflows/ios.yml` | `EXPECTED` (`index.html` SHA-256) | `ca231f49d48143baf1aff33f24e7beb8a78866673afbcbac45a70e9670b50342` |
| `index.html` | `<meta id="meta-app-version">` | `1.6.4` |
| `widget/Info.plist` | `CFBundleShortVersionString` | `1.6.4` |
| `widget/Info.plist` | `CFBundleVersion` | `35` |

## Architecture

- `index.html` is bundled inside the Capacitor 9 `WKWebView` shell (`EXPECTED=ca231f49d48143baf1aff33f24e7beb8a78866673afbcbac45a70e9670b50342` SHA-256 and `app-version` `1.6.4` sync verified at build time in `.github/workflows/ios.yml`).
- `App.entitlements` and `widget/AtlasWidget.entitlements` declare the base App Group `group.com.ahmedkassab.pplrecomp`, while `AtlasWidgetSnapshot.resolvedAppGroupId` in both `coach-shell.swift` and `widget/Sources/AtlasWidgetSnapshot.swift` probes `ALTAppGroups` via `FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:)` first so the widget works when re-signed on a free Apple ID by SideStore or AltStore.
- `icons/render-icons.mjs` renders all 7 `1024x1024` opaque RGB Home Screen icons (`icon.png` + `icons/<id>.png` and `.svg`) and all `512x512` opaque RGB WidgetKit marks (`widget/Resources/atlas-icon.png` + `widget/Resources/Atlas*.png`) directly from `ATLAS_ICON_SPECS` and `renderAtlasIconSVG` in `index.html`.
- `coach-shell.swift` is appended to `ios/App/App/CapacitorView.swift` at build time and swaps `CAPBridgeViewController()` for `CoachBridgeViewController()` (`pplCoachProxy`, `atlasRest`, `atlasIcon`, `atlasHaptics`, and `atlasWidget`).
- `widget/` builds `AtlasWidgetExtension.appex` via `xcodegen`, exposing both `RestTimerLiveActivity` (Lock Screen & Dynamic Island) and `AtlasNextWidget` (`AtlasNext`, `systemMedium` Home Screen widget).

Built unsigned (`CODE_SIGNING_ALLOWED=NO`) on `macos-26` by `.github/workflows/ios.yml` and packaged as `Atlas.ipa` (`v1.6.4`, build `35`). Sign weekly on-device with SideStore or AltStore using a free Apple ID.
