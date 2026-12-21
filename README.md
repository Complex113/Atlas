# Atlas

A training app for the gym: one self-contained web page, wrapped in thin native shells for iPhone and Android.

Atlas runs ten programmes (push/pull/legs, upper/lower, full body, bro split, Arnold split, PHUL, PHAT, Starting Strength, StrongLifts 5x5 and 5/3/1), keeps each cycle's own position and edits, and carries a progression engine per programme type. On top of the log: e1RM tracking, a per-cycle muscle volume audit, a block summary, a rest timer that reaches the iOS Lock Screen and Dynamic Island, alternate app icons, haptics, and a coach sheet backed by a Cloudflare Worker.

## The three surfaces

| Surface | Lives in | Ships as |
| --- | --- | --- |
| Web app | `index.html` at the repo root, deployed to Cloudflare Pages | `https://ppl-recomp.pages.dev` |
| iOS shell | repo root (`index.html`, `coach-shell.swift`, `widget/`, `icons/`, `capacitor.config.json`, `App.entitlements`) | unsigned `.ipa` on release `v<version>` |
| Android shell | `android/` | signed `.apk` on release `v<version>-android` |

**Web app.** `index.html` is the whole app: markup, CSS, and ES5 JavaScript in one file, with no build step. Cloudflare Pages project `ppl-recomp` serves it.

**iOS shell.** Capacitor 9 `WKWebView` wrapper. `.github/workflows/ios.yml` builds it unsigned on `macos-26` and publishes `Atlas.ipa`. `coach-shell.swift` is appended to the generated `CapacitorView.swift` at build time and supplies the native side: `pplCoachProxy` (coach chat and exercise media through the Worker), `atlasRest` (rest-complete notification and Live Activity), `atlasIcon` (alternate Home Screen icons), `atlasHaptics`, and the widget snapshot. `widget/` builds `AtlasWidgetExtension.appex` with `xcodegen`.

**Android shell.** `android/` is a single full-screen `WebView` around the live site. It bundles no page content, so a Pages deploy reaches it without a new APK, and an APK only needs rebuilding when the wrapper itself changes. `.github/workflows/android.yml` builds and signs it on `ubuntu-latest`. Details in `android/README.md`.

## The Worker

`worker/worker.js` is the Cloudflare Worker (`ppl-coach`) behind the coach sheet: coach chat over the Gemini API, exercise media lookup, and scrubbed error reports in a KV namespace. It is deployed to Cloudflare separately from this repo; `worker/README.md` lists its bindings and how to deploy it.

## Where the version lives

One release number has to agree in five places, or the iOS build stops on purpose.

| What | Where | Value now |
| --- | --- | --- |
| App version (the page) | `<meta name="app-version" content="...">` in `index.html` | `1.5.2` |
| What's New entry | `WHATS_NEW[0]` in `index.html` | `1.5.2`, `December 21, 2026` |
| Widget version | `CFBundleShortVersionString` in `widget/Info.plist` | `1.5.2` |
| iOS version and build | `APP_VERSION`, `BUILD_NUMBER` in `.github/workflows/ios.yml` | `1.5.2`, `29` |
| iOS page hash | `EXPECTED` in `.github/workflows/ios.yml` | sha256 of `index.html` |
| Android version | `ATLAS_VERSION_CODE`, `ATLAS_VERSION_NAME`, `TAG` in `.github/workflows/android.yml` | `22`, `1.5.2`, `v1.5.2-android` |

`EXPECTED` is the guard against shipping a page nobody checked: the build hashes `index.html` and refuses to continue unless it matches, then checks that the meta tag and the widget plist carry the same version as `APP_VERSION`.

## Cutting a release

1. Update `index.html`: the `app-version` meta and a new `WHATS_NEW[0]` entry for the version being shipped.
2. Update `CFBundleShortVersionString` in `widget/Info.plist`.
3. In `.github/workflows/ios.yml`: `APP_VERSION`, `BUILD_NUMBER`, and `EXPECTED` (`shasum -a 256 index.html`).
4. In `.github/workflows/android.yml`: `ATLAS_VERSION_CODE` (must increase), `ATLAS_VERSION_NAME`, and `TAG`.
5. Deploy the page to Pages: `npx wrangler pages deploy <dir-with-index.html> --project-name ppl-recomp --branch main`.
6. Commit and push to `main`. The two workflows are filtered by path, so a page or iOS change starts only the IPA build and a change under `android/` starts only the APK build; touch both to get both. Each publishes its asset to its own release (`v<version>` for the IPA, `v<version>-android` for the APK).

The page is live before the binaries are: both shells load `https://ppl-recomp.pages.dev`, so step 5 is what actually ships a UI change.

## Secrets and signing

Android signing needs two repository secrets, `ATLAS_KEYSTORE_PASSWORD` and `ATLAS_KEY_PASSWORD`. `android/atlas-release.jks` stays committed on purpose: a stable key is what lets a new APK install over the previous one instead of forcing an uninstall that wipes the training log.

The iOS build is unsigned (`CODE_SIGNING_ALLOWED=NO`). Sign it on device with SideStore or AltStore using a free Apple ID, and re-sign weekly.
