# Jamii Air — Design Brief

| | |
|---|---|
| **Document** | 04 — Design Brief |
| **Version** | 3.9 (2026-11-20: §13.1 the portal's page is white, not cream, and the sign-in page has a picture on the left with the form on the right; I.10) · 3.8 (2026-11-20: §13.1 the portal in the Kidili look — purple sidebar, cream frame, Nunito, avatars, lists that show their data; I.8) · 3.7 (2026-11-18: §16.4 every dock tab shows its name under its icon; I.6) · 3.6 (2026-11-18: §16.15 Shops — product cards, the product page, New product; K6b) · 3.5 (2026-11-12: §16.8 the profile has no cover, the kanga band goes with it; I.4) · 3.4 (2026-11-09: §4.4 icons, never emoji or typed symbols, emoji only where users react or write; §16.12 ticks as icons; I.2) · 3.3 (2026-11-05: §16.14 a human touch — doodles, one empty state, copy in a person's voice, two-line greeting; stage H) · 3.2 (2026-11-04: §16.13 Udaku rooms in Baraza, as built in K4.4) · 3.1 (2026-11-04: §16.11 Stories and §16.12 Chat in Baraza, as built in K3.4 and K5.4) · 3.0 (2026-11-03: §16 Baraza, the Kidili design language, approved by the owner and built) · 2.5 (2026-11-01: K2.3 — §15.4 the Ocean player as built, `overlay.ocean` and `overlay.onOceanMuted`) · 2.4 (2026-11-01: K1.6 — §15.2 the portal, share page and messages as built) · 2.3 (2026-11-01: K1.4a — §15.4 button kinds as built) · 2.2 (2026-11-01: K1.2 built — §15.2 icons, splash and line as built) · 2.1 (2026-11-01: K1.1 built — §15.3 gains the dark palette as built and a darker `like` for the cream) · 2.0 (2026-10-31: **Kidili** — new brand, colours, navigation and screens, §15; screens approved by the owner 2026-10-31) · 1.3 (designs delivered and approved on a Claude design canvas, §12; §5 motion as built) |
| **Status** | **Approved** — 2026-10-11 |
| **Date** | 2026-10-09 |
| **For** | Whoever produces the designs (the engineer with Claude Code until a designer joins — D-11), mobile and web engineers |
| **Related** | [01 BRS](01-business-requirements-specification.md) · [03 App Flow](03-app-flow-document.md) |

---

## 1. Project summary

Jamii Air is a mobile app for sharing photos (and, from Release 2, short videos) with friends and community. The app is for adults (18+). The pilot is 10 invited users in East Africa; the design must already feel like a finished, trustworthy product and scale to thousands of users without a redesign.

**The design job:** create a brand identity and a mobile UI system (plus light-touch wireframes for the separate admin web portal, §13) that makes Jamii Air feel *warm, local and light* — while being as fast and familiar to use as the social apps people already know.

## 2. Brand

### 2.1 Name & meaning

- **Jamii** — Swahili for *community*. The product is about people, not content for its own sake.
- **Air** — lightness, openness, being "on air"; also a promise of a *light* app that respects data bundles and older phones.

### 2.2 Personality

| We are | We are not |
|---|---|
| Warm, friendly, communal | Corporate, cold |
| Light, fast, uncluttered | Heavy, busy, ad-like |
| Proudly East African, quietly so | Stereotyped "safari" or flag-colour clichés |
| Expressive through *people's photos* | Expressive through loud chrome that competes with photos |
| Safe and respectful | Edgy or provocative |

### 2.3 Brand line (working)

*"Your people, on air."* / *"Jamii yako, hewani."* — to be validated with pilot users.

## 3. Design principles

1. **Content first.** Photos are the hero. UI chrome is neutral and recedes; brand colour is used sparingly for actions and moments of delight.
2. **Familiar over novel.** Use patterns users already know (bottom tabs, double-tap to like, pull-to-refresh). Innovate in tone and warmth, not in navigation.
3. **Light on data, light on device.** No decorative images, video backgrounds or heavy custom fonts. Every asset must justify its bytes.
4. **Calm feedback.** Every action responds instantly (optimistic UI) with subtle motion; errors are gentle and always offer a next step.
5. **Bilingual by design.** Every layout must work in English *and* Swahili (Swahili strings are often 20–40 % longer).
6. **Accessible by default.** Contrast, touch targets and font scaling are requirements, not polish.

## 4. Visual direction

### 4.1 Colour

Inspired by East African sunset light: a warm terracotta-orange primary, a deep evening indigo, and a lake-teal accent — on clean neutrals so photos stay true.

All text/background pairs below have been checked for **WCAG 2.1 AA (≥ 4.5 : 1)**.

