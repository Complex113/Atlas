# Atlas Unified Design System Specification (`v1.11.0`)

Atlas `1.11.0` unifies the six industry design systems below into **one deterministic, non-mixed UI specification** tailored to an offline-first Liquid Glass gym logger across phone, foldable, tablet, and desktop viewports:

1. **Apple Human Interface Guidelines (HIG)** (`developer.apple.com/design/human-interface-guidelines`) — **Base Foundation**: layout hierarchy, Liquid Glass surface elevation, SF Pro typography, usability, thumb-zone ergonomics, `44 × 44 px` minimum touch targets, `>= 16 px` input floor, safe-area awareness, and accessibility preferences (`prefers-reduced-motion`, `prefers-reduced-transparency`, `prefers-contrast: more`).
2. **Microsoft Fluent 2** (`fluent2.microsoft.design`) — **Atomic Quantum & Design Tokens**: strict `4 px` base spatial quantum (`1u = 4 px`) and 3-tier global -> semantic -> component CSS custom property architecture (`--sp-*`, `--rad-*`, `--fs-*`, `--text-*`, `--border-*`).
3. **Ant Design** (`ant.design`) — **24-Column Dashboard Grid**: `repeat(24, minmax(0, 1fr))` responsive dashboard grid with symmetric `(16 + 8n) px` gutters (`16 px` on Compact/Medium, `24 px` on Expanded/Large) allowing clean `24 / 12 / 8 / 6`-span analytics and split-pane training workspaces.
4. **Google Material 3** (`m3.material.io`) — **Responsive & Adaptive Window Size Classes**: deterministic layout breakpoints across **Compact** (`< 600 px`), **Medium** (`600 – 839 px`), **Expanded** (`840 – 1199 px`), and **Large** (`>= 1200 px`), preserving single-handed reach on phones while expanding multi-column dashboards on tablets and desktops.
5. **Atlassian Design System** (`atlassian.design`) — **`8 px` Macro Whitespace Rhythm**: section and card gaps step strictly on `8 px` multiples (`16, 24, 32, 40, 48, 64 px`), enforcing the proximity rule (`internal padding <= external container gap` and `micro gap < card padding <= macro section gap`).
6. **IBM Carbon Design System** (`carbondesignsystem.com`) — **Spacing Tokens & Solid `2x` Grid Discipline**: named semantic spacing/border/text tokens (`--border-subtle`, `--border-strong`, `--text-primary` through `--text-subtle`) and solid geometric card boundaries where sibling cards align to exact column edges without ragged widths.

## 1. Non-Mixed Spacing & Token Architecture

A single **`4 px` spatial quantum** governs every component and layout rule. Arbitrary off-scale values (`3, 5, 6, 7, 9, 10, 11, 13, 14, 15, 17, 18, 22, 26 px`) are prohibited outside documented sub-360 px micro-phone compression or pixel-locked QA regression contracts (Section 6).

| Token | Value | Scale Role | Source Alignment | Primary Application |
| :--- | :--- | :--- | :--- | :--- |
| `--sp-0` | `0px` | Zero | Fluent 2 / Carbon | Flush resets |
| `--sp-025` | `2px` | Optical hairline (`0.5u`) | Fluent 2 `spacingHorizontalXXS` | Switch track inset, optical badge offset, progress bar track inset |
| `--sp-050` | `4px` | Micro step 1 (`1u`) | Fluent 2 `XS` / Carbon `$spacing-02` | Tight tag gaps, label-to-value micro stack, segmented track padding |
| `--sp-100` | `8px` | Micro/Macro step 2 (`2u`) | Atlassian `space.100` / Carbon `$spacing-03` | Chip/button clusters, compact grid gutters, inline icon gaps |
| `--sp-150` | `12px` | Micro step 3 (`3u`) | Fluent 2 `M` / Carbon `$spacing-04` | Input horizontal inset, well internal padding, intra-card vertical rhythm |
| `--sp-200` | `16px` | Macro base (`4u` / `2×8`) | Atlassian `space.200` / Carbon `$spacing-05` | Standard card padding, modal/sheet padding, Compact/Medium grid gutter |
| `--sp-250` | `20px` | Mid inset (`5u`) | Fluent 2 `XL` | Spacious hero/onboarding card inset |
| `--sp-300` | `24px` | Macro step 2 (`6u` / `3×8`) | Atlassian `space.300` / Carbon `$spacing-06` | Expanded/Large 24-col dashboard gutter, Medium/Expanded shell margin |
| `--sp-400` | `32px` | Macro step 3 (`8u` / `4×8`) | Atlassian `space.400` / Carbon `$spacing-07` | Large desktop outer shell margin, major section separation |
| `--sp-500` | `40px` | Macro step 4 (`10u` / `5×8`) | Atlassian `space.500` | Full-bleed modal/onboarding vertical clearance |
| `--sp-600` | `48px` | Macro step 5 (`12u` / `6×8`) | Carbon `$spacing-09` | Primary CTA touch height (`48px`), prominent hero spacing |
| `--sp-800` | `64px` | Macro step 6 (`16u` / `8×8`) | Carbon `$spacing-10` | Floating navigation bar height (`64px`), expanded rest dock height |

