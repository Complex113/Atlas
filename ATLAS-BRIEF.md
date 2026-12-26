# Atlas build brief

Read this before writing a line of Atlas. It is the standing brief for anyone producing a version: what the app is, where things live, how state and UI are built, the traps that have already cost us a release, and the rules a version must satisfy before it ships.

Line numbers refer to `index.html` at version 1.10.5 (1,642,621 bytes, 31,315 lines) unless a file is named. They move as the file grows; if a number is stale, find the function by name.

---

## 1. What Atlas is

A single-file offline-first training app. One `index.html` holds the markup, the CSS and the app logic. A Cloudflare Worker serves the coach, photo identification and error logging. A Playwright suite is the gate. iOS and Android are thin wrappers that load the page.

One version string is shared by all of it. See section 6.

---

## 2. File layout

| Path | What lives there |
| --- | --- |
| `index.html` | The whole app. CSS lines 14-3773, markup from 3773, main inline script from 4050, numeric-field engine in a second inline script from 30393 |
| `worker/worker.js` | Cloudflare Worker, 5,827 lines: coach chat, photo identification, `/media`, `/errors`. Version comment line 1, health JSON at 5500 |
| `qa/` | The gate. `qa/tests/*.spec.js`, helpers in `qa/tests/helpers/atlas.js`, static server `qa/tools/serve.mjs`, coverage report `qa/tools/coverage-report.mjs`, reporter `qa/reporters/atlas-reporter.js`, config `qa/playwright.config.js` |
| `android/` | Gradle wrapper. Pins in `android/app/build.gradle` lines 14-15 |
| `widget/`, `coach-shell.swift`, `capacitor.config.json`, `icons/`, `icon.png` | iOS wrapper and assets |
| `.github/workflows/ios.yml`, `.github/workflows/android.yml` | Build pipelines and their pins |
| `README.md`, `HANDOVER.md` | Version table and the last handover's own notes. Treat handover notes as claims to verify, never as fact |

There is no build step, no bundler, no package install for the app itself, and no framework. The page you edit is the page that ships.

---

## 3. State

### Where it lives
- `STORAGE_KEY = "ppl_ab_recomp_state_v8"` at line 4571. One JSON document, the whole app state.
- `CARDIO_DRAFT_STORAGE_KEY = "ppl_ab_recomp_cardio_draft_v1"` at line 4572. The in-progress cardio session, separate so a page reload can resume it.
- `createDefaultState()` at 9015 returns the full shape, including `version: 8`.
- `loadState()` at 10346 reads, sanitises and migrates. `saveState()` at 10454 writes, with a size guard and snapshot fallback.

### The fields that matter
From `createDefaultState()` (9015):
- Workout identity: `activeWorkoutId`, `nextWorkoutId`, `activeCycle`, `cyclePositions`, `program`, `programs`.
- Logged work: `logs` (keyed by variant id, each an array of `{ kg, reps, done }` — written at 12742-12748, read at 10792 and 12831), `benchmarks`, `setTags`, `exerciseNotes`, `warmupChecks`, `slotModes`, `sessionStartedAt`, `history`.
- Cardio: `cardio` (finished sessions, each with `distanceKm` stored in kilometres), `liss`.
- Body: `bodyLog`, `profile`.
- Preferences: `unitSystem` (`"kg"` or `"lb"`), `barWeightKg`, `barWeightLb`, `density`, `glass`, `themePreset`, `visibleFeatures`, `toolPrefs`.
- Meta: `onboardingSeen`, `whatsNewSeen`, `lastBackupAt`, `dataNoticeSeen`.

### Rules for changing state
1. Add new fields to `createDefaultState()`. Never rename or remove an existing one.
2. Sanitise on load. The pattern is `base.sessionStartedAt = typeof p.sessionStartedAt === "number" ? p.sessionStartedAt : null;` at 9671. A field that is missing from an old save must fall back to its default, not crash and not become `undefined` in the app.
3. Store canonical units: kilograms, centimetres, kilometres. Convert on display and on input. Never store a display unit and never change a stored unit to make a label easier.
4. Bump the `version` integer only together with a migration branch in `loadState()`. A version bump with no migration is a defect.
5. New per-row data belongs inside the existing structures (`logs[variantId][idx]`) rather than a parallel map, unless the parallel map is genuinely keyed differently.
6. Anything persisted must survive: reload mid-workout, a restore from backup, and an old save that predates the field.

---

## 4. Build conventions

### Inline scripts
Two inline `<script>` blocks: the app from 4050, and the numeric-field engine from 30393. No modules, no imports, no dependencies. The house style is `var`, function declarations, string concatenation, and explicit escaping through `esc()` for anything user-authored. Match it.

### Syntax check
`node --check` cannot read HTML. The check is: extract every inline script body and compile it, which fails loudly on a syntax error.