| Token | Light mode | Dark mode | Use | Contrast |
|---|---|---|---|---|
| `color.bg` | `#FFFFFF` | `#0E0E12` | Screen background | — |
| `color.surface` | `#F3F4F6` | `#18181F` | Cards, inputs, sheets | — |
| `color.text` | `#111827` | `#F3F4F6` | Primary text | 17.7 / 17.5 |
| `color.textMuted` | `#6B7280` | `#9CA3AF` | Timestamps, secondary | 4.8 / 7.6 |
| `color.primary` | `#C2410C` *(Jamii Terracotta)* | `#FF7A45` | Primary buttons, links, active tab | white on light 5.2 · dark text on dark 7.5 |
| `color.onPrimary` | `#FFFFFF` | `#0E0E12` | Text on primary | — |
| `color.brandDeep` | `#1E1B4B` *(Evening Indigo)* | `#1E1B4B` | Splash, logo, onboarding headers | white on it 16.0 |
| `color.accent` | `#0F766E` *(Lake Teal)* | `#2DD4BF` | "Following" state, success highlights | 5.5 / 10.4 |
| `color.like` | `#E11D48` | `#FB7185` | Liked heart only | 4.7 / 7.2 |
| `color.danger` | `#B91C1C` | `#F87171` | Destructive actions, errors | 6.5 / 7.0 |
| `color.success` | `#15803D` | `#4ADE80` | Confirmations | 5.0 / 11.1 |
| `color.border` | `#E5E7EB` | `#2A2A33` | Dividers, input borders | non-text |

Rules: brand orange is **never** used as a large background behind photos; the like-red is reserved for the like state; no gradients on core UI (a brand gradient Indigo → Terracotta is allowed on splash/onboarding only).

### 4.2 Typography

- **UI:** platform system fonts — Roboto (Android), SF Pro (iOS). Zero download cost, best rendering, best Dynamic Type support.
- **Brand display (logo & onboarding headlines only):** one geometric, rounded display face with full Latin coverage (designer to propose, e.g. a rounded sans). Must be licensed for app embedding; ≤ 1 weight.

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `type.display` | 28 / 34 | Bold | Onboarding titles |
| `type.title` | 20 / 26 | Semibold | Screen titles, profile name |
| `type.body` | 15 / 21 | Regular | Captions, comments |
| `type.bodyStrong` | 15 / 21 | Semibold | Usernames |
| `type.caption` | 13 / 18 | Regular | Timestamps, counts, helper text |
| `type.button` | 15 / 20 | Semibold | Buttons |

All sizes scale with OS font settings up to 200 % without truncating critical actions.

### 4.3 Spacing, shape, elevation

- 4-pt base grid; common steps 4 · 8 · 12 · 16 · 24 · 32. Screen side padding 16.
- Radius: 8 (inputs, small cards) · 12 (sheets, dialogs) · full (avatars, pills). **Photos in the feed are full-bleed with 0 radius**; grid thumbnails 0 radius with 2-pt gaps.
- Elevation: flat UI; separation by surface colour and hairline borders. Shadows only on bottom sheets and toasts.

### 4.4 Iconography

Outline icon set at 24 pt with 1.75–2 pt stroke (e.g. Lucide or Phosphor — open-source, consistent). Filled variant only for active states (active tab, liked heart). Custom icons limited to the logo and the like animation.

**Icons, never emoji or typed symbols** (owner, 2026-11-09, I.2): emoji belong to users only, where they react (Udaku reaction chips, §16.13) or in what they write in posts and messages. Nothing the team writes carries one: not the app, the portal, push text, the API docs or the code. Anything that means something on screen (a kind of post, a tick, a vote, a verified mark, a way back) is drawn with the icon set: `Icon` in the app, `lucide-react` in the portal. It is not written as an emoji (📷 🎬 📊) or a text symbol (✓ ✓✓ ←) inside a string, because those look different on every phone and font and sit badly beside the line icons. The icon goes next to the text, not into the translation. Push text cannot carry an icon, so it says it in words ("Sent a photo", "Posted a video", "Poll: …"). `…` and `•` are ordinary punctuation.

### 4.5 Logo

Deliver: app icon (Android adaptive + iOS), monochrome notification icon (Android requires a white silhouette), wordmark, splash. Idea space: a speech/air bubble formed by people or a circle of connected dots ("community"), using Indigo + Terracotta. Must be recognisable at 24 px and in monochrome.

### 4.6 Imagery & illustration

Empty states and onboarding use a small set of simple, flat, warm illustrations featuring diverse East African people — vector (SVG), each < 15 KB. No stock photography in the UI.

## 5. Motion

| Moment | Motion | Duration |
|---|---|---|
| Like (double-tap) | Heart scales 0 → 1.2 → 1 over photo, fades out | 600 ms |
| Like (button) | Heart bounce + fill colour change | 250 ms |
| Follow → Following | Button morph + colour change to accent | 200 ms |
| Screen transitions | Platform-native stack transitions | native |
| Skeleton shimmer | Subtle, low-contrast | 1.2 s loop |
| Toasts | Slide/fade from top | 200 ms |