### Corner Radius Scale (`4 px`-Aligned Concentric Nesting)

Concentric surfaces satisfy `outer_radius = inner_radius + container_padding` wherever nested wells sit inside cards:

| Token | Value | Application |
| :--- | :--- | :--- |
| `--rad-xs` | `4px` | Progress segments, barbell collar/plate geometry |
| `--rad-sm` | `8px` | Compact set-number badges, micro indicators |
| `--rad-md` | `12px` | Form inputs (`.glass-input`), checkbox buttons (`.check-btn`), icon squircles |
| `--rad-lg` | `16px` | Inner wells (`.glass-well`), list rows, segmented tracks (`.seg-track`), coach bubbles |
| `--rad-xl` | `20px` | KPI tiles (`.kpi-tile`), settings menu rows (`.settings-menu-item`) |
| `--rad-2xl` | `24px` | Workout cards (`.exercise-card`, `.liss-card`, `.studio-card`), cycle triggers, popovers |
| `--rad-3xl` | `28px` | Persistent brand header (`.brand-card`), modal sheets (`.modal-card`), coach drawer |
| `--rad-pill` | `999px` | Action pills, quick strip controls, floating bottom bar, Dynamic Island toast & rest dock |

## 2. Apple HIG Typography & Numeric Readability Scale

Atlas uses the native Apple system font stack (`-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif`) with `font-variant-numeric: tabular-nums` enforced on all live timers, set numbers, loads, reps, e1RM readouts, and KPI metrics so digits never jitter horizontally during countdowns or input updates.

| Token | Size / Line-Height | Weight | Tracking | HIG Role & Usage |
| :--- | :--- | :--- | :--- | :--- |
| `--fs-caption2` | `11px` / `16px` | `700–800` | `+0.04em` to `+0.07em` | Floor for kickers, uppercase section labels, micro tags, nav labels |
| `--fs-caption1` | `12px` / `16px` | `600–700` | `0` | Secondary subtitles, cue lines, What's New bullets (`12px / 1.48`), metadata |
| `--fs-footnote` | `13px` / `18px` | `700–800` | `-0.005em` | Compact row titles, coach bubbles, pill labels, table summaries |
| `--fs-subhead` | `15px` / `20px` | `700–800` | `-0.01em` | Exercise card titles, card sub-headers, primary CTA labels |
| `--fs-callout` | `16px` / `22px` | `700–800` | `-0.015em` | **Mandatory floor for all `<input>`, `<select>`, `<textarea>` controls** (prevents iOS Safari auto-zoom); cycle names |
| `--fs-body` | `17px` / `24px` | `700–800` | `-0.015em` | Studio card headings (`.studio-title`), sheet headings |
| `--fs-title3` | `20px` / `24px` | `800` | `-0.02em` | Brand title, KPI values, modal display numbers |
| `--fs-title2` | `24px` / `28px` | `800` | `-0.025em` | Onboarding headings, LISS live clock, primary KPI callouts |
| `--fs-title1` | `28px` / `32px` | `800` | `-0.03em` | Interval/cardio active stopwatch numerals |
| `--fs-display` | `40px` / `44px` | `800` | `-0.035em` | Hero timer & splash wordmark |

## 3. Usability, Touch Ergonomics & WCAG AA Accessibility

1. **Universal `44 × 44 px` Touch Target (`--tap-min: 44px`)**:
   - Every interactive `<button>`, `[role="switch"]`, `[role="button"]`, `<select>`, and tappable control exposes at least a `44 × 44 px` hit target.
   - Standard buttons and rows size directly to `min-height: 44px; min-width: 44px` (including `.quick-pill`, `.settings-back-btn`, `.coach-chip`, `#coach-input`, `#coach-send`, `[data-action="coach-clear"]`, `.add-ex-photo-btn`, `.photo-id-manual-btn`, `.photo-id-again-btn`, `#scroll-top-btn`, LISS controls, and Backup Vault actions).
   - Visually compact controls inside dense bars (`.how-to-btn`, `.rx-pill.is-rest`, `.rx-pill.is-tool`, `.set-num-btn`, `button.prev-btn`, `.set-row .glass-input`, `.add-ex-input`, `button.ios-switch`, `[data-action="delete-history"]`, `#rest-dock` compact actions, and inline banner actions) use transparent `::after` pseudo-element hit-expansion (`position: relative` + `::after { content: ""; position: absolute; inset: ... }`) so the touch target reaches `>= 44 × 44 px` without inflating card height or violating compact single-row geometry.