```bash
node -e '
const fs=require("fs");const h=fs.readFileSync("index.html","utf8");
const m=[...h.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)];
let bad=0;m.forEach((x,i)=>{try{new Function(x[1])}catch(e){bad++;console.log("script",i,e.message)}});
console.log("scripts",m.length,"bad",bad);'
```

### The numeric field and message engine
This is the most rule-bound part of the app. Every number field speaks exactly one sentence, under its own field, about its own value.
- `var TABLE = {` at 30396 declares each field: `kind` (`int`, `dec`, `range`), `floor`, `ceiling`, `unit`, `required`, `maxLen`, `singularUnit`, and the dual-unit variants `floorLb`/`ceilingLb`/`unitIn`, `ceilingMi`/`unitMi`, `ceilingMph`/`unitMph`.
- `messageFor(key)` at 30642 builds the sentence from the field's own policy.
- `hostFor(el)` at 30559 decides where it appears: under the field, never above it, never in another row.
- `paintField(key)` at 30937 paints it. `sync()` at 30956 dedupes so the same sentence never appears twice.
- A new numeric field needs a `TABLE` entry and nothing else. Do not hand-roll a second message for the same field. Do not clamp in one place and explain in another.

### Modals and sheets
- Portal `#modal-portal` at 4043. CSS from 2995 to 3083: the base rule is closed (`visibility: hidden; opacity: 0; pointer-events: none`), `.is-open` opens it, `.is-centered` centres it, and `#modal-portal:not(.is-open) *` forces `pointer-events: none !important` on everything inside a closed portal.
- `openModal(kind)` at 19663, `closeModal()` at 19735, `renderModal()` at 19804, `renderModalInner()` at 19809.
- `closeModal()` removes `is-open`, sets `aria-hidden` and `inert`, and unlocks body scroll. Never simulate closing with inline styles, and never leave a modal open across a state change that ends its reason to exist.
- Body scroll is saved and restored by `syncBodyScrollLock()` at 12366. That restore is for overlays only; it is not a launch restore.

### Toast and undo
`showToast(msg, withStrobe, opts)` at 12590, markup `#island-toast` at 3829 with the `toast-undo` action. Destructive actions offer undo through the callback pattern around 12032. Deleting a session, swapping a logged exercise and restoring a backup all go through it.

### Catalogues
- `CARDIO_CATALOGUE` at 4963: cardio entries with family, tiers and MET. `CARDIO_FAMILIES_ORDER` at 4944 sets display order.
- `VISIBLE_FEATURE_DEFS` at 8726 and `COACH_FEATURE_DEFS` at 8719: the Tools menu rows and the feature toggles. A description may be a function when it depends on the unit system; the render sites handle both forms.
- Exercise catalogue entries are data inside the program builders and the variant sanitisers. Add entries; never reorder or renumber existing ids, because logs are keyed by variant id.

### Units
- `resolveGlobalUnitSystem()` 4588, `isAmericanSystem()` 4829.
- `distanceUnitLabel()` 4833, `speedUnitLabel()` 4856, `kmToDistanceDisplay()` 4837, `distanceDisplayToKm()` 4843, `maxDistanceDisplay()` 4852.
- Weight helpers: `formatKgValueInUnit`, `kgNumToLbDisplayNum`, `parseUnitInputToCanonicalKgString`, `measureDisplayUnit`.
- Rule: a unit appears in the label, the placeholder, the hint, the limit sentence and the summary line, and the value converts on the way in as well as on the way out. A label that names kilometres while the value is in miles is a defect, not a cosmetic one.

### The register (What's New)
- `var WHATS_NEW = [` at 4254. Each entry is `{ version, date, features?: [...], fixes?: [...] }`, newest first.
- The renderer at 18466 prints a Features group and then a Bug fixes group, in that order, each with its label. CSS at 2007-2064.
- Copy is supplied by the owner verbatim. Character for character. Never reword, never merge a feature into the fixes array, never drop a category.

---

## 5. Traps that have already cost a release

1. **A variant field dropped by a clone or a sanitiser.** `cloneProgramVariant()` at 8189 and `sanitizeProgramVariantEntry()` at 8564 each have to carry every field a variant can hold, including the per-exercise unit override. A field added to one path and not the other disappears silently on reload, on clone or on restore. Any new variant field goes into both, plus the save path, and gets a gate check that reloads.
2. **A user-facing string substituted for one that was specified.** Register sentences and approved copy are exact. A paraphrase that reads better is a defect.
3. **A CSS rule deleted while still in use.** The claimed dead-space fix was reported as done while the rule survived. Before removing a rule, grep the class name across the file; after removing it, prove the result by rendering the screen.
4. **A value that converts on display but not on input.** The cardio distance field showed miles and stored kilometres for a year of typing: 3.1 mi stored as 3.1 km, wrong by 61 percent, silently. Every display conversion needs its inverse on the input path, and a gate check that reads the stored value rather than the field.
5. **A register category flattened.** One commit deleted the renderer's features branch and merged the four features arrays into fixes in the same pass. Nothing looked broken. The guard is now check [49].
6. **A stored unit changed instead of displayed.** Body weight and waist were stored in whatever unit was on screen. Storage is canonical: kg and cm.
7. **A commit that does not contain what is on disk.** The git index in this workspace has committed a workflow file as all-NUL bytes and has reported a clean tree over stale files. Every commit verifies each staged blob is non-zero, NUL-free and byte-identical to the working file; every push verifies the pushed blob matches too.
8. **Reading the register wrongly.** Adjacent entries look like one block. A pass that merges 1.8.1 with 1.8 will report a category order that does not exist. Check per entry by version.