All animations run on the UI thread and respect the OS "Reduce motion" setting (replace with fades). As built (Plan 3.9): React Native `Animated` with the native driver, since the like motions are transforms and opacity only; Reanimated joins when a gesture needs it ([Phase 3 decisions](backlog/phase-3-mobile.md#decisions-taken-during-phase-3)).

## 6. Component inventory (R1)

Designer to deliver each in light/dark, default/pressed/disabled/loading/error states where relevant.

| Group | Components |
|---|---|
| Foundations | Colour tokens, type scale, spacing, icons, elevation |
| Inputs | Text field (with error/helper), password field (show/hide), search field, multiline caption/comment input with counter, checkbox |
| Buttons | Primary, secondary (outline), tertiary (text), destructive, icon button, Follow/Following toggle |
| Identity | Avatar (24/32/40/56/88 pt, with placeholder initials), username + display name block |
| Content | **Post card** (header, media with blurhash placeholder, action bar, counts, caption, comments link, time), grid thumbnail, comment row, notification row (like/comment/follow variants), user list row |
| Feedback | Skeletons (post card, grid, list row), toast, inline error, empty state, offline banner, upload-progress card ("Posting… / Processing… / Couldn't post · Retry") |
| Overlays | Bottom action sheet (⋯ menu), report reason sheet, confirm dialog, full-screen image viewer |
| Navigation | Bottom tab bar with badge, header bar, back button |

## 7. Screen list (R1)

Flows and states are specified in the [App Flow Document](03-app-flow-document.md); designs must cover the loading, empty, error and offline states listed there.

1. Splash · 2. Welcome · 3. Sign up · 4. Log in · 5. Forgot password · 6. Onboarding ×3 · 7. Home feed · 8. Post detail · 9. Comments · 10. Create: picker, crop, caption · 11. Search · 12. User profile · 13. My profile · 14. Edit profile · 15. Followers/Following · 16. Activity · 17. Settings · 18. Blocked accounts · 19. Delete account · 20. Report sheet · 21. Update-required screen · 22. Share landing web page (single simple responsive page).

Sign-up includes a **date-of-birth** field (native date picker) with an inline under-18 message. Admin portal screens are listed separately in §13.

**R2 preview (concept only, not for R1 delivery):** Reels full-screen player, Reels create/trim.

## 8. Layout specifics

- **Feed photo aspect ratios:** supported 1:1, 4:5 (portrait, preferred) and 1.91:1 (landscape). Taller images are centre-cropped to 4:5 in the feed. Space is reserved from known dimensions — no layout shift.
- **Profile grid:** 3 columns, square thumbnails, 2-pt gutters.
- **Touch targets:** ≥ 44 × 44 pt, even for small icons (padding counts).
- **Safe areas & notches:** respected on all screens; full-bleed photos may extend under status bar only on the image viewer.
- **Small screens:** must work at 360 × 640 dp (common budget Android) without horizontal scrolling or clipped buttons.

## 9. Localisation

- All copy written in English and Swahili by native speakers (not machine translation for final copy).
- Avoid text in images. Allow ~40 % text expansion in buttons and tabs; tab labels must fit or switch to icon-only + accessibility label.
- Dates/times relative ("2 h" / "saa 2") via the i18n library; numbers abbreviated (1.2K / elfu 1.2) consistently.
- Tone: friendly, short, second person ("You're all caught up" / "Umeona kila kitu").

## 10. Accessibility requirements

- WCAG 2.1 AA contrast (palette above is pre-checked).
- Every icon button has an accessibility label; images have descriptive labels ("Photo by amina"); optional user alt-text field is an R1.1 candidate.
- Screen-reader order follows visual order; post card actions reachable without double-tap gestures (double-tap like always has a button equivalent).
- Never rely on colour alone (liked = filled icon *and* colour).
- Support Dynamic Type / font scaling and Reduce Motion.

## 11. Performance constraints on design

| Constraint | Reason |
|---|---|
| No custom fonts in body UI | Startup time, app size |
| Illustrations SVG ≤ 15 KB each; total UI assets ≤ 500 KB | App size, data cost |
| No auto-playing video in R1 | Data, battery |
| Avoid blur/transparency effects over scrolling content | Frame drops on mid-range Android |
| Skeletons instead of spinners for content | Perceived speed |

## 12. Deliverables & sequencing

| Deliverable | Format | Needed before |
|---|---|---|
| Brand concepts (2–3 directions) + logo | Figma | Plan Phase 3 (mobile) |
| Chosen direction: tokens + core components | Figma library (variables for light/dark) | Plan task 3.1 (theme tokens) |
| Auth, onboarding, feed, create, profile screens (all states) | Figma, clickable prototype | Plan tasks 3.4–3.8 |
| Remaining R1 mobile screens | Figma | Plan tasks 3.9–3.11 |
| Admin portal wireframes (§13) | Figma (low/mid fidelity) | Plan Phase 4 (admin portal) |
| App icon set, splash, notification icon, store screenshots | PNG/SVG exports | Plan task 5.7 (store assets) |
| Copy deck EN/SW | Spreadsheet keyed by string ID | Plan task 3.4 (grows with each screen; final review in 5.6) |

Design tokens must be exportable (Figma variables → JSON) so engineering consumes them directly in `mobile/src/theme/`.

**As delivered (2026-10-11):** the brand, components, all R1 mobile screens (clickable), the share landing page and the admin portal wireframes were produced on a Claude design canvas instead of Figma and approved ([Phase 3 tracker](backlog/phase-3-mobile.md)). The tokens are code in `mobile/src/theme/tokens.ts`, with a test that every text colour pair meets WCAG AA.

## 13. Admin portal (web)

The admin portal is a separate desktop web app used by 1–3 team members (App Flow §15). It is a **tool, not a brand showcase**: clarity, density and safety over visual expression.

| Topic | Direction |
|---|---|
| Base | Tailwind CSS + shadcn/ui components with Jamii tokens (primary, danger, neutrals) mapped in — no bespoke component design needed. |
| Layout | Left sidebar navigation, top bar (admin name, role, log out), content max-width 1440 px; data tables with sticky headers, filters above, detail in a page or right-side panel. |
| Density | Compact tables (40 px rows), 14 px body text; system font stack. |
| Content previews | Reported photos shown at feed size with a **blur-until-click** toggle for potentially graphic content (protects moderator wellbeing). |
| Destructive actions | Danger colour, confirmation dialog with a required reason note, clear consequence text ("Logs the user out and hides all their posts"). |
| Status pills | Report: Open (amber), Reviewing (blue), Resolved (green), Dismissed (grey). User: Active, Suspended, Pending deletion. |
| Modes | Light mode required; dark mode optional. English only. |
| Accessibility | WCAG 2.1 AA contrast; full keyboard navigation for the reports queue (j/k to move, Enter to open). |

**Screens:** Login · 2FA setup · 2FA code · Dashboard · Reports queue · Report detail · Users list · User detail · Post/comment view · Invite codes · Audit log · Admins (super-admin) · Session-expired / no-access states.

**Design effort:** low-to-medium fidelity wireframes are sufficient; engineers build from shadcn/ui.

### 13.1 The portal in the Kidili look (I.8, 2026-11-20)

The owner found the portal hard to use and asked for the Kidili colours and for list pages that
show their data. Built in `admin/src/index.css` and the shared components; still a tool, not a
brand showcase.

- **Frame:** the sidebar is Kidili purple (`#3B1D8F` to `#2B1470`), white mark tile and the
  KIDILI wordmark; the open page is a white pill with purple text; waiting counts (Seller
  applications) are light-terracotta pills with ink text (7 : 1). The page is **white** (I.10;
  it was the app's cream `#FAF7F2` until the owner asked for white), cards white with a faintly
  purple `#EBE7F1` hairline and a purple-tinted shadow, inputs a step stronger (`#D8D2E2`), the
  table header and quiet fills `#F5F3F9`, muted text `#625B70`. The neutrals lean purple, not
  cream, so the white page reads clean rather than beige.
  Dark mode uses the app's dark palette (§15.3) and a near-black purple sidebar.
- **Type:** Nunito (self-hosted, `@fontsource/nunito` 700/800/900, no outside requests) for page
  titles, card titles, names in lists, numbers on tiles and buttons; the system font for cells,
  notes and descriptions (§16.3 "Nunito speaks, the system font reads").
- **Shape:** buttons and segmented switches are pills; cards 20 px radius; avatars and icon
  tiles squircles. A person, room or product with no picture shows its initials on one of the
  app's four `avatarTones`, chosen from the name, never a blank grey circle.
- **Status pills:** words with a dot: Open / Pending amber, Reviewing / Processing blue,
  Suspended / Hidden / Closed / Failed red, Active / Resolved / Approved green, the rest grey.
  Success green is `#166534` so its text reads 6 : 1 on its own tint.
- **Lists:** every list scrolls with the page; the header row sticks under the top bar on wide
  screens; on narrow ones the table scrolls sideways in its card. (Before, each table sat in a
  box 70 % of the window high that scrolled on its own, which cut rows off and hid the first
  one under the header.) A click anywhere on a row opens it; the row's own link stays for the
  keyboard, a screen reader and a new tab. Search and filters sit in one white strip under the
  page title on every list.
- **What the lists show:** Reports — what was reported (its text, a blurred thumbnail and an
  icon for the kind), the reason with the reporter's own words, the account with its avatar, the
  reporter, how long it has waited, the status and other open reports on the same target.
  Users — avatar, @username and name, **email**, status, posts, followers, open reports,
  **joined**, last active. Udaku rooms — a State column. Seller applications — **Approved** /
  **Rejected** date on the decided tabs. Products — the cover as a squircle thumbnail.
- **Sign in (I.10):** two halves on a wide screen. Left, on a purple gradient: the KIDILI mark,
  a vector picture of a phone showing a Kidili feed with what the portal looks after floating
  round it (a chat, likes, someone typing, a photo, a shop, people), the line *Keep the
  conversation kind.* and pills for Reports, Udaku rooms, Shops and Audit log. Right, on white:
  the mark, *Welcome back*, the form and a staff-only note. Below `lg` only the form shows. The
  picture is inline SVG in `LoginIllustration.tsx` (no request, no stock art) and hidden from
  screen readers; the words beside it carry the meaning.
- **Contrast** (checked for this change, WCAG AA; I.10 values): muted text on white 6.5 : 1 and
  on the table header 5.9, sidebar-muted text on the sign-in gradient 5.5,
  amber on its tint 5.3, sidebar text 8.1, every status pill ≥ 5.4.

## 14. Success criteria for the design

- Pilot users describe the app as "easy" and "fast" in feedback interviews.
- First-time users complete sign-up → first follow without help.
- No accessibility contrast failures in an automated audit.
- Engineering can build every screen from the component library without one-off styles.

## 15. Kidili (BRS §6.3, 2026-10-31)

The owner received a user design for a renamed app, **Kidili** (two reference images in
[`docs/user_design/`](user_design/)), and asked for the screens to be drawn before any code. They
are on a **[design canvas](https://claude.ai/artifact/9X3qXrP46Z5piDjwbFzr9p)**: 19 phone screens
and one admin portal page, clickable (press Play on any artboard). This section supersedes §2 (name
and logo) and §4.1 (colour) once Plan task K1 ships; everything else in §1–§14 still holds.

### 15.1 Reviewing the user design

The two reference images disagreed, so the canvas follows the owner's own list (BRS §6.3, D-15)
and takes its *look* from the second image:

| In the user design | What the canvas does | Why |
|---|---|---|
| Image 1: six bottom tabs, "Chat" twice, Wallet, Influencers | Five slots: Home · Udaku · **+** · Chat · Profile | The owner's list; Wallet and Influencers are not in scope |
| Image 2: Stories in the bottom bar, Udaku in both bars | Stories, The Ocean and Shops are Home's top tabs, with Posts first | The owner's list; Posts was missing as a tab (raised by the owner on review) |
| A "Posts" pill in the centre of the bar | A **+** that opens the Create menu | Every content type needs one way in |
| Terracotta `#C0603A` with white text | Darkened to **`#B4502A`** | `#C0603A` is 4.2 : 1 on white and fails AA; `#B4502A` is 5.1 : 1 |
| Stock photos of people | Coloured placeholders and initials | No stock photography in the UI (§4.6) |

### 15.2 Brand

- **Name:** Kidili, written **KIDILI** in the wordmark. "Jamii Air" stays the code name (D-14).
- **Logo:** a purple speech bubble with a white **K** drawn in three strokes; the wordmark beside it
  in Nunito 900. The existing display face (`Nunito_800ExtraBold`) is already bundled; the 900
  weight (`wordmarkFont`, loaded since K1.1) is for the wordmark only.
- **Icons (K1.2, `mobile/scripts/make-icons.py`):** the app icon is the purple mark on cream, full
  bleed; the Android adaptive icon is the mark (60 % of the layer, inside the safe zone) on a cream
  layer; the monochrome icon, used for Android's themed icons and for notifications, is a white
  bubble with the K cut out. The splash is the mark alone, 120 dp wide, on cream (`#14121A` in dark
  mode). Notification accent: `brand`.
- **Everywhere else (K1.6):** push titles, the reset-code email (subject, sign-off and sender
  name), API error texts and the authenticator label for new admin enrolments say **Kidili**. The
  share-link page is cream with the purple mark and KIDILI. The admin portal is **Kidili Admin**
  with the mark as its favicon and logo, and leads with the purple (`primary` `#5B2EBF`, white on
  it 8.1 : 1; dark `#C9B8F5`), as on the canvas's portal page; its neutral greys are unchanged.
- **Line:** "Chat · Business · Shop" / "Gumzo · Biashara · Duka" (from the user design), to be
  validated like §2.3. Since K1.2 it is the Welcome screen's headline, replacing "Your people, on air".

### 15.3 Colour (built in K1.1, `mobile/src/theme/tokens.ts`)

| Token | Kidili light | Was | Use | Contrast |
|---|---|---|---|---|
| `bg` | `#FAF7F2` *(cream)* | `#FFFFFF` | Screen background | — |
| `surface` | `#FFFFFF` | `#F3F4F6` | Cards, sheets, bars | — |
| `surfaceMuted` *(new)* | `#F3EEE6` | — | Chat and room backgrounds, chips | — |
| `text` | `#1E1A16` | `#111827` | Primary text | 16.2 on `bg` |
| `textMuted` | `#6B6259` | `#6B7280` | Secondary text | 5.6 on `bg`, 6.0 on white |
| `primary` | `#B4502A` *(Kidili terracotta)* | `#C2410C` | Buttons, active tab, badges | white on it 5.1 |
| `brand` (was `brandDeep`) | `#5B2EBF` *(Kidili purple)* | `#1E1B4B` | Logo, wordmark, story rings, own chat bubbles, links, unread counts | white on it 8.1 |
| `primarySoft`, `brandSoft` *(new)* | `#F8E9E1`, `#EEE8FB` | — | Tinted chips and icon tiles | non-text |
| `accent` | `#0F766E` | same | Online, success highlights | 5.5 |
| `success` / `danger` | `#15803D` / `#B91C1C` | same | As §4.1 | 4.7 / 6.1 on `bg` |
| `like` | `#D91C47` | `#E11D48` | Liked heart | 4.7 on `bg` (`#E11D48` is 4.4 on the cream and fails) |
| `border` | `#ECE6DC` | `#E5E7EB` | Hairlines, card borders | non-text |

`onPrimary` and `onBrand` are white. Placeholders, chips, search fields and the segmented track
use `surfaceMuted`; bordered inputs, cards and sheets use `surface`. `brandDeep` is gone: the
wordmark and initials avatars use `brand` in both modes.

**Dark (as built):**

| Token | Dark | Contrast |
|---|---|---|
| `bg` / `surface` / `surfaceMuted` | `#14121A` / `#1E1B25` / `#27232F` | — |
| `text` / `textMuted` | `#F3EFE9` / `#A9A1B3` | 16.2 / 7.5 on `bg` |
| `primary` (on it `#14121A`) | `#F08A5D` | 7.5 |
| `brand` (on it `#14121A`) | `#C9B8F5` | 10.3 |
| `primarySoft` / `brandSoft` | `#3A241B` / `#2A2340` | non-text |
| `accent` / `like` / `danger` / `success` | `#2DD4BF` / `#FB7185` / `#F87171` / `#4ADE80` | 10.0 / 6.9 / 6.7 / 10.7 |
| `border` | `#2E2A36` | non-text |

`tokens.test.ts` checks every text pair at 4.5 : 1 (on `bg`, `surface`, `surfaceMuted` and the
soft chips) and icon-on-tile pairs at 3 : 1, in both modes (BR-BN-05). Terracotta text is not used
on `primarySoft` or `surfaceMuted` (4.3 and 4.4 : 1): there it is an icon, and labels use `text`.

### 15.4 Shape and components added

- Cards: white, 1 px `border`, radius **14–16**; the feed keeps **full-bleed photos with no radius**
  (§4.3), only the surrounding chrome changes.
- **Segmented top tabs** (Home): a white pill bar with hairline dividers; the active tab is
  terracotta with a 2.5 px underline. On The Ocean they become white text over the video.
- **Bottom bar with centre +**: 52 px terracotta disc; four labelled tabs; badges in `brand`.
- **Story ring**: 2.5 px `brand` ring when unseen, `#E2DACE` when seen; "+" badge on your own.
- **Story viewer**, **Ocean player** (right action rail, dark bars), **room card**, **room post
  card** with reaction chips and poll bars, **chat bubble** (own: `brand` with white text; other:
  white), **product card**, **quantity stepper**, **status pills** (Paid amber, Delivered green,
  Problem red), **mobile-money option rows**, **multi-step header** (Apply to sell).
- **Ocean player (as built, K2.3):** ground and dark bottom bar `#0B0A0D` (`overlay.ocean`), inactive
  bar labels `#B7AFA6` (`overlay.onOceanMuted`, about 9 : 1), white active tab and rail icons with a
  soft text shadow; two flat 25 % black bands at top and bottom stand in for the canvas gradients
  (no gradient library in the app). Liked heart in the theme's `like`; the + to follow is a 22 px
  terracotta disc on the avatar; a 3 px white progress line at the very bottom.
- Icons stay Lucide outline (§4.4); Udaku uses the megaphone, The Ocean the waves. **Share** is the
  system share mark (Lucide `share-2`, three linked dots), not a paper plane (owner, 2026-11-03).
- **Buttons (as built, K1.4a):** `primary` terracotta for the main action of a screen; `brand`
  purple for Follow; `soft` (flat `border`-coloured tile, radius 10) for Edit profile and Share
  profile; `secondary` outline for Following and the rest. Hashtags and comment *Post* are `brand`.

### 15.5 Screens on the canvas

| Row | Screens (artboard titles) |
|---|---|
| Home | Home · Posts (feed) · Home · Stories · Story viewer (24 h) · Post and comments · New post · Home · The Ocean (reels) · Create (centre button) |
| Shops | Home · Shops · Product · Cart · Checkout · Mobile money: PIN prompt, then order placed · Apply to sell |
| Social | Udaku (rooms) · Udaku room · Start a room · Chats (one-to-one) · Chat conversation · Profile |
| Admin portal | Seller applications |

**Still to draw before their stage starts** (Plan §4 "Increment K"): New product, My shop (seller
orders), My orders and order detail, Story camera and text tool, the room host's composer and
poll, Saved, the admin Products / Orders & payouts / Udaku rooms pages, and the dark variants.
Each is drawn on the same canvas as the first task of its stage.

## 16. Baraza — the Kidili design language (2026-11-03)

The owner asked for a look that does not read as a copy of Instagram. **Baraza** (the stone bench
outside a Swahili home, where people sit and talk) was drawn on a
**[design canvas](https://claude.ai/artifact/XA7mCCDjN12vwXoLVfcHut)** and approved on 2026-11-03.
It keeps the §15.3 palette and every flow; it changes shape, type and structure. Where it differs
from §1–§15, §16 wins. Built in stage **B** (Plan §4, tracker `backlog/kidili.md`), mobile only.

### 16.1 Idea

Every post is somebody talking to you. Kidili's mark is a speech bubble, so the app is built from
bubbles, soft tiles and pills rather than a photo grid with bare icons.

### 16.2 Colour in use (tokens unchanged, new tints)

- **Purple** (`brand`) is identity: the open section pill, the open tab, your own comment bubbles,
  links and hashtags. **Terracotta** (`primary`) is action: the + bubble, Follow, Send. **Teal**
  (`accent`) is live and Udaku.
- New tokens: `likeSoft` (`#FCE7EC` / `#3A1E27`, behind a liked heart), `accentSoft` (`#DCEFEC` /
  `#143A37`), `overlay.glass` and `glassDark` (chips and the rail over video), `overlay.dockOcean`
  (the dock on the Ocean), `overlay.oceanTile` (`#173A44`).
- **Initials avatars** take one of four tones chosen from the name (`avatarTones`), so people are
  told apart at a glance. Every pair is checked in `tokens.test.ts` (AA text, 3 : 1 icons).

### 16.3 Shape and type

- **Squircle** (`squircle(size)` = 34 % radius) for avatars, icon buttons, Back, Search and the bell.
  Circles are kept only for pills.
- **The + bubble** (`bubble(size)`): round with one tight corner, the speech-bubble mark. Used for
  the dock's + and the comment Send (tail to the right).
- Radii: cards **24**, media inside a card **18**, tiles **16–24**, pills full.
- **Nunito speaks, the system font reads:** Nunito 900 for greetings and big titles (`heading`,
  `display`), 800 for names, titles and buttons (`title`, `bodyStrong`, `button`), 700 for chips
  (`chip`); captions and comments stay in the system font. Nunito 700 is now bundled too.
- **The kanga band**: removed with the profile cover (2026-11-12); it had no other use.

### 16.4 Navigation

- **Floating dock** (`TabBar`): a white capsule 64 px tall, 16 px from the sides, lifted by a soft
  shadow over the cream ground. Every tab is its icon over its name (Nunito bold 12 px, shrinking
  to fit a long name such as Nyumbani). The open tab has a lilac pill behind its filled icon and is
  purple; the others are a muted grey. The + bubble sits in the middle. On the
  Ocean the dock is ink on black.
- **Section pills** (`TopTabs`): the open section is a filled purple pill, the others white with a
  hairline; over video they are glass, the open one white. They scroll sideways if they outgrow
  the screen.

### 16.5 Home and the post card

- Header: a small KIDILI over a greeting for the time of day — "Habari za jioni, Amina" / "Good
  evening, Amina" (first word of the display name, else the username) — and Search and the bell as
  squircle tiles; the bell's dot is purple.
- **Post card** (`PostCard`): white, 24 px corners, 12 px from the screen edges, 14 px inside. Avatar,
  name, "@username · time", ⋯; then **the caption first**, as somebody speaking (3 lines, "more");
  then the media inset with 18 px corners; then **chips**: Like with its count (sand, soft red once
  liked), Comments with its count, Share (the system share mark), and Save at the right. "N likes"
  and "View all N comments" are gone: the counts are on the chips, and the Like chip's screen-reader
  value says "12 likes".
- Not built: the one-comment preview under the card drawn on the canvas — the feed does not carry a
  comment, and adding one is an API change for later.

### 16.6 The Ocean

The rail is one glass capsule (like, comments, save, share, ⋯). The author sits bottom left in a
glass pill with a terracotta **Follow** (gone once followed, never on your own video); the views
are a glass chip with the waves icon. The section pills are glass; the dock is ink.

### 16.7 Comments as a conversation

Comments are chat bubbles (`CommentsPanel`): someone else's on the left with avatar and name, white
with a hairline and a tight bottom-left corner; **yours on the right in purple** with white text,
"You · time" under it, as Chat will be. Replies are smaller sand bubbles along a thread line from
the comment's avatar. Unsent comments are your faded bubble with "Sending…" / "Not sent". Send is a
terracotta bubble with an arrow, sand until there is text.

### 16.8 Profile

**No cover** (owner, 2026-11-12: the purple band went). On My profile, + and ☰ sit at the top right
as small surface tiles. The squircle photo (80 px) with the name in Nunito 900 and @username beside
it; then bio, and **posts · followers · following as three small cards**. Edit profile
(outline) and Share profile (sand) side by side. The posts are a **mosaic** (`PostGrid`): rows of
three rounded tiles, every other row a feature row with one big tile beside two small, the big one
alternating sides; Saved and hashtag grids use it too.

### 16.9 Create

The Create sheet says "Share something" with ✕, then **tiles**: Post (terracotta) and Ocean video
(deep water) large, Story (lilac) and Udaku update (teal) below, Sell a product as a wide row.
Items not built yet are faded and say "Coming soon" — since K4.4 only Sell a product.

### 16.11 Stories (K3.4, 2026-11-03)

Built straight from the approved canvas and this section, without a new drawing (the owner asked
to build at once). **Tab:** your own story as a white card — avatar, "Add to your story" or "Your
story", a terracotta **+** squircle — and under it the story being shared as a sand strip with its
percentage. People with a story are **squircle tiles, two to a row**: unseen ones on `brandSoft`
with a `brand` ring, seen ones white with a `border` ring. **Rings** are squircles like the avatars
they surround (2.5 pt, 2 pt gap); a story still processing has a dashed `textMuted` ring. **Viewer:**
black, the media `contain`ed, thin white progress bars, the author on a glass row with ⋯ and ✕;
the story's text in a `scrim` band low on the screen; a glass **reply pill** and a round glass
heart (pink when liked) at the bottom; your own shows a glass *Seen by N* pill. **New story:** four
white tiles (Photo · Take a photo · Video · Record a video), then the preview on black with the
text band, a pill text field and the terracotta *Share to story* button.

### 16.12 Chat (K5.4, 2026-11-04)

The conversation looks the way comments already do (§16.7): **your bubbles `brand` with white text
on the right, theirs white with a hairline on the left**, 18 pt corners with the tail corner at 6;
time and ticks (16 pt icons: `check` sent, `checks` grey delivered, `checks` `brand` read) small under each; a sand **day chip**
between days; the terracotta **Send bubble** and a `brand` photo button. A photo sits in its
bubble with 14 pt corners; a shared post is a small cream card with its squircle thumbnail; a story
reply shows the story's thumbnail above the words. A **request** opens with a `brandSoft` panel —
"X wants to send you a message", Accept (purple) · Delete · Block. **Chats list:** "Chats" in the
heading style with a white **+** squircle, the section pills (All · Unread · Requests (N)), rows
with a 52 pt squircle avatar, the last message muted (bold and dark while unread), *typing…* in
`brand`, and the unread count in a `brand` pill. The dock's Chat tab carries a terracotta dot.

### 16.13 Udaku rooms (K4.4, 2026-11-04)

Udaku is the **teal** (`accent`) feature, as its Create tile already was: the verified mark is a
small teal disc with a white check; topic chips, the unread pill, the Host chip (`accentSoft`) and
the composer's photo, video and poll buttons are teal; Join and Joined use the shared soft and
secondary buttons. Rooms to join are white 156 pt cards with 20 pt corners and a 56 pt squircle;
Your rooms are rows like the Chats list. A room post is a white card (20 pt corners, hairline) —
media edge to edge, then text, then a footer of reaction chips (emoji and count, 14 pt pill, yours
`brandSoft` with a `brand` border) and the views and time in muted caption. A poll's options are
`brand`-outlined 44 pt buttons that become bars (`brandSoft` for yours, sand for the rest) with
the percentage on the right; your option also carries a `brand` check icon. In Your rooms, a
photo, video or poll with no text shows its icon (`camera`, `video`, `poll`) before the preview.
A closed room is a lock in `danger` with the notice centred. The
composer reuses Chat's input and terracotta Send bubble.

### 16.14 A human touch (stage H, 2026-11-05)

The owner found the built screens correct but cold, "as if a robot made them". Baraza's shapes,
palette and flows stay; this pass adds what a person would have put there.

- **Hand-drawn doodles** (`Doodle`, `WelcomeDoodle`): small ink drawings on a soft blob, the
  colour printed a few points off the line as a riso print or a hand-coloured sketch would be.
  Eleven scenes (chat, feed, stories, bell, rooms, shop, saved, comments, people, shield, tag) in
  the screen's colour (`brand`, `primary` terracotta, `accent` teal for Udaku and safety), ink in
  `text` so they turn light in dark mode. Decoration only, hidden from screen readers.
- **One empty state** (`EmptyState`): doodle, a short title in `title`, the sentence held to a
  readable measure (300 pt), and the action when there is one (Find friends, New chat, Share your
  first photo). It sits a little above the middle of a screen, or follows a header in a list.
  It replaces the dozen hand-rolled "icon, bold line, grey line" blocks, and Coming soon.
- **Copy in a person's voice**, English and Swahili: "It's quiet here, for now" / "Kimya kidogo
  hapa, kwa sasa" instead of "Your feed is empty" / "Habari zako ni tupu"; "Almost ready" /
  "Tunamalizia" instead of "Coming soon". Errors keep their plain wording.
- **Welcome**: the doodle of a chat, a photo and a shop bag fills the space above the wordmark;
  *Chat · Business · Shop* becomes the small terracotta line under it; the headline is "Pull up a
  seat. Your people are here." / "Karibu barazani. Watu wako wako hapa."
- **Home greeting** on two lines so the name is never cut short: the mark, "Good morning" and a
  small sun (a moon in the evening), then the name large. Without a display name the username is
  said as a friend would: "amina_ui" → "Amina" (`callName`).
- **Smaller things**: the profile shows @username only under a display name (not the same word
  twice); New post's tiles say Camera · Gallery · Video · Record under their icons; times read
  "just now", "5m", "2h", "3d", "2w" ("sasa hivi", "dak 5"…); buttons give a little (scale 0.97)
  as well as dimming when pressed.

### 16.15 Shops (K6b, 2026-11-18)

Drawn in code from App Flow §16.8–§16.9 (the stage's drawing was skipped, as for K3 and K4), in
Baraza's shapes. **Product card:** a white card with a 16 px radius and a hairline, a square photo
(blurhash until it loads), the name on up to two lines, the price in terracotta, the shop in muted
caption; *Out of stock* as a small pill over the photo's corner. Two to a row with a 10 px gap; a
lone last card stays half wide. **Category pills:** one scrolling line, the chosen one filled in
terracotta like Home's pills. **Product page:** photos as 24 px-radius squares that page sideways
with a *2 / 5* pill; option chips filled when chosen, struck through and faded when sold out; the
shop as a card row with its squircle photo and a soft **Message** button; delivery and pick-up in a
bordered box with icons (bag, check), never emoji. **New product:** the Apply to sell form's
sections; photo thumbnails 88 px with a terracotta border and *Cover* pill on the first and a round
✕ badge on each. Empty Shops and an empty shop use `EmptyState` with the shop doodle (§16.14).

### 16.10 Not changed

The palette, every flow and every screen's content; the photo crop and the Ocean player; the admin
portal (it has its own look, §13 and §15.2). Screens not on the canvas (Settings, Edit profile,
Search, Activity, auth) pick up the new type, avatars, back button and buttons through the shared
components and get a closer pass when next touched.

