# Atlas - iOS wrapper (`v1.4.2`)

Unsigned iOS build of the Atlas Liquid Glass gym dashboard (`https://ppl-recomp.pages.dev`).

- `index.html` is bundled inside the Capacitor 9 `WKWebView` shell (`EXPECTED` SHA-256 and `app-version` sync verified at build time in `.github/workflows/ios.yml`).
- `coach-shell.swift` is appended to the generated `ios/App/App/CapacitorView.swift` at build time and swaps `CAPBridgeViewController()` for `CoachBridgeViewController()`. It provides:
  - Runtime version injection (`window.__atlasAppVersion` read dynamically from `Bundle.main` `CFBundleShortVersionString`).
  - `pplCoachProxy`: URLSession POST proxy to `https://ppl-coach.ahmedkassab2009.workers.dev/` with `Origin: https://ppl-recomp.pages.dev`, allowing the iPhone app to run the exact same in-app Liquid Glass `#coach-drawer` UI as the web app.
  - `atlasRest`: Themed local rest-complete notification (`atlas.rest.end`, attaching the active mark and accent-rimmed squircle badge) + local-only ActivityKit Live Activity (`pushType: nil`, passing `iconId` and `accentHex`).
  - `atlasIcon`: Dynamic iPhone Home Screen alternate app icon switching (`UIApplication.shared.setAlternateIconName`) across the primary Obsidian icon (`icon.png`) and 6 Liquid Glass icons (`icons/Atlas*.png`).
  - `atlasHaptics`: Native iPhone Taptic Engine feedback (`UIImpactFeedbackGenerator` / `UINotificationFeedbackGenerator` / `UISelectionFeedbackGenerator`).
- `widget/` builds `AtlasWidgetExtension.appex` via `xcodegen` for Lock Screen and Dynamic Island rest countdowns matching the user's selected mark and theme accent colour.

Built unsigned (`CODE_SIGNING_ALLOWED=NO`) on `macos-26` by `.github/workflows/ios.yml` and packaged as `Atlas.ipa`. Sign weekly on-device with SideStore or AltStore using a free Apple ID.
