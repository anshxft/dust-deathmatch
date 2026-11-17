# Step 2A: Grey-box Western Town - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A playable grey-box (untextured) western town replacing the test room, laid out for 10-12 player deathmatch, so the user can judge flow before any art.

**Architecture:** The map is data: `src/map/` holds pure functions that turn building definitions into axis-aligned boxes (walls with door/window gaps, floors, stairs). One component renders every box as a fixed Rapier collider + mesh inside the `world` group (so hitscan already works). Spawn points live in the same data and are tested against the boxes.

**Spec:** `docs/specs/2026-11-17-dust-deathmatch-design.md` (section 9 map, section 10 step 2). Art, lighting and dust are Step 2B.

## Global Constraints

- Original layout; nothing modelled on any CS map (no Dust2-style layout).
- Town ~120 x 120 m, closed by rock walls; no player can leave or see the void.
- Every building interior reachable; 2-storey buildings reachable by stairs (no ladders).
- 12+ spawn points, none inside geometry, spread across the map.
- 60 FPS on the user's RTX 3050 laptop.
- Never touch `C:\Users\alanl\near hackathon`.

## Review Focus

1. Spawn point inside a wall or floor → player stuck. (Task 2 test)
2. Door gap narrower than the player capsule (0.7 m) → can't enter. (Task 1 test)
3. Stairs too steep for autostep (step > 0.4 m) → can't climb. (Task 1 test)
4. Gaps in the boundary → fall out of the world. (Task 2 test: boundary closed on 4 sides)
5. Too many draw calls → FPS drop. (Task 3: one material per colour, check r3f-perf)

---

### Task 1: Building generator

**Files:** Create `src/map/building.ts`; Test `src/map/building.test.ts`

**Interfaces:**
- Produces: `type Solid = { pos: [number, number, number]; size: [number, number, number]; color: string }` (axis-aligned, centre position)
- Produces: `type BuildingDef = { x: number; z: number; w: number; d: number; floors: 1 | 2; doors: Array<{ side: Side; at: number }>; windows?: Array<{ side: Side; at: number; floor: 0 | 1 }>; color: string }` (`Side = 'n' | 's' | 'e' | 'w'`, `at` = offset from side centre)
- Produces: `buildBuilding(def: BuildingDef): Solid[]` (walls split around 1.4 x 2.3 m doors and 1.2 x 1.0 m windows; floor height 3.2 m; interior stairs to floor 2; roof)
- Produces: `stairs(x: number, z: number, dirZ: 1 | -1, rise: number, width: number, color: string): Solid[]` (0.2 m steps, 0.3 m deep)
- Produces: `overlaps(a: Solid, b: { pos; size }): boolean`

- [ ] Tests: no solid overlaps a 0.7 x 1.8 m capsule box in each doorway; every step rise ≤ 0.2 m; 2-floor building has a floor slab at y≈3.2; 1-floor building has none.
- [ ] FAIL → implement → PASS → commit `feat: grey-box building generator`.

### Task 2: Town layout and spawns

**Files:** Create `src/map/town.ts`; Test `src/map/town.test.ts`

**Interfaces:**
- Produces: `TOWN_SOLIDS: Solid[]`, `TOWN_SPAWNS: Array<{ pos: [number, number, number]; yaw: number }>`, `TOWN_BOUNDS = { minX, maxX, minZ, maxZ }`
- Layout: 14 m main street N–S; west row (saloon 2F, general store, bank, stable); east row (sheriff office, hotel 2F, barber, telegraph); 4 m back alleys; water tower (sniper perch, stairs) at north; train platform + 2 wagon cars + rails on the east edge; windmill yard on the west edge; crates/wagons/barrels as cover; 8 m rock boundary.

- [ ] Tests: ≥ 12 spawns; no spawn capsule overlaps any solid; all spawns inside bounds; boundary closed on four sides; no two spawns within 8 m.
- [ ] FAIL → implement → PASS → commit `feat: grey-box western town layout`.

### Task 3: Render the town

**Files:** Create `src/map/TownMap.tsx`; Modify `src/App.tsx`

- [ ] Each solid → fixed cuboid collider + mesh in `<group name="world">`; one material per colour. Player spawns at `TOWN_SPAWNS[0]`; dummies along the main street.
- [ ] `npx tsc -b` clean, `npm run build` exit 0, ≥ 60 FPS.
- [ ] Browser walkthrough + screenshot. Commit `feat: town replaces test room`.

### Task 4: Layout playtest with the user

- [ ] User walks and fights dummies; adjust `town.ts` from feedback; tests stay green. Done when the user approves.
