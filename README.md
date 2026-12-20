# Atlas - iOS wrapper (`v1.4.4`)

Unsigned iOS build of the Atlas Liquid Glass gym dashboard (`https://ppl-recomp.pages.dev`).

- `index.html` is bundled inside the Capacitor 9 `WKWebView` shell (`EXPECTED` SHA-256 and `app-version` sync verified at build time in `.github/workflows/ios.yml`).
- `coach-shell.swift` is appended to the generated `ios/App/App/CapacitorView.swift` at build time and swaps `CAPBridgeViewController()` for `CoachBridgeViewController()`. It provides:
  - Runtime version & actual Home Screen icon injection (`window.__atlasAppVersion` from `Bundle.main` and `window.__atlasActualIcon` from `UIApplication.shared.alternateIconName`, refreshed on `viewDidAppear` and `didBecomeActive`).
  - `pplCoachProxy`: URLSession proxy to `https://ppl-coach.ahmedkassab2009.workers.dev/` with `Origin: https://ppl-recomp.pages.dev`, powering both Coach chat and server-side exercise media lookups inside `#coach-drawer`.
  - `atlasRest`: Clean single-icon local rest-complete notification (`atlas.rest.end`, zero image attachment on the right) + local-only ActivityKit Live Activity (`pushType: nil`, passing the phone's actual active `iconId` and theme `accentHex`).
  - `atlasIcon`: Verified iPhone Home Screen alternate app icon querying and switching (`UIApplication.shared.setAlternateIconName`) that always reports the phone's true active icon and surfaces plain error feedback if iOS refuses a change.
  - `atlasHaptics`: Native iPhone Taptic Engine feedback (`UIImpactFeedbackGenerator` / `UINotificationFeedbackGenerator` / `UISelectionFeedbackGenerator`).
- `widget/` builds `AtlasWidgetExtension.appex` via `xcodegen` for Lock Screen and Dynamic Island rest countdowns matching the active mark and theme accent colour.

Built unsigned (`CODE_SIGNING_ALLOWED=NO`) on `macos-26` by `.github/workflows/ios.yml` and packaged as `Atlas.ipa`. Sign weekly on-device with SideStore or AltStore using a free Apple ID.
