# Backlog — Increment K (Kidili)

Tracker for the redesign the owner started on 2026-10-31: the app becomes **Kidili**, with The
Ocean, Stories, Udaku rooms, one-to-one Chat and Shops ([BRS §6.3](../01-business-requirements-specification.md),
[Plan §1.0b and §4 "Increment K"](../06-implementation-plan.md)). Production is on hold (D-13), so
everything here is built and tested on UAT.

- **Screens:** [design canvas](https://claude.ai/artifact/9X3qXrP46Z5piDjwbFzr9p) — 19 phone screens
  and 1 admin page, clickable. User design it came from: [`docs/user_design/`](../user_design/).
- **Flows:** [App Flow §16](../03-app-flow-document.md) · **Look:** [Design Brief §15, §16 Baraza](../04-design-brief.md)
  · **Technical direction:** [TRD §19](../02-technical-requirements-document.md) · **Tables (draft):**
  [Schema §20](../05-backend-schema-document.md)

## Stages and priority

Built one stage at a time, **P1 first**. Each stage goes through the layers in order — design →
database → backend → mobile → admin → UAT and device checks — and is shippable on its own.

| Priority | Stage | Epic | Requirements | State |
|---|---|---|---|---|
| — | K.0 | Docs and design | BRS §6.3 | **Review** — docs written; canvas approved 2026-10-31; questions answered 2026-11-01 |
| **P1** | K1 | Kidili brand & navigation | BR-BN-01…05, BR-FD-13 | **In progress** |
| **P2** | K2 | The Ocean | BR-OC-01…06 | **In progress** — K2.1–K2.3b, K2.5–K2.7 built; on UAT and the phone since 2026-11-03 (K2.7, the comment-input fix, since 2026-11-04); device checks K2.a–f next |
| **P3** | K3 | Stories | BR-ST-01…08 | **In progress** — K3.2–K3.5 built through every layer (Review), 2026-11-03; the reply to a story came with K5.4. On UAT and the phone since 2026-11-04; device checks K3.a–e next |
| **P4** | K4 | Udaku rooms | BR-UD-01…11 | To do |
| **P5** | K5 | Chat | BR-CH-01…10 | **In progress** — K5.1–K5.5 built through every layer (Review), 2026-11-04, before K4 at the owner's request. On UAT and the phone since 2026-11-04; device checks K5.a–f next |
| **P6** | K6 | Shops | BR-SH-01…16 | To do; **K6d blocked by D-21** |

## Status

Columns as in Plan §2.3: **To do → In progress → Review → Done**, plus **Blocked**. **Review** =
built, every check green locally, committed to `main`. **Done** also needs green CI on GitHub, the
commits reviewed, and the stage's device checks below. Priority inside a stage is the BRS MoSCoW
(**M** first, then **S**, then **C**).

| Task | Stage | Pri. | Layer | Column | Depends on | Commit | Notes |
|---|---|---|---|---|---|---|---|
| K.0 Docs | K.0 | M | docs | Review | — | `9454400` | BRS 1.4 (§6.3, D-14…D-21, §8.9–§8.14, NFR-09…11), TRD 1.11 (§19), App Flow 1.5 (§16), Design Brief 2.0 (§15), Schema 1.6 (§20 draft), Plan 1.24, this tracker, 00 Index 2.0, 08 C5/D6. Answers written in BRS 1.5, App Flow 1.6, TRD 1.12, Schema 1.7, Plan 1.25 (this commit) |
| K.0.b Canvas sign-off + Q-K1…Q-K8 | K.0 | M | owner | **Done** | K.0 | this commit | ✅ Canvas approved 2026-10-31. ✅ Questions answered 2026-11-01: the proposed answers, except Q-K4 — no commission **for now**, decided later (D-22) |
| K1.1 Kidili tokens light + dark, AA test | K1 | M | mobile | Review | K.0.b | `a8b198f` | Design Brief 2.1 §15.3: dark palette as built; `brandDeep` → `brand`, new `surfaceMuted`, `primarySoft`, `brandSoft`, `onBrand`, `radius.lg`; `like` darkened to `#D91C47` (4.4 : 1 on the cream failed). `tokens.test.ts`: 24 pairs per mode (AA text, 3 : 1 icons). Nunito 900 loaded for the wordmark |
| K1.2 Logo, icon, splash, `name: "Kidili"`, store texts | K1 | M | mobile | Review | K1.1 | `71660fa` | App ID and scheme unchanged (D-14). The icons were still Expo's template: all redrawn from the mark by `mobile/scripts/make-icons.py`; splash via `expo-splash-screen` (added, native: ships in the K1.7 APK). Every "Jamii Air" string in English and Swahili now says Kidili; Welcome headline is the line "Chat · Business · Shop". Store texts drafted in `mobile/store-listing.md` (no store account yet, 08 D4) |
| K1.3 New tab layout, Home top tabs, header Search + bell | K1 | M | mobile | Review | K1.1 | `ad2f861` | App Flow 1.7 §16.1 "as built". Bottom bar with labels and the centre + (opens the Create menu: Post live, the other four "Coming soon", which K1.4 was going to do); Udaku and Chat tabs, and Stories / Ocean / Shops on Home, show a "Coming soon" panel. Search, Activity and New post became pushed screens, same URLs. Bell with an unread dot replaces the Activity tab's badge. `navigation.test.tsx` (8 tests) |
| K1.4 Restyle feed, post detail, comments, New post, profile, Create menu | K1 | M | mobile | Review | K1.3 | K1.4a `aeafcee`, K1.4b `85fbc69` | The Create menu itself was built in K1.3; items switch on stage by stage. **K1.4a** (this commit): post cards in white with hairlines and a 10 px gap, 40 px avatars, 26 px actions; Follow and hashtags in purple (`Button` kinds `brand` and `soft`); post detail and comment input restyled; My profile with + and ☰ in the header and Edit profile · Share profile side by side. **K1.4b** (this commit): New post on one screen — App Flow 1.8 §16.2 "as built"; the Caption screen is gone, Crop returns to New post, Share crops what is left; `create.test.tsx` rewritten (9 tests). *Location* left out pending Q-K9 |
| K1.5 Saved posts | K1 | C | db · api · mobile | Review | K1.4 | this commit | BR-FD-13. Migration `k_saved_posts` (Schema 1.8 §21): `saved_posts`, `fn_save_post` / `fn_unsave_post` / `fn_get_saved_posts`, `saved_by_me` on the feed and post detail. API (TRD 1.13): `PUT`/`DELETE /posts/:id/save`, `GET /me/saved`, `savedByMe`. App (App Flow 1.9): bookmark on every post, ☰ on My profile opens a menu with Saved and Settings, the Saved grid. Not drawn on the canvas: it reuses the profile grid and the Create menu's sheet. Tests: db 161, e2e 93 (new `saved.e2e-spec.ts`), mobile 300 (new `saved.test.tsx`). Two test fixes on the way: the admin report-queue e2e now pages (a reused local DB held 58 open reports), and a private-accounts db test no longer leaks unhandled rejections |
| K1.6 Kidili in pushes, share page, emails; portal name and colours | K1 | M | api · admin | Review | K1.1 | this commit | Push title, reset-code email (subject, sign-off, `MAIL_FROM` default and UAT compose default), API error texts, admin authenticator issuer (new enrolments only; existing ones keep their label) say Kidili. Share page: cream, purple mark, KIDILI. Portal: Kidili Admin, mark as logo and favicon, purple primary. The OpenAPI title stays "Jamii Air API" (a code name, D-14). Backend 75 unit + 90 e2e green; admin 105/106 — `Dashboard.test.tsx` KPI tiles times out at 10 s in the full local run **before this change too** (passes alone); CI to confirm. **UAT `.env`**: if `MAIL_FROM` is set there, change its display name at the K1.7 deploy |
| K1.7 New `preview` APK, UAT deploy, device checks K1 | K1 | M | deploy | In progress | K1.1–K1.6 | this commit | ✅ Pushed; all four workflows green (Mobile at `b5b7bd0`). ✅ UAT deployed 2026-11-01 as a delta image (`/` at 98%, see `deploy/uat/README.md`), migration `k_saved_posts`, drift check 105 functions, `MAIL_FROM` → Kidili, portal. ✅ `preview` APK built (EAS `0b88d56f`, 1.0.1). Left: install it and run device checks K1.a–K1.g. Native: name, icon, splash plugin; `expo-notifications` 57.0.23 → 57.0.24, the patch `expo-doctor` asked for (Mobile CI failed on it at `d7e7676`). UAT gets migration `k_saved_posts` |
| K2.1 `post_views`, Ocean feed procedure, tests | K2 | M | db | Review | K1.7 deploy | `6586d83` | ADR-016. Migration `k_ocean` (Schema 1.9 §22): `post_views`, `posts.view_count`, partial index on published videos, `fn_get_ocean_feed` (public + followed + own, newest first, hashtag-grid visibility, `view_count`, `following_author`), `fn_record_post_view` (once per person; the author's own plays and photo posts not counted). Counter check and account purge know views. Tests: db 172 (new `ocean.db-spec.ts`, 11), e2e 93, unit 75. Fixed on the way: a private-accounts search test that failed when a fuzzy match found another test's user. Started before K1 is Done (database only, nothing deployed); goes to UAT with K2.2–K2.3 |
| K2.2 `GET /ocean`, `POST /posts/:id/view` | K2 | M | api | Review | K2.1 | `c5ab10c` | TRD 1.14 §5.1; ADR-016 accepted. `GET /ocean` pages `OceanPost` (the `Post` shape plus `viewCount`, `followingAuthor`), 120 / min. `POST /posts/:id/view` → `{ viewCount, counted }`, 200, 1200 / h (one call per video watched), no push. New e2e helper `publishVideo` (completes processing as the worker reports it, no ffmpeg). Tests: e2e 98 (new `ocean.e2e-spec.ts`, 5; authz and conformance rows), unit 75, mobile 300 after `api:sync` (types only, no screen yet) |
| K2.3 Ocean pager, player, rail, comments sheet, preload rule | K2 | M | mobile | Review | K2.2 | this commit | App Flow 1.10 §16.4 "as built", Design Brief 2.5 §15.4. `OceanFeed`: FlashList pager, one video plays (app-wide rule, released in the background), only the next one gets a paused player (BR-OC-05, any network), sound on with tap to toggle, view after 2 s of play once per session (`engagement/views.ts`), rail with + follow, like, comments, save, share, ⋯; white tabs over the video, light status bar, dark bottom bar. Ocean cached posts follow likes, saves, deletes and blocks (`patchPost`, `forgetPost`). Comments open the comments screen (sheet → K2.3b). Tests: mobile 311 (new `ocean.test.tsx`, 11), lint, types. No native change: EAS Update is enough |
| K2.3b Comments as a sheet over the video | K2 | S | mobile | Review | K2.3 | this commit | App Flow 1.11 §16.4 "as built". The comments screen is now a header over `CommentsPanel`; the Ocean opens the same panel in `CommentsSheet`, an overlay in the root layout under the one bottom sheet, so a comment's menu, Report and Delete open over it and Cancel keeps the draft (no modal on a modal). The video plays on; Back, backdrop, ✕ and any screen opened from it close the sheet; sign-out closes it. Tests: mobile 312 (new sheet test in `ocean.test.tsx`; the comments-screen tests in `engagement.test.tsx` and `r1-scope.test.tsx` unchanged and green), lint, types. JavaScript only: EAS Update, after K1 is Done |
| K2.4 View counts (S), product tag (S, after K6b) | K2 | S | all | To do | K6b | — | View counts are on the Ocean rail since K2.3 (BR-OC-04) and on the portal since K2.5, so only the product tag is left; it lands with K6b |
| K2.5 Portal views; UAT deploy; device checks K2 | K2 | M | admin · deploy | In progress | K2.3 | `45c0618`, this commit | ✅ **UAT deployed 2026-11-03** (delta image, `k_ocean` + `k_admin_post_views`, drift check 107, portal; [runbook](../../deploy/uat/README.md)) and ✅ **EAS Update [df7674b4](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/df7674b4-df66-41b4-993a-66b2b99e276f)** on `preview` (runtime 1.0.1, the K1.7 APK). Left: device checks K2.a–c. **Portal views: Review.** Migration `k_admin_post_views` (Schema 1.10 §23): `fn_admin_get_post` returns `view_count`; `viewCount` on `GET /admin/posts/:id` (TRD 1.15); the post page shows *n views* beside likes and comments for a video, nothing for a photo. The portal's copy of the spec was behind since K2.2 and now has the Ocean routes too. Tests: db 173 (1 new), e2e 98, unit 75, admin 106 (`Post.test.tsx` 2 tightened; `Dashboard.test.tsx` KPI tiles still times out in the full local run and passes alone, as at K1.6), drift check 107 functions. The hold until K1 Done (decision of 2026-11-01) was lifted by the owner on 2026-11-03 |
| K2.6 Fixes from the first Ocean run on UAT | K2 | M | mobile | Review | K2.5 | this commit | Found by the owner 2026-11-03. (1) Tapping **Home** while in the Ocean did nothing — it only scrolled the Ocean — so Posts could not be reached that way: Home on Home now returns to Posts (`TabBar`), and Android Back from the Ocean, Stories or Shops goes to Posts instead of leaving the app. (2) Reopening the app landed in the Ocean again: the section was never saved, but on Android the JavaScript outlives the screen, so a relaunch from the launcher was the same process; leaving the app now resets Home to Posts (`_layout.tsx`, `stores/home.ts`). (3) **Ocean video** in the Create menu was still "Coming soon": it now opens New post for a video only (`/create?kind=video`, App Flow 1.12 §16.5). Tests: mobile 314 (2 new: Home → Posts, Ocean video; the menu test now expects 3 "Coming soon"), lint, types. Not covered by a test: Android Back and the reset on leaving the app (no BackHandler / AppState driver in jest) — device checks K2.d–e. Ships as an EAS Update. **Also:** the share icon on posts and the Ocean is the system share mark, not a paper plane (owner, same day) |
| K2.7 Ocean comment input hidden while typing | K2 | M | mobile | Review | K2.3b | `2241746` | Found by the owner 2026-11-03: in the Ocean's comments sheet the text box went under the keyboard, so what was typed could not be seen. The sheet dropped the bottom safe-area inset while the keyboard was up, but the height Android reports leaves out the navigation bar, so the input sat behind the keyboard by the bar's height. It now keeps the inset, as the comments screen and the action sheet do (`CommentsSheet.tsx`). Tests: new `CommentsSheet.test.tsx` (fails on the old sheet: 8 px instead of 56), mobile 350. Device check K2.f. Ships as an EAS Update |
| B Baraza redesign | B | M | mobile | Review | owner's approval (2026-11-03) | this commit | [Canvas](https://claude.ai/artifact/XA7mCCDjN12vwXoLVfcHut) approved 2026-11-03; Design Brief 3.0 §16. Tokens (`heading`, `chip`, Nunito everywhere it speaks, `squircle`, `bubble`, `likeSoft`, `accentSoft`, glass, `avatarTones`; Nunito 700 bundled), squircle avatars with name tones, floating dock, section pills, greeting header, post card (caption first, inset media, like/comment/share/save chips), comments as bubbles with a thread line and a Send bubble, profile cover with the kanga band, stat cards and the mosaic grid (also Saved and hashtags), Create tiles, Ocean glass rail and author pill, squircle Back. Tests: mobile 336 (contrast pairs for every new token and tone; feed, engagement, navigation and accessibility tests follow the chips and the dock), lint, types. Not built: the comment preview on the card (needs the API). JavaScript and bundled fonts only: EAS Update |
| I.1 Enlarge a photo on the post | — | S | mobile | Review | — | `8dbdc74` | Owner's list of improvements, 2026-11-04. App Flow 1.13 §16.2. On Post detail a tap on a photo (after the double-tap window, so double-tap still likes) opens `PhotoViewer`: full screen on black, pinch up to 4×, double-tap to zoom on a spot and back, drag to pan, carousels swipe between photos while not zoomed, ✕ / Back / swipe up or down closes. Built on React Native's PanResponder and Animated (the zoom arithmetic in `media/zoom.ts`): gesture-handler and reanimated are not in the native build, so no new APK. Tests: mobile 352 (new `zoom.test.ts`, 8; 4 in `engagement.test.tsx`), lint, types. Gestures themselves are not driven in jest — device check I.a. Ships as an EAS Update |
| K3.1 Draw story camera and text tool | K3 | M | design | **Skipped** | — | — | The owner asked on 2026-11-03 to build Stories and Chat straight away. The canvas already has the Stories tab and the viewer; the create screen follows New post and the viewer follows the Ocean, in Baraza (Design Brief §16). To be drawn afterwards if the owner wants changes |
| K3.2 Story tables, procedures, expiry job, tests | K3 | M | db | Review | — | `6667aea` | Schema 1.11 §24. Migrations `k_stories_enums`, `k_stories`: `stories`, `story_views`, `reports.target_story_id`; 10 new procedures (create, tray, a person's stories, view, like, viewers, delete, expiry, admin remove, the visibility helper) and 6 changed (media complete / fail, report, the admin queue and report page, account purge). A story lives 24 h from when its media is ready; an open report keeps an ended story's media for the moderator. Tests: db 189 (new `stories.db-spec.ts`, 16), drift check 117 functions |
| K3.3 `/stories` endpoints, `kind: STORY`, media deletion | K3 | M | api | Review | K3.2 | `80d4564` | TRD 1.16 §5.1. `POST /stories`, `GET /stories` (tray), `GET /users/:id/stories`, `POST /stories/:id/view`, `PUT`/`DELETE /stories/:id/like`, `GET /stories/:id/viewers`, `DELETE /stories/:id`; upload purpose `STORY` (a video may be a story, never an avatar); the worker renders a story photo up to 9:16 (`storySize`); maintenance task `expire-stories` every 15 min (media deletion goes through the existing `delete-objects`); reports take `STORY`; `POST /admin/stories/:id/remove` and story previews in the admin queue and report page (the API half of K3.5). Tests: e2e 105 (new `stories.e2e-spec.ts`, 7; conformance rows), unit 76, db 189. Mobile `api:sync` (types only) |
| K3.4 Stories tab, viewer, create, rings, viewers list (S) | K3 | M | mobile | Review | K3.3 | `5693b05`; reply in K5.4 | App Flow 1.14 §16.3 "as built". Home · Stories (`StoriesTab`): your story card with + and the story being shared (progress, Retry, Discard), then people you follow as squircle tiles, purple ring unseen, grey seen. New story (`/story/new`, also Story in the Create menu): photo or video (library or camera), a line of text, *Share to story* in the background (`stories/post.ts`, Idempotency-Key). Viewer (`/story/[userId]`): progress bars, photo 5 s / video its length, tap right/left, hold to pause, swipe down to close, left/right to the next person in the tray; seen once; heart; ⋯ Report, or on yours *Seen by N* (`/story/viewers/[id]`) and Delete. Rings on post-card avatars and profile photos open the stories. Tests: mobile 358 (new `stories.test.tsx`, 9; the Create menu and Home tab tests now expect Story live), lint, types. Reply to a story arrives with K5 (BR-ST-07). JavaScript only (expo-video and the picker are in the APK): EAS Update |
| K3.5 Reported stories in the portal; UAT; device checks K3 | K3 | M | admin · deploy | In progress | K3.4 | `0d57bcb` | ✅ **UAT deployed 2026-11-04** with K5 (delta image, migrations `k_stories_enums` + `k_stories`, drift check 129, portal; [runbook](../../deploy/uat/README.md)) and ✅ **EAS Update [fcad203f](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/fcad203f-0947-404d-9f69-09766950affe)**. Left: device checks K3.a–e. **Portal: Review.** The queue filters and labels *Story*; the report page shows the story's photo behind the blur (a video only when played) with its text, status and when it ends, and **Remove story** (with a reason; closes the report; no restore — it would have ended within a day). App Flow §15.4. Spec synced (`api:sync`). Tests: admin 107 (1 new in `Reports.test.tsx`; `Dashboard.test.tsx` KPI tiles still times out in the full local run and passes alone, as at K1.6). **Left: UAT deploy** (migrations `k_stories_enums`, `k_stories`; the worker's new `expire-stories` schedule; portal) **and an EAS Update**, then device checks K3.a–e |
| K4.1 Draw host composer, poll, room settings | K4 | M | design | **Skipped** | — | — | The owner asked on 2026-11-04 to start Udaku rooms and Shops. As K3.1: the canvas has the Udaku tab, the room and Start a room; the composer, poll and room settings follow App Flow §16.6 in Baraza (Design Brief §16). To be drawn afterwards if the owner wants changes |
| K4.2 Room tables and procedures, tests | K4 | M | db | Review | — | this commit | Schema 1.13 §26. Migrations `k_rooms_enums`, `k_rooms`: `rooms`, `room_members`, `room_posts`, `room_post_media`, `room_reactions`, `room_poll_options`, `room_poll_votes`, `users.is_verified`, room targets on reports and moderation actions; 28 new procedures (9 helpers) and 6 admin ones; 7 changed (media complete / fail, report, admin queue and report page, profile and admin user for the verified mark, purge). Host-only posting (text, 1–10 photos, one video, a poll of 2–4 options), join / leave / rejoin with the read mark kept, ban and unban, six reactions one each, a final vote with results after voting, unread up to 100 and views counted once as the read mark passes, push claims coalesced to one per room per 10 minutes, admin hide / close / verify. Tests: db 217 (new `rooms.db-spec.ts`, 16; `posts.db-spec.ts` follows the media procedure's two new columns), drift check 163 functions. The media worker takes the new purpose (photos sized as posts); its push after a room post publishes comes with K4.3 |
| K4.3 `/rooms` endpoints, push fan-out with coalescing | K4 | M | api | Review | K4.2 | this commit | TRD 1.18 §5.1 / §5.2. `RoomsModule`: `POST /rooms`, `GET /rooms/mine` · `/discover` (its own members-first cursor) · `/counts`, `GET` · `PATCH` · `DELETE /rooms/:id`, join, mute, read, posts (list; create with Idempotency-Key, uploads with the new purpose `ROOM_POST`), members with remove / ban / unban; `/room-posts/:id` delete, reaction, vote. Push: `NotificationJobs.pushRoomPost` after a text or poll post, and from the media worker when a photo or video post publishes; `PushProcessor.pushRoomPost` sends the room as the title in the device's language, in batches of 100. `/r/:id` share link and landing page (App Links path `/r/*`). Reports take `ROOM`, `ROOM_POST`; admin `GET /admin/rooms` · `/rooms/:id`, close / reopen, verify / unverify a room or an account, hide / unhide a room post (the API half of K4.5). `isVerified` on profiles and the admin user page. 17 error codes. Tests: e2e 117 (new `rooms.e2e-spec.ts`, 5; a room push in `notifications.e2e-spec.ts`; conformance rows for every new shape; the authz sweep covers the new routes from the spec), unit 77, db 217; OpenAPI 111 paths |
| K4.4 Udaku tab, room, join / react / vote / mute, Start a room, host composer | K4 | M | mobile | Review | K4.3 | this commit | App Flow 1.17 §16.6 "as built", Design Brief 3.2 §16.13. Udaku tab (Rooms to join with topic pills, Your rooms with unread, Host, muted; teal dot on the tab), the room `/r/[id]` (header with mute and ⋯, post cards with media, reactions and the six-reaction picker, views, polls with results after voting, Join / Joined, a closed room's notice and the host's reason, hidden posts for the host), the host's composer (photos, a video, text; `src/rooms/post.ts` uploads with purpose `ROOM_POST` and an Idempotency-Key), New poll, Start / Edit room, Members with Remove, Ban and Lift ban, and *Post to a room* behind the Create menu's Udaku update (now live). Pushes for a room post open the room; `/r/:id` links open it too. Reports take ROOM and ROOM_POST; the verified mark on profiles. Strings in English and Swahili, 17 error codes. Tests: mobile 376 (new `rooms.test.tsx`, 10; the navigation tests follow the live Udaku tab and Create item; a room link case), lint, types. JavaScript only (no new native module): EAS Update |
| K4.5 Portal Udaku rooms; UAT; device checks K4 | K4 | M | admin · deploy | To do | K4.4 | — | |
| K5.1 Real-time gateway (Socket.IO + Redis adapter), nginx upgrade on UAT | K5 | M | api · deploy | Review | — | `d4fec90` | ADR-014 accepted, TRD 1.17 §19.2 "as built". `ChatGateway` at `/api/v1/socket` (WebSocket only), token in `auth.token`, room `user:<id>`, `RedisIoAdapter`; `typing` (2 s per chat) and `delivered` in; six events out. Packages: `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io` 4.8.3, `@socket.io/redis-adapter` (dev: `socket.io-client`) — open source, no cost. **No nginx change on UAT**: the app reaches the API directly on :4011. Not built: presence (online / last seen) |
| K5.2 Conversation and message tables and procedures, tests | K5 | M | db | Review | — | `55016bd` | Schema 1.12 §25. Migrations `k_chat_enums`, `k_chat`: `conversations`, `conversation_members`, `messages`; 12 new procedures (send, list, head, messages, read, delivered, accept/decline, delete, mute/clear, counts, push payload, admin remove) and 4 changed (report, admin queue and report page, purge). Requests with one message (Q-K8), client-id resends, forward-only read/delivered marks, delete for everyone, mute and clear for yourself, blocks, reports with 10 messages of context. Tests: db 201 (new `chat.db-spec.ts`, 12), unit 76, drift check 129 functions. Built before K4 at the owner's request |
| K5.3 Chat REST + events, pushes, story replies | K5 | M | api | Review | K5.2 | `d4fec90` | TRD 1.17 §5.1: `POST /chats/messages`, `GET /chats` (ALL · UNREAD · REQUESTS), `/chats/counts`, `/chats/with/:userId`, `/chats/:id`, `/chats/:id/messages`, read, accept, decline, mute, clear, `DELETE /messages/:id`; reports take `MESSAGE`; `POST /admin/messages/:id/remove` and the report page's message with its 10 previous ones (the API half of K5.5). Chat pushes delayed 4 s and skipped once read; a request's push does not show its text. Chat photos private (variants without extension, presigned 15 min). Tests: e2e 111 (new `chat.e2e-spec.ts`, 6, with real sockets; conformance rows), unit 77 (push text), db 201. Mobile and portal `api:sync` |
| K5.4 Chats list, conversation, attachments, sending queue, Requests | K5 | M | mobile | Review | K5.3 | `92680e4` | App Flow 1.15 §16.7 "as built". Chat tab (All · Unread · Requests, dot on the tab), New chat, conversation (`components/chat/Conversation.tsx`: bubbles, day chips, ticks, typing, photo, shared post and story previews, long-press Copy / Delete for everyone / Report, ⋯ Mute / Block / Report / Delete chat), request banner and the sender's waiting notice, sending queue with client ids and automatic retry on reconnect (`chat/outbox.ts`), the live connection (`chat/socket.ts`, `socket.io-client` 4.8.3, pure JS), chat pushes open the chat, **Message** on profiles, **reply to a story** (BR-ST-07). Tests: mobile 366 (new `chat.test.tsx`, 8, with a fake socket), lint, types. Not built: presence (online / last seen), the camera and post/product attachments in the composer, the Orders filter (K6c). JavaScript only: EAS Update |
| K5.5 Reported messages in the portal; UAT; device checks K5 | K5 | M | admin · deploy | In progress | K5.4 | `40eac3c` | ✅ **UAT deployed 2026-11-04** (delta image with the Socket.IO packages, migrations `k_chat_enums` + `k_chat`, the gateway checked from outside, portal) and ✅ **EAS Update [fcad203f](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/fcad203f-0947-404d-9f69-09766950affe)**. Left: device checks K5.a–f (two phones). **Portal: Review.** The queue filters and labels *Message*; the report page says it is a private chat, lists only the ten messages before the reported one, shows it (a photo behind the blur, by a presigned link) and **Remove message** (deleted for both, with a reason; closes the report). App Flow §15.4 step 3a″. Tests: admin 108 (1 new; the `Dashboard.test.tsx` timing flake as at K1.6 — this run a different test in it timed out once, then passed alone). **Left: UAT deploy** (migrations `k_chat_enums`, `k_chat`, the new image with the gateway; no proxy change, the app reaches :4011 directly) **and an EAS Update**, then device checks K5.a–f |
| K6a Sellers: applications, approval, private ID storage, Apply to sell, portal page | K6 | M | all | To do | K5 Done | — | Canvas has both screens |
| K6b Catalogue: draw New product + My shop; products, options, stock, tags, Shops tab, product page, portal Products | K6 | M | all | To do | K6a | — | |
| K6c Cart and orders to "awaiting payment", My orders, seller order handling | K6 | M | all | To do | K6b | — | Checkout ends at "Payments are coming soon" |
| K6d Payments and payouts (fake provider, then the real one), ledger, payout job | K6 | M | db · api · mobile | **Blocked** | **D-21**, K6c | — | Built against a fake provider first; the real adapter needs the provider and a registered business |
| K6e Portal Orders & payouts; UAT; device checks K6 | K6 | M | admin · deploy | To do | K6c (K6d for payouts) | — | |

## Open questions for the owner (K.0.b)

**All answered by the owner on 2026-11-01.** Written into the requirements shown.

| # | Question | Answer | Written into |
|---|---|---|---|
| Q-K1 | Which videos are in The Ocean: everyone's public videos plus people you follow, or only people you follow? | ✅ Everyone's public videos plus people you follow, newest first | BR-OC-01, K2 |
| Q-K2 | How long can a story video be? | ✅ 60 s, the same as posts | BR-ST-01, K3 |
| Q-K3 | If the buyer never taps *I received it*, how long after *Mark as sent* is the seller paid? | ✅ 3 days with no problem raised (a setting) | BR-SH-12, App Flow §16.9, TRD §19.4, K6d |
| Q-K4 | Does Kidili take a commission on each sale? | ✅ **No commission for now; to be decided later** (D-22). The seller gets the full price plus delivery | BRS D-22, BR-SH-12, TRD §19.4, Schema §20 ledger, [08](../08-release-readiness-tracker.md) C7 |
| Q-K5 | Is the delivery fee set per product or once per shop order? | ✅ Once per shop order, set by the seller | BR-SH-04, App Flow §16.9, Schema §20 `sellers`, K6b |
| Q-K6 | Who gets the verified mark on rooms and accounts? | ✅ Only when an admin sets it in the portal | BR-UD-11 (new), App Flow §16.6 / §16.11, Schema §20, K4 |
| Q-K7 | Which reactions do Udaku rooms offer? | ✅ Love, fire, laugh, wow, sad, clap | BR-UD-04, App Flow §16.6, Schema §20, K4 |
| Q-K8 | Can someone send more than one message before a request is accepted? | ✅ No, only one | BR-CH-04, App Flow §16.7, K5 |

## Open questions raised while building

| # | Question | Proposed answer | Blocks |
|---|---|---|---|
| Q-K9 | The canvas's New post has a **Location** row, but no requirement covers a place on a post, and BR-CT-06 strips photo locations. Add one? | Leave it out for now. If wanted later: a typed place name (no GPS), shown under the username, as a new BR in §6.3 | Nothing: New post works without it |

## Pending (no work until decided)

| Item | Why it is pending | Blocks | Where tracked |
|---|---|---|---|
| **Payment provider** (D-21) | Has a cost: a fee per payment and per payout, plus a registered business. The owner put it on hold on 2026-10-31 | K6d (real money); everything before it can be built | [08](../08-release-readiness-tracker.md) C5, D6 |
| Legal advice on holding buyers' money until delivery | Payment and e-money rules | Shops going live with real money | BRS §13 |
| **Commission on sales** (D-22) | None for now; the owner decides later | Nothing now: the ledger can take a commission account later | [08](../08-release-readiness-tracker.md) C7 |

## Device checks

To be ticked on the reference Android against UAT, stage by stage.

**K1 — brand & navigation**
- [ ] K1.a The phone shows **Kidili** and the new icon; the splash and wordmark are new; the old app updates in place (same app ID)
- [ ] K1.b Bottom bar Home · Udaku · + · Chat · Profile; the + menu opens; Home's top tabs switch
- [ ] K1.c Search and the bell work from Home's header; the bell's dot clears after Activity
- [ ] K1.d Feed, post, comments, New post and profile work as before in the new look, in light and dark, at the largest font
- [ ] K1.e A push says Kidili; a shared link's page says Kidili
- [ ] K1.f Swahili: every new string reads correctly
- [ ] K1.g Save a post from the feed; it is in Saved (☰ on My profile); unsave it there from the post; another account cannot see it

**K2 — The Ocean**
- [ ] K2.a Videos play one at a time, loop, pause when swiped away and in the background
- [ ] K2.b Like, comment, follow, share, report from the Ocean; a blocked or private author's video is not there
- [ ] K2.c Views go up once per person; on mobile data only the next video loads
- [ ] K2.d From the Ocean, Home and Android Back both return to Posts; leave the app and reopen it: it opens on Posts
- [ ] K2.e + → Ocean video opens a video-only New post; the shared video shows in the Ocean
- [ ] K2.f In the Ocean, open comments and type a long comment: the input and every line typed stay above the keyboard (3-button and gesture navigation)

**B — Baraza**
- [ ] B.a Home: greeting with your name, pills, cards with chips; like and save from the chips
- [ ] B.b The dock: the open tab shows its name; + opens the tiles; dark on the Ocean
- [ ] B.c Comments: yours on the right in purple, others on the left, replies along a line; Send bubble
- [ ] B.d Profile: cover with the kanga band, cards, mosaic; Saved and a hashtag use the mosaic too
- [ ] B.e Light, dark, Swahili and the largest font: nothing clipped or unreadable

**I — Improvements**
- [ ] I.a On a post, tap a photo: it opens full screen. Pinch and double-tap zoom, a drag pans the zoomed photo, a carousel swipes only when not zoomed; ✕, Back and a swipe down close it; double-tap on the post still likes

**K3 — Stories**
- [ ] K3.e Create menu → Story: pick a photo, add text, share; the dashed ring turns into your story within seconds; a video story plays to its end
- [ ] K3.a Post a photo and a video story; followers see it in Stories with a ring
- [ ] K3.b The viewer moves, pauses, closes; seen stories go grey
- [ ] K3.c After 24 h it is gone for everyone; a private account's story is hidden from non-followers
- [ ] K3.d The author sees who viewed; a report reaches the portal and Remove works

**K4 — Udaku rooms**
- [ ] K4.a Start a room; it shows in Rooms to join (or not, when unlisted)
- [ ] K4.b A second account joins, reacts, votes in a poll, mutes; only the host can post
- [ ] K4.c Members get a push for a new post, at most one per room per 10 minutes; a muted member gets none
- [ ] K4.d A report reaches the portal; Close room shows the closed notice

**K5 — Chat**
- [ ] K5.a Two phones: a message arrives at once with the app open, by push with it closed
- [ ] K5.b Ticks go delivered → read; typing shows
- [ ] K5.c A first message from a non-follower lands in Requests; accept, delete and block work
- [ ] K5.d Airplane mode: the message waits, then sends once; a photo sends
- [ ] K5.e Replying to a story arrives in Chat with the story; Message seller attaches the product
- [ ] K5.f A reported message shows in the portal with only its 10 previous messages

**K6 — Shops**
- [ ] K6.a Apply to sell; the admin approves in the portal; the applicant is told; a rejection carries the reason
- [ ] K6.b An approved seller lists a product; it shows in Shops; a non-seller cannot list
- [ ] K6.c Cart across two shops; checkout makes two orders
- [ ] K6.d (after D-21) Pay with mobile money on a real phone: success, failure, timeout; no double charge on retry
- [ ] K6.e Seller marks sent; buyer confirms; the payout reaches the seller's number; the ledger balances
- [ ] K6.f A problem raised: the admin refunds or releases; both are audit-logged

## Decisions

| # | Decision | Date | By |
|---|---|---|---|
| D-14 | App renamed **Kidili**; app ID `tz.jamiiair.app`, `jamiiair://` scheme, repo and code names unchanged | 2026-10-31 | Owner |
| D-15 | Bottom bar Home · Udaku · + · Chat · Profile; Home top tabs Posts · Stories · The Ocean · Shops; Search and Activity in Home's header | 2026-10-31 | Owner |
| D-16 | Shops: **mobile money only** (M-Pesa, Mixx by Yas, Airtel Money); no cash on delivery | 2026-10-31 | Owner |
| D-17 | Only **admin-approved** sellers list products; approval in the admin portal | 2026-10-31 | Owner |
| D-18 | **Anyone** can start an Udaku room; host posts, members react | 2026-10-31 | Owner |
| D-19 | Chat is **one-to-one**; first messages from non-followed people are requests | 2026-10-31 | Owner |
| D-20 | The seller is **paid after delivery** | 2026-10-31 | Owner |
| D-21 | Payment provider choice **pending** (cost) | 2026-10-31 | Owner |
| — | Design canvas **approved** | 2026-10-31 | Owner |
| D-22 | **No commission** on sales for now; decided later | 2026-11-01 | Owner |
| — | Q-K1…Q-K3, Q-K5…Q-K8: the proposed answers accepted (table above) | 2026-11-01 | Owner |
| — | Design first: every stage starts by drawing any screen not yet on the canvas | 2026-10-31 | Owner |
| — | Stage order P1–P6 as above: cheapest and most reusable first; payments last because they wait on D-21. The owner can reorder (for example Shops K6a–K6c before Chat) | 2026-10-31 | Engineer, proposed |
| — | Terracotta darkened from the user design's `#C0603A` to `#B4502A` for AA contrast | 2026-10-31 | Engineer |
| — | `like` darkened from `#E11D48` to `#D91C47`: the old red is 4.4 : 1 on the cream background | 2026-11-01 | Engineer |
| — | K2.1 built while K1's device checks wait for the phone: database only, Review until K1 is Done, and no K2 deploy before then | 2026-11-01 | Engineer, after the owner's "proceed" |
| — | K2 deployed to UAT and the phone before K1 is Done: the owner asked to start the Ocean (lifts the 2026-11-01 hold) | 2026-11-03 | Owner |
| — | A view (BR-OC-04) is not counted for the author's own video, nor for a photo post (a no-op, not an error) | 2026-11-01 | Engineer |
| — | Build Stories and then one-to-one Chat now: K3 and K5 go ahead of K2's device checks and before K4 Udaku; K3.1 (drawing the story camera) is skipped and the screens follow the canvas and Baraza | 2026-11-03 | Owner ("implement stories and then one to one chatting") |
| — | Build K4 Udaku rooms and then K6 Shops now; K4.1 (drawing the host's composer, poll and room settings) is skipped and the screens follow App Flow §16.6 and Baraza | 2026-11-04 | Owner ("start udaku rooms and shops") |
| — | Rooms are public broadcasts: anyone who may open the room (no block with the host, not banned) sees its posts, whatever the host's private-account setting; unlisted rooms only by link | 2026-11-04 | Engineer |
| — | A banned member loses the room entirely (as a block would), not only the right to join; a removed member may rejoin | 2026-11-04 | Engineer |
| — | A new room post is a push only, no Activity row: the Udaku tab and its unread counts are the rooms' own list, as Chat's is. The host is told why an admin hid a post or closed the room in the room itself (the reason is shown to them) | 2026-11-04 | Engineer |
| — | Room topics: News, Entertainment, Music, Sports, Business, Fashion, Food, Tech, Faith, Education, Community, Other (the canvas's chips could not be read back; easy to change before K4.4) | 2026-11-04 | Engineer |
| — | A post's views (BR-UD-08) are the members whose read mark has passed it, each once; non-members reading a listed room are not counted | 2026-11-04 | Engineer |
| — | Chat sending is REST, not a socket event: one retry-safe path (client id), the normal validation and rate limit; the socket carries events only | 2026-11-04 | Engineer |
| — | Chat photos are private by storing their variants without a file extension (outside the bucket's public `*.webp` read) and signing 15-minute GETs; no new bucket or proxy | 2026-11-04 | Engineer |
| — | A story with an open report keeps its media after it ends, so the moderator can still see it; nobody else can | 2026-11-03 | Engineer |
