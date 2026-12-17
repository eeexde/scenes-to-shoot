# Scenes to Shoot: Design

Date: 2026-12-17
Status: approved 2026-12-17

## Intent and why

People scroll travel and nature reels at night and want to make the same kind of video when they go somewhere similar. On location they freeze: they don't know what to shoot or how. They come home with random clips and never post anything.

Scenes to Shoot turns reels you save at night into a shot-by-shot plan you can follow offline on the trip, then cuts the clips into a finished video on the phone.

**Success:** after a trip day, the user has a complete, postable video.

**User:** a casual traveler shooting on a phone, not a filmmaker. Solo use.

**v1 audience (user's decision):** personal build for the author only, installed straight to their own phone. No store release, store review, privacy policy, or public rate limits in v1. Build for one platform: **Android, Samsung Galaxy S26 Ultra**, built from Windows and installed as an APK. Public release gets decided after real trip use.

## Goals

1. Saving inspiration takes about 10 seconds: share a screenshot (plus optional reel link and caption) into the app, and AI drafts the card.
2. Every saved shot becomes a **Shot Card** with a description, numbered steps, and settings.
3. Shot Cards are arranged into **Video Recipes**: ordered shots with lengths that add up to one reel.
4. On the trip, everything works with no internet.
5. The in-app camera records each shot against its card, so the app knows when a recipe is complete.
6. One tap makes a **rough cut**: clips trimmed to their slot lengths, joined in order, with optional music from the user's own files, exported to the camera roll.
7. One tap exports numbered clips to a camera-roll album for finishing in CapCut or any editor.

## Non-goals (v1)

- Sharing, public packs, social feed, following, or any multi-user feature.
- Ghost-overlay camera (reference frame on top of the live view): v2.
- Fancy editing: transitions, text, effects, color grading. CapCut does that.
- Bundled or licensed music.
- Automatic import of CapCut template slot lists (no API exists).
- Location- or GPS-based suggestions.
- Pro camera controls (manual ISO, shutter speed).

## Anti-goals (failure even if it works)

- Saving a reel takes more than a few taps. The target user is lazy; heavy curation kills the app.
- The app downloads or stores other creators' videos. Only the user's own screenshots and links are kept.
- Any trip-time feature needs signal.
- Users finish a trip with clips but no video, for example because the rough cut depends on CapCut being available.

## Constraints

- Offline on the trip: recipes, cards, screenshots, recording, rough cut, and export all work with no network.
- Saving and AI drafting happen online (at home). AI needs a server-side proxy; no API key ships in the app.
- Platforms: Instagram, TikTok, YouTube Shorts, Facebook reels. Links are unreliable (deleted, private, login walls, Facebook and Instagram block scraping), so **the screenshot is the main input** and the link is a bonus.
- AI cannot see motion from still screenshots; the user reviews the steps once at save time.
- Solo: no accounts visible to the user. The AI proxy uses anonymous device auth to prevent abuse.

## Approaches considered

**Where the catalog comes from**
- Curated database of places: can't scale to every destination. Rejected.
- AI-generated plans per destination: generic, hallucinates. Rejected as the main source.
- **User's own saved reels, drafted into cards by AI: chosen.** Matches the nightly scrolling habit, and curation costs almost nothing.

**What is kept offline**
- **A. Screenshot plus written recipe: chosen.** Light, legal, works offline.
- B. Screen recording of the reel: heavy and a legal gray area. Rejected.
- C. Generic built-in shot library only: not the user's taste. Kept only as starter recipes.

**Getting from clips to a finished video**
- A. Hand off to CapCut only: cheap, but success depends on another app.
- B. In-app rough cut only: guarantees success, bigger build.
- **C. Both: chosen by user.** Rough cut guarantees a postable video; CapCut export for people who want polish.

**Solo vs sharing:** user chose **solo**.

## Decided design

### Data (all on device)
- **Shot Card:** screenshots (1-3), optional reel link and platform, creator handle, title, description (1-2 sentences), steps (numbered, one action each), lens stored as a type (ultra-wide / main / tele), shown as the device's own zoom label (on the S26 Ultra: 0.6x / 1x / 3x+), since reels from iPhones say "0.5x", angle, camera move, light (golden hour, midday, blue hour, night, any), target length in seconds, scene tags (waterfall, beach, mountain, city, food, ...).
- **Video Recipe:** title, ordered slots. Each slot points to a Shot Card and has a length. Optional CapCut template link. Total length shown.
- **Trip:** name, dates, list of recipes. Shows progress per recipe.
- **Clip:** recording file linked to a trip, recipe, and slot. Multiple takes per slot; one marked as chosen.

### Flows
1. **Save (online).** Share a screenshot or link into the app from the share sheet, or add from the app. Optionally paste the caption. AI drafts the card fields; the user fixes them and saves. If the AI fails or there's no signal, the card is saved as a draft with the screenshot and filled in later.
2. **Build recipe.** Pick cards, order them, set lengths. Or start from a CapCut template: paste the link, enter slot count and lengths, and assign or create a card per slot. Or start from a starter recipe.
3. **Plan trip.** Create a trip and add recipes. Everything needed is already on the device.
4. **Shoot (offline).** Open a trip and a recipe, see the checklist, and open a slot's card: reference image (or embedded reel when online), description, steps, settings. Tap Record: the in-app camera records and auto-stops at slot length plus a buffer (about 1.5 s). Keep or retake. The slot ticks.
5. **Finish (offline).** When all slots have a clip (or the user chooses to go with what's there), tap **Make video**: trim each chosen clip to its slot length (from the start, or an in-point the user drags), join in order, add an optional music file, and export to the camera roll in vertical 9:16. Or tap **Export for CapCut**: clips named `01_...`, `02_...` go into a camera-roll album, and the template link opens.

### Card view when online
Embed the reel with the platform's official embed. If the embed fails or the device is offline, show the screenshot. Always show an "Open in app" link and the creator credit.

### Stack (Claude's call)
- Expo (React Native, TypeScript). v1 targets one platform (the author's phone); the second comes with a public release.
- Local storage: SQLite (expo-sqlite); screenshots and clips in the app's file storage.
- Camera: expo-camera, or react-native-vision-camera if timed auto-stop needs it.
- Rough cut: a small native Expo module using Android Media3 Transformer, with simple cuts only. An iOS version (AVFoundation) comes later with a public release.
- Builds: Expo development build, run locally from Windows with the Android SDK, or through EAS Build. Installed by USB or APK.
- AI proxy: one Supabase edge function, anonymous auth, calling a Claude vision model with screenshots and caption, returning card JSON.

### Starter content
About 10 starter recipes (waterfall, beach, mountain, city walk, food, road trip, ...) so a new user isn't facing an empty app. AI drafts them, and they're reviewed by hand before shipping.

### Calls made after builder review (Claude's calls, open to correction)
- **Clip audio in rough cut:** per video, either keep the clips' own sound (default, since nature sound matters) or replace it with one music track. No two-track mixing in v1.
- **Clips shot outside the app:** allowed. A slot can be filled from the gallery (phone camera, GoPro, drone). The rough cut center-crops to 9:16 and converts to 30 fps.
- **Backup:** every clip that's kept is also copied right away to a "Scenes to Shoot" camera-roll album, so footage survives losing or reinstalling the app. Recipes and cards can be exported and imported as one backup file.
- **Starter recipe images:** each starter card gets a generated illustration of the shot (made through the nano-banana image agent). Card layout must also work text-only, for drafts that have no image.

## Left to the builder
- Exact screen layout and visual style.
- Exact AI prompt and the card JSON schema.
- Retake and in-point trimming UX details.
- Whether to use expo-camera or vision-camera.
- Export resolution and bitrate (default 1080x1920, 30 fps).
- A basic AI spend cap on the proxy (single user, so no free tier).
