# Step 1: Movement + Shooting Core - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A first-person player in a test room who can move, jump, crouch and shoot one rifle at dummy targets, with CS-like recoil, headshots and a hit marker.

**Architecture:** Vite + React + R3F app copied from the user's react-kit. Rapier kinematic character controller for movement. Gun logic (fire timing, recoil, spread, damage) is pure TypeScript, unit-tested with Vitest; React components only wire input → gun math → raycast → effects. Hit detection raycasts against BVH-accelerated meshes (three-mesh-bvh).

**Tech Stack:** Vite 8, React 19, TypeScript, three 0.186, @react-three/fiber 9, @react-three/drei 10, @react-three/rapier, three-mesh-bvh, howler, leva, r3f-perf, Vitest.

**Spec:** `docs/specs/2026-11-17-dust-deathmatch-design.md` (section 10, step 1). Later steps get their own plans.

## Global Constraints

- Project root: `C:\Users\alanl\OneDrive\Desktop\arc game`. Never touch `C:\Users\alanl\near hackathon`.
- Keep the existing `.env` and `.gitignore`; never read or print `.env`.
- Nothing copied from CS2: no names, maps, gun models, sounds or HUD look. CC0 or self-made assets only.
- Performance: 60 FPS on the user's RTX 3050 laptop.
- Controls: WASD move, mouse look (pointer lock), Space jump, Ctrl crouch, Shift walk (quiet + accurate), left click fire, R reload, Esc releases pointer.
- No bots, map art, chain or backend in this step.
- Commit only after the user agrees to git use; messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Tab loses focus or Esc pressed while firing/moving → firing and movement stop; no stuck keys. (Task 2)
2. Very low or very high FPS → fire rate stays correct (bullets per second independent of frame rate). (Task 3)
3. Firing while running → much less accurate than standing; walking/crouching more accurate. (Task 3)
4. Bullet hits a wall before a target → target takes no damage. (Task 5)
5. Firing during reload → cannot fire until reload completes; ammo never negative. (Task 3)

---

### Task 1: Project scaffold

**Files:**
- Create: project files from `C:\Users\alanl\libs\react-kit` (exclude `node_modules`, `dist`, `src/assets/hero.png`, `src/shaders/*`, and do not overwrite `.gitignore` / `.env`)
- Modify: `package.json` (name `dust-deathmatch`, add `"test": "vitest run"`), `index.html` title `Dust Deathmatch`, `src/App.tsx` (full-screen `<Canvas>` + grey floor)

- [ ] **Step 1:** Copy kit; `npm install`; `npm i @react-three/rapier three-mesh-bvh`; `npm i -D vitest`.
- [ ] **Step 2:** `npm run dev` in the browser pane → grey floor, no console errors.
- [ ] **Step 3:** `npm run build` → exits 0.
- [ ] **Step 4:** Ask user about `git init`; if yes, commit `chore: scaffold dust deathmatch`.

### Task 2: Input

**Files:** Create `src/input/input.ts`, `src/input/useInput.ts`; Test `src/input/input.test.ts`

**Interfaces:**
- Produces: `type MoveInput = { forward: number; right: number; jump: boolean; crouch: boolean; walk: boolean; fire: boolean; reload: boolean }` (forward/right -1..1)
- Produces: `inputFromState(keys: ReadonlySet<string>, mouseDown: boolean): MoveInput`
- Produces: `useInput(): { input: React.RefObject<MoveInput>; look: React.RefObject<{ dx: number; dy: number }> }` (pointer lock on canvas click; clears keys, mouse and look on `blur` and on `pointerlockchange` to unlocked)

- [ ] **Step 1: Failing tests:** `KeyW` → forward 1; `KeyS` → -1; `KeyW+KeyS` → 0; `KeyA` → right -1; `Space` → jump; `ControlLeft` → crouch; `ShiftLeft` → walk; `KeyR` → reload; `mouseDown true` → fire true.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implement `inputFromState`. **Step 4:** PASS.
- [ ] **Step 5:** Implement `useInput` hook.
- [ ] **Step 6:** Commit `feat: fps input`.

### Task 3: Gun math

**Files:** Create `src/weapons/rifle.ts`, `src/weapons/gun.ts`; Test `src/weapons/gun.test.ts`

