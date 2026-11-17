# Phase 1: Driving Feel Prototype - Implementation Plan
> **SUPERSEDED 2026-11-17:** racing game dropped; see `docs/specs/2026-11-17-dust-deathmatch-design.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A placeholder car on a plain test track in the browser, with handling we tune until driving it is fun.

**Architecture:** Vite + React + R3F app copied from the user's react-kit. Rapier physics (via `@react-three/rapier`) drives a raycast vehicle. All tuning math lives in pure TypeScript functions (unit-tested with Vitest); React components only wire input → math → physics → camera.

**Tech Stack:** Vite 8, React 19, TypeScript, three 0.186, @react-three/fiber 9, @react-three/drei 10, @react-three/rapier, leva, r3f-perf, Vitest.

**Spec:** `docs/specs/2026-11-16-ghost-highway-design.md` (Phase 1 = section 9, step 1). Later phases get their own plans.

## Global Constraints

- Project root: `C:\Users\alanl\OneDrive\Desktop\arc game`. Never touch `C:\Users\alanl\near hackathon`.
- Assets: CC0 or self-made only. Do not use the user's Fab assets. No real car brands, logos or likenesses.
- Handling target: "sim-cade" - realistic weight and grip, but drift and recovery easy.
- Performance target: 60 FPS on the user's RTX 3050 laptop (Phase 1 checks desktop only; phone presets are Phase 2).
- Controls: WASD and arrow keys both work; Space = handbrake; R = reset car.
- No chain, backend, ghosts or final graphics in this phase.
- Commit only after the user agrees to git use; commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Browser tab loses focus while a key is held → car must not keep accelerating; all controls release on `blur`. (Task 2)
2. Frame hitch / tab returns from background with huge `dt` → no physics explosion; `dt` clamped to 1/30 s. (Task 3)
3. Car flips or gets stuck → R puts it back upright at the last safe position. (Task 4)
4. Car falls off the world → auto-respawn when `y < -20`. (Task 4)
5. Steering at high speed feels twitchy → steering angle shrinks with speed. (Task 3)

---

### Task 1: Project scaffold

**Files:**
- Create: whole project from `C:\Users\alanl\libs\react-kit` (exclude `node_modules`, `dist`, `src/assets/hero.png`, `src/shaders/*`)
- Modify: `package.json` (name `ghost-highway`; add `test` script `vitest run`), `src/App.tsx` (replace smoke test with an empty `<Canvas>`), `index.html` title `Ghost Highway`
- Create: `.gitignore` (`node_modules`, `dist`)

- [ ] **Step 1:** Copy react-kit into the project root; `npm install`; `npm i @react-three/rapier`; `npm i -D vitest`.
- [ ] **Step 2:** Replace `src/App.tsx` with a full-screen `<Canvas>` showing a grey ground plane and sky color.
- [ ] **Step 3:** Run `npm run dev`; open in the browser pane. Expected: grey ground, no console errors.
- [ ] **Step 4:** Run `npm run build`. Expected: exits 0.
- [ ] **Step 5:** Ask user about `git init`; if yes, init and commit `chore: scaffold ghost highway from react-kit`.

### Task 2: Input

**Files:**
- Create: `src/input/controls.ts`, `src/input/useControls.ts`
- Test: `src/input/controls.test.ts`

**Interfaces:**
- Produces: `type Controls = { throttle: number; brake: number; steer: number; handbrake: boolean; reset: boolean }` (throttle/brake 0..1, steer -1..1, left = -1)
- Produces: `controlsFromKeys(keys: ReadonlySet<string>): Controls`
- Produces: `smoothSteer(current: number, target: number, dt: number, ratePerSec: number): number`
- Produces: `useControls(): React.RefObject<Controls>` (keydown/keyup listeners; clears all keys on `window` `blur`)

- [ ] **Step 1: Failing tests** in `controls.test.ts`:
  - `controlsFromKeys(new Set(['KeyW']))` → `throttle 1`, `steer 0`; `new Set(['ArrowUp'])` → `throttle 1`
  - `new Set(['KeyA'])` → `steer -1`; `new Set(['KeyA','KeyD'])` → `steer 0`
  - `new Set(['Space'])` → `handbrake true`; `new Set(['KeyR'])` → `reset true`
  - `smoothSteer(0, 1, 0.1, 5)` → `0.5`; `smoothSteer(0.9, 1, 1, 5)` → `1` (never overshoots); `smoothSteer(0, -1, 0.1, 5)` → `-0.5`
- [ ] **Step 2:** `npm test` → FAIL (module not found).
- [ ] **Step 3:** Implement both pure functions; `smoothSteer` moves toward target by at most `ratePerSec * dt`, clamped at target.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Implement `useControls` hook (stores pressed `e.code`s in a Set ref; on `blur` clears the Set).
- [ ] **Step 6:** Commit `feat: keyboard controls with steering smoothing`.

### Task 3: Handling math

**Files:**
- Create: `src/car/tuning.ts`
- Test: `src/car/tuning.test.ts`

**Interfaces:**
- Produces: `CAR_TUNING` object with starting values: `massKg 1300`, `maxEngineForce 5200`, `maxBrakeForce 120`, `topSpeedKmh 230`, `maxSteerRad 0.55`, `minSteerRadAtTop 0.12`, `gripNormal 3.0`, `gripHandbrake 1.1`, `steerRatePerSec 4`, `suspensionRest 0.35`, `suspensionStiffness 28`, `wheelRadius 0.36`
- Produces: `engineForce(speedKmh: number, throttle: number, t = CAR_TUNING): number`
- Produces: `steerAngle(speedKmh: number, steerInput: number, t = CAR_TUNING): number`
- Produces: `rearGrip(handbrake: boolean, t = CAR_TUNING): number`
- Produces: `clampDt(dt: number): number` (max 1/30)

- [ ] **Step 1: Failing tests:**
  - `engineForce(0, 1)` → `5200`; `engineForce(230, 1)` → `0`; `engineForce(115, 1)` between 0 and 5200; `engineForce(100, 0)` → `0`
  - `steerAngle(0, 1)` → `0.55`; `steerAngle(230, 1)` → `0.12`; `steerAngle(100, -1)` < 0; `Math.abs(steerAngle(200,1)) < Math.abs(steerAngle(50,1))`
  - `rearGrip(true)` < `rearGrip(false)`
  - `clampDt(0.5)` → `1/30`; `clampDt(0.016)` → `0.016`
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement. Engine force falls off linearly to 0 at top speed; steer angle lerps from max to min across 0..top speed.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: car handling math`.

### Task 4: Car with Rapier raycast vehicle

**Files:**
- Create: `src/car/Car.tsx`, `src/car/respawn.ts`
- Test: `src/car/respawn.test.ts`

**Interfaces:**
- Consumes: `useControls`, `smoothSteer` (Task 2); `CAR_TUNING`, `engineForce`, `steerAngle`, `rearGrip`, `clampDt` (Task 3)
- Produces: `<Car ref onSpeed={(kmh: number) => void} />`; ref exposes the chassis `RapierRigidBody`
- Produces: `needsRespawn(y: number): boolean` (true when `y < -20`); `type SafePose = { position: [number, number, number]; yaw: number }`; `updateSafePose(prev: SafePose, pos, yaw, onGround: boolean, upright: boolean): SafePose` (only updates when on ground and upright)

- [ ] **Step 1: Failing tests:** `needsRespawn(-21)` true, `needsRespawn(0)` false; `updateSafePose` keeps `prev` when `upright` false; updates when both true.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5:** Build `Car.tsx`: box chassis (2 x 0.6 x 4.2 m, mass `massKg`), Rapier `DynamicRayCastVehicleController` with 4 wheels (front steer, rear drive), wheel meshes as cylinders. Each `useFrame`: clamp dt, smooth steer, apply forces/brakes/grip from Task 3; R or `needsRespawn` → teleport to safe pose, zero velocity.
- [ ] **Step 6:** In browser: drive forward, turn, handbrake drift, flip with a ramp and press R. Expected: all behave; no console errors.
- [ ] **Step 7:** Commit `feat: drivable raycast car`.

### Task 5: Test track and chase camera

**Files:**
- Create: `src/scene/TestTrack.tsx`, `src/camera/ChaseCamera.tsx`, `src/camera/chase.ts`
- Test: `src/camera/chase.test.ts`
- Modify: `src/App.tsx` (Physics + TestTrack + Car + ChaseCamera)

**Interfaces:**
- Produces: `chaseFov(speedKmh: number): number` (60 at 0 → 78 at ≥ 200, linear)
- Produces: `<ChaseCamera target={carRef} />` (behind 6 m, up 2.2 m, smooth follow, FOV from `chaseFov`)

- [ ] **Step 1: Failing tests:** `chaseFov(0)` → 60; `chaseFov(200)` → 78; `chaseFov(400)` → 78.
- [ ] **Step 2-4:** FAIL → implement → PASS.
- [ ] **Step 5:** `TestTrack`: 400 x 400 m ground with a grid texture (to read speed), a closed loop of cones (~1.2 km), one ramp, one tight hairpin, one long straight.
- [ ] **Step 6:** Browser check: camera follows smoothly, FOV widens on the straight.
- [ ] **Step 7:** Commit `feat: test track and chase camera`.

### Task 6: Tuning panel and HUD

**Files:**
- Create: `src/debug/TuningPanel.tsx`, `src/ui/Speedometer.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `CAR_TUNING` (made live-editable by passing a tuning object into `Car` as a prop)
- Produces: `<Speedometer kmh={number} />`; leva panel and `<Perf />` only when `import.meta.env.DEV`

- [ ] **Step 1:** Leva sliders for every `CAR_TUNING` field; `Car` reads the live values each frame.
- [ ] **Step 2:** Speedometer bottom-right (km/h, integer).
- [ ] **Step 3:** Browser check: moving a slider changes handling instantly; FPS ≥ 60 shown by r3f-perf; `npm run build` exits 0 and the panel is absent in `npm run preview`.
- [ ] **Step 4:** Commit `feat: live tuning panel and speedometer`.

### Task 7: Playtest and tune with the user

- [ ] **Step 1:** Run `npm run dev`; share the local link with the user; screenshot via the browser pane.
- [ ] **Step 2:** User drives; collect feedback in their words (too slippery / too heavy / turns too much, etc.).
- [ ] **Step 3:** Adjust values via the panel, then copy the agreed numbers into `CAR_TUNING` defaults; keep Task 3 tests green (update expected numbers only where the user approved new defaults).
- [ ] **Step 4:** Repeat until the user says driving is fun. Phase 1 is done only then.
- [ ] **Step 5:** Commit `tune: phase 1 handling defaults`.
