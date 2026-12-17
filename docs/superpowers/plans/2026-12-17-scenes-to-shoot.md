# Scenes to Shoot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Android app that turns saved reel screenshots into offline shot cards and video recipes, records each shot in-app, and cuts the clips into a postable 9:16 video on the phone.

**Architecture:** Expo (React Native, TypeScript) app with expo-router screens over a local SQLite store. Pure domain logic (recipe progress, cut plans, export naming, embed URLs) lives in `src/domain` and is unit-tested in Jest. Video cutting is a local Expo native module (`modules/rough-cut`) in Kotlin on Media3 Transformer. AI card drafting is one Supabase edge function (Deno) behind anonymous auth.

**Tech Stack:** Expo SDK (latest stable at init), expo-router, expo-sqlite, expo-camera (or react-native-vision-camera, see Task 8), expo-media-library, expo-image-picker, expo-file-system, expo-share-intent, react-native-webview, Supabase (auth + edge function), Anthropic Messages API, Kotlin + androidx.media3 Transformer, Jest (jest-expo) + @testing-library/react-native + better-sqlite3 (tests only), JUnit.

**Spec:** `docs/superpowers/specs/2026-12-17-scenes-to-shoot-design.md`

## Global Constraints

- Target: Android only, Samsung Galaxy S26 Ultra. Built on Windows. Installed by USB/APK. No iOS code in v1.
- Offline: every trip-time screen (trip, recipe, card, record, make video, export) must work in airplane mode. Only save-time AI drafting and reel embeds need network.
- Never download or store other creators' videos. Store only user screenshots, links, caption text, user's own clips.
- No API key in the app bundle. AI goes only through the edge function.
- Output video: 1080x1920, 30 fps, H.264/AAC MP4.
- Record auto-stop = slot length + 1.5 s.
- Lens stored as `'ultrawide' | 'main' | 'tele'`; displayed on S26 Ultra as `0.6x` / `1x` / `3x`.
- Clip audio per video: `'original'` (default) or `'music'` (one user-picked file replaces clip audio). No mixing.
- Every kept clip is copied immediately to camera-roll album `Scenes to Shoot`.
- Dev server (Metro) must be reachable on LAN and Tailscale: run with `--host lan`, and Metro must not bind to localhost only.
- Starter images come from the `nano-banana` agent, not any other image tool.

## Review Focus

1. **No signal at save time.** Expected: card saved as draft with screenshot and empty fields, editable later; never lost. Test in Task 4.
2. **Clip shorter than its slot length** (user stopped early, imported short gallery clip). Expected: rough cut uses the whole clip, no crash, no black padding. Test in Task 9.
3. **Make video with empty slots.** Expected: empty slots are skipped, the user sees "2 of 6 shots missing" before confirming. Test in Task 9.
4. **Landscape or odd frame-rate gallery clip** (drone 4K 60 fps, GoPro). Expected: center-cropped to 9:16, output 30 fps. Test in Task 9 (cut plan) plus device check.
5. **Dead, private, or blocked reel link.** Expected: card shows screenshot; embed failure never blanks the card. Test in Task 7.

---

### Task 1: Scaffold, database, domain types

**Files:**
- Create: Expo project in repo root (`npx create-expo-app@latest . --template default`), `app.json` (android package `com.edrian.scenestoshoot`)
- Create: `src/domain/types.ts`, `src/db/db.ts`, `src/db/schema.ts`, `src/db/migrate.ts`
- Test: `src/db/__tests__/migrate.test.ts`, `src/test/sqliteAdapter.ts`

**Interfaces:**
- Produces (`src/domain/types.ts`):
  - `type Lens = 'ultrawide' | 'main' | 'tele'`
  - `type Light = 'golden' | 'midday' | 'blue' | 'night' | 'any'`
  - `type Platform = 'instagram' | 'tiktok' | 'youtube' | 'facebook' | 'other'`
  - `interface ShotCard { id: string; title: string; description: string; steps: string[]; lens: Lens; angle: string; move: string; light: Light; lengthSec: number; tags: string[]; screenshots: string[]; link?: string; platform?: Platform; creator?: string; isDraft: boolean; isStarter: boolean; createdAt: number }`
  - `interface Slot { id: string; recipeId: string; position: number; cardId: string; lengthSec: number }`
  - `interface VideoRecipe { id: string; title: string; templateLink?: string; slots: Slot[] }`
  - `interface Trip { id: string; name: string; startDate?: string; endDate?: string; recipeIds: string[] }`
  - `interface Clip { id: string; tripId: string; slotId: string; uri: string; durationSec: number; width: number; height: number; fps: number; source: 'camera' | 'gallery'; chosen: boolean; albumAssetId?: string; createdAt: number }`