**Interfaces:**
- Produces: `type GunSpec = { rpm: number; magSize: number; reloadSec: number; baseDamage: number; headMult: number; falloffStartM: number; falloffPerM: number; minDamage: number; spreadStand: number; spreadMove: number; spreadAir: number; spreadCrouchMult: number; recoil: ReadonlyArray<[number, number]>; recoilResetSec: number }`
- Produces: `RIFLE: GunSpec` with `rpm 600, magSize 30, reloadSec 2.4, baseDamage 34, headMult 4, falloffStartM 20, falloffPerM 0.4, minDamage 18, spreadStand 0.002, spreadMove 0.06, spreadAir 0.15, spreadCrouchMult 0.6, recoilResetSec 0.35`, `recoil` = 30 `[yawRad, pitchRad]` offsets (first ~8 climb straight up, then sway left/right; own pattern, not copied)
- Produces: `type GunState = { ammo: number; reloadLeft: number; cooldown: number; shotIndex: number; sinceLastShot: number }`
- Produces: `initGun(spec): GunState`
- Produces: `tickGun(state, spec, dt, wantFire: boolean, wantReload: boolean): { state: GunState; shots: number }` (shots fired this tick; frame-rate-independent cooldown, reload, auto-reload at 0, recoil index reset after `recoilResetSec` without firing)
- Produces: `spreadFor(spec, speedMps: number, onGround: boolean, crouch: boolean, walk: boolean): number`
- Produces: `damageFor(spec, distanceM: number, isHead: boolean): number`
- Produces: `recoilAt(spec, shotIndex: number): [number, number]` (clamps to last entry)