2. **WCAG 2.2 AA Contrast Tokens (`>= 4.5:1` Text, `>= 3:1` UI Strokes)**:
   - `--text-primary: #ffffff` (`19.8 : 1` on `#050912`).
   - `--text-secondary: #e2e8f0` (`15.6 : 1` on `#050912`).
   - `--text-muted: #cbd5e1` (`12.6 : 1` on `#050912`) — replaces washed-out low-opacity secondary copy.
   - `--text-subtle: #94a3b8` (`6.8 : 1` on `#050912`, `5.8 : 1` on `#0b1220` glass surfaces) — placeholders and tertiary captions never drop below `rgba(148, 163, 184, 0.86)` (`>= 4.7 : 1`).
   - `--border-subtle: rgba(255, 255, 255, 0.14)` and `--border-strong: rgba(255, 255, 255, 0.24)` keep container and input boundaries crisp in gym lighting.
3. **Keyboard Focus & System Accessibility Media Queries**:
   - `:focus-visible` renders a dual-ring high-contrast indicator (`--focus-ring: 0 0 0 2px var(--bg-base), 0 0 0 4px var(--accent-hex)`).
   - `@media (prefers-reduced-motion: reduce)` collapses decorative spring/orb animations to instant state changes (`<= 1 ms`).
   - `@media (prefers-reduced-transparency: reduce)` replaces translucent glass fills with high-opacity solid slate surfaces (`#0b1220` / `#111a2e`) and disables heavy backdrop blur.
   - `@media (prefers-contrast: more)` elevates border strokes to `rgba(255, 255, 255, 0.36)` and promotes muted text to `#f1f5f9`.

## 4. Material 3 Adaptive Window Size Classes & Ant Design 24-Column Grid

Every top-level screen adapts across four deterministic Material 3 Window Size Classes using Ant Design's **24-column CSS Grid** (`grid-template-columns: repeat(24, minmax(0, 1fr))`) and Carbon's solid `2x` card alignment—applied directly to existing semantic containers so zero DOM wrappers or behavioral selectors change:

| Window Size Class | Viewport Range | Shell Max-Width | Grid Columns & Gutter | Adaptive Behaviour |
| :--- | :--- | :--- | :--- | :--- |
| **Compact** | `< 600px` (`320–599px`) | `540px` | 1-col stack (`16px` card rhythm; `12px` at `<= 359px`) | Thumb-first mobile stack; floating bottom capsule tab bar; single-row quick strip and 5-column set table (`Set · Prev · Load · Reps · Done`). |
| **Medium** | `600px – 839px` | `768px` (`24px` outer inset) | `24` cols, `16px` gutter | `.kpi-grid` expands to 4-up (`span 6 × 4`); Cardio Home pairs `#cardio-start-card` (`span 12`) + `#cardio-home-nav-card` (`span 12`); Tools Profile pairs Body Check-In (`span 12`) + Profile Fields (`span 12`); Stats pairs Readiness (`span 12`) + Tonnage Progression (`span 12`). |
| **Expanded** | `840px – 1199px` | `1080px` (`24px` outer inset) | `24` cols, `24px` gutter | **Train** becomes a 2-pane 24-col workspace: left command rail (`span 9`: programme/workout triggers, quick strip, status banners, coach notes/review, LISS finisher & complete CTA) + right exercise deck (`span 15`). **Stats** pairs Readiness (`span 12`) + Tonnage (`span 12`) and e1RM Lift Board (`span 12`) + Anatomical Muscle Audit (`span 12`), with KPI header and Timeline spanning `24` columns. |
| **Large** | `>= 1200px` | `1240px` (`32px` outer inset) | `24` cols, `24px` gutter | **Train** left command rail (`span 8`) + right `#exercise-deck` (`span 16`) with 2-up exercise cards (`grid-template-columns: repeat(2, minmax(0, 1fr))`, `.add-exercise-cta` spanning `1 / -1`). **Cardio Catalogue** and **Tools / Settings** sub-screens utilize balanced 24-column multi-card dashboard spans. |

## 5. Page-by-Page & Component Application Matrix