- Produces (`src/db/db.ts`): `interface Db { run(sql: string, params?: unknown[]): Promise<void>; all<T>(sql: string, params?: unknown[]): Promise<T[]>; get<T>(sql: string, params?: unknown[]): Promise<T | undefined> }`, `openDb(): Promise<Db>` (expo-sqlite), `migrate(db: Db): Promise<void>`
- Test helper: `makeTestDb(): Db` backed by better-sqlite3 in memory.

- [ ] **Step 1:** `git init`, scaffold Expo, add `"start": "expo start --host lan"`, commit.
- [ ] **Step 2: Write failing test** `migrate creates tables`: after `migrate(db)`, `sqlite_master` contains `cards, recipes, slots, trips, trip_recipes, clips`; running `migrate` twice does not throw (idempotent via `user_version`).
- [ ] **Step 3:** Run `npx jest src/db` and confirm it FAILs.
- [ ] **Step 4:** Implement the schema. Arrays (`steps`, `tags`, `screenshots`) are JSON text columns. `slots.position` is unique per recipe. Delete cascades from recipe to slots and from slot to clips.
- [ ] **Step 5:** Run `npx jest src/db` and confirm it PASSes.
- [ ] **Step 6:** Commit `feat: scaffold app and local schema`.

### Task 2: Domain logic: recipe progress and lens labels

**Files:**
- Create: `src/domain/recipe.ts`, `src/domain/lens.ts`
- Test: `src/domain/__tests__/recipe.test.ts`, `lens.test.ts`

**Interfaces:**
- Produces: `totalLength(r: VideoRecipe): number`, `progress(r: VideoRecipe, clips: Clip[]): { done: number; total: number; missingSlotIds: string[] }` (a slot counts as done if it has a `chosen` clip), `isComplete(r, clips): boolean`, `lensLabel(l: Lens): string`, `RECORD_BUFFER_SEC = 1.5`, `recordLimitSec(slot: Slot): number`

- [ ] **Step 1: Write failing tests:** a recipe with slots of 2,1,1,2,3,3 has `totalLength` 12. With chosen clips on slots 1 and 2, `progress` is `{done:2,total:6}`. A non-chosen clip doesn't count. `lensLabel('ultrawide') === '0.6x'`, `'main' → '1x'`, `'tele' → '3x'`. `recordLimitSec({lengthSec:4})` is `5.5`.
- [ ] **Step 2:** Run `npx jest src/domain` and confirm it FAILs.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests and confirm they PASS. Commit `feat: recipe progress and lens labels`.

### Task 3: Repositories

**Files:**
- Create: `src/db/cards.ts`, `src/db/recipes.ts`, `src/db/trips.ts`, `src/db/clips.ts`
- Test: `src/db/__tests__/repos.test.ts`

