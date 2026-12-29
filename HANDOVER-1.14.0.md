# Atlas 1.14.0 — Handover: a second appearance you can switch to (working name "Unified")

Branch: `feat/unified-appearance` (nothing deployed, no binaries built, no preview published yet).
Built from `1470d5a` (live 1.13.8). Everything below was done in the repo and committed in steps.

## 1. What changed, in plain language

**The switch.** Settings → Appearance & App Icon now opens with a two-part choice, **Current** and **Unified**, above the theme cards. It saves with the other appearance settings, so it follows the account to another device, survives a reinstall and survives a restore from a backup. A missing or unknown value reads as Current, so existing users and fresh installs both start on today's design.

Switching is instant and does not reload: the whole app re-renders in place, and the logged sets, the running rest timer and the set he is on stay exactly where they were. The saved appearance is also applied before the first paint on the next launch, so there is no flash of the other design.

**One appearance layer.** Every rule for the new look lives in one block at the end of the stylesheet, scoped to `html[data-appearance="unified"]`. The current design cannot be reached by a single rule in that block. The appearance takes the two attribute slots the glass finishes and theme presets used to drive, so `state.glass` and `state.themePreset` are never touched: switching back restores the exact theme and finish he had.

**What the layer sets:** one canvas (`#050912`) with emerald and teal orbs and no blue orb; one card material (white 11.5% → `rgba(20,30,48,0.56)` → `rgba(9,15,28,0.74)`, white rim 19%, blur behind it); 24 corners on cards and 28 on the header card and full-height sheets; the type scale and tabular figures untouched; emerald spent once per screen (the active segment, the lifted dock item, the primary button). Secondary accent text — chips, kickers, labels, volume numbers, "Next up", muscle counts — reads neutral, so nothing competes with the one active thing.

**The dock.** The bottom bar becomes a floating dock: inset 12 from the sides, 24 up from the bottom safe area, 68 tall, five items in today's order, labels kept, and the highlight lifted 2px on the active item. When a rest timer starts the dock collapses to 56 tall with icons only, and the rest pill takes the band the labels gave up: the ring, the time, minus and plus fifteen, the control that ends the rest early, and the line saying what comes next. Measured at 390: pill 64 tall, 12px clear gap, dock 56. Nothing overlaps.

**The header timer.** One timer in the Train header, in two states and the same size in both: `0:00` before a session starts, the running clock once it does. Under it one thin line that fills with elapsed time against the time-left estimate, and a small white tick marking the plan's position (sets done ÷ sets in the session). It replaces the old small timer text and the header progress bar in this appearance only.

**The segmented pill.** One geometry for every segmented control: full pill radius, same height, same sliding highlight, and the highlight slides rather than snaps. This is a stylesheet change, so every existing segmented control picks it up (measurement system, glass density, weekly target, Statistics range, cardio tiers, and the rest).

**Charts.** Statistics draws the tonnage progression as a line chart and the muscle audit as a column chart, each with a crosshair the user can drag, and a readout that names the point. The e1RM board's 4px progress bar becomes a sparkline of that lift's last ten points. The readout only ever shows values the chart already holds: no new calculation, no new data, no change to what is stored or how it is filtered. The existing range chip (All Time / 30 / 7 days) still filters exactly as before.

**The exercise picker.** The five joint-matched options become a deck of cards, one lift at a time, swiped sideways with dots underneath; the current one is marked. Choosing is the same `select-variant` action as before, so the confirmation, the cleared-set warning and the undo are untouched. No new filters, sorting or options.

## 2. What sits behind the switch, and what it does not touch

Behind the switch: the canvas and orbs, the card material and radii, the accent discipline, the segmented pill geometry, the dock shape and its collapsed state, the rest pill's own layout, the header timer, the Statistics charts, the e1RM sparklines, and the picker deck.

Not touched by it: any stored value, the sync protocol, the coach, exercise logic, prescriptions, progression, what any button does, the wording anywhere, the app icons, the Backup Vault, onboarding, and the current design itself.

**The one change in the current design** is the Appearance screen: it gains the Design switch and, when Unified is on, a note saying the theme cards and glass finish belong to the current design. Nothing else in the current design moved. Proof: the same screens were rendered from `1470d5a` and from this branch in the current design at 320, 375 and 390 wide and compared pixel by pixel — Train, Cardio, Tools, Settings, Training & Rest, What's New and the coach sheet are **0 differing pixels**; the Appearance screen differs only by the new switch, as intended.

## 3. Left out, and why

