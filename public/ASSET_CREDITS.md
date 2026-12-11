# Asset credits (all CC0 1.0, public domain)

| File | Source | Processing |
|---|---|---|
| textures/plastered_wall_{diff,nor}.jpg | Poly Haven — Plastered Wall | 1k → 512 jpg |
| textures/sand_01_{diff,nor}.jpg | Poly Haven — Sand 01 | 1k → 512 jpg |
| textures/gravelly_sand_{diff,nor}.jpg | Poly Haven — Gravelly Sand | 1k → 512 jpg |
| textures/red_laterite_soil_stones_{diff,nor}.jpg | Poly Haven — Red Laterite Soil Stones | 1k → 512 jpg |
| textures/wood_floor_{diff,nor}.jpg | Poly Haven — Wood Floor | 1k → 512 jpg |
| textures/rusty_metal_02_{diff,nor,arm}.jpg | Poly Haven — Rusty Metal 02 | 1k → 512 jpg |
| models/cowboy.glb | Quaternius — Universal Base Characters (Superhero_Male) + Universal Animation Library (UAL1_Standard: Pistol_Idle_Loop, Walk_Loop, Jog_Fwd_Loop, Pistol_Shoot, Death01) | merged in Blender, textures removed, flat western colours |
| models/revolver.glb | Quaternius — Ultimate Gun Pack (Revolver_1) | FBX → GLB |
| models/rifle.glb | Quaternius — Ultimate Gun Pack (AssaultRifle_1) | FBX → GLB |
| models/sniper.glb | Quaternius — Ultimate Gun Pack (SniperRifle_1) | FBX → GLB |
| models/smg.glb | Quaternius — Ultimate Gun Pack (SubmachineGun_1) | FBX → GLB |
| models/shotgun.glb | Quaternius — Ultimate Gun Pack (Shotgun_1) | FBX → GLB |
| models/heavypistol.glb | Quaternius — Ultimate Gun Pack (Pistol_1) | FBX → GLB |
| models/knife.glb | Quaternius — Ultimate Gun Pack (Accessories/Bayonet) | FBX → GLB, used as the knife |

## Sounds (public/sounds)
- `pistol.ogg`, `sniper.ogg`, `shotgun.ogg`, `heavy.ogg`: trimmed from "Gunshot sounds" by Vincent Sevedge, CC-BY 3.0 — https://opengameart.org/content/gunshot-sounds
- `rifle.ogg`: single shot trimmed from "sks.wav" in "Gunshot sounds" by Vincent Sevedge, CC-BY 3.0 — https://opengameart.org/content/gunshot-sounds

## HDRI (public/hdri)
- `goegap_1k.hdr`: "Goegap" by Greg Zaal, Poly Haven, CC0 — https://polyhaven.com/a/goegap
- `*_arm.jpg` (AO/roughness/metal packs) for the same Poly Haven textures, CC0, resized to 512 px.

## Props (public/models/props)
- Cacti, wagons and the barrel cut from "CC0 ASSET PACK - OLD WEST TOWN" by NaiveGoblin, CC0 — https://naivegoblin.itch.io/old-west-asset-pack (extracted with scripts/extract-props.mjs)

## Reload sounds (public/sounds/reload_*.ogg)
- `reload_magout`, `reload_magin`: cut from "assaultriflereload1.wav" in "Gun Reload Sounds" (OpenGameArt, CC0) — https://opengameart.org/content/gun-reload-sounds
- `reload_bolt`: cut from "gunreload1.wav", same pack, CC0
- `reload_pump`: "shotguncock.wav", same pack, CC0
- `reload_clip`: "clipload1.wav" from "Gun Reload Sound Effects" (OpenGameArt, CC0) — https://opengameart.org/content/gun-reload-sound-effects

## First-person arms
- "FPS arms (rigged only)" by para — CC0 — https://opengameart.org/content/fps-arms-rigged-only (FBX + skin texture; resized to 512px JPG)

## Bot rifle stances (public/models/bot_rifle.glb)
- Original, posed in Blender by scripts/blender/rifle_anims.py on the CC0 Quaternius skeleton (no third-party animation data).

## Uniform and glove textures (public/textures/kit_*.jpg)
- Original, baked from procedural shaders in Blender by scripts/blender/cloth_textures.py (faded denim twill, tan pebbled cowhide).

## Building kit (public/textures/kit_{siding,tin,brick,lumber}_*.jpg, public/models/kit/)
- Original, modelled and baked in Blender by scripts/blender/building_kit.py (lap siding, corrugated tin, brick, porch posts, window/door trim, shutters, cornices, chimney crowns, crates, troughs, lamp posts, lanterns, wells, fresh lumber, cross braces, derrick crane).

## Sound effects (public/sounds/step_*, hit, headshot, kill, switch, boom, pop, wind)
- Footsteps step_1..4, hit, headshot, kill, switch, boom, pop, wind: rendered with earshot (https://github.com/Leonxlnx/earshot, MIT). Its sounds are computed in code, partly from models learned from public-domain recordings; no third-party audio file is included. Files are mono Ogg, peak-normalised.
- Footsteps step_5..8: cut from "footsteps boots gravel dirt quick but separated.wav" by kyles — CC0 — https://freesound.org/people/kyles/sounds/452628/ (found via Openverse; MP3 preview, peak-normalised).
- hit_1..3, head_1..2, animal_1..6: from the purchased "SFX Pack" library the project owner holds a licence for (impacts: flesh, body punch, skull, face punch; animals: horse neigh and whinny, hawk, dog bark, chickens, cow). Converted to mono Ogg and peak-normalised. Replaces the earshot hit/headshot renders.

## Bot soldier (public/models/soldier.glb)
- "Soldier" by Grab3D, CC0 1.0, https://grab3d.com/models/characters/soldier/ (file soldier-rigged.glb). The source says it is AI-assisted (Meshy mesh and textures, cleaned up in Blender). Thinned to 16k triangles and re-bound onto the Quaternius skeleton by scripts/blender/soldier.py.

## Winter town
- snow, slush textures: generated from noise by scripts/world/snow_tex.py (no third-party images).
- pines, frozen river: generated in code (src/map/Forest.tsx).
- bare oaks: modelled in Blender, scripts/blender/modern.py (no third-party assets).
- snow-map buildings (models/kit/facade.glb, textures/facade_wall_*): made from "Modular Urban Apartments Facade", Poly Haven, CC0, https://polyhaven.com/a/modular_urban_apartments_facade (thinned and assembled by scripts/blender/facade.py).
- fir trees (textures/fir_atlas.webp, fir_bark.jpg): rendered from "Fir Sapling Medium", Poly Haven, CC0, https://polyhaven.com/a/fir_sapling_medium
