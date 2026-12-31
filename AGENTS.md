# Atlas workspace rules

Atlas is a live workout app used daily. These are hard constraints, not suggestions.

## Never
- Never push to `main`. Work on a branch and leave it there.
- Never deploy: no `wrangler pages deploy`, no Cloudflare Worker deploy, no `gh workflow run`.
- Never change version numbers, build numbers or version pins. The release process owns those.
- Never commit secrets. The Android keystore and its passwords live only in GitHub Actions secrets.

## The release gate
- Nothing ships until four independent QA passes agree, with identical results.
- A bug counts only if all four passes report it and it has been reproduced by hand. One, two or three passes do not count.
- If the passes disagree, recheck that finding with all four before calling it anything.
- Run the full regression after every change to the page, not only the part you touched.

## What the web does not prove
- A green desktop browser proves nothing about the iPhone. Visual and timing changes are judged only on the device, from a screen recording.
- The iOS app bundles the page. The Android app loads the live site, so a web deploy reaches Android at once and iOS only with a new build.

## The code
- `index.html` is one large file holding the whole app. Keep changes surgical and keep it single-file unless told otherwise.
- Native code lives in the Capacitor iOS and Android projects. The iOS widget and the Live Activity each keep their own copy of the activity state; change both or the build fails.
- Do not rename routes, storage keys or database fields unless asked.

## Release notes
- Two to three full sentences a user can understand, about two lines each on a phone.
- List features and fixes separately.
- Never use the word "shift" anywhere in the release-note history.