**Interfaces:**
- Produces:
  - `saveCard(db, c: ShotCard)`, `getCard(db, id)`, `listCards(db, opts?: { tag?: string; drafts?: boolean })`, `deleteCard(db, id)`, which throws `CardInUseError` if any slot references it
  - `saveRecipe(db, r: VideoRecipe)` (replaces slots in one transaction), `getRecipe(db, id)`, `listRecipes(db)`
  - `saveTrip(db, t: Trip)`, `getTrip`, `listTrips`
  - `addClip(db, c: Clip)`, `chooseClip(db, clipId)` (unsets other clips' chosen flag for the same trip and slot), `clipsFor(db, tripId, recipeId): Clip[]`
- IDs: `newId(): string` in `src/domain/id.ts` (expo-crypto `randomUUID`).

- [ ] **Step 1: Write failing tests:** card round-trip keeps `steps` order and `tags`. `listCards({tag:'waterfall'})` filters. Deleting a card used in a slot throws `CardInUseError`. Saving a recipe with reordered slots persists the new order. After `chooseClip` there is exactly one chosen clip per trip and slot.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests and confirm they PASS. Commit `feat: local repositories`.

### Task 4: AI draft: edge function and client

**Files:**
- Create: `supabase/functions/draft-card/index.ts`, `supabase/functions/draft-card/schema.ts`, `supabase/migrations/0001_usage.sql`
- Create: `src/ai/draftCard.ts`, `src/ai/supabase.ts`, `src/domain/embed.ts`
- Test: `supabase/functions/draft-card/schema.test.ts` (deno test), `src/ai/__tests__/draftCard.test.ts`

**Interfaces:**
- Function request: `POST { images: string[] /* base64 jpeg, max 3, ≤1024px long edge */, caption?: string, link?: string }` with the anonymous-session JWT.
- Function response: `{ card: DraftFields }` where `DraftFields = Pick<ShotCard,'title'|'description'|'steps'|'lens'|'angle'|'move'|'light'|'lengthSec'|'tags'>`, or `{ error: 'limit' | 'bad_input' | 'upstream' }`.
- Client: `draftCard(input: { screenshots: string[]; caption?: string; link?: string }): Promise<ShotCard>`. It always resolves. On any failure it returns a card with `isDraft: true`, the screenshots attached, and empty text fields. On success it returns `isDraft: false`. `platform` comes from `detectPlatform(link?: string): Platform | undefined`, created in this task in `src/domain/embed.ts`. It is tested here: the sample `https://www.facebook.com/reel/1112379188215233` maps to `facebook`, Instagram, TikTok, and YouTube Shorts links map correctly, and garbage gives `undefined`.
- Spend cap: table `usage(user_id, day, count)`. Return `limit` when the count is over 50 per day.

- [ ] **Step 1: Write failing tests:** `validateDraft` (in schema.ts) rejects unknown `lens` or `light` values, caps steps at 8, clamps `lengthSec` to 1–15, and fills a missing `tags` with `[]`. The client test mocks fetch to reject (offline) and checks the result has `isDraft:true` with the screenshots kept (Review Focus 1). A mocked `{error:'limit'}` gives the same draft fallback.
- [ ] **Step 2:** Run `deno test supabase/functions` and `npx jest src/ai`, and confirm both FAIL.
- [ ] **Step 3:** Implement the function. Load the `claude-api` skill first. Use model `claude-sonnet-5-5` with image input and a JSON-only response, then pass it through `validateDraft`. Read the key from the `ANTHROPIC_API_KEY` secret. The prompt asks for numbered single-action steps a phone user can follow, and it must hedge camera moves it can't see (it is told these are stills).
- [ ] **Step 4:** Implement the client: Supabase `signInAnonymously` on first use, with the session persisted.
- [ ] **Step 5:** Run the tests and confirm they PASS. Deploy with `supabase functions deploy draft-card`. Commit `feat: AI card drafting with offline fallback`.

### Task 5: Save flow: share intent and card editor

**Files:**
- Create: `app/save.tsx`, `app/card/[id]/edit.tsx`, `src/ui/CardForm.tsx`, `src/media/screenshots.ts`
- Modify: `app.json` (expo-share-intent plugin: accepts `image/*` and `text/plain`)
- Test: `src/ui/__tests__/CardForm.test.tsx`, `src/media/__tests__/screenshots.test.ts`

**Interfaces:**
- Consumes: `draftCard`, `saveCard`.
- Produces: `importScreenshot(uri: string): Promise<string>`, which copies the image into `documentDirectory/screens/<id>.jpg`, resized to a 1440 px long edge, and returns the local URI.

- [ ] **Step 1: Write failing tests:** `CardForm` renders draft fields and lets the user add, remove, and reorder steps. Save is disabled while the title is empty. A shared text that contains a URL fills `link`, and the rest of the text fills the caption.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3:** Implement. Sharing an image or link opens `save.tsx`, which shows a spinner while drafting, then the editor, then Save. Users can also add 1–3 screenshots from the gallery in the app.
- [ ] **Step 4:** Run the tests and confirm they PASS. On the device, share a screenshot from Instagram and confirm the card is drafted in under 15 s. Commit `feat: save flow`.

### Task 6: Recipes and trips screens

**Files:**
- Create: `app/(tabs)/cards.tsx`, `app/(tabs)/recipes.tsx`, `app/(tabs)/trips.tsx`, `app/recipe/[id].tsx`, `app/recipe/new.tsx`, `app/trip/[id].tsx`, `src/ui/SlotList.tsx`
- Test: `src/ui/__tests__/SlotList.test.tsx`, `app/__tests__/recipeNew.test.tsx`

**Interfaces:**
- Consumes: repos, `totalLength`, `progress`.
- The recipe has two creation modes. **From cards**: pick cards, drag to order, and set length per slot (the default is the card's `lengthSec`). **From CapCut template**: paste a link, enter a slot count and each slot's length, then assign an existing card or create a blank one per slot.

- [ ] **Step 1: Write failing tests:** `SlotList` shows the total ("15s · 6 shots") and the per-slot check state from `progress`. Template mode with 3 slots of 2,1,3 creates a recipe with 3 slots in that order and `templateLink` set.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3:** Implement. The trip screen lists recipes with a "4/6" badge.
- [ ] **Step 4:** Run the tests and confirm they PASS. Commit `feat: recipes and trips`.

### Task 7: Card view with online embed and offline fallback

**Files:**
- Modify: `src/domain/embed.ts` (from Task 4)
- Create: `app/card/[id].tsx`, `src/ui/ReelEmbed.tsx`, `src/net/useOnline.ts` (expo-network)
- Test: `src/domain/__tests__/embed.test.ts`, `src/ui/__tests__/ReelEmbed.test.tsx`

**Interfaces:**
- Consumes: `detectPlatform` (Task 4).
- Produces: `embedUrl(link: string): string | undefined` (official embed URLs: Instagram `/reel/<id>/embed`, TikTok `https://www.tiktok.com/embed/v2/<id>`, YouTube Shorts `https://www.youtube.com/embed/<id>`, Facebook `https://www.facebook.com/plugins/video.php?href=<encoded>`).

- [ ] **Step 1: Write failing tests:** the Facebook sample's embed URL contains the encoded href. Instagram, TikTok, and YouTube Shorts embed URLs are correct. Garbage returns `undefined`. When `ReelEmbed` is offline it renders the screenshot and no WebView. When the WebView fires `onError` or hasn't loaded after 8 s, it swaps to the screenshot (Review Focus 5).
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3:** Implement the card screen: embed or screenshot, title, description, numbered steps, a chip row (`lensLabel`, light, length), creator credit, "Open in app" via `Linking.openURL`, and Record / Done buttons when opened from a trip slot.
- [ ] **Step 4:** Run the tests and confirm they PASS. Commit `feat: card view`.

### Task 8: Recorder and gallery import

**Files:**
- Create: `app/record/[tripId]/[slotId].tsx`, `src/media/clips.ts`, `src/media/probe.ts`
- Test: `src/media/__tests__/clips.test.ts`

**Interfaces:**
- Consumes: `recordLimitSec`, `addClip`, `chooseClip`.
- Produces: `keepClip(args: { tripId; slotId; uri; source }): Promise<Clip>`. It moves the file into `documentDirectory/clips/`, probes width, height, fps, and duration, copies it to album `Scenes to Shoot` (expo-media-library), stores `albumAssetId`, adds the clip, and calls `chooseClip`. Also `probeVideo(uri): Promise<{durationSec;width;height;fps}>`, This task creates the local module `modules/rough-cut` (`npx create-expo-module@latest --local rough-cut`) with only `probe(uri)`, implemented with Android `MediaMetadataRetriever`. Task 9 adds `render`.
- Camera choice: start with expo-camera `recordAsync({ maxDuration })`. Switch to react-native-vision-camera only if `maxDuration` is unreliable on the S26 Ultra, or if ultra-wide lens selection is missing.

- [ ] **Step 1: Write failing tests** (media-library, file-system, and probe mocked): `keepClip` stores the clip as chosen, a second take on the same slot becomes chosen and the first does not, an album copy failure still keeps the clip (logged, `albumAssetId` undefined), and a gallery clip gets `source:'gallery'`.
- [ ] **Step 2:** Run the tests and confirm they FAIL.
- [ ] **Step 3:** Implement the record screen: the card's reference image is shown small in a corner, the camera starts on the lens matching `card.lens`, recording auto-stops at `recordLimitSec`, a countdown ring shows, and the user gets Keep / Retake. There's also an "Import from gallery" button.
- [ ] **Step 4:** Run the tests and confirm they PASS. On the device, record a 4 s slot and confirm it stops at about 5.5 s and the clip appears in the album. Commit `feat: recorder`.

### Task 9: Rough cut: cut plan and Media3 module

**Files:**
- Create: `src/domain/cutPlan.ts`, `src/media/roughCut.ts`, `app/recipe/[id]/make.tsx`
- Modify: `modules/rough-cut/android/src/main/java/.../RoughCutModule.kt` (from Task 8)
- Create: `modules/rough-cut/android/src/main/java/.../CropMath.kt`
- Test: `src/domain/__tests__/cutPlan.test.ts`, `modules/rough-cut/android/src/test/.../CropMathTest.kt`

**Interfaces:**
- Produces: `buildCutPlan(recipe: VideoRecipe, clips: Clip[], opts: { audio: 'original' | 'music'; musicUri?: string; inPoints?: Record<string, number> }): CutPlan`. Here `CutPlan = { segments: { uri: string; startSec: number; endSec: number }[]; skippedSlotIds: string[]; audio: 'original' | 'music'; musicUri?: string; width: 1080; height: 1920; fps: 30 }`.
- Native: `RoughCut.render(plan: CutPlan, outPath: string): Promise<string>`, and progress events `onProgress({ fraction })`. Use Media3 Transformer `Composition` with one `EditedMediaItemSequence` of clipped `EditedMediaItem`s and `Presentation.createForWidthAndHeight(1080, 1920, LAYOUT_SCALE_TO_FIT_WITH_CROP)`. For `'music'`, set `setRemoveAudio(true)` per item and add a second looping audio sequence trimmed to the total length. Output goes to `cacheDirectory`, then gets saved to the album.
- Kotlin `CropMath.centerCrop(srcW, srcH, dstW=1080, dstH=1920): Rect`.

- [ ] **Step 1: Write failing tests:**
  - Slots 2,1,3 with clips of 5.5,5.5,5.5 give segments `[0,2],[0,1],[0,3]`.
  - An in-point of 1.2 on slot 1 gives `[1.2,3.2]`.
  - A clip shorter than the slot (0.7 s for a 1 s slot) gives `[0,0.7]` (Review Focus 2).
  - An in-point past `duration - length` is clamped.
  - A missing slot appears in `skippedSlotIds` and is not in the segments (Review Focus 3).
  - `audio:'music'` without `musicUri` throws `MissingMusicError`.
  - `centerCrop(3840,2160)` is a centered region with a 9:16 ratio, and `centerCrop(1080,1920)` is the full frame (Review Focus 4).
- [ ] **Step 2:** Run `npx jest src/domain/__tests__/cutPlan.test.ts` and `cd android && ./gradlew :rough-cut:test`, and confirm both FAIL.
- [ ] **Step 3:** Implement `buildCutPlan` and `CropMath`, then the `RoughCutModule`.
- [ ] **Step 4:** Implement `make.tsx`. It shows the missing count ("2 of 6 shots missing, make anyway?"), the audio toggle (default original), a music file picker (expo-document-picker, `audio/*`), a drag-to-set in-point per slot, a progress bar, and when done a preview plus "Saved to gallery".
- [ ] **Step 5:** Run the tests and confirm they PASS. On the device: 6 clips including one 4K 60 fps landscape gallery clip render to a 1080x1920 30 fps MP4, with each slot length within ±0.1 s. Verify with `ffprobe`. Commit `feat: rough cut`.

### Task 10: Export for CapCut

**Files:**
- Create: `src/domain/exportNames.ts`, `src/media/exportCapcut.ts`
- Test: `src/domain/__tests__/exportNames.test.ts`

**Interfaces:**
- Produces: `exportName(position: number, title: string): string`, for example `exportName(1, 'Waterfall reveal!')` gives `'01_waterfall-reveal.mp4'`, using a slug of `[a-z0-9-]` capped at 40 chars. Also `exportForCapcut(recipe, clips, tripName): Promise<void>`, which copies the chosen clips into album `Scenes to Shoot – <tripName> – <recipe.title>` in slot order with those names, then opens `recipe.templateLink` if set.

- [ ] **Step 1: Write failing tests:** names are zero-padded to 2 digits, unsafe characters are stripped, and an empty title becomes `'01_shot.mp4'`.
- [ ] **Step 2:** Run the tests and confirm they FAIL. Implement. Run the tests and confirm they PASS.
- [ ] **Step 3:** On the device, export a 6-slot recipe and confirm CapCut's picker shows the clips in order. Commit `feat: export for CapCut`.

### Task 11: Backup export and import

**Files:**
- Create: `src/backup/backup.ts`, `app/settings.tsx`
- Test: `src/backup/__tests__/backup.test.ts`

**Interfaces:**
- Produces: `exportBackup(db): Promise<string>` writes `scenes-backup-YYYYMMDD.zip` with `data.json` (cards, recipes, slots, trips; clips excluded because they're in the camera roll) plus `screens/*`, then opens the share sheet. `importBackup(db, zipUri): Promise<{ cards: number; recipes: number; trips: number }>` merges by id, and the newer `createdAt` wins.

- [ ] **Step 1: Write failing tests:** exporting then importing into an empty DB restores identical cards and recipes. Importing twice creates no duplicates. A zip with `version` higher than supported throws `UnsupportedBackupError`.
- [ ] **Step 2:** Run the tests and confirm they FAIL. Implement (with `jszip`). Run the tests and confirm they PASS. Commit `feat: backup`.

### Task 12: Starter recipes

**Files:**
- Create: `assets/starter/starter.json`, `assets/starter/img/*.jpg`, `src/db/seed.ts`
- Test: `src/db/__tests__/seed.test.ts`

**Interfaces:**
- Produces: `seedStarters(db): Promise<void>`, which runs once (tracked in a `meta` table) and inserts cards with `isStarter: true` and their recipes.
- Content: 10 recipes (waterfall, beach, mountain hike, city walk, street food, road trip, sunrise/sunset, forest, rain day, hotel/room tour), each with 5–7 slots totaling 12–20 s. Draft the text with Claude, then review it by hand. Images: spawn the `nano-banana` agent with one prompt per card (vertical 9:16 illustration of the shot), destination `assets/starter/img/`. Check its manifest first for images to reuse.

- [ ] **Step 1: Write failing tests:** after seeding there are 10 recipes and every slot's card exists. Seeding twice adds nothing. Every image path in `starter.json` exists on disk.
- [ ] **Step 2:** Run the tests and confirm they FAIL. Write the content and generate the images. Implement the seed and call it after `migrate` at app start. Run the tests and confirm they PASS. Commit `feat: starter recipes`.

### Task 13: Offline trip run-through on device

**Files:**
- Create: `docs/device-checklist.md`

- [ ] **Step 1:** Build a release APK (`npx expo run:android --variant release`, or `eas build -p android --profile preview`) and install it on the S26 Ultra.
- [ ] **Step 2:** At home, online: save 3 cards from Instagram, TikTok, and the Facebook sample reel. Build one recipe from cards and one from a CapCut template. Create a trip.
- [ ] **Step 3:** Turn on airplane mode. Open the trip, view every card (the screenshot shows and nothing is blank), record every slot, import one gallery clip, make the video with original audio, make it again with music, and export for CapCut.
- [ ] **Step 4:** Force-close the app mid-recording, reopen it, and confirm no previously kept clips are lost.
- [ ] **Step 5:** Record the results in `docs/device-checklist.md`. Fix failures as new tasks. Commit `test: device offline run-through`.