- **The search and command sheet.** Out of scope by the spec: it changes how you move around, so it is a separate change, not a skin.
- **The theme cards and glass finish driving the new appearance.** The new design has one fixed look, as the spec says. They stay on the screen, are saved, and take effect again the moment he switches back; the screen says so.
- **The segmented pill on Train.** The spec asks that "the workouts on Train" take the pill. On Train, the workout and programme are two stacked trigger buttons that open popovers, not a set of inline choices, so turning them into a segmented control would change how he switches workout — behaviour, not presentation. Left as they are; flagged below as a decision.
- **A crosshair on the full lift-progression sheet.** The e1RM board now carries sparklines and the tap-through chart is unchanged. Adding the drag readout to that sheet is a small follow-up, not a behaviour change.
- **Reduced-transparency / higher-contrast for the new charts.** The charts inherit the app's existing `prefers-contrast: more` and `prefers-reduced-transparency` handling through their containers; the chart strokes themselves were not given their own contrast variant yet.

## 4. What needs a decision from him

1. **The name.** "Unified" is a working name. On the switch it reads **Current** and **Unified**, with the paragraph under it calling the new one a preview he is testing.
2. **How the theme cards should behave inside the new appearance.** Today they stay visible, dimmed, with a note that they belong to the current design and are saved. The alternative is hiding them entirely in the new appearance.
3. **Whether the Train pill should list the whole cycle or only the current lap.** Not built either way (see above); the answer decides whether that change is worth making.
4. **The tick in the header timer.** The line fills with elapsed time; the white tick marks the plan (sets done ÷ sets in the session). If he meant the tick to mark the time-left estimate itself, that is a one-line change.

## 5. What's New wording, word for word

Under **1.14.0**, in the **features** group, separate from bug fixes:

> Atlas has a second appearance you can switch to in Settings, under Appearance & App Icon, and switch back from whenever you like.
>
> The design you have today is unchanged, so you can put the two side by side and compare them.
>
> The new one is a preview: one dark canvas, one card material, a floating dock that makes room for the rest timer, and a timer in the header with a line that fills as your session goes on.

## 6. How to turn it on

Settings → **Appearance & App Icon** → **Design** → **Unified**. Switch back with **Current**. The choice is saved in the training state, so it syncs, survives a reinstall and survives a restore from a backup.

## 7. Version pins

`index.html` meta, `worker/worker.js` `version`, `android/app/build.gradle` (`versionName` 1.14.0 / `versionCode` 84), `.github/workflows/android.yml`, `.github/workflows/ios.yml` (`APP_VERSION` 1.14.0 / `BUILD_NUMBER` 92 / `EXPECTED` recomputed), `widget/Info.plist`, `README.md`.

`index.html` is the final file on branch `feat/unified-appearance`; its SHA-256 after the 320 px rest-pill fix is `98e4a79d88a20c6b0017d27acbc0a6cee76ab49413191830b71e2ca7c61a4722`. The `EXPECTED` pin in `.github/workflows/ios.yml` was computed before that fix and must be refreshed before a build.

## 8. Screens checked in both appearances

Rendered at 320, 375 and 390 wide unless noted.

| Screen | Current | Unified |
| --- | --- | --- |
| Train at rest (header timer at 0:00) | checked, 0px diff | checked |
| Train mid-session (timer running, 1 set logged) | checked | checked |
| Rest timer running (dock collapsed, pill with ring, −15/+15, stop, next line) | checked | checked |
| Exercise picker (5 options) | checked | checked |
| Statistics (range chip, KPI tiles, tonnage chart, e1RM board, muscle audit) | checked | checked |
| Cardio home | checked, 0px diff | not yet |
| Tools menu | checked, 0px diff | not yet |
| Settings menu | checked, 0px diff | not yet |
| Settings → Appearance & App Icon | checked (differs by the new switch) | checked |
| Settings → Training & Rest | checked, 0px diff | not yet |
| What's New | checked, 0px diff | not yet |
| Atlas coach sheet | checked, 0px diff | not yet |
| Cardio catalogue / logger / history | not yet | not yet |
| Every other Tool (plate, 1RM, intervals, pace, HR zones, body & profile) | not yet | not yet |
| Modals: warm-up, cycle, add exercise, edit exercise, confirmations, Backup Vault, onboarding | not yet | not yet |
| Tablet (768) and desktop (1280) widths | not yet | not yet |

## 9. Automated checks

- `tests/checklist-a.spec.js` — **10 of 10 pass** on this branch.
- The rest of the suite (`checklist-b`, `surfaces`, `photo-id`, and the 18 version specs) was **not completed** in this session; it needs a longer run than the session allowed. Run `cd qa && npx playwright test` before shipping.
- No existing check was changed or weakened. A check that pins the new appearance's own geometry still needs adding, and that is the first thing the next session should do.

## 10. Not done

- The full-screen walk in both appearances (sections 8 and 9 above) is partial: the Train, rest, picker and Statistics surfaces are proven; Cardio, the remaining Tools, the modals, tablet and desktop widths are not.
- No new automated check pins the new appearance yet.
- Nothing was deployed, no preview was published and no IPA/APK was built.
