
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


## Task 9: rough cut (Make video)
- [ ] Dev client rebuild required (`npx expo run:android`): adds Media3 Transformer 1.9.1 to the rough-cut module, plus expo-video and expo-document-picker.
- [ ] Trip > recipe row: "Make video" is disabled for an empty recipe and when no slot has a chosen clip; enabled once one shot is kept.
- [ ] With 6 slots and some missing: screen shows "N of 6 shots missing, make anyway?" and the missing slots are listed as skipped.
- [ ] Render 6 clips including one 4K 60 fps landscape gallery clip: output is a 1080x1920 30 fps H.264/AAC MP4. Check with `ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,avg_frame_rate -of compact out.mp4`.
- [ ] Each slot's length in the output is within ±0.1 s (check cut points with `ffprobe -show_frames` or by scrubbing; total duration = sum of slot lengths, shorter clips contribute their full length).
- [ ] The landscape clip is center-cropped (not letterboxed or stretched).
- [ ] In-point stepper: moving a slot's start by +0.5 s visibly shifts that shot in the output.
- [ ] Audio Original: each clip keeps its own sound; a clip with no audio track renders as silence (no failure).
- [ ] Audio Music: pick an audio file; music replaces all clip audio, loops if shorter than the video, and is cut at the video's end. Make is disabled until a file is picked.
- [ ] Progress bar advances during the render; then a looping preview plays and "Saved to gallery" shows; the video is in the "Scenes to Shoot" album.
- [ ] Deny media-library permission: render still completes and the screen shows "Video made, but not saved to gallery: ...".
- [ ] A corrupt/missing clip file shows a readable "Render failed (ERROR_CODE_...)" message instead of crashing.
- [ ] HDR (10-bit) clips recorded on the S26 Ultra render with normal SDR colors (tone-mapped).
- [ ] Airplane mode: Make video works offline.
- [ ] A 24 fps gallery clip shows "Shot N is 24 fps; video may play slightly choppy." before making.
- [ ] Cache cleanup: after making twice and leaving the screen, no `rough-cut-*.mp4` or picked music copy remains in the app cache (`adb shell run-as com.edrian.scenestoshoot ls cache cache/DocumentPicker`); the album copy is still in Gallery.

## Task 10: export for CapCut
- [ ] Export a 6-slot recipe from the Make screen: album "Scenes to Shoot – <trip> – <recipe>" appears in the gallery with files named 01_..., 02_..., and CapCut's picker lists the clips in order.
- [ ] With one slot unshot, the message reads "5 of 6 shots exported" and remaining files keep their slot numbers.
- [ ] If the recipe has a template link, it opens after export; no temp copies remain in the app cache.
- [ ] Export works in airplane mode.

## Task 11: backup
- [ ] Trips tab header "Settings" opens Settings; Export backup opens the share sheet with scenes-backup-YYYYMMDD.zip (save to Drive/Files).
- [ ] After wiping app data (or on another phone), Import backup with that zip restores cards (with screenshots visible), recipes and trips; message shows the counts.
- [ ] Importing the same zip twice creates no duplicates.
- [ ] Importing a non-backup zip shows a readable "Not a valid backup" message and changes nothing.
- [ ] Export and import work in airplane mode.

## Task 12: Starter recipes
- [ ] Starter images (optional, not yet generated): generate with nano-banana from `assets/starter/prompts.json` into `assets/starter/img/<cardId>.jpg` (720x1280 JPEG), then run `npm run gen:starter-images`. Until then starter cards seed with no screenshot (text placeholder).
- [ ] Fresh install shows 10 starter recipes; opening a starter card shows its steps and "No screenshot saved" placeholder.

## Final fix wave
- [ ] Record a clip with gallery-album permission denied: a toast "Saved in app, but couldn't copy to gallery album" appears and the clip is still kept.
- [ ] Share a reel in airplane mode: a card titled "Untitled draft" appears in drafts with its screenshot; back out and confirm it persists.
