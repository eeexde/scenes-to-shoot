
## Task 4: AI draft
- [ ] After the user deploys draft-card and sets env vars: save a card with screenshots online and confirm fields are drafted (isDraft false).
- [ ] In airplane mode, save a card with screenshots and confirm an empty draft is created with screenshots kept.

## Task 4: deploy steps (user)
- [ ] Supabase dashboard: enable anonymous sign-ins (Auth > Providers).
- [ ] Enable captcha (Auth > Attack Protection) and/or lower the anonymous sign-in rate limit, since the cap is per anonymous identity plus a global cap.
- [ ] Apply migrations 0001_usage.sql and 0002_usage_atomic.sql.
- [ ] `supabase secrets set ANTHROPIC_API_KEY=...`, then `supabase functions deploy draft-card`.
- [ ] Optional: `supabase secrets set DAILY_GLOBAL_LIMIT=...` (default 100 drafts/day across all users).

## Task 5: save flow
- [ ] Build a dev client (`npx expo run:android`), then share a screenshot from Instagram to "Scenes to Shoot": confirm save screen opens, spinner shows, and a drafted card appears in under 15 s.
- [ ] Share a reel link/text from Instagram: confirm the link fills the link field and remaining text becomes the caption.
- [ ] Share 2-3 images at once (SEND_MULTIPLE) and confirm all are imported (max 3).
- [ ] In-app: open /save, add 1-3 screenshots from the gallery, tap Draft card, edit, Save.
- [ ] Open /card/<id>/edit for a saved card, change steps (add, reorder, remove), Save, and confirm the changes persist.
- [ ] Confirm imported screenshots land in documentDirectory/screens as JPEG with long edge <= 1440.

## Task 6: recipes, trips, tabs
- [ ] Launch app: lands on Trips tab; Trips/Recipes/Cards tabs switch; share-intent still opens /save from another app.
- [ ] Save a card: returns to tabs and card appears in Cards tab.
- [ ] Recipes > New recipe > From cards: add cards, reorder with arrows, set lengths, Save; recipe shows "Ns · N shots".
- [ ] Recipes > New recipe > From CapCut template: link, 3 slots (2,1,3), assign existing/blank cards, Save; blank cards appear as drafts in Cards.
- [ ] Trips > New trip: name + dates, Save; add/remove recipes; each recipe shows "done/total" badge; works in airplane mode.
- [ ] Tapping a slot in a trip opens /card/<id>?tripId&slotId (route lands in Task 7).

## Task 7: Card view
- [ ] Online: Instagram, TikTok, YouTube Shorts and Facebook reel cards render the embed in the WebView.
- [ ] Airplane mode: card shows the saved screenshot (or "No screenshot saved" for drafts) and no WebView.
- [ ] Embed that is slow or blocked swaps to the screenshot after about 8 s.
- [ ] "Open in app" opens the reel link in the platform app/browser.

## Task 8: recorder and gallery import
- [ ] Build a dev client (`npx expo run:android`); from a card opened via a trip slot, tap Record and grant camera + microphone permissions.
- [ ] Record a 4 s slot: confirm it auto-stops at about 5.5 s (timer-based stop) and the countdown ring fills.
- [ ] Tap Keep: the clip is stored, the slot becomes done, and the video appears in the "Scenes to Shoot" album in Gallery. Retake discards and records again.
- [ ] Record a second take for the same slot: the new take is chosen, the first stays stored but unchosen.
- [ ] Import from gallery (video only): clip is kept with source gallery and appears in the album.
- [ ] Deny media-library permission: Keep still saves the clip (album copy skipped, warning logged).
- [ ] Confirm probe returns portrait 1080x1920 (rotation-aware) and fps ~30 for a clip recorded on the S26 Ultra.
- [x] Lens: expo-camera cannot select ultra-wide/tele on Android; superseded by Task 8b (react-native-vision-camera).
- [ ] Airplane mode: record screen and Keep work offline.

## Task 8b: lens selection (vision-camera)
- [ ] Dev client rebuild required (`npx expo run:android`): vision-camera + nitro modules are native. Grant camera + microphone.
- [ ] Record screen preview works (not black), and opens on the lens matching the card (0.6x / 1x / 3x).
- [ ] Lens toggle shows 0.6x / 1x / 3x and each visibly changes the field of view on the S26 Ultra (real ultra-wide, main, tele); logged `zoom` values look sane (0.6 / 1 / 3).
- [ ] Record on each lens: audio present, clip plays, probe reports portrait 1080x1920 at ~30 fps.
- [ ] Auto-stop is ~5.5 s for a 4 s slot (timer-based; recorder maxDuration is only a backstop); manual stop works; tapping stop twice does nothing odd.
- [ ] Leaving the screen mid-recording discards the take without a crash.
- [ ] After Keep, a camera take's cache file is deleted; a gallery-imported source is NOT deleted from the gallery.

