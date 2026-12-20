# Atlas - iOS wrapper (`v1.4.3`)

Unsigned iOS build of the Atlas Liquid Glass gym dashboard (`https://ppl-recomp.pages.dev`).

- `index.html` is bundled inside the Capacitor 9 `WKWebView` shell (`EXPECTED` SHA-256 and `app-version` sync verified at build time in `.github/workflows/ios.yml`).
- `coach-shell.swift` is appended to the generated `ios/App/App/CapacitorView.swift` at build time and swaps `CAPBridgeViewController()` for `CoachBridgeViewController()`. It provides:
  - Runtime version injection (`window.__atlasAppVersion` read dynamically from `Bundle.main` `CFBundleShortVersionString`).
  - `pplCoachProxy`: URLSession POST proxy to `https://ppl-coach.ahmedkassab2009.workers.dev/` with `Origin: https://ppl-recomp.pages.dev`, powering the unified in-app Liquid Glass `#coach-drawer`.
  - `atlasRest`: Clean single-icon local rest-complete notification (`atlas.rest.end`, zero image attachment on the right) + local-only ActivityKit Live Activity (`pushType: nil`, passing `iconId` and `accentHex`).
  - `atlasIcon`: Bidirectional iPhone Home Screen alternate app icon switching (`UIApplication.shared.setAlternateIconName`) synced with both the theme picker and icon picker (plus silent startup reconciliation when `alternateIconName` differs from the active theme).
  - `atlasHaptics`: Native iPhone Taptic Engine feedback (`UIImpactFeedbackGenerator` / `UINotificationFeedbackGenerator` / `UISelectionFeedbackGenerator`).
- `widget/` builds `AtlasWidgetExtension.appex` via `xcodegen` for Lock Screen and Dynamic Island rest countdowns matching the user's selected mark and theme accent colour.

Built unsigned (`CODE_SIGNING_ALLOWED=NO`) on `macos-26` by `.github/workflows/ios.yml` and packaged as `Atlas.ipa`. Sign weekly on-device with SideStore or AltStore using a free Apple ID.
