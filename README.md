# Atlas - iOS wrapper (`v1.4.1`)

Unsigned iOS build of the Atlas Liquid Glass gym dashboard (`https://ppl-recomp.pages.dev`).

- `index.html` is bundled inside the Capacitor 9 `WKWebView` shell (`EXPECTED` SHA-256 and `app-version` sync verified at build time in `.github/workflows/ios.yml`).
- `coach-shell.swift` is appended to the generated `ios/App/App/CapacitorView.swift` at build time and swaps `CAPBridgeViewController()` for `CoachBridgeViewController()`. It provides:
  - Runtime version injection (`window.__atlasAppVersion` read dynamically from `Bundle.main` `CFBundleShortVersionString`).
  - `pplCoachProxy`: URLSession POST proxy to `https://ppl-coach.ahmedkassab2009.workers.dev/` with `Origin: https://ppl-recomp.pages.dev`.
  - `atlasCoach`: Native SwiftUI iOS 26/27 `.glassEffect` Coach sheet backed by `AtlasCoachViewModel`, supporting quick-prompt chips, immediate `autoPrompt` dispatch from exercise cards (`"How do I do this?"`) with busy-state guard, and bidirectional chat + busy sync (`window.__atlasCoachSync`).
  - `atlasRest`: Local rest-complete notification (`atlas.rest.end`) + local-only ActivityKit Live Activity (`pushType: nil`).
  - `atlasIcon`: Dynamic iPhone Home Screen alternate app icon switching (`UIApplication.shared.setAlternateIconName`) across the primary Obsidian icon (`icon.png`) and 6 Liquid Glass icons (`icons/Atlas*.png`).
  - `atlasHaptics`: Native iPhone Taptic Engine feedback (`UIImpactFeedbackGenerator` / `UINotificationFeedbackGenerator` / `UISelectionFeedbackGenerator`).
- `widget/` builds `AtlasWidgetExtension.appex` via `xcodegen` for Lock Screen and Dynamic Island rest countdowns.

Built unsigned (`CODE_SIGNING_ALLOWED=NO`) on `macos-26` by `.github/workflows/ios.yml` and packaged as `Atlas.ipa`. Sign weekly on-device with SideStore or AltStore using a free Apple ID.
