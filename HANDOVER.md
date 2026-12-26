# Atlas `1.11.0` Handover

Base build: `1.10.6`

## Version & Build Pin Matrix

| File | Key | Value |
| :--- | :--- | :--- |
| `index.html` | `<meta id="meta-app-version">` | `1.11.0` |
| `index.html` | `WHATS_NEW[0].version` | `"1.11.0"` |
| `index.html` | SHA-256 (`EXPECTED` in `.github/workflows/ios.yml`) | `cf7ac27174c711b692a42fc259c9b91a77187337daacbd4978c463b423ee6336` |
| `worker/worker.js` | Comment header & `service: "ppl-coach", version` | `1.11.0` |
| `.github/workflows/ios.yml` | `APP_VERSION` / `BUILD_NUMBER` | `'1.11.0'` / `'68'` |
| `widget/Info.plist` | `CFBundleShortVersionString` / `CFBundleVersion` | `1.11.0` / `68` |
| `android/app/build.gradle` | `versionName` / `versionCode` | `"1.11.0"` / `61` |
| `.github/workflows/android.yml` | `ANDROID_VERSION_NAME` / `ANDROID_VERSION_CODE` | `'1.11.0'` / `'61'` |

## Summary of `1.11.0` Changes

1. **Unified 6-System Design Specification (`DESIGN-SYSTEM.md`)**:
   - Synthesized **Apple HIG** (base hierarchy, Liquid Glass surfaces, usability, `44×44pt` touch targets, `>=16px` input typography, accessibility media queries), **Microsoft Fluent 2** (`4px` spatial quantum & 3-tier tokens), **Atlassian Design System** (`8px` macro whitespace rhythm), **IBM Carbon** (semantic border/text tokens & solid `2x` card alignment), **Ant Design** (`24`-column dashboard grid), and **Google Material 3** (Window Size Classes: Compact `<600px`, Medium `600–839px`, Expanded `840–1199px`, Large `>=1200px`) into one non-mixed specification.
2. **Non-Mixed `4px` Token Scale & Component Consistency**:
   - Declared `:root` tokens (`--sp-*`, `--rad-*`, `--fs-*`, `--tap-min`, `--grid-cols`, `--text-*`, `--border-*`, `--focus-ring`) and normalized off-grid spacing, border-radius, and contrast values across Train, Cardio, Tools, Statistics, Settings, Coach, Onboarding, Popovers, and Modals.
3. **Apple HIG `44×44px` Touch Targets, `>=16px` Input Floor & WCAG AA Accessibility**:
   - Upgraded every interactive control across all screens and modals to `>=44×44px` effective hit area (direct sizing on primary pills/buttons and transparent `::after` hit-expansion on compact inline controls).
   - Raised every `<input>`, `<select>`, and `<textarea>` (`.add-ex-input`, `.edit-ex-cue-area`, `#cardio-log-exercise-select`, `[data-csv-remap-idx]`, LISS machine inputs, note inputs) to `16px` font size.
   - Elevated secondary/placeholder contrast to WCAG AA (`>=4.5:1`) and added `:focus-visible`, `prefers-reduced-transparency: reduce`, and `prefers-contrast: more` rules.
4. **Adaptive 24-Column Dashboard Layouts**:
   - Added pure-CSS 24-column responsive layouts across `600px`, `840px`, and `1200px` breakpoints (split command rail + workout deck on Train, paired 12+12 cards on Cardio Home and Tools Profile, and 24-column multi-panel dashboard layout on Statistics) while preserving 100% of `<600px` mobile DOM structure and standing QA geometry contracts (`[1]`–`[79]`).