- [ ] **Step 1: Failing tests:**
  - `tickGun` at 600 rpm over 1 s fires 10 shots whether `dt` is 1/30 or 1/240 (loop ticks, sum shots).
  - Firing 31 times from full mag → ammo 0 then reload starts; no shots during the 2.4 s reload; ammo 30 after.
  - `wantFire` false for 0.4 s → `shotIndex` back to 0.
  - `spreadFor(RIFLE, 5, true, false, false)` > `spreadFor(RIFLE, 0, true, false, false)`; in air > running; crouch standing < standing.
  - `damageFor(RIFLE, 10, true)` → 136; `damageFor(RIFLE, 10, false)` → 34; `damageFor(RIFLE, 200, false)` → 18.
  - `recoilAt(RIFLE, 999)` equals `recoilAt(RIFLE, 29)`.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: rifle gun math`.

### Task 4: Player controller and test room

**Files:** Create `src/player/Player.tsx`, `src/player/movement.ts`, `src/scene/TestRoom.tsx`; Test `src/player/movement.test.ts`; Modify `src/App.tsx`

**Interfaces:**
- Consumes: `useInput` (Task 2)
- Produces: `MOVE = { runSpeed 6.0, walkSpeed 3.2, crouchSpeed 2.4, accel 40, airAccel 6, jumpSpeed 6.2, gravity 20, eyeStand 1.65, eyeCrouch 1.1 }`
- Produces: `nextVelocity(vel: [number, number], wish: [number, number], onGround: boolean, maxSpeed: number, dt: number): [number, number]` (horizontal; accelerate toward wish * maxSpeed, friction on ground when no input)
- Produces: `<Player ref />`; ref exposes `getEye(): { position: THREE.Vector3; direction: THREE.Vector3 }`, `getSpeed(): number`, `isOnGround(): boolean`, `isCrouching(): boolean`, `addLookKick(yaw: number, pitch: number): void`

- [ ] **Step 1: Failing tests:** from rest with wish `[0,1]` on ground, after 0.5 s speed ≈ `runSpeed` (±0.1); speed never exceeds `maxSpeed`; no wish on ground → speed decays to < 0.1 within 0.3 s; in air the same wish changes velocity far less than on ground.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5:** `Player.tsx`: Rapier capsule + `KinematicCharacterController` (autostep 0.4 m, snap-to-ground), camera at eye height (smooth crouch), mouse look with pitch clamp ±89°, sensitivity via leva.
- [ ] **Step 6:** `TestRoom.tsx`: 40 x 40 m room, crates of several heights, a ramp, stairs, a 2 m wall to test peeking.
- [ ] **Step 7:** Browser check: walk, jump on crates, crouch, climb stairs, no clipping through walls.
- [ ] **Step 8:** Commit `feat: fps player controller`.

### Task 5: Shooting, targets and hit detection

**Files:** Create `src/weapons/Weapon.tsx`, `src/weapons/hitscan.ts`, `src/scene/Dummy.tsx`; Test `src/weapons/hitscan.test.ts`; Modify `src/App.tsx`

**Interfaces:**
- Consumes: `RIFLE`, `tickGun`, `spreadFor`, `damageFor`, `recoilAt` (Task 3); `Player` ref (Task 4)
- Produces: `type Hit = { point: THREE.Vector3; distance: number; targetId: string | null; isHead: boolean }`
- Produces: `castShot(origin: THREE.Vector3, dir: THREE.Vector3, world: THREE.Object3D[], maxDist = 300): Hit | null` (nearest hit; hitboxes carry `userData = { targetId, part: 'head' | 'body' }`; walls have no `targetId`)
- Produces: `applySpread(dir: THREE.Vector3, spread: number, rand: () => number): THREE.Vector3`
- Produces: `<Dummy id position />` (head + body hitboxes, 100 HP, flashes red on hit, falls on 0 HP, respawns after 3 s)

- [ ] **Step 1: Failing tests** (plain three.js scene, BVH enabled): ray at a body box → `targetId` set, `isHead` false; ray at head box → `isHead` true; wall in front of target → hit is the wall, `targetId` null; ray at nothing → null; `applySpread(dir, 0, Math.random)` returns `dir` unchanged.
- [ ] **Step 2:** FAIL. **Step 3:** implement (use `three-mesh-bvh` `acceleratedRaycast`). **Step 4:** PASS.
- [ ] **Step 5:** `Weapon.tsx`: each frame `tickGun`; per shot: recoil kick via `addLookKick`, spread from player state, `castShot`, apply `damageFor` to the dummy, bullet-hole decal on walls, small dust puff at impact, muzzle flash, simple viewmodel (box rifle) with kick animation.
- [ ] **Step 6:** Place 5 dummies at 5, 15, 30, 60, 100 m.
- [ ] **Step 7:** Browser check: headshot at 15 m kills in 1 shot, body needs 3; spraying shows the recoil pattern on the wall; running shots scatter.
- [ ] **Step 8:** Commit `feat: hitscan rifle with recoil and dummies`.

### Task 6: HUD and feedback

**Files:** Create `src/ui/Crosshair.tsx`, `src/ui/HitMarker.tsx`, `src/ui/AmmoCounter.tsx`, `src/audio/sfx.ts`; Modify `src/App.tsx`

**Interfaces:**
- Produces: `<Crosshair spread={number} />` (gap widens with current spread), `<HitMarker kind={'body' | 'head' | 'kill' | null} />` (fades 150 ms; head and kill visually distinct), `<AmmoCounter ammo={number} mag={number} reloading={boolean} />`
- Produces: `sfx.play(name: 'shot' | 'hit' | 'headshot' | 'kill' | 'reload' | 'step')` using Howler with CC0 placeholder sounds in `public/sfx/`

- [ ] **Step 1:** Build the three HUD components and sfx (CC0 sounds; licenses noted in `public/sfx/LICENSES.md`).
- [ ] **Step 2:** Footstep sounds at run speed only (Shift-walk is silent).
- [ ] **Step 3:** Browser check: crosshair opens while running, hit marker + sound on hit, distinct headshot ding, ammo counts down and shows reloading; r3f-perf ≥ 60 FPS.
- [ ] **Step 4:** `npm run build` → exits 0. Commit `feat: hud and gun feedback`.

### Task 7: Feel playtest with the user

- [ ] **Step 1:** Run dev server; screenshot via browser pane; user plays.
- [ ] **Step 2:** Collect feedback (recoil too strong/weak, movement too slow/floaty, sensitivity).
- [ ] **Step 3:** Tune via leva; copy agreed values into `RIFLE` / `MOVE`; update test expectations only for values the user approved.
- [ ] **Step 4:** Done when the user says shooting and moving feel good. Commit `tune: step 1 gun and movement feel`.
