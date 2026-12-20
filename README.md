# PPL Recomp - iOS wrapper

Unsigned iOS build of the PPL A/B Recomp gym dashboard (https://ppl-recomp.pages.dev).

The page is bundled as-is in `index.html`; the app is a Capacitor 9 WKWebView shell.

`coach-shell.swift` is appended to the generated `ios/App/App/SceneDelegate.swift` at build time. It proxies the
Coach drawer's POST through URLSession with `Origin: https://ppl-recomp.pages.dev`, because the Worker only answers
that origin and a WKWebView cannot serve bundled content from an https origin on iOS.

Built by `.github/workflows/ios.yml` on a macOS runner, unsigned (`CODE_SIGNING_ALLOWED=NO`), packaged as
`Payload/App.app` -> `PPLRecomp.ipa`. Sign with SideStore/AltStore before installing.
