# Atlas - iOS wrapper (`v1.5.2`)

Unsigned iOS build of the Atlas Liquid Glass gym dashboard (`https://ppl-recomp.pages.dev`).

- `index.html` is bundled inside the Capacitor 9 `WKWebView` shell (`EXPECTED=2af6878b50a6b4fc0772efc6c8acee72c80ad63d11621776f8b9274f64fa3b7e` SHA-256 and `app-version` `1.5.2` sync verified at build time in `.github/workflows/ios.yml`).
- `App.entitlements` and `widget/AtlasWidget.entitlements` declare the base App Group `group.com.ahmedkassab.pplrecomp`, while `AtlasWidgetSnapshot.resolvedAppGroupId` in both `coach-shell.swift` and `widget/Sources/AtlasWidgetSnapshot.swift` probes `ALTAppGroups` via `FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:)` first so the widget works when re-signed on a free Apple ID by SideStore or AltStore.
- `icons/render-icons.mjs` renders all 7 `1024x1024` opaque RGB Home Screen icons (`icon.png` + `icons/<id>.png` and `.svg`) and all `512x512` opaque RGB WidgetKit marks (`widget/Resources/atlas-icon.png` + `widget/Resources/Atlas*.png`) directly from `ATLAS_ICON_SPECS` and `renderAtlasIconSVG` in `index.html`.
- `coach-shell.swift` is appended to `ios/App/App/CapacitorView.swift` at build time and swaps `CAPBridgeViewController()` for `CoachBridgeViewController()` (`pplCoachProxy`, `atlasRest`, `atlasIcon`, `atlasHaptics`, and `atlasWidget`).
- `widget/` builds `AtlasWidgetExtension.appex` via `xcodegen`, exposing both `RestTimerLiveActivity` (Lock Screen & Dynamic Island) and `AtlasNextWidget` (`AtlasNext`, `systemMedium` Home Screen widget).

Built unsigned (`CODE_SIGNING_ALLOWED=NO`) on `macos-26` by `.github/workflows/ios.yml` and packaged as `Atlas.ipa` (`v1.5.2`, build `29`). Sign weekly on-device with SideStore or AltStore using a free Apple ID.