---

## 6. Release rules

### One version string, everywhere
Every one of these must carry the same version:

| Place | Line (1.10.5) |
| --- | --- |
| `index.html` meta `app-version` | 9 |
| `.github/workflows/ios.yml` `APP_VERSION` | 27 |
| `.github/workflows/ios.yml` `BUILD_NUMBER` (integer, increments every build) | 28 |
| `.github/workflows/ios.yml` `EXPECTED` (sha256 of the exact shipped `index.html`) | 60 |
| `.github/workflows/android.yml` `ANDROID_VERSION_NAME` | 22 |
| `.github/workflows/android.yml` `ANDROID_VERSION_CODE` (integer, increments every build) | 23 |
| `android/app/build.gradle` `versionCode` / `versionName` | 14-15 |
| `widget/Info.plist` `CFBundleShortVersionString` | 20 |
| `worker/worker.js` header comment | 1 |
| `worker/worker.js` health `version` | 5500 |

`EXPECTED` is the sha256 of the page that is actually live. Compute it after the page is final and before the commit.

### Every page change gets its own version
Never redeploy the same version string. A one-sentence copy fix is a version.

### Order of a release
1. Make the change. Extract-and-compile the inline scripts.
2. Run the gate, per file.
3. Bump every pin above, including `EXPECTED` from the final file.
4. Verify staged and pushed blobs.
5. Deploy the Worker first, then the page. The Pages project is not git-connected: pushing does not publish.
6. Verify the Worker health JSON says the new version, and the live page's sha256 matches `EXPECTED`.
7. Binaries only after the QA passes are clean. Never ship a binary carrying a defect a pass would have caught.

### Never without being asked
- Change the iOS runner image. If the macOS runner starves, cancel and redispatch the same job, and count the attempts.
- Change a storage key, a stored unit, or the meaning of an existing field.
- Reword approved copy or reclassify a register sentence.
- Add a new surface (a screen, a row, a card) to make a value visible.
- Remove or weaken a gate check.

---

## 7. The gate

### What it is
Playwright, one check per numbered item, run against the real page served locally at `http://127.0.0.1:8811` from the repo root.

| File | Items |
| --- | --- |
| `qa/tests/checklist-a.spec.js` | [1]-[10] numeric field behaviour |
| `qa/tests/checklist-b.spec.js` | [11]-[20] message placement, ceilings, register shape |
| `qa/tests/photo-id.spec.js` | [21]-[25] photo identification |
| `qa/tests/v1101.spec.js` | [26]-[28] |
| `qa/tests/v1102.spec.js` | [29]-[37] |
| `qa/tests/v1103.spec.js` | [38]-[44] |
| `qa/tests/v1104.spec.js` | [45]-[48] measurement system |
| `qa/tests/v1105.spec.js` | [49]-[53] register structure, distance conversion, unit hints |
| `qa/tests/surfaces.spec.js` | [S1]-[S7] screens, onboarding, console cleanliness |

Run per file: `cd qa && npx playwright test tests/v1105.spec.js --reporter=list`. The whole suite exceeds a short shell call.

### Helpers
`qa/tests/helpers/atlas.js`: `boot(page)` seeds onboarding and waits for paint, `tab`, `toolsPage`, `settingsPage`, `editSheet`, `addSheet`, `cardioSheet`, `closeSheet`, `typeInto`, `readField`, `APP_STATE_KEY`.

### How to add a check
1. A new file per version, `qa/tests/v1106.spec.js` next, and the next number in sequence. Never reuse a number.
2. `cover(info, [...])` lists the surfaces the check touches.
3. Drive the real UI through the helpers. Do not call internal functions.
4. Assert the user-visible string exactly, character for character, when copy is specified.
5. Assert the stored value by reading `localStorage.getItem(APP_STATE_KEY)` and inspecting the field the app actually writes.
6. Prove it fails when the fix is reverted. A check that passes both before and after is not a check.
7. State its real coverage honestly in the test name or a comment.

### What a check must not do
- Assert that a function ran, that an element exists, or that a page loaded.
- Assert a substring where the whole sentence is the requirement.
- Derive its expectation from the same source it is testing without saying so. Check [49] reads `WHATS_NEW` from the source and compares it with the rendered page; that catches a renderer that drops or reorders a category, and it cannot catch a sentence sitting in the wrong array. Copy classification stays a human review job.
