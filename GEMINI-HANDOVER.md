# Atlas: complete project handover

This archive is the whole project. Everything needed to change, test and rebuild Atlas is inside it. Read `ATLAS-BRIEF.md` first: it describes what the app is, where each part lives, how state and rendering work, and the traps that have already cost a release.

## Who does what from here

- **You (Gemini) write all the code.** Every change to `index.html`, `worker/worker.js`, the wrappers and the tests.
- **Instinct (Ahmed's assistant) does not edit code any more.** Its only jobs are to take your output, deploy it to GitHub and the Cloudflare Worker, and build and hand Ahmed the iOS IPA and the Android APK.
- **Ahmed tests on his iPhone** and reports back.

So always return **complete files with their full contents**, never snippets, diffs or "add this line after that". If a file changes, send the whole file. If several change, send each one whole.

## Current state

| Item | Value |
| --- | --- |
| Version | `1.10.6` |
| Commit | `8dbe3c0357dec9aaed318cb025fea85279200a49` |
| Live page | https://atlasfit.pages.dev (also served at https://ppl-recomp.pages.dev) |
| Worker | https://ppl-coach.ahmedkassab2009.workers.dev, version `1.10.6`, deployment `47208296` |
| `index.html` | 1,678,501 bytes, SHA-256 `1dc8d085af83ce98790015d07041fcc145b5d996176db75432293e6e647ac90a` |
| Repo | github.com/Complex113/Atlas (public) |

What 1.10.6 added: a Start button with a live elapsed timer on the Train screen, reopening a workout at the last input the user made, auto-filling an empty set from last time when it is ticked, and the Visible Features switch for that auto-fill. 1.10.6 also carries the set-row redesign described below.

## Decisions Ahmed made that must not be undone

These were settled with him directly on 26 December 2026. A build that reverses any of them is wrong even if it looks better.

- **Set row is `Set · Prev · Load · Reps · Done`.** There is no Plan column. The per-set prescription is the grey placeholder inside Load and Reps.
- **Grey always means the prescribed target for this session.** Last time's numbers live only in Prev, never in the grey.
- **Prev shows the full value**, never clipped, at 390, 375 and 320 wide, in both kg and lb.
- **The grey explanation is one plain line** in the card's cue-line voice, with a dismiss X. It stays dismissed (`state.greyHintDismissed`) and never comes back. He rejected an amber box for this.
- **The quick strip is three pills with icons and full labels.** Deload moved out of the strip into the cycle panel.
- **Deload is the app's own iOS-style switch**, not a bordered box.
- **The session control says Pause, not End.**
- **The review card**: it describes only sets that carry both a load and reps; it mentions half-logged sets once, in one plain sentence, never merged into another set's line; and volume is only ever a weight total, never a set count.

## Known open items

Found by four independent test passes against this build. Items 1 to 7 were addressed in commit `8dbe3c0` but the full regression suite has not yet been re-run on it, so treat them as "fixed, awaiting confirmation" and do not reintroduce them.

1. **Start acted on the wrong workout.** Finishing a workout advances the active one; switching the deck back to the finished one left Start dead on screen while it started the clock on the active one, and a session could commit against the wrong workout.
2. **The review card did not appear until the page was reloaded.** The Worker's answer arrives after the finish render.
3. **The coach's e1RM leaked pounds in Metric and disagreed with the Statistics screen**, because it read benchmark rows directly instead of the board Statistics renders.
4. **The review prose invented sets**, marrying one set's load to another set's reps, merging a reps-only set into the previous clause, dropping a load-only set, and calling a set count a volume.
5. **The coach flattened per-set history**, answering about one set with another set's numbers.
6. A literal `e1.RM` typo in the coach's reply.
7. A missing space, rendering `moved40 kg`.

## What a version must satisfy before it ships

- **One version string, everywhere.** `index.html` meta tag, the Worker's header comment and its health payload, `.github/workflows/ios.yml` (`APP_VERSION`, `BUILD_NUMBER`), `widget/Info.plist` (`CFBundleShortVersionString`, `CFBundleVersion`), `android/app/build.gradle` (`versionName`, `versionCode`), and `.github/workflows/android.yml` (`ANDROID_VERSION_NAME`, `ANDROID_VERSION_CODE`).
- **The SHA pin.** `ios.yml` carries an `EXPECTED` SHA-256 of `index.html`. It must match the new file exactly or the iOS build fails.
- **The gate.** `qa/` is a Playwright suite. `cd qa && npm ci && npx playwright install chromium && npm test`, then `npm run coverage`. A change is not done until the suite passes on the file being shipped.
- **One version per deploy**, and never a silent behavioural change: every fix must correspond to a real reported problem.

## Traps that have already cost us a release

- Claims about mutation testing that did not exist, and a pre-fill silently removed while the report said otherwise. Verify by running, not by reading.
- A scoping error in the finish path that stopped a session committing.
- Staged and pushed blobs that did not match what was tested. Hash the file that actually ships.
- Line numbers in `ATLAS-BRIEF.md` move as `index.html` grows. If a number is stale, find the function by name.
