# Jamii Air — App Flow Document

| | |
|---|---|
| **Document** | 03 — App Flow |
| **Version** | 1.36 (2026-12-02: §16.14 receipts for the buyer and the seller, the seller's Sales summary and Transactions, where a delivery is in My orders; K6 P8) · 1.35 (2026-12-02: checkout says who gets the buyer's details, §16.8) · 1.34 (2026-12-02: §15.10 Payment settings in the portal) · 1.33 (2026-12-01: §16.13 Payments and Payments received; the pay screen resumes a waiting payment, *I've paid: check now* on push, test mode says nothing is sent; K6 P7) · 1.32 (2026-12-01: §15.5 and §15.8 a super-admin sets a user’s or another admin’s password, local and UAT only; I.11) · 1.31 (2026-11-24: §16.8 Checkout no longer chooses how to pay; the pay screen shows the bill first and pays only on **Pay**, a fix from the first device run) · 1.30 (2026-11-24: §16.11 the portal's Orders and Payments as built, K6 P4) · 1.29 (2026-11-23: §16.8, §16.9 the cart, checkout, pay, orders, My shop → Orders and Delivery agents, and Deliveries as built in the app, K6 P3) · 1.28 (2026-11-20: §16.8, §16.9, §16.11, §16.12 rewritten for paying straight to the seller through the Jamii gateway — push, card, QR — per-shop checkout, delivery agents, the handover code and live delivery tracking; D-23, D-24) · 1.27 (2026-11-20: §15.2 while 2FA is switched off on UAT, an enrolled admin signs in with the password alone; I.9) · 1.26 (2026-11-20: §15.4 and §15.5 what the report queue and the users list show in each row; I.8) · 1.25 (2026-11-18: §16.7 a photo waits above the message box for a caption and is sent with Send; it never fills the chat; I.7) · 1.24 (2026-11-18: §16.9 and §16.11 Apply to sell starts by signing in to the applicant's Lipa merchant account, and the portal shows it; K6a.2) · 1.23 (2026-11-18: §16.1 every tab in the bottom bar shows its name; I.6) · 1.22 (2026-11-18: K6b catalogue as built: the portal's Products in §16.11; Home · Shops, the product page, New and Edit product, My shop → Products, a seller's shop from their profile; §16.8–§16.10) · 1.21 (2026-11-09: I.2 icons, never emoji: Your rooms previews, the empty report queue) · 1.20 (2026-11-04: §16.11 the portal's Seller applications as built in K6a) · 1.19 (2026-11-04: §16.9 Apply to sell and My shop as built in K6a; Sell a product live in the Create menu; Start selling / My shop in the profile menu; seller decisions in Activity) · 1.18 (2026-11-04: §16.11 the portal's Udaku rooms as built in K4.5) · 1.17 (2026-11-04: §16.6 Udaku rooms as built in K4.4; Udaku update live in the Create menu; the Udaku tab and its dot) · 1.16 (2026-11-04: §16.1 and §16.5 brought up to date — Stories, Chat and Story in the Create menu are live) · 1.15 (2026-11-04: §16.7 Chat as built in K5.4; §16.3 step 4 story replies) · 1.14 (2026-11-03: §16.3 Stories as built in K3.4; §15.4 step 3a′ Remove story; §16.4 the comment input stays above the keyboard) · 1.13 (2026-11-04: §16.2 a photo on the post opens full screen and zooms) · 1.12 (2026-11-03: §16.4 leaving The Ocean, §16.5 Ocean video live — fixes from the first UAT run) · 1.11 (2026-11-03: §16.4 comments as a sheet over the video, as built in K2.3b) · 1.10 (2026-11-01: §16.4 The Ocean, as built in K2.3) · 1.9 (2026-11-01: §16.2 and §16.10 Save and Saved, as built in K1.5) · 1.8 (2026-11-01: §16.2 New post on one screen, as built in K1.4b) · 1.7 (2026-11-01: §16.1 as built in K1.3 — sections not built yet say "Coming soon") · 1.6 (2026-11-01: the answers to Q-K1…Q-K8 in §16 — reactions, verified mark, 3-day payout hold, delivery fee per shop order, no commission) · 1.5 (2026-10-31, BRS §6.3: the app becomes **Kidili** — new navigation, Stories, The Ocean, Udaku rooms, Chat, Shops and the matching admin pages, all in §16) · 1.4 (2026-10-27, BRS §6.2: Sign in with Google §4.6, private accounts §8.2a, follow requests §8.5, Activity §9, Settings §11, delete account for a Google-only account §10.4) · 1.3 (R1 scope change 2026-10-16, BRS §6.1: carousels and video in §5–§6, replies §7.2, hashtags §7.5, a post on screen the moment it is shared §5) · 1.2 (Phase 2 API review: change password, removed-post badge, admin onboarding by temporary password) |
| **Status** | **Approved** — 2026-10-11 |
| **Date** | 2026-10-09 |
| **Scope** | Release 1 mobile app (Android & iOS) and admin portal (web, §15). R2 Reels flow sketched in §14. |
| **Related** | [01 BRS](01-business-requirements-specification.md) · [02 TRD](02-technical-requirements-document.md) · [04 Design Brief](04-design-brief.md) |

---

## 1. How to read this document

Each flow lists: **entry points → steps → system behaviour → states (loading / empty / error / offline) → exit**. Requirement IDs (BR-…) link to the BRS. API paths are relative to `/api/v1` (see TRD §5.1).

Universal rules applied to every screen:

| Rule | Behaviour |
|---|---|
| Navigation first, data second | Screen renders immediately with a skeleton; data loads after. Never block navigation on a request. |
| Loading | Skeletons shaped like the final content (not spinners) for lists; spinner only inside buttons. |
| Errors | Friendly, localised message mapped from `error.code` + "Try again" action. Never show raw codes or "Error 500". |
| Offline | Global banner "You're offline — showing saved content". Cached data stays visible; mutating actions are disabled or queued (likes). |
| Optimistic actions | Like, unlike, follow, unfollow, mark-read update instantly and roll back with a toast on failure. Delete, block, report wait for the server. |
| Session expiry | Access token refreshed silently. If refresh fails → return to Welcome with "Please log in again". |

## 2. Navigation map

```mermaid
flowchart TB
    LAUNCH([App launch]) --> SPLASH{Saved session?}
    SPLASH -- no --> AUTH
    SPLASH -- yes, refresh OK --> MAIN
    SPLASH -- yes, refresh fails --> AUTH

    subgraph AUTH[Auth stack]
        WEL[Welcome] --> REG[Sign up]
        WEL --> LOG[Log in]
        LOG --> FORGOT[Forgot password]
        REG --> ONB1[Onboarding: profile photo & bio]
        ONB1 --> ONB2[Onboarding: find people]
        ONB2 --> ONB3[Onboarding: enable notifications]
    end
    ONB3 --> MAIN

    subgraph MAIN[Main tabs]
        T1[🏠 Home feed]
        T2[🔍 Search]
        T3[➕ Create]
        T4[❤️ Activity]
        T5[👤 My profile]
    end

    T1 --> PD[Post detail]
    T1 --> CM[Comments]
    T1 --> UP[User profile]
    T2 --> UP
    T4 --> PD
    T4 --> UP
    UP --> PD
    UP --> FL[Followers / Following]
    T5 --> EP[Edit profile]
    T5 --> SET[Settings]
    SET --> BL[Blocked accounts]
    SET --> LANG[Language & theme]
    SET --> DEL[Delete account]
    PD --> CM
    PD --> RPT[Report sheet]
    UP --> RPT
    T1 --> TAG[Hashtag #tag]
    CM --> TAG
    TAG --> PD
    T3 --> PICK[Pick photos / take photo] --> PREV[Crop & preview] --> CAP[Caption & share] --> T1
    T3 --> VID[Pick / record video] --> CAP
```

**Bottom tabs (R1):** Home · Search · Create · Activity · Profile.
**Kidili (BRS §6.3, from Plan task K1):** Home · Udaku · **+** · Chat · Profile, with Home's top
tabs Posts · Stories · The Ocean · Shops, and Search and Activity in Home's header — see §16.1.
The R2 Reels tab is replaced by The Ocean.

## 3. App launch & session restore

1. App starts → render native splash → render app shell immediately.
2. Read refresh token from secure storage.
   - None → **Welcome**.
   - Present → `POST /auth/refresh` (timeout 8 s).
     - Success → store new tokens → **Home**. Fetch `/me` and unread count in background.
     - `401` → clear tokens → **Welcome**.
     - Network error/timeout → open **Home** in offline mode with cached feed (if any) and retry refresh when connectivity returns.
3. If server returns `426 APP_VERSION_UNSUPPORTED` → blocking **Update required** screen with store link.

Startup must not wait for feed, profile or notification requests (Guidelines §25).

## 4. Authentication flows

### 4.1 Sign up (BR-AC-01, 02, 03, 06)

| Step | User | System |
|---|---|---|
| 1 | Taps **Create account** on Welcome. | Shows Sign-up form. |
| 2 | Enters invite code *(pilot only)*, email, username, password and **date of birth** (native date picker); ticks "I accept the Terms and Privacy Policy". | Inline validation as they type: username format & length; password ≥ 8; email format; date of birth shows "You must be 18 or older to use Kidili" if under 18 and disables **Create account**. The server re-checks age (never trust the client). Username availability is checked on submit only (no per-keystroke API calls). |
| 3 | Taps **Create account**. | `POST /auth/register`. Button shows spinner, form disabled. |
| 4a | — | **Success** → tokens stored → **Onboarding 1**. |
| 4b | — | `USERNAME_TAKEN` / `EMAIL_TAKEN` → error under the field. `INVITE_INVALID` → error under invite field. `UNDER_MINIMUM_AGE` → "You must be 18 or older to use Kidili." `RATE_LIMITED` → "Too many attempts, try again in a few minutes." |

### 4.2 Onboarding (first session only)

1. **Profile photo & bio** — optional; *Skip* always visible. Avatar uses the upload flow (§6.1) with `purpose: AVATAR`.
2. **Find people** — search field + list of other pilot users (all users during pilot, newest first) with **Follow** buttons. Shows "Follow at least 1 person to fill your feed" hint. *Continue* always enabled. (Drives KPI: % new users who follow.)
3. **Notifications** — explain value ("Know when friends like your posts") → **Turn on** triggers OS permission prompt → on grant, register token `PUT /me/devices/:installationId`. *Not now* allowed; can enable later in Settings.
4. → **Home**.

### 4.3 Log in

Identifier field accepts email **or** username + password → `POST /auth/login`.
- Success → **Home** (skip onboarding).
- `INVALID_CREDENTIALS` → "Incorrect username/email or password" (never reveals which).
- `ACCOUNT_SUSPENDED` → "Your account is suspended. Contact support@…".
- `ACCOUNT_PENDING_DELETION` → dialog "Your account is scheduled for deletion on {date}. Log in to cancel deletion?" → **Cancel deletion** restores the account.

### 4.4 Forgot password (BR-AC-07, *Should*)

Enter email → `POST /auth/password/forgot` → always shows "If an account exists, we've sent a 6-digit code" → enter code + new password → `POST /auth/password/reset` → success → **Log in** (all other sessions revoked).

### 4.5 Log out

Settings → **Log out** → confirm → `DELETE /me/devices/:installationId` (best effort) → `POST /auth/logout` → clear secure storage, clear TanStack Query cache → **Welcome**. Works offline: local data is always cleared; if the server call fails, the refresh token simply expires unused (it is no longer on the device).

### 4.6 Continue with Google (BR-AC-09…11)

Welcome and Log in both show **Continue with Google**. Tapping it opens Google's own account
chooser (the native one, not a browser page) → the app sends the ID token to `POST /auth/google`.

| Result | App |
|---|---|
| A Jamii Air account is connected to this Google account | Signed in → **Home** (suspended, pending deletion: as §4.3) |
| No account, and the Google email is not in use | **Finish signing up**: username (suggested from the Google name, editable), date of birth, Terms checkbox — **no invite code** (D-13) → `POST /auth/google` again with those → **Onboarding 1** (photo pre-filled from Google is *not* used; the user picks one, as §4.2) |
| No connected account, but the email belongs to an account | "An account with {email} already exists. Log in with your password, then connect Google in Settings → Account." → **Log in** with the email filled in. Google never takes over an account silently (BR-AC-10) |
| The user closes the chooser | Nothing happens; no error |
| No Google Play services, no network | "Google sign-in isn't available right now. Use your email and password." |

## 5. Home feed (BR-FD-01, 02, 07)

**Entry:** Home tab, app launch, tapping Home tab again scrolls to top (double tap: scroll to top + refresh).

| Step | Behaviour |
|---|---|
| Load | `GET /feed?limit=20` → render with FlashList. Image space reserved from `width/height` (no layout shift); blurhash placeholder until image loads. |
| Scroll | When 5 items from the end → `GET /feed?cursor=…`. Footer skeleton while loading. `nextCursor = null` → "You're all caught up ✓" footer. |
| Refresh | Pull-to-refresh → refetch first page; new posts appear on top. |
| Own new post | While the files upload, a local card with the preview and "Posting… N%" sits at the top. **As soon as `POST /posts` returns**, the feed is refetched and the post itself is in it, still `PROCESSING`, holding its place with "Processing…" (the feed returns the viewer's own processing posts, BR-FD-12); it fills in when published, and the feed returns to the top so it is what the user is looking at. *(Changed 2026-10-16: before, the feed only returned PUBLISHED posts, so a refresh after sharing showed exactly what was already there and the post appeared only on some later refresh — for a video, for as long as transcoding took.)* |

**Post card contents:** avatar + username (→ profile) · ⋯ menu · media · ❤️ like, 💬 comment, ↗ share · like count · caption (2 lines, "more" expands; **#tags tappable**, §7.5) · "View all N comments" (→ comments) · relative time.

**Media** (BR-CT-07/09):

| Post | Shown as |
|---|---|
| One photo | Full-bleed, aspect reserved (4:5…1.91:1); double-tap likes. |
| 2–10 photos | Horizontal pager, one photo per page, all pages the height of the first; "2/5" counter top-right and dots below. Double-tap is off (a swipe must stay a swipe): like with ❤️. |
| Video | Poster, ▶ button and length ("0:42"). **No autoplay** — it would spend a prepaid bundle on posts nobody chose to watch. Tap → plays muted, looped, fitted (a 9:16 clip is letterboxed, not cropped); 🔇/🔊 control to unmute. |

Profile and hashtag grids badge a video tile with ▶ and a carousel tile with a stack icon, and announce them as such to a screen reader.

**⋯ menu:** own post → *Delete*, *Copy link*. Others' post → *Report*, *Copy link*, *Unfollow*, *Block*.

**States**

| State | UI |
|---|---|
| First load | 3 skeleton post cards. |
| Empty (follows nobody / no posts) | Illustration + "Your feed is empty. Follow people to see their posts." + **Find people** (→ Search) + **Share your first photo** (→ Create). |
| Error (no cache) | "Couldn't load your feed." + **Try again**. |
| Error (with cache) | Keep cached content; toast "Couldn't refresh". |
| Offline | Offline banner; cached pages shown; pagination paused. |

## 6. Create post (BR-CT-01 – 03, 06 – 10)

The Create tab offers **Choose from library** (up to 10 photos, in the order picked, BR-CT-09), **Take a photo**, **Choose a video** and **Record a video** (BR-CT-07). A post is photos *or* one video, never both (BR-CT-10).

- **Crop (photos):** one shape applies to the whole carousel, so its pages line up. Each photo keeps its own drag position; a strip under the frame switches photos ("Photo 2 of 3") and ✕ removes one (removing the last one leaves the flow). Changing the shape recentres every photo.
- **Video:** no crop step — it goes straight to the caption, whose preview shows the first frame and the length. Too long (> 60 s) or too large (> 150 MB) is refused **before** anything is uploaded, with the reason.
- **Caption:** a carousel shows its photos in order as a strip.

```mermaid
flowchart LR
    A[Create tab] --> B{Permission<br/>granted?}
    B -- no --> B2[Explain + open settings]
    B -- yes --> C{Photos or video?}
    C -- "photos: library ≤ 10, or camera" --> D[Crop: one shape for all<br/>1:1 · 4:5 · original<br/>strip to switch / remove]
    C -- "video: library or record ≤ 60 s" --> V{≤ 60 s and ≤ 150 MB?}
    V -- no --> V2[Explain, nothing uploaded]
    V -- yes --> E
    D --> E[Caption screen]
    E --> F[Tap Share]
    F --> G[Navigate to Home<br/>'Posting…' card with progress]
    G --> H{Upload + create OK?}
    H -- yes --> I[Card shows 'Processing…'<br/>then becomes normal post]
    H -- no --> J[Card shows 'Couldn't post'<br/>Retry · Discard]
```

### 6.1 Upload sequence (shared by posts and avatar)

1. Client downscales to ≤ 2048 px long edge, JPEG quality 85, removes nothing else (server strips metadata).
2. `POST /media/uploads { kind: IMAGE, mimeType, byteSize, purpose }` → `{ mediaId, uploadUrl, headers }`.
3. `PUT uploadUrl` with progress events. On network failure: automatic retry ×3 with backoff; then show **Retry**.
4. If the upload intent has expired (> 15 min, e.g. app was backgrounded) → request a new intent transparently.
5. Posts: one intent + PUT **per file**, in order, under one progress bar ("Posting… 45%" across all of them); a file already uploaded is not uploaded again on Retry. Then `POST /posts { mediaIds:[…], caption }` with an `Idempotency-Key` generated once per draft. Avatar: `PATCH /me { avatarMediaId }`.
6. Server returns `PROCESSING`. The client **refreshes the feed at once** (the post appears with "Processing…", §5), then polls `GET /posts/:id` until `PUBLISHED` or `FAILED`: photos at 2, 4, 8, 8, 8, 8 s (~40 s); a video at 4 s → 30 s steps (~2.5 min), since it is a transcode. (Push is not used for this; polling is bounded.)
7. A video skips step 1: it is uploaded as recorded (`kind: VIDEO`, `video/mp4` or `video/quicktime`) and the server re-encodes it (TRD §9.1).

**Draft persistence:** the selected local file URI, crop and caption are saved locally until the post is published, so a crash or app kill doesn't lose the post. On next launch: "You have an unfinished post — Retry / Discard".

**Validation messages:** file > 15 MB → "This photo is too large"; unsupported format → "This file type isn't supported"; server `MEDIA_INVALID` → "We couldn't process this photo. Try another one."; more than 10 photos picked → the first 10 are kept, with a note; video > 60 s → "Video too long"; video > 150 MB → "Video too large"; `MEDIA_KINDS_MIXED` → "A post can hold photos or one video, not both."

## 7. Post engagement

### 7.1 Like (BR-FD-03)

Tap ❤️ or double-tap photo → heart animation + count +1 immediately → `PUT /posts/:id/like`. Failure → revert + toast "Couldn't like post". Rapid toggling is debounced: only the final state is sent (300 ms). Only the affected card re-renders.

### 7.2 Comments and replies (BR-FD-04, 05, 08, 09)

**Entry:** 💬 icon, "View all comments", notification.
- Comments screen: post caption pinned at top; list **newest first**, paginated (`GET /posts/:id/comments`, which pages newest-first anyway), older ones load on scrolling down; input bar fixed above the keyboard. Sending scrolls back to the top, so the comment just written is the one on screen rather than the end of a long thread. *(Changed 2026-10-16 after the first real use: it ran oldest → newest in a chat-style inverted list, and a new comment landed out of sight.)*
- **Send:** comment appears immediately in a "sending" style → `POST /posts/:id/comments` → confirmed. Failure → red "Not sent · Tap to retry".
- **Replies (BR-FD-08/09):** each comment has **Reply** beside its time. Replies sit indented under their comment, collapsed behind "View N replies"; opening loads the thread **oldest first** (`GET /comments/:id/replies`), "More replies" pages it, "Hide replies" closes it. **Reply** puts "Replying to <username> · Cancel" above the input and the placeholder becomes "Reply to <username>…"; sending posts with `parentId` and the reply joins the thread. Replies are one level deep: **Reply** on a reply answers the same parent comment. A reply notifies the author of the comment it answers, not the post's author.
- **Delete:** long-press own comment (or any comment on own post) → *Delete* → confirm → `DELETE /comments/:id` → removed. A comment that has replies asks "Delete comment and its replies?" — the thread goes with it.
- **Report:** long-press others' comment → *Report*.
- Max 1,000 chars; counter shows from 900.
- Blocked relationship → input hidden; message "You can't comment on this post".

### 7.3 Share (BR-FD-06)

Tap ↗ → OS share sheet with text "{username} on Jamii Air: {shareUrl}". Analytics `share_tapped`. *Copy link* in ⋯ menu copies `shareUrl` + toast "Link copied".

### 7.4 Delete own post (BR-CT-04)

⋯ → *Delete* → confirm dialog "Delete this post? This can't be undone." → `DELETE /posts/:id` → removed from feed/profile caches → toast "Post deleted".

### 7.5 Hashtags (BR-FD-10/11)

A `#tag` in a caption or a comment is drawn in the primary colour and is tappable (the same rule the server stores by: `#` + 1–64 letters, digits or `_`, not straight after one of those — `C#` is not a tag). Tapping opens **`/t/<tag>`**: "#tag" header, "N posts", and a 3-column grid newest first (`GET /tags/:tag/posts`). Posts from people the user does not follow are included — a tag is how people are found — but nothing hidden, blocked either way, or by a suspended author. No posts → "Nothing here yet". Editing a tag out of a caption takes the post off that tag.

## 8. Search & profiles

### 8.1 Search (BR-PR-03)

Search tab → input autofocus → debounce 300 ms, min 1 char → `GET /users/search?q=` → list of avatar · username · display name. Previous request cancelled when typing continues. Empty query shows **Recent searches** (stored locally, max 10, clearable). No results → "No accounts found for '{q}'".

### 8.2 User profile (BR-PR-01, 04, 05)

Header: avatar, display name, username, bio, counts (posts · followers · following). Button: **Follow** / **Following** (tap → confirm sheet "Unfollow @x?"); **Follow back** when they follow you and you don't follow them. ⋯ → *Report*, *Block*, *Copy profile link*.
Body: 3-column grid of `thumb` images (FlashList, paginated). Tap → Post detail.
Followers/Following counts → list screens with follow buttons.
Empty grid → "No posts yet".
Blocked/not found → "This account isn't available" (same message for both).

### 8.2a A private account (BR-PR-06…09)

Seen by someone who is not an approved follower: the header as above (avatar, names, bio, counts),
then a lock and "This account is private · Follow to see their photos and videos" in place of the
grid. The follower and following counts are not tappable. The button reads:

| State | Button | Tap |
|---|---|---|
| Not following | **Follow** | `PUT /users/:id/follow` → `REQUESTED` → button becomes **Requested** |
| Request pending | **Requested** | Sheet "Cancel follow request?" → `DELETE /users/:id/follow` → **Follow** |
| Approved follower | **Following** | as §8.2; unfollowing a private account means asking again to come back |

The same applies wherever a Follow button is shown (search results, follower lists, onboarding
Find people, Activity Follow back). A post from a private account that the viewer cannot see —
an old share link, a stale notification — opens as "This post isn't available", the same
message as a deleted one. Its posts never appear on hashtag pages for non-followers.

### 8.3 My profile

Same layout; button **Edit profile**; ⚙ → Settings. Own `PROCESSING` posts show with a small "processing" overlay.

### 8.4 Edit profile (BR-PR-02)

Fields: photo (change/remove), display name (≤ 50), username (3–30, availability checked on save), bio (≤ 160). **Save** → `PATCH /me` → back. Unsaved changes + back → "Discard changes?".

### 8.5 Follow requests (BR-PR-07)

My profile of a private account, and the top of Activity, show **Follow requests · {n}** when
there are any → list of requesters, newest first: avatar, username, display name, **Confirm**
and **Delete**. Confirm → `POST /me/follow-requests/:userId/accept` → the row becomes "now
follows you" with **Follow back**. Delete → `DELETE /me/follow-requests/:userId` → row goes; the
requester is not told. Empty → "No follow requests".

My own followers list has **Remove** on each row in place of the Follow button → confirm
"Remove @x? They won't be told that you removed them." → `DELETE /me/followers/:userId` (BR-PR-09).

## 9. Activity / notifications (BR-NT-01 – 04)

- Tab badge = unread count (`GET /notifications/unread-count` on app foreground, on push receipt, and after visiting Activity).
- Activity list grouped **New** / **Earlier**: "amina liked your post" (+ thumb), "baraka commented: 'nice!'" (+ thumb), "juma replied to your comment" (+ thumb), "neema started following you" (+ Follow back button), "neema asked to follow you" (tap → Follow requests), "neema accepted your follow request" (tap → their profile).
- A private account with pending requests sees a **Follow requests · {n}** row above the list (§8.5). Accepting or declining a request removes its "asked to follow you" row.
- Opening the tab marks visible items read (`POST /notifications/read { all: true }`) after 1 s.
- Tap row → Post detail (like/comment) or Profile (follow). Target deleted/hidden → toast "This post is no longer available".

### 9.1 Push notification handling

| App state | Behaviour |
|---|---|
| Foreground | No system banner; in-app toast at top + badge increment. |
| Background / killed | System notification. Tap → app opens directly to the target (post or profile) with Home tab underneath in the back stack. |
| Logged out | Device token was deleted on logout; nothing delivered. |

## 10. Safety flows

### 10.1 Block (BR-SF-01)

Profile/post ⋯ → *Block @x* → sheet: "They won't be able to see your profile or posts, or interact with you. They won't be notified." → **Block** → `PUT /users/:id/block` → their posts vanish from feed cache; profile shows "You blocked this account · Unblock". Unblock via profile or Settings → Blocked accounts. Unblock does **not** restore previous follows.

### 10.2 Report (BR-SF-02)

⋯ → *Report* → bottom sheet reasons: Spam · Nudity or sexual content · Harassment or bullying · Hate speech · Violence · False information · Something else (+ optional details ≤ 1,000) → **Submit** → `POST /reports` → "Thanks — we'll review this." + offer **Block @x**. Duplicate reports from the same user on the same target are accepted silently.

### 10.3 What happens after a report

Reports are handled by admins in the **separate admin portal** (§15). The mobile app has no admin screens. The reporting user gets no status updates in R1; the reported user is never told who reported them. Content hidden by an admin disappears for everyone; on the author's own profile grid it shows as "Removed for violating Community Guidelines".

### 10.4 Delete account (BR-AC-08)

Settings → **Delete account** → explanation (what is deleted, 30-day grace, how to cancel) → re-enter password (an account with no password confirms with Google instead, BR-AC-11) → **Delete my account** → `DELETE /me` → logged out → Welcome with "Your account is scheduled for deletion". Logging in within 30 days offers to cancel (§4.3).

## 11. Settings

Account: Edit profile · **Private account** (switch; turning it on: "Only people you approve will see your photos and videos. Your current followers won't be affected." Turning it off: "Anyone will be able to see your posts, and your {n} pending requests will be accepted.") · **Follow requests** (when private) · Change password *(S)* (Set a password, for a Google-only account, goes through Forgot password) · **Google** (Connected as {email} / Connect, BR-AC-10) · Notifications (system permission status + link) · Language (System / English / Kiswahili) · Theme (System / Light / Dark) · Blocked accounts · Terms · Privacy Policy · Contact support · App version · **Log out** · **Delete account**.

## 12. Deep links

| Link | Opens | Not logged in |
|---|---|---|
| `https://<domain>/p/{postId}` | Post detail | Welcome → after login, opens the post |
| `https://<domain>/u/{username}` | User profile | Same as above |
| `jamiiair://p/{postId}` | Post detail (dev / fallback) | Same |
| App not installed | Web landing page → store links | — |

Pending deep link is stored during auth and resumed after login/onboarding.

## 13. Error & edge-case catalogue

| Situation | Behaviour |
|---|---|
| Post deleted while viewing | Detail shows "This post is no longer available"; removed from caches. |
| Like on deleted post (`404`) | Revert optimistic like silently; remove post from feed. |
| Rate limited (`429`) | "You're doing that too fast. Try again in a moment." Retry-After respected. |
| Server error (`5xx`) | "Something went wrong on our side. Try again." + automatic retry ×2 for GETs only. |
| Timeout (> 15 s GET, > 60 s upload chunk) | Treated as network error. |
| Suspended mid-session (`403 ACCOUNT_SUSPENDED`) | Logout + explanation screen. |
| App backgrounded during upload | Upload continues while OS allows; on resume, failed uploads show Retry; expired intents renewed automatically. |
| Low storage / permission denied | Explain and link to settings; never crash. |

## 14. Release 2 preview — Reels flow (not in R1)

*Since the 2026-10-16 scope change, recording or picking a video and posting it is R1 (§6). What remains here is the Reels **surface**.*
*Since 2026-10-31 (BRS §6.3) the vertical feed is R1 as **The Ocean** (§16.4); what stays in R2 below is trim, cover choice, resumable upload and the data-saver ladder.*

- **Reels tab:** full-screen vertical pager; one video plays at a time, muted by default until the user taps sound; preloads next 2 videos at low rendition; pauses when off-screen or app backgrounded.
- **Create Reel:** record (≤ 60 s) or pick video → trim → cover frame → caption → upload (same upload-intent flow with `kind: VIDEO`, resumable multipart) → "Processing…" while transcoding.
- **Engagement:** same like / comment / share / report components as photo posts.
- **Data-saver:** on cellular, autoplay uses 360p; "Data saver" setting disables autoplay.

## 15. Admin portal flows (web, separate from the mobile app)

The admin portal is a desktop web app at `admin.<domain>` (TRD §8). Admins have **separate accounts** from app users. All pages require an admin session; every mutating action asks for a reason note and is audit-logged.

### 15.1 Portal map

```mermaid
flowchart LR
    CFA[IP allowlist<br/>office network] --> LOGIN[Login<br/>email + password]
    LOGIN --> ENR{2FA enrolled?}
    ENR -- no --> SETUP[Set up authenticator<br/>scan QR, confirm code]
    ENR -- yes --> TOTP[Enter 6-digit code]
    SETUP --> DASH
    TOTP --> DASH[Dashboard]
    DASH --> REP[Reports queue] --> RD[Report detail]
    DASH --> USR[Users] --> UD[User detail]
    DASH --> INV[Invite codes]
    DASH --> AUD[Audit log]
    DASH --> ADMS[Admins<br/>super-admin only]
    RD --> UD
    RD --> PD[Post / comment view]
    UD --> PD
```

Layout: left sidebar (Dashboard · Reports *(open count badge)* · Users · Invite codes · Audit log · Admins), top bar with admin name, role and **Log out**.

### 15.2 Sign in

1. The portal only opens from allowlisted IP addresses (office network); other addresses get an access-denied page.
2. **Login:** email + password → `POST /admin/auth/login`. Wrong credentials → generic "Incorrect email or password"; 10 consecutive failures lock the account (super-admin unlocks).
3. **First login:** forced 2FA enrollment — QR code + manual key → enter code to confirm → session starts.
4. **Later logins:** enter 6-digit TOTP code → session starts.
   *While 2FA is switched off (`ADMIN_TOTP_REQUIRED=false`, local and UAT only, owner 2026-11-20):* the password opens the portal directly for an admin who has already set up an authenticator; a new admin still sets one up once.
5. Session ends after 60 min idle (warning at 55 min with **Stay signed in**) or 12 h total → back to Login with "Your session expired".

### 15.3 Dashboard

KPI cards (from `daily_metrics`): registered users, DAU, new sign-ups, posts / likes / comments / follows today, D1 / D7 / D30 retention, % new users who followed someone, % who posted. Plus **Open reports** (with oldest age), **Suspended users**, **Invite codes remaining**. Date range selector (7 / 30 / 90 days) with simple trend lines.

### 15.4 Handle a report (BR-SF-02…05)

| Step | Admin | System |
|---|---|---|
| 1 | Opens **Reports** (default filter: Open, oldest first; filters: status, type, reason). Each row shows what was reported (its text and a blurred thumbnail), the reason and the reporter's words, the account, the reporter, how long it has waited, the status and other open reports on the target (I.8). | `GET /admin/reports` |
| 2 | Clicks a report. | Detail page: reported content preview (image + caption / comment text / profile), content status, reporter, reason, details, **other reports on the same target**, the reported user's previous moderation history. Report moves to `REVIEWING` when opened. |
| 3a | **Hide post / comment** → reason note → confirm. | `POST /admin/posts/:id/hide` → content disappears for all app users; action logged; report can be marked Resolved in the same dialog. |
| 3a″ | **Remove message** (a reported chat message, BR-CH-08, K5.5) → reason note → confirm. | `POST /admin/messages/:id/remove` → deleted for both people; logged as `REMOVE_MESSAGE`; the report is resolved. The preview says it is a private chat and shows **only the ten messages before it**, never the whole conversation; a photo behind the blur, by a short-lived link. |
| 3a′ | **Remove story** (a reported story, BR-ST-08, K3.5) → reason note → confirm ("cannot be restored"). | `POST /admin/stories/:id/remove` → gone for all app users at once; logged as `REMOVE_STORY`; the report is resolved. The preview shows the story's photo behind the blur (a video plays only when asked), its text and when it ends; its media is kept while the report is open, even after the story has ended. |
| 3b | **Suspend user** → reason note → confirm ("This logs them out and hides their content"). | `POST /admin/users/:id/suspend` → sessions revoked, content hidden, user sees suspension message on next request. |
| 3c | **Dismiss** → note. | Report `DISMISSED`; no content change. |
| 4 | — | Toast "Report resolved"; returns to queue at the next oldest report. |

Undo: hidden content can be **Unhidden** and suspended users **Reinstated** from their detail pages (note required, logged).

### 15.5 Users

Search by username, display name or email; filter by status. Each row: avatar, @username and name, email, status, posts, followers, open reports, joined, last active (I.8). **User detail:** profile header, status, Public / Private (BR-PR-06; moderators see a private account's content all the same), joined date, age confirmed (18+ — DOB itself not displayed), counts, recent posts grid (incl. hidden, badged), reports against them, moderation history, active sessions count. Actions: **Suspend / Reinstate**, **Revoke all sessions**. *Super-admin, local and UAT only (`ADMIN_SET_PASSWORDS=true`, owner 2026-12-01):* **Set a new password** → the admin types it (8+ characters, *Show the password*) with a reason; the user is signed out on every device and signs in with it. It is not shown again.

### 15.6 Invite codes (pilot)

List (code, created by, uses / max, expiry, status). **Create**: number of uses, expiry → code shown with **Copy**. **Revoke** an unused code. Used-by list per code.

### 15.7 Audit log

Read-only, newest first, filterable by admin, action type, target and date. Every row: when, who, action, target (link), note.

### 15.8 Admins (super-admin only)

List admins with role and last login. **Add admin** (email, name, role) → a **one-time temporary password** shown once, to hand over securely; the new admin sets up 2FA at first sign-in, then changes the password (account menu → *Change password*). **Change role**, **Disable** (re-enabling also unlocks a locked account), **Reset 2FA** (forces re-enrollment). Super-admins cannot demote or disable themselves. *Local and UAT only (`ADMIN_SET_PASSWORDS=true`):* **Set password** → type another admin’s new password (12+ characters) with a reason; they are signed out and unlocked. Not offered for oneself.

### 15.10 Payment settings (super-admin only; owner, 2026-12-02)

Administration → **Payment settings**. Three cards: **Callback addresses** (in force now; the list set
here, one per line, which replaces the server's; empty = the server's), **Refused callbacks** (addresses
refused in the last week, newest first, each with **Allow**, which adds it beside the ones in force) and
**Waiting** (the wait for the gateway's answer, 5–60 s, and for the buyer's PIN, 60–600 s; empty = the
server's 15 s and 180 s; the gateway's own *5000 ms* limit to the mobile network is the gateway team's).
**Save** asks for a reason (audit log); in force within 30 seconds. **Undo changes** puts the form back.
A wrong address or number is shown under its field and Save stays off.

### 15.9 Portal states

| State | Behaviour |
|---|---|
| Loading | Table skeleton rows. |
| Empty queue | A green check icon and "No open reports". |
| Error | Inline banner with Retry; mutations never fail silently. |
| Permission denied (moderator on super-admin page) | "You don't have access to this page." |
| Concurrent edit (another admin already resolved) | `409` → "This report was already handled by {admin}" + refresh. |

## 16. Kidili (BRS §6.3, 2026-10-31)

The app becomes **Kidili** (D-14). This section is the flow for everything §6.3 adds or moves. Where
it conflicts with §2–§15, **§16 wins once Plan task K1 ships**; until then the app is as §2–§15
describe. Every screen here is drawn, clickable, on the
[design canvas](https://claude.ai/artifact/9X3qXrP46Z5piDjwbFzr9p) (artboard names in *italics*);
the look is Design Brief §15. The universal rules of §1 apply unchanged.

### 16.1 Navigation map

```mermaid
flowchart TB
    subgraph TABS[Bottom bar]
        H[Home]
        U[Udaku]
        C((+ Create))
        CH[Chat]
        P[Profile]
    end
    subgraph HOME[Home top tabs]
        HP[Posts - default]
        HS[Stories]
        HO[The Ocean]
        HSH[Shops]
    end
    H --> HOME
    H -. header .-> SEARCH[Search]
    H -. header .-> ACT[Activity / notifications]
    HP --> PD[Post and comments]
    HS --> SV[Story viewer]
    SV -- reply --> CT[Chat conversation]
    HO --> PD
    HSH --> PR[Product] --> CART[Cart] --> CO[Checkout] --> PAY[Mobile money prompt] --> ORD[Order placed]
    PR -- Message --> CT
    HSH -. header .-> CART
    U --> ROOM[Udaku room]
    U --> NR[Start a room]
    CH --> CT
    C --> NP[New post]
    C --> NS[New story]
    C --> NO[New Ocean video]
    C --> NUR[Udaku update / Start a room]
    C --> SELL{Approved seller?}
    SELL -- yes --> NPR[New product]
    SELL -- no --> APPLY[Apply to sell]
    P --> MYORD[My orders]
    P --> SHOPM[My shop: products and orders]
    P --> SAVED[Saved]
```

**Bottom bar (BR-BN-02):** Home · Udaku · **+** · Chat · Profile, every tab its icon with its name
under it; the open one is purple, its icon filled on a lilac pill. Chat carries an unread count, Udaku a dot for new room posts. The
**+** opens the Create menu (§16.5). Tapping the active tab again scrolls to the top.

**Home header (BR-BN-04):** the Kidili wordmark, then **Search** (the current Search screen, §8.1)
and the **bell** (the current Activity screen, §9, with its unread dot). On Shops the header
also shows the **cart** with its item count.

**Home top tabs (BR-BN-03):** Posts · Stories · The Ocean · Shops. The choice is remembered
while the app is open; a cold start opens Posts. On The Ocean the tabs and the bottom bar turn
dark so the video fills the screen.

**As built in K1.3:** until its stage ships, a section that is not built yet (Stories, The Ocean,
Shops on Home; the Udaku and Chat tabs) shows a "Coming soon" panel with one line on what it will
be, and in the Create menu only **Post** is live; the other four rows say "Coming soon" and are
disabled. Udaku's dot and Chat's count arrive with K4 and K5. Search, Activity and New post are
pushed screens with a back button (their links, `/search`, `/activity`, `/create`, are unchanged).
Signing out puts Home back on Posts.

**Now (2026-11-04):** Posts, Stories (§16.3, K3) and The Ocean (§16.4, K2) are live on Home, and the
Chat tab is (§16.7, K5) — with a terracotta dot while a chat is unread or a request waits — and the
**Udaku** tab (§16.6, K4), with a teal dot while a room has unseen posts. Only **Shops** on Home still
shows "Coming soon" (K6).

### 16.2 Posts (the home feed) — *Main*, *Post and comments*, *New post*

The feed of §5, restyled: full-width photos, the author's avatar with a story ring when they have
a story, a product tag on photos from approved sellers (BR-SH-06), and **Save** (BR-FD-13).
Post detail and comments are §7 restyled. **New post** is §6 on one screen: pick photos (numbered
in the order picked) or a video, crop, caption with a counter, *Tag a product* (approved sellers
only), *Location*, and *Also add to your story*.

**As built in K1.5:** the bookmark sits at the right of the post's actions. A tap fills it at once
and saves ("Saved. Find it in Saved on your profile."); a second tap removes it. A failure puts it
back with a toast. Only the saver ever sees it: no count, and the author is not told (BR-FD-13).

**As built in K1.4b:** New post (`/create`) is one screen: ✕ · *New post* · **Share** in the header;
the preview of the chosen photo with its position (2/3) and a **Crop** button, or a video's first
frame with its length; a strip with *Take photo* and *Choose from library* (*Add more photos* once
some are picked, up to ten) and, before anything is picked, *Choose a video* and *Record a video*;
the picked photos numbered in order (tap to show, ✕ to remove); and the caption with "N characters
left". Crop (§6) is a step that comes back with every photo cropped; Share crops, at the saved or
centred position, any photo not cropped yet. The old Caption screen is gone. An unfinished post is
shown again as it was (the old *Continue / Discard* prompt is gone); ✕ asks *Discard this post?*.
*Tag a product* arrives with K6b and *Also add to your story* with K3. *Location* is **not built**:
no requirement covers a place on a post (and BR-CT-06 strips photo locations) — question Q-K9.

**Enlarge a photo (2026-11-04, owner's request):** on Post detail, a tap on a photo opens it full
screen on black, once the double-tap window has passed (a double-tap still likes); in a carousel
the tapped photo opens, with its position (2/3), and the others are a swipe away. Pinch zooms up to
4×, a double-tap zooms in on that spot and again back out, and a zoomed photo is dragged to look
around (swiping between photos waits until it is back at its full view). ✕, Back, or a swipe up
or down on a photo that is not zoomed closes it. In the feed a tap still opens the post; videos
keep their player. It shows the file already loaded, so it costs no data.

### 16.3 Stories (BR-ST-01…08) — *Home · Stories*, *Story viewer*

1. **Stories tab:** "Add to your story" on top; below, a grid of people followed who have a story,
   unseen first with a purple ring, seen after with a grey one.
2. **Create a story** (+ → Story, or Add to your story): camera or gallery → one photo or a video
   ≤ 60 s → optional text → *Share to story*. Same upload sequence as §6.1.
3. **Viewer:** full screen; progress bars on top (one per story of that person); tap right/left to
   move, hold to pause, swipe down to close, swipe left for the next person. Marks each story seen.
   A product tag opens the product.
4. **Reply / like:** the reply field at the bottom sends a Chat message to the author with the
   story attached (§16.7); the heart likes the story. (Built in K5.4.)
5. **Your own story:** the viewer shows *Seen by N*; tapping it lists viewers. ⋯ → Delete.
6. **Expiry:** after 24 h it leaves every list; opening an old link says "This story is no longer
   available".
7. **States:** empty tab → "No new stories. Add yours"; a story still processing shows a spinner
   ring on your avatar; offline → stories already loaded still play.

**As built (K3.4, 2026-11-03).** Differences from the steps above, and what they settle:
- **Tab:** your own card on top — your avatar (a grey ring when you have a story, a dashed one
  while it is processing), "Add to your story" or "Your story · N stories", and a terracotta **+**.
  A story being shared sits under it with its progress, then *Retry · Discard* if it failed. Below,
  people you follow as squircle tiles, two to a row: unseen first (sand-purple tile, purple ring,
  "2 new"), seen after (white tile, grey ring, the time). Pull to refresh.
- **Create (step 2):** Story in the Create menu, or +, opens *New story*: Photo · Take a photo ·
  Video · Record a video, then the preview on black with the text in a dark band, a text field
  (200 characters) and *Share to story*. The screen closes at once and Home opens on Stories; the
  upload runs in the background with an Idempotency-Key, so a retry never posts twice. The camera
  and text tool of the canvas (stickers, fonts, colours) are not built: one line of text only.
- **Viewer (step 3):** a photo shows for 5 s, a video for its length. The right two thirds of the
  screen move on, the left third goes back, a hold pauses, a swipe down or ✕ closes, a swipe left
  or right moves to the next or previous person — only when it was opened from the tray. It
  starts at the first story you have not seen. Each story is marked seen as it shows, and the
  tray's ring turns grey without a refetch.
- **Reply / like (step 4):** the heart likes the story (only the author sees it, in the viewers
  list). **Reply waits for Chat (K5).**
- **Your own (step 5):** *Seen by N* opens the viewers, latest first, with a heart beside those
  who liked it; ⋯ → Delete story (confirm).
- **Rings elsewhere (BR-ST-04):** a post card's avatar and a profile photo carry the ring when that
  person has a live story, and a tap on them opens the stories instead of the profile. Rings on
  post cards come from the tray (people you follow); a profile you do not follow asks for that
  person's stories.
- **Expiry (step 6):** a story ends exactly 24 h after it went live; an ended or removed story
  opens as "This story is no longer available."

### 16.4 The Ocean (BR-OC-01…06) — *Home · The Ocean*

1. Vertical pager of video posts, one full-screen video at a time; it **plays on arrival, loops,
   pauses** when swiped away or the app is backgrounded. Tap toggles sound.
2. Right-side rail: author (with **+** to follow), like, comment, save, share; a spinning disc for
   the sound. Bottom left: author, caption with hashtags, sound, and a **product tag** if any.
3. A view is counted once per person after 2 s of play.
4. On mobile data only the next video is preloaded (BR-OC-05).
5. Comments open as a sheet over the video (§7.2); ⋯ → Report.
6. **States:** loading → dark skeleton; no videos → "Nothing in the Ocean yet. Post a video";
   a video fails → poster image + "Couldn't play · Retry".

**As built (K2.3, 2026-11-01).** Differences from the steps above, and what they settle:
- **Sound starts on**, and a tap toggles it for the whole Ocean; a small muted badge shows while it
  is off. Opening the Ocean is choosing to watch, unlike the feed, whose videos start muted.
- **Preloading (step 4):** only the next video ever gets a player, on every network, so mobile
  data is never spent more than one video ahead and no network check is needed. Further pages show
  their poster.
- The video pauses whenever Home is not the screen in front, and the player is released in the
  background as in the feed (one video at a time, app-wide).
- **Rail:** author (+ to follow, hidden on your own videos and on people you follow), like with its
  count, comments with their count, save (no count: saves are private, BR-FD-13), share, and ⋯ with
  the post menu (Report, Copy link, Unfollow, Block; Delete on your own). Bottom left: author,
  caption (2 lines, tap for more, hashtags in bold white), "N views", and a thin progress line.
- **Comments (step 5) open as a sheet** over the lower 70% of the screen (K2.3b, 2026-11-03) and
  the video **plays on** above it. The sheet is the comments screen's content (§7.2: pinned caption,
  newest first, replies, the input) under a "Comments" title with ✕. A long-press on a comment
  opens its menu (Report, Delete) over the sheet, and Cancel goes back to the comments with the
  draft kept. Back, a tap above the sheet, ✕, or any screen opened from it (a #tag) close it.
- **Leaving the Ocean** (first UAT run, 2026-11-03): tapping **Home** again, or Android **Back**,
  returns to Posts; and the app always comes back on Posts after it has been left (home button,
  app switcher), so reopening it never lands in the Ocean.
- Not built yet: the spinning disc and "Original sound" (there is no sound feature in BRS §6.3),
  and the product tag (K6b). The header is the tabs in white over the video with Search; the bell
  stays on Posts. The bottom bar turns dark while the Ocean is open.
- **Typing a comment** (UAT, 2026-11-03): the sheet keeps the phone's bottom inset while the
  keyboard is up, so the input and what is typed stay above the keyboard on every navigation mode.

### 16.5 Create menu (BR-BN-02) — *Create*

A bottom sheet: **Post** (§16.2) · **Story** (§16.3) · **Ocean video** (§6, video only, opens on
the camera) · **Udaku update** (post to your room, or Start a room if you have none, §16.6) ·
**Sell a product** (new product if you are an approved seller, otherwise Apply to sell, §16.9).
Cancel closes it.

**As built (K2, 2026-11-03):** Post and **Ocean video** are live; the others say "Coming soon"
until their stage. Ocean video opens New post (§16.2) titled "Ocean video" with only *Choose a
video* and *Record a video* — not straight on the camera, so a video already on the phone can be
posted. Every video post is in The Ocean (ADR-016), so there is nothing else to choose.

**As built (K3, 2026-11-03):** **Story** is live too and opens New story (§16.3 step 2). **Udaku update** is
live since K4.4: it lists the open rooms you host to post in one, with Start a room under them,
and goes straight to Start a room when you host none. **Sell a product** is live since K6a: it opens
Apply to sell (§16.9), which sends an approved seller on to My shop until New product arrives (K6b).
Nothing in the menu says "Coming soon" any more.

### 16.6 Udaku rooms (BR-UD-01…11) — *Udaku (rooms)*, *Udaku room*, *Start a room*

1. **Udaku tab:** "Rooms to join" (cards with members count and **Join**), then "Your rooms"
   (latest post first, unread count, a verified mark on rooms an admin has verified, BR-UD-11).
2. **A room:** header with photo, name, members count, host, **mute** bell and ⋯ (Share, Report,
   Leave). Posts as cards, newest at the bottom, with date chips; each shows its reactions, views
   and time. Polls show bars and percentages after voting.
3. **Not a member:** the bottom bar is **Join room**. **Member:** "Only the host posts here. React
   to join in." and **Joined** (tap to leave, with a confirm).
4. **React:** tap a reaction chip, or **+** to pick one of the six (love, fire, laugh, wow, sad, clap); tapping your reaction
   again removes it.
5. **Host view:** the bottom bar is a composer: text, photo, video, poll. ⋯ on a post → Delete.
   Room ⋯ → Edit room, Members (remove and ban), Delete room.
6. **Start a room:** photo, name, what it is about, topic chips, *Show in Rooms to join* switch →
   **Create room** opens the new, empty room as host.
7. **Pushes:** a new post notifies members who have not muted the room, at most one push per room
   per 10 minutes (the rest show in the room's unread count).
8. **States:** no rooms → "Join a room to see updates here"; a closed room → "This room was closed
   for breaking the rules".

**As built (K4.4, 2026-11-04).** Differences from the steps above, and what they settle:

- **Udaku tab:** "Udaku" with a white **+** squircle (Start a room); *Rooms to join* — topic pills
  (All, then the twelve topics) over a sideways row of cards (photo, name, verified mark, members,
  **Join**, which joins and opens the room); then *Your rooms* — rows with the latest post (the camera
  or video icon and a word for a photo or video, the poll icon and the question for a poll), its time, a **Host** chip on yours, a
  muted bell, and the unread count in a teal pill (99+). The dock's Udaku tab carries a teal dot
  while an open, unmuted room has something unseen. Pull to refresh.
- **A room** (`/r/:id`, also the share link's path): the header's line is "12 members · by Juma".
  The bell mutes and unmutes (members). ⋯ is Share room, then Report and Leave room for a member, or
  Edit room, Members and Delete room for the host (Edit is gone while the room is closed). Opening
  the room, and each newer post that arrives while it is open, reads it; the host is never asked.
  A post card shows the host's photos or video with the post's own player and the photo viewer,
  then the text; under it the reactions people chose as chips (yours filled), **+** for a row of
  the six, the views (an eye) and the time, and ⋯ (Delete for the host, Report for others).
  Visitors see the counts and cannot react or vote.
- **Polls:** before you vote, the options are buttons and the line says *Vote to see the results*
  (*Join the room to vote* for a visitor); after, each option is a bar with its percentage and a ✓
  on yours, and the total. The host always sees the results. **New poll** is its own screen from the
  composer: the question and two options, *Add an option* up to four, and they must differ.
- **The host's composer:** photos (up to ten), a video (up to 60 s, from the library), poll, the
  text box (2,000) and the Send bubble. Picked media shows as a teal strip ("2 photos", ✕ to
  remove) with the upload's percentage while sending. A failed send keeps the draft and its key,
  so Send again is the same post. A photo or video post shows *Processing…* to the host until the
  server is done; one Kidili hid shows "Hidden by Kidili: <reason>".
- **Start a room / Edit room** is one screen: a photo (square, from the library), the name, what
  it is about (optional), topic chips (one must be chosen), and *Show in Rooms to join* with what
  each setting means. **Members** (host): the pills Members · Banned; a member's ⋯ is *Remove from
  room* or *Ban* (after a confirm); a banned person's is *Lift ban*.
- **Not built:** the camera in the composer, editing a post, and a room's own search box (Rooms to
  join filters by topic; the API also takes a name, `q`).

### 16.7 Chat (BR-CH-01…10) — *Chats*, *Chat conversation*

1. **Chats list:** search, **new chat** (pick a person), filters **All · Unread · Orders ·
   Requests (count)**. Rows: avatar with an online dot, name, a **Shop** badge for sellers, last
   message or "typing…", time, read ticks for your own last message, unread count.
2. **Conversation:** header with avatar, name and Online / last seen; messages as bubbles (yours
   purple on the right) with date chips. A product card when the chat started from **Message**, a
   story preview when it started from a story reply. Photos open full screen.
3. **Send:** attach (photo, post, product), camera, text, send. A message shows *Sending…* →
   one tick (delivered) → two purple ticks (read). A failed send shows *Retry*; a retry never
   duplicates (each message carries a client id).
4. **Live and push:** while the app is open it holds a live connection (TRD §19.2) and new messages
   appear at once; otherwise a push opens the conversation.
5. **Requests:** a first message from someone you don't follow lands in **Requests** with
   **Accept · Delete · Block**. Until accepted, the sender sees no read ticks and cannot send more.
6. **Message ⋯:** Copy, Delete for everyone (own messages), Report. **Conversation ⋯:** Mute,
   Block, Report, Delete chat (for you).
7. **States:** empty list → "No chats yet. Message someone from their profile"; offline → messages
   wait with *Waiting for network*.

**As built (K5.4, 2026-11-04).** Differences from the steps above, and what they settle:
- **List (step 1):** "Chats" with a **+** squircle for New chat (search people; a tap opens the chat),
  and the pills **All · Unread · Requests (N)**. **Orders** arrives with Shops (K6c). A row: avatar,
  name, the last message ("You: …", "Photo", "Shared a post", "Message deleted") or *typing…* in
  purple, its time, your last message's ticks, a muted mark, the unread count. **No online dot or
  "last seen"**, and no Shop badge yet (presence and sellers are not built). The Chat tab in the
  dock carries a terracotta dot while a chat is unread or a request waits.
- **Conversation (step 2):** a header with the person (a tap opens the profile; the line under the
  name is *typing…* or @username) and ⋯. Bubbles as comments: yours purple on the right, theirs
  white on the left, the time and ticks under each, a chip per day (Today, Yesterday, the date).
  A photo opens full screen; a shared post shows its thumbnail and author and opens the post; a
  story reply shows the story while it lasts. A chat with nobody yet shows their avatar and
  "Say habari to …".
- **Send (step 3):** text (2,000) and a photo from the library. A picked photo is **not sent at once**:
  it waits above the message box as a small preview ("Write a caption below, or just tap Send", ✕
  removes it), the box asks *Add a caption…*, and Send sends the photo and its caption as one message
  (I.7, owner's screenshot 2026-11-18). In the chat a photo is 220 pt wide, between tall (3:5) and
  wide (16:9), with its caption under it in the same bubble; your own shows from the phone at once,
  theirs shows *Photo on its way…* in a photo-sized box until the server's copy is ready (the chat
  looks again every few seconds for up to two minutes). The Chats list shows "Photo: caption";
  the push "Sent a photo: caption"; **post and product attachments and
  the camera are not built** (sharing a post into a chat exists in the API). *Sending…* →
  ✓ (sent) → ✓✓ grey (delivered) → ✓✓ purple (read). A failed message shows *Not sent · Tap to
  retry*; a hold discards it. Failed messages are sent again by themselves when the live
  connection comes back. There is no separate *Waiting for network* state: an offline send shows
  *Not sent* and goes when the connection returns.
- **Live (step 4):** while the app is in the foreground it holds the live connection; a message,
  read and delivered marks, deletes, *typing…* and an accepted request show at once. A push opens
  the chat (`/chat/c/:id`); a push for the chat already on screen is not shown as a toast.
- **Requests (step 5):** in Requests the chat opens with "X wants to send you a message — they won't
  know you've read it until you accept" and **Accept · Delete · Block**; writing back accepts it.
  The sender sees "X has not accepted your message request yet" in place of the composer after
  their one message, and no ticks beyond one.
- **Menus (step 6):** a long-press on a message: Copy, *Delete for everyone* (yours, confirm) or
  Report (theirs). ⋯: Mute / Unmute, Block, Report (the account), Delete chat (for you, confirm).
- **Message from a profile:** someone else's profile has **Message** beside Follow.
- **Story reply (§16.3 step 4):** someone else's story has a *Reply to …* field beside the heart;
  typing pauses the story; Send delivers it as a chat message with the story ("Reply sent").

### 16.8 Shops — buying (BR-SH-01, 05, 07–13, 18, 19) — *Home · Shops*, *Product*, *Cart*, *Checkout*, *Pay*, *Order*

Rewritten 2026-11-20 for payments straight to the seller through the Jamii billing gateway (D-23,
D-24) and delivery tracking; the detail is in [11 Cart, payment and delivery design](11-payment-design.md) §13.

1. **Shops tab:** search products and shops; category chips; a two-column grid of products (photo,
   tag, name, price, shop, **+** to add to cart). The header shows the cart with its count.
2. **Product:** photo carousel; name, price, unit; the shop with **Message**; options (e.g. colour
   swatches) and quantity; description; delivery fee or pick-up; **Add to cart** and **Buy now**
   (adds it and opens that shop's checkout). Out of stock → the buttons are replaced by "Out of
   stock". Your own product has no cart buttons.
3. **Cart:** grouped by shop; quantity steppers (at 1 the minus becomes a bin); delivery per shop;
   items, delivery and total; a **Checkout** button **per shop** (P-1: one shop, one order, one
   payment). Prices and stock are re-checked on opening; a line says *Price changed*, *Only 2 left*,
   *Out of stock* or *No longer on sale*, and that shop's Checkout waits until the buyer has seen it.
4. **Checkout (one shop):** *How you get it*: delivery (fee) or pick-up (free, when the shop and
   every product allow it); *Deliver to* (address, region, a landmark, an optional pin); the phone
   the agent calls; a note; total; **Continue to pay**. Placing the order holds the stock for 30
   minutes (P-6) and asks the gateway for its bill; *Getting your payment ready…* shows until the
   bill is issued.
5. **Pay:** first **the bill** — its number, the shop, the items, delivery, the total and *Pay by
   14:32* — and under it *Pay with*: the mobile-money networks and wallets the API lists (M-Pesa,
   Mixx by Yas, Airtel Money, HaloPesa, Azam Pesa, T-Pesa, Jamii Wallet), **Card (Visa /
   Mastercard)**, and *Scan to pay (QR)*, with the number for a prompt; **Pay TSh …**. Nothing is
   sent before the buyer taps Pay. The screen then follows the payment live over the real-time
   connection, and checks every 5 seconds as well (TRD §19.4).
   - **Push:** "Check your phone" with the number, the amount and a 3-minute countdown; *Send
     again*; *Use another number or network*.
   - **Card:** *Opening the card page…* — the phone's browser opens the gateway's card page; back in
     Kidili, *Confirming your payment*.
   - **QR:** the code and *Waiting for your payment*.
   - **Paid** → "Order placed" (#, items, total, *Paid*); **See my order**, **Keep shopping**. Those
     items leave the cart.
   - **Didn't go through / timed out** → "Your payment didn't go through. No money was taken and
     your cart is saved." **Try again** / **Change payment method**. The order stays open until its
     30 minutes are up, then is cancelled and the stock released.
6. **My orders** (Profile → Orders) and **Order:** the state (BR-SH-10) and a timeline — *Paid →
   Agent assigned → Collected → On the way → Delivered*; the items; the shop (**Message**); the
   agent (name, photo, **Call**, **Message**); while on the way *Seen 20 s ago, about 1.2 km away*
   and **Open in maps** (BR-SH-19; *Location not updated since 14:32* after 5 minutes without one);
   the **handover code** in large digits with *Give this code to the agent when you get your order*
   (BR-SH-18); **I received it** (once delivered), **Report a problem** (until completed), **Cancel**
   (while unpaid). A seller-cancelled order says *The seller cancelled this order. They owe you a
   refund of TSh …*.

**As built (K6b, 2026-11-18):** **Home · Shops** (`ShopsTab`): *Search products and shops*, the
category pills (All, then each category), and the products on sale two to a row — photo, name,
price, shop, *Out of stock* over the photo when nothing is left — newest first, more on scroll,
pull to refresh. Empty: a drawing and *Nothing on sale yet*; a search or category with nothing says
*Nothing matches that*. A product opens **Product** (`/product/:id`): the photos to swipe through
with *2 / 5* over them, name, price, category, the options as chips (an option with no stock is
struck through and cannot be chosen; *n left* under them), the shop (photo, name, @username and
region; opens the profile) with **Message**, the delivery fee per order or *Free delivery*, *You can
pick it up* when possible, and the description. The cart, the + on each card, Buy now and checkout
arrive with K6c: until then the button is **Message the seller**, with a line that paying in the app
is coming soon. ⋯ → **Report product** (BR-SH-15). The seller's own product shows Kidili's reason
when it was hidden, *Paused*, a suspended shop, photos still being prepared or failed, and Edit,
Pause / Put back on sale and Delete (⋯).

**As built (K6 P3, 2026-11-23; against the fake payment provider, not on UAT yet):** the Shops
search has the **cart** beside it (its icon with the number of lines); Product has *How many* (a
stepper up to what is left, 99 at most), **Add to cart** (adds that many; *Added to your cart*) and
**Buy now** (makes sure it is in the cart, then opens that shop's checkout), and the cart in its
header. The Shops cards have no **+**: a product's option is chosen on its page. **Cart** (`/cart`)
is grouped by shop, newest first: each line's photo, option, price and a stepper (a bin at 1); a
line flagged *Price changed: was …, now …* (**Use the new price**), *Only 2 left*, *Out of stock*
or *No longer on sale* (**Remove**); each shop's items, delivery (or *Free*; *Or pick it up from the
shop, free*), total and **Checkout**, held with *Something here changed* until the flags are dealt
with. **Checkout** (`/checkout/:sellerId`): *How you get it* (Delivery · fee / Pick-up · free, when
the shop allows it), *Deliver to* (address, region, landmark; no pin until the location build,
tracker P5), *Your phone number*, a note, the totals, *We keep these for you for 30 minutes while
you pay*, *Your name, phone number and address go to the shop and its delivery agent, only for this
order* (pick-up: the shop only; design §17, 2026-12-02), **Continue to pay**. **Pay** (`/order/:id/pay`) shows *Getting your payment ready…* until
the bill is issued (**Try again** if it could not be), then **Your bill**: *Bill number* (KDL-1002),
*Shop*, each item with its option and quantity, delivery (or *Free*, or pick-up), *Total*, and *Pay
by 14:32. If it isn't paid by then, the order is cancelled and your cart is saved*. Under it *Test
payments: no real money moves* while the server uses a stand-in, *Pay with* (the channels the API
lists, each with what it is: *A payment request on your phone*, *Visa or Mastercard, on a secure
card page*, *Scan with any banking or wallet app*; for a prompt, the number it goes to, the order's
phone by default) and **Pay TSh …**; nothing starts before that tap. The phone, address and the
last channel paid with are remembered on the phone for the next time and forgotten on sign-out.
Push: *Check your phone* — *We sent an M-Pesa payment request to
0754 123 456 for TSh 48,000* — *2:41 left to answer*, **Send again** (live a minute after the last
one), **Use another number or network**; *Confirming your payment…* while the network decides.
Card: the gateway's page opens in the phone's browser (*Opening the card page…*), and coming back
says *Confirming your payment…* and asks the gateway at once; **Open the card page again**, **I've
paid: check now**. The card page's way back, `jamiiair://pay/<attempt>`, lands on the same screen.
QR: the code (dark on white in both themes) and *Waiting for your payment*. Then *Order placed* (#,
items, total, *Paid*; **See my order**, **Keep shopping**), or *Your payment didn't go through* /
*No answer in time* — *No money was taken, and your cart is saved*, the gateway's words, **Try
again**, **Change payment method** — or *Kidili is checking this payment* (held). The screen
follows the payment over the live connection and asks every 5 seconds as well. **My orders**
(`/orders`, profile menu) lists each order's first item, #, shop, total, state and flags. **Order**
(`/order/:id`) shows the state and the delivery's step, then: unpaid — *Pay by 14:32, or it is
cancelled*, **Pay TSh …**, **Cancel order**; paid — the **handover code** in large digits (*Give this
code to the delivery agent when you have your order in your hands*, or *to the shop* at pick-up; *A
wrong code was entered 5 times. The shop can unlock it* when locked); delivered — **I received it**;
**Report a problem** until completed; a seller's cancellation with *The shop owes you a refund of
TSh …* and the reason; then the shop and the agent (with **Message**), the items and totals, and
*What happened* — the timeline (*Order placed, Paid, Agent assigned, Collected from the shop, On the
way, Delivered*, a failed or timed-out payment, a cancellation or problem with its words).

### 16.9 Shops — selling (BR-SH-02–04, 11–12, 17, 18) — *Apply to sell*, admin *Seller applications*

1. **Apply to sell** (+ → Sell a product, or Profile → Start selling): steps *Apply → Kidili
   reviews → Start selling*. First **Your Lipa account**: the Lipa code and password (since
   K6a.2). Form: shop name, what you sell, region, payout network and number
   (in your name), NIDA number, ID photo, the seller rules → **Send application** → "Application in
   review" with what was sent. A push and an Activity row say when it is approved or rejected (with
   the reason); a rejected applicant can apply again.
2. **New product** (approved sellers): photos (≤ 10), name, category, price (TSh), options with
   stock per option, description, pick-up allowed or not → **List product** (the delivery fee is set once for the shop, per order, in My shop; Q-K5). It appears in
   Shops at once; an admin can hide it (BR-SH-15).
3. **My shop** (Profile → the shop card): Products (edit, pause, delete) and **Orders** by state.
   A paid pick-up order: **Ready for pick-up**, then **Enter the buyer's code** when they come. A
   paid delivery order: **Assign delivery** (one of the shop's agents, or *I'll deliver it myself*),
   or **Mark as sent** when delivering without the app. **Cancel order** with a reason, which says
   the shop owes the buyer a refund. Orders with *Refund owed* carry a notice until Kidili records
   the refund. The buyer is told at each step.
4. **Getting paid (D-23):** the buyer's payment goes **straight into the shop's Lipa account** the
   moment they pay; there is no payout and no commission (D-22). The order completes when the buyer
   taps *I received it* or **3 days** after delivery (P-7). Refunds are the seller's to make
   through Lipa.
5. **Delivery agents** (My shop → Delivery agents; BR-SH-17): add a Kidili account by username (up
   to 20), who gets an invitation to accept or decline; the list with each agent's state; **Remove**
   (their open deliveries come back to the shop).
6. **Deliveries** (Profile menu, for anyone who is an agent): invitations to accept; the deliveries
   assigned to them. A delivery: the address, landmark and **Open in maps**, the buyer's phone
   (**Call**), the items; **I've collected it** → **Start trip** (asks for location while the app
   is open; a *Sharing your location* banner with **Stop**) → **Enter the buyer's code**; or
   **Couldn't deliver** with a reason. Five wrong codes lock it until the seller unlocks it.
7. **Profile:** a seller's profile shows the shop card and a **Shop** tab next to Posts and Ocean.

**As built (K6a, 2026-11-04):** *Apply to sell* (`/sell`) shows the three steps on top and is one of
four things by where you stand (`GET /me/seller`): **the form** — Your shop (shop name, *What you
sell* as category chips, an optional line about the shop, region), Getting paid (network M-Pesa ·
Mixx by Yas · Airtel Money, and the number, typed as 0712 345 678 or +255…; the API gets
+255XXXXXXXXX), Your ID (the name on it, the 20-digit NIDA number with or without dashes, a photo
from the camera or the library), the six seller rules and *I accept the seller rules*; a field says
what is wrong once you leave it, and **Send application** stays off until all of it is right. The
ID photo is uploaded with purpose `SELLER_ID` (private, never shown back). **In review** — step 2,
*What you sent* (shop name, date) and that the NIDA number and photo are private and deleted on a
rejection. **Not approved** — Kidili's reason, that the NIDA number and photo were deleted, and
**Apply again** (the form, shop name kept). **Approved** — straight on to *My shop*. *My shop*
(`/my-shop`): the shop card (name, category · region), a red notice with the reason while Kidili
has suspended the shop, **Delivery** (the one fee per order in TSh, 0–1,000,000, and *Buyers can
pick up*; Save), **Getting paid** (network and number; paid on *I received it* or 3 days after
*Mark as sent*, no commission for now) and *Products and orders — coming soon* (K6b, K6c). Someone
who is not a seller is sent to Apply to sell. My profile shows the shop card under Edit profile for
a seller (it opens My shop); the public profile's shop card and Shop tab come with products (K6b).
The seller rules' wording is a draft for the owner to confirm.

**As built (K6a.2, 2026-11-18):** the form starts with **Your Lipa account** — *Selling on Kidili is
for Lipa merchants* — the Lipa code (digits; spaces allowed) and the Lipa password (hidden, with
Show; *Kidili never keeps your Lipa password*) → **Continue**. A wrong pair says *That Lipa code and
password don't match*; Lipa not answering says to try again in a little while; a Lipa account
behind another shop says so. Signed in, the form opens with a card *Signed in to Lipa* (the Lipa
display name, *Lipa code …*, **Use another Lipa account**) and starts from Lipa: the shop name (the
display name), the region (the business city), the payout network and number when Lipa pays out to
M-Pesa, Mixx or Airtel Money (otherwise the merchant's phone as the number, network to choose) —
all of them editable, and nothing already typed is replaced. *Your name as it is on your ID* and
the *NIDA number* (*Ends in 0111*) are shown locked with *These come from your Lipa account*; when
Lipa has no name or NIDA number they are fields to fill as before. More than 30 minutes after
signing in, **Send application** goes back to Your Lipa account with *please sign in to Lipa
again — everything you typed is still here*. Apply again after a rejection starts at Your Lipa
account too, with the shop name kept.

**As built (K6b, 2026-11-18):** **+ → Sell a product** opens Apply to sell, which sends an approved
seller straight on to **New product** (`/product/edit`); My shop's *New product* opens it too.
New product, on one screen: **Photos** (up to 10 from the camera or the gallery; the first is the
cover, a tap on another makes it the cover, ✕ removes one), **Details** (name 2–80, category chips,
price in whole shillings typed with or without commas, an optional description), **Stock** (one
number, or *It comes in options*: rows of a name and a stock, at least one, names unique, *Add an
option* up to 20), **Getting it to the buyer** (the shop's one delivery fee per order, set in My
shop, and *Buyers can pick it up*, which shows only when the shop offers pick-up). **List product**
uploads the photos (purpose `PRODUCT`) and sends the product with an Idempotency-Key, then opens its
page. The same screen edits a product (`/product/edit?id=`): photos kept or removed, options keep
their ids. A suspended shop sees why and cannot list or edit. **My shop → Products** lists every
product but the deleted ones with its photo, price and state — *On sale · n in stock*, *Paused*,
*Hidden by Kidili*, *Getting the photos ready*, *Out of stock* — and opens its page; Orders say
*coming soon* (K6c).

**As built (K6 P3, 2026-11-23):** **My shop** has **Orders** (*2 orders to send*) and **Delivery
agents** at the top; *Getting paid* reads *Straight into your Lipa account* — buyers pay into it the
moment they pay, Kidili holds no money and takes no commission for now, an order completes on *I
received it* or 3 days after delivery, and a cancelled paid order is refunded through Lipa (D-23;
the mobile-money number is no longer shown there). Apply to sell's rules have *paid* and *refund* as
design §17; its mobile-money number is still asked for (the API needs it) but no longer called the
payout number. **Orders** (`/shop-orders`): To do · On the way · Done · Cancelled & problems; each
row the buyer, what they bought, total, state and flags. The order's page for the seller: the buyer
(**Message**, **Call**), the address with **Open in maps**, the items, the timeline, and by state —
pick-up: **Ready for pick-up**, **Enter the buyer's code** (4 digits; *That code isn't right. 1 try
left.*); delivery: **Assign delivery** (a sheet: each active agent, *I'll deliver it myself*, *Add
delivery agents*), **Change the agent** before it is collected, **Mark as sent** (asks first);
**Cancel order** with the reason the buyer reads (*If you cancel, you must refund them through
Lipa*); **Unlock handover** after five wrong codes; *Refund owed: refund TSh … through Lipa* and
*Paid twice* notices. A seller delivering it themselves gets the agent's buttons too. **Delivery
agents** (`/shop-agents`): *Add agent* by username (with or without @), *Your agents (n of 20)* with
*Invited, waiting for an answer* or their open deliveries, **Remove** (asks first; their open
deliveries come back). **Deliveries** (`/deliveries`; in the profile menu for anyone a shop has
invited or added, with *1 shop asked you to deliver*): invitations with **Accept** / **Decline**,
then *Your deliveries* (open ones; *Show finished*), each opening the order's page for the agent —
the address with **Open in maps**, the buyer with **Call** and **Message**, the shop, the items —
and **I've collected it** → **Start trip** → **Enter the buyer's code**, or **Couldn't deliver**
with what happened. *Start trip* shares no location yet: that comes with the location build (P5).
Activity and pushes for orders read *Your order #1001 is on the way* and the like, with a box (or a
truck for deliveries), and open the order; a shop's invitation opens Deliveries.

### 16.10 Profile changes — *Profile*

Header as §8.3; a story ring on the avatar when there is a story; **Edit profile** and **Share
profile**; the shop card for sellers. Tabs **Posts · Ocean · Shop** (Shop only for sellers). The
menu gains **Saved**, **My orders** and **Start selling** / **My shop**.

**As built (K6b, 2026-11-18):** someone else's profile shows their shop card under the buttons when they sell (the shop's name and how many products are on sale); it opens **their shop** (`/shop/:sellerId`): the shop card with the delivery fee, pick-up and **Message**, then their products on sale two to a row. A separate Shop tab beside Posts was not built: the card and the shop page do its work.

**As built in K1.5:** ☰ on My profile opens that menu with **Saved** and **Settings** (My orders
and My shop join it in K6). **Since K6a:** **Start selling** (its line says *Application in review*
while one is) opens Apply to sell; an approved seller has **My shop** with the shop's name instead. Saved (`/saved`) is the profile's 3-column grid of the posts you saved,
most recently saved first; a post you can no longer see (deleted, hidden, a block, a private
account you stopped following) is left out and comes back if it becomes visible again. Empty: "Nothing
saved yet — Tap the bookmark on a post to keep it here. Only you can see what you save."

### 16.11 Admin portal additions (§15)

The sidebar gains **Seller applications** (pending count), **Products**, **Orders**, **Payments** and
**Udaku rooms**; Reports also carry stories, rooms, room posts, products and messages.

| Page | What an admin does |
|---|---|
| **Seller applications** — *Admin portal · Seller applications* | Tabs Pending / Approved / Rejected. Table: applicant, shop, category, region, account age (amber when new), reports (red when > 1), applied. Detail panel: shop, payout network and number, NIDA (masked), name on ID, ID photo hidden until **Show ID photo**. **Approve seller**, or **Reject** with a required reason sent to the applicant. An approved seller can be **suspended** from selling (hides their products; open orders continue). Every action audit-logged. |
| **Seller applications — Lipa account (K6a.2, 2026-11-18)** | An application's page has a **Lipa merchant** card between Shop and Identity: when the applicant signed in, the Lipa code, the name on Lipa and the TIN (*Deleted* once rejected); the name and NIDA number under Identity came from that account when Lipa had them. Applications sent before K6a.2 say *Sent before Apply to sell asked for a Lipa account*. |
| **Seller applications — as built (K6a, 2026-11-04)** | Sidebar group *Shops*, *Seller applications* with the number pending ("50+" past fifty, refreshed every minute). The list: Pending (oldest first) · Approved · Rejected; columns applicant (a non-active account badged), shop (*Suspended* when it is), category, region, account age (amber under 30 days), reports against (red above one), applied. An application's page: Shop (category, region, what they sell, payout network and number, the reason the applicant was told, a suspension and its reason), Identity (the name on the ID, the NIDA number as `•••• … 0123` or *Deleted*, **Show ID photo** — a fresh 5-minute link each click, and a `SELLER_ID_VIEWED` row in the audit log every time; *No ID photo* once rejected), the applicant (age, posts, followers, reports), earlier applications with their state and reason. Actions with a reason each: **Approve seller** / **Reject** (pending; the rejection's note is what the applicant reads), **Suspend from selling** / **Let them sell again** (approved; the seller sees the note in My shop). The audit log has words for the four decisions and the ID look. |
| **Products** | Search and filter; open a product; **Hide** / **Restore** with a reason. |
| **Products — as built (K6b, 2026-11-18)** | Sidebar group *Shops* → *Products*. The list: search by product, shop or seller username; *Show* everything not deleted, hidden by an admin, with open reports, or deleted by the seller; columns product (thumbnail, category), shop and @seller (a *Suspended* badge when the shop is), price, state (On sale, Paused by the seller, Hidden, Deleted), open reports, listed. A product's page: the suspended-shop notice, its open reports (each opens the report), every photo behind the blur, description, stock per option, delivery and pick-up, *The seller is told: …* once hidden, the moderation history; **Hide from Shops** / **Put back on sale** with a reason the seller reads in My shop. A reported product on the report page shows its photos behind the blur, price, shop and description, **Open the product**, and **Hide product**, which closes the report. Audit-log words: *Hid a product*, *Put a product back on sale*. |
| **Orders** (since D-23, 2026-11-20) | Orders by state and flag (*Problem raised*, *Refund owed*, *Double paid*, *Handover locked*). An order's page: items, buyer, seller, timeline, the bill, each payment attempt with the masked gateway request and answer, the callbacks, the delivery and its agent, the problem. **Decide the problem** (completed, or refunded once the seller has refunded), **Record the refund**, **Unlock the handover**. All with a reason, all audit-logged. No payouts: the money went to the seller's Lipa account. |
| **Payments** | Attempts with their channel and state; queues *Held* (wrong amount or merchant), *Double paid*, *Refund owed*, *Unmatched callbacks*. **Resolve** a held payment as succeeded or failed after comparing with the gateway's record, with a reason. A dashboard tile counts payments waiting for review. |
| **Orders and Payments — as built (K6 P4, 2026-11-24; against the fake provider, not on UAT)** | Sidebar group *Shops* → **Orders** and **Payments** (with the number of payments held, "50+" past fifty, refreshed every minute). **Orders**: search by #number, shop or either username; *State* and *Flag* filters; columns order (#, items, delivery or pick-up), shop and @seller, buyer, total, state with its flags, bill and delivery state, placed. An order's page: the problem the buyer raised or the cancellation and its reason; **People** (buyer with the phone given, the shop with its Lipa code and a *Suspended* badge, the agent or *Delivered by the shop*); items, totals, address and the buyer's note; **Bill** (state, `KDL-…` reference, gateway reference, amount to which merchant code, issued and paid, tries, the last error); **Payment attempts** (channel, number, state, amount, why it was held, the gateway's words); each bill and attempt has *Gateway request and answer (masked)* folded under it; **Callbacks and status answers** (received, callback or status query, outcome, amount and merchant code, Applied / No change / Held / No bill of ours); **Delivery** (state, wrong handover codes, when assigned, collected, delivered or failed, the agent's reason, how many location points are kept); the **Timeline** with who did each step and any note; **Admin history**. Actions, each with a reason in the audit log: a held payment — **Settle: it reached the seller** / **Fail this payment**; a problem — **Close: the seller refunded** / **Close without a refund**; **Record the seller's refund** while a refund is owed; **Unlock the handover**. **Show the location trail** appears only once a problem was raised and points are kept; it asks first, then lists each point with a map link, and the look is an `ORDER_LOCATIONS_VIEWED` row in the audit log. **Payments**: *Held* (first), *Paid twice*, *Refund owed*, *Unmatched callbacks*, *All payments*; a payment row shows its order with state and flags, shop and buyer, channel, amount (with the bill's amount beside it when they differ), state with why it was held, started; it opens the order. Unmatched callbacks list the reference, outcome, amount, merchant code and where it came from. The dashboard's *Needs attention* row has **Payments waiting for review** (held), with refunds owed and unmatched callbacks under it, and *Go to payments*. Audit-log words: *Resolved a held payment*, *Decided a problem on an order*, *Recorded a seller's refund*, *Unlocked an order's handover*, *Looked at a delivery's location trail* (which links to the order). The four money actions are listed in the audit log without their order for now (tracker P4.4); the order's own *Admin history* shows them. |
| **Udaku rooms** | Rooms with members and reports; open a room's posts; **Hide post**, **Close room** (the host is told why); **Verify** / **Unverify** a room (BR-UD-11; the same switch is on User detail for accounts). |
| **Udaku rooms — as built (K4.5, 2026-11-04)** | Sidebar *Udaku rooms* (Moderation). The list: search by room name or host username, filter Open · Closed · Deleted; columns room (topic, unlisted, verified, a Closed / Deleted badge), host, members, posts, open reports (on the room or its posts), started. A room's page: about, counts, the reason its host is shown when closed; open reports linking to each report; the latest 50 posts in any state, photos and videos behind *Click to show*, a poll's votes per option, *Reported* on a reported post, and **Hide post** / **Restore post** (the host sees the note); the moderation history. Actions: **Close the room** / **Reopen the room**, **Verify the room** / **Remove the verified mark** (a reason each, audit-logged). A deleted room has no actions. The report page shows a reported room (name, about, members, *Open the room*, **Close room**) or room post (its media behind the blur, its text, its room, **Hide room post**, which also resolves the report). User detail gains **Verify the account** / **Remove the verified mark** and shows the mark by the name. |
| **Reported messages** (inside a report) | Only the reported message and the 10 before it; nothing else of the conversation. |

### 16.12 Notifications added (BR-NT-01)

New Activity rows and pushes: someone replied to your story · your seller application was approved
or rejected · new order, paid (seller) · payment received (buyer) · order ready / on the way /
delivered / completed / cancelled (buyer) · problem raised or refund owed on an order (seller) ·
added as a delivery agent, delivery assigned (agent) · a new post in a room you joined (subject to §16.6.7) · a new
message or message request (push only; Chat has its own list).

**As built (K6a):** the seller decisions read *Your seller application was approved. You can start
selling.* / *…wasn't approved. Tap to see why.*, with a shop icon instead of a person (the actor is
the applicant), and the row and its push open Apply to sell — My shop once approved.

### 16.13 Payments — *Payments*, *Payments received* (K6 P7, 2026-12-01)

1. **☰ → Payments:** every payment you started, newest first, under *All · Paid · Waiting · Not paid*:
   the amount, network, order, shop, state and time, with *Refund owed* or *Paid twice* when so. From an
   order, **Payments for this order** shows only that order's.
2. A row opens its details: method, number, order, shop, bill number, receipt, started and paid times,
   the network's words when it failed. **Pay this order** while the order is unpaid; **See the order**.
3. **My shop → Payments received:** the same list for the seller, with the buyer instead of the shop,
   only what was paid, and never the buyer's phone number.
4. Both update live (`payment.updated`). Empty: a drawing and a line.
5. **Pay, opened again** after the app was closed, carries on with the payment still waiting or being
   checked by Kidili. *Check your phone* and *No answer in time* have **I've paid: check now**. In test
   mode the bill and the waiting screen say that nothing is sent to any phone.
6. A paid payment's details have **Receipt** (§16.14). In Payments received the buyer shows by their
   name (else @username).

### 16.14 Receipts, Sales summary and Transactions (K6 P8, owner 2026-12-02)

The owner: a buyer sees their payments and where the delivery is, and can print a receipt; a seller
sees a summary per day and for chosen dates, and a list of every order as it is placed, their own
only, with the buyer's name.

1. **Receipt** (*Order* → **Receipt** once paid, or a paid payment's details; buyer and seller, not a
   delivery agent): the receipt on screen — receipt number (the bill's, `KDL-…`), when it was paid,
   the shop, the buyer (name and @username), delivery or pick-up, the state, the items, items and
   delivery totals, and each payment (method, amount, the network's reference, the payer's number
   masked `0754 •••456` for the buyer only, the time), and a line that it was paid straight into the
   shop's Lipa account.
   - **Download PDF:** the app asks `POST /orders/:id/receipt-link` and opens the link in the phone's
     browser, which saves *Kidili-receipt-1006.pdf* (in the app's language). The link works for 10
     minutes; after that it says so in English and Swahili. No print module in the app, so this
     ships over EAS Update.
   - **Share:** the receipt as text to WhatsApp, SMS or anywhere the phone offers.
   - An unpaid order: *The receipt is ready once the order is paid.*
2. **My orders** rows say where a delivery is while it matters: *Paid · No delivery agent yet*,
   *On the way · Collected from the shop*.
3. **My shop → Sales summary:** *Today · 7 days* (first) *· 30 days · This month · Pick dates* (two
   dates with the phone's picker, at most 93 days, nothing after today). A card with **Money received**
   (what reached the shop's Lipa account) and four tiles: orders paid, orders placed (unpaid ones too),
   cancelled, delivered. **See the transactions** for the range. **Day by day**, newest first, every
   day in the range: the day, its money, a thin bar against the range's best day, *1 paid · 2 placed*
   or *No orders*; a day opens Transactions for that day. Days are Tanzania's (UTC+3).
4. **My shop → Transactions:** every order of the shop from the moment it is placed (the old Orders
   list waits for payment), newest first: the buyer's name, #number, what was bought, the total, and
   *Waiting for payment*, or *Paid · Paid with Mixx by Yas*, *Cancelled*… *All · Paid · Waiting for
   payment · Cancelled*, and a day button (*All days*, or the day with × to go back to all days); one
   day shows times instead of days. A row opens the order. An unpaid order's page tells the seller
   *Waiting for the buyer to pay: don't send anything yet*, with the deadline.
5. All of it is live: a new order (the seller now hears `order.updated` at checkout) or payment reads
   the lists and the summary again. Pull to refresh.