| Surface / Component | Applied Unified Rules |
| :--- | :--- |
| **Persistent Header (`.brand-card`)** | `--rad-3xl` (`28px`), `--sp-200` (`16px`) padding, `44×44` icon squircle (`--rad-md`), `tabular-nums` set/volume/timer stack, paused timer dimmed (`font-weight: 600; opacity: 0.72`). |
| **Train Command Rail & Quick Strip** | `--sp-100` (`8px`) control stack, `--rad-2xl` (`24px`) cycle/workout triggers, `.quick-pill` raised to native `44px` height (`--tap-min`) while keeping `.is-session-pill` locked at `96px` width across `Start` / `Pause` / `Resume` on one row down to `320px`. |
| **Exercise Cards & Set Table** | `--rad-2xl` (`24px`), `--sp-200` (`16px`) padding, `Set · Prev · Load · Reps · Done` 5-column layout, `16px` inputs, `44×44` `.check-btn` + hit-expanded `.how-to-btn`, `.rx-pill.is-rest`, `.rx-pill.is-tool`, `.set-num-btn`, and `button.prev-btn`. |
| **LISS Finisher & Session Footer** | `--rad-2xl` (`24px`) card, `--sp-200` (`16px`) padding, `44px` Mark Done / Start / Reset buttons, `16px` custom minutes input, `56px` (`14u`) `#finish-session-btn` primary capsule. |
| **Cardio Home, Catalogue & Logger** | 24-col paired cards on `>= 600px`, `56px` primary Start CTA, `52px` (`13u`) navigation rows, `44px` sticky `16px` search bar, `16px` activity `<select>` and numeric detail fields in `#modal-portal`. |
| **Tools Menu, Calculators & Stats** | 24-col dashboard layout on `>= 600px` / `>= 840px`, `44px` segmented buttons & back pills, `44px` Export CSV pill, `44×44` hit-expanded timeline delete buttons, `16px` calculator & profile inputs. |
| **Settings Menu & Sub-Screens** | `--rad-xl` (`20px`) menu rows (`min-height: 56px`), all standalone `button.ios-switch` toggles expanded to `>= 48×44px` hit targets, `44px` Vault/Training action pills, `16px` CSV remap `<select>` controls. |
| **Modals, Popovers, Coach & Onboarding** | `--rad-3xl` (`28px`) sheets, `16px` form controls (`.add-ex-input`, `.edit-ex-cue-area`, `#coach-input`, LISS machine inputs), `44px` `.coach-chip`, `#coach-send`, `[data-action="coach-clear"]`, `.add-ex-photo-btn`, `.photo-id-manual-btn`, `.photo-id-again-btn`, and `#scroll-top-btn`. |

## 6. Documented Structural & QA Regression Contracts

To preserve zero layout shift and 100% backward compatibility with the standing Playwright suite (`[1]`–`[76]`, `[S1]`–`[S7]`), the following compact measurements are explicitly retained as structural invariants at `< 600 px`:

1. **Sheet Warning Line Box (`[2]`, `[9]`)**: At `390 × 844`, `#modal-portal.is-centered` uses `16 px` outer padding, `.modal-card` uses a `1 px` border, and `.modal-body` uses `16 px` horizontal padding (`16 + 1 + 16 = 33 px` left coordinate, `390 - 66 = 324 px` message width).
2. **Edit Exercise Sheet Height (`[30]`)**: Inside `#modal-body .add-ex-form`, `.add-ex-input` renders at `40 px` visual height (`10u` on the `4 px` grid, `font-size: 16px`, hit-expanded to `44 px` via `::after`) with `8 px` (`--sp-100`) form gap and one reserved `54 px` `[data-num-reserve]` message slot so `.modal-card` stays `< 700 px` (`~668 px`) at `390 × 844` with `0 px` field shift when a warning speaks.
3. **What's New Line Geometry (`[12]`)**: At `390 × 844`, `#app-shell` (`14 px` mobile edge inset; `16 px` / `24 px` / `32 px` from `600 px` upward), `.studio-card` (`16 px` padding, `1 px` border), `.whats-new-entry` (`12 px` vertical / `13 px` horizontal inset, `1 px` border), and `.whats-new-list` (`16 px` left list gutter, `font-size: 12px; line-height: 1.48`) maintain the exact `284 px` column width and `17.76 px` leading across every historical release entry.
4. **Compact Set Row Fit (`[63]`)**: At `390 px`, `375 px`, and `320 px`, `.set-row` keeps its responsive column tracks (`20px minmax(72px, 1fr) 66px 50px 44px` at `>= 390 px`, `18px minmax(68px, 1fr) 62px 46px 44px` at `360–389 px`, and `16px minmax(64px, 1fr) 58px 42px 44px` at `<= 359 px`) so `"1022.5×12"` never clips in `Prev` and `Load` stays `>= 62 px` wide at `390 px`.
