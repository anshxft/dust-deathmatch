# Step 7: Polish — Features + Real Graphics (plan)

Spec: `docs/specs/2026-11-17-dust-deathmatch-design.md` (section 10 step 7). User approved on 2026-11-18: "ye sab dalenge or graphics or asl design bhi dalna hai". Deadline 2026-12-14; aim to finish step 7 by ~2026-12-06 to leave time for submission.

## Assets (downloaded 2026-11-18, all CC0, scanned: only models/images/licence text, `.blend` skipped)

Root: `C:\Users\alanl\OneDrive\Desktop\arc game\assets-raw\` (git-ignored; copy processed files into `public/`)
- `polyhaven/<id>/<id>_{diff,nor,arm}.jpg` (1k): weathered_brown_planks, beige_wall_001, plastered_wall, gravelly_sand, sand_01, corrugated_iron, rusty_metal_02, red_laterite_soil_stones
- `quaternius/Universal_Base_Characters_Standard/` — Superhero Male/Female full-body glTF + hairstyles
- `quaternius/Universal_Animation_Library_Standard/.../UAL1_Standard.glb` — humanoid animation library (same rig as the characters)
- `quaternius/Ultimate_Gun_Pack_by_Quaternius/` — 55 guns, FBX/OBJ (convert chosen ones to .glb with Blender CLI, no add-on scripts)

## Tracks (order of importance for judges first)

**A1 — UI, audio, Zama UX** (files: `src/ui/*`, `src/audio/*`, `src/player/Player.tsx` sensitivity only, `src/game/Crates.tsx`, `src/chain/chainStore.ts`)
1. Settings menu (Esc): mouse sensitivity, master/SFX volume, quality high/low, crosshair colour/size; saved in localStorage (try/catch).
2. 3D positional audio for bot shots and footsteps (WebAudio PannerNode relative to camera).
3. Radar/minimap (top-left under chain badge): player arrow, recent gunfire as red dots, crates.
4. Crate reveal sequence UI: "Encrypted 🔒 → opening on-chain → decrypting (Zama relayer) → verified ✓" with step timing and tx links.
5. Killcam-lite: on death show killer name, weapon, distance, damage dealt/taken.

**B — Real graphics** (files: `src/map/*`, `src/scene/*`, `src/bots/Bot.tsx` render part only, viewmodel JSX in `src/weapons/Weapon.tsx`, `public/models`, `public/textures`)
1. PBR textures on town (triplanar or box-UV) + ground/street materials; keep instanced draw calls low.
2. Building detail: porches with posts, sloped roofs, hanging signs (SALOON, SHERIFF, HOTEL…), window frames, fences, barrels/wagons as models.
3. Bots: Quaternius characters with UAL animations (idle/walk/run/shoot/death), western colouring, hitboxes unchanged.
4. Viewmodel guns from the gun pack (rifle, pistol, sniper) with simple reload/recoil animation; tracers, impact sparks/dust, muzzle flash sprite.
5. Keep ≥60 FPS on RTX 3050 laptop; phone low preset.

**A2 — Combat depth** (after B lands, files: `src/weapons/*`, `src/bots/*` logic)
1. Grenades: smoke (blocks bot sight), flash (white-out, bots blinded), HE, molotov.
2. Wallbang through thin wood (reduced damage), tagging slow on hit.
3. Knife + SMG, shotgun, heavy pistol (models from gun pack).

## Rules for every track
- Never touch `C:\Users\alanl\near hackathon`; never read or print `.env`.
- TDD for logic (Vitest); browser check for visuals; commit per feature with the Co-Authored-By trailer.
- `npm run dev` (game) + `npm run chain` (Zama server) must keep working; offline mode must keep working.
