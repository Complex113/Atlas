# Atlas for Android

A thin wrapper around the live Atlas web app at https://ppl-recomp.pages.dev. It is a single full screen
WebView: no page content is bundled, so every launch loads the current site and a Pages deploy reaches the
app without a new APK.

This directory is self-contained. It does not touch the iOS project or anything the iOS build reads, and
`android.yml` only runs when something under `android/` changes, so a change here never starts a macOS job.

## What the app does

- Loads https://ppl-recomp.pages.dev/ on every launch (`LOAD_DEFAULT`, so the WebView revalidates).
- Keeps the page inside the app; any other host opens in the browser.
- Back button walks the page history before leaving the app.
- Full screen: no browser chrome, dark system bars, `#060B14` background matching the site.
- localStorage is enabled, so training data persists on the device exactly as it does in the browser.
- Exports: the page's backup and CSV downloads are `blob:` URLs, which a WebView cannot hand to the system
  downloader, so a small bridge catches those clicks and writes the file to the device's Downloads folder.
- Shows a "No connection" screen with a retry link when the first load fails.

Known gaps, by design: no push notifications (the web app does not use them), no Live Activity equivalent,
no share sheet for the JSON export, and the iOS glass treatment is whatever the web page renders in Chrome.
The page is ES5, so it runs on old WebViews as well.

## Build

CI, on any push to `main` that touches `android/`, or by hand:

```
Actions -> Build Atlas Android APK -> Run workflow
```

The APK lands in the run's artifacts and on the `v<version>-android` release as `Atlas-Android.apk` (`v1.5.2-android` as of 1.5.2).

Locally, without Gradle, using build-tools and a JDK directly:

```
BT=/path/to/build-tools/34.0.0 AJ=/path/to/platforms/android-34/android.jar bash build-local.sh
```

Both routes sign with `atlas-release.jks`, so either build installs over the other.

## Signing

`atlas-release.jks` is committed on purpose: a stable key is what lets a new build install over the old one
instead of forcing an uninstall and losing the training log. Alias `atlas`, RSA 2048, valid 30 years,
certificate SHA-256 `c9128dd6861813958cfd624b6c9bd8bb3b466bd2230d425ab0a36b374be4f819`.

The keystore passwords are not in this repo. They live in two repository secrets, `ATLAS_KEYSTORE_PASSWORD`
and `ATLAS_KEY_PASSWORD`, which `android.yml` passes to Gradle as `ATLAS_KEYSTORE_PASSWORD` and
`ATLAS_KEY_PASSWORD`; `app/build.gradle` reads only those variables and has no fallback. A local build
therefore needs both exported in the environment:

```
export ATLAS_KEYSTORE_PASSWORD=... ATLAS_KEY_PASSWORD=...
```

Replacing the key later changes the app's identity and every user has to uninstall first.

## Version bump

`ATLAS_VERSION_CODE` and `ATLAS_VERSION_NAME` in `android.yml` override the Gradle defaults (1 / 1.0.0), and
`TAG` names the release the APK is published to. The version code must increase for Android to accept an
update.
