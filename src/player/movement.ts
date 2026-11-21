export const MOVE = {
  runSpeed: 7.5,
  sprintSpeed: 11.0,
  aimSpeed: 4.2,
  walkSpeed: 3.6,
  crouchSpeed: 2.7,
  proneSpeed: 1.1,
  accel: 40,
  airAccel: 6,
  friction: 60,
  counterStrafe: 80,
  jumpSpeed: 7.0,
  gravity: 20,
  eyeStand: 1.65,
  eyeCrouch: 1.1,
  eyeProne: 0.45,
}

/** Horizontal velocity step. `wish` is a world-space direction with length 0..1. */
export function nextVelocity(
  vel: [number, number],
  wish: [number, number],
  onGround: boolean,
  maxSpeed: number,
  dt: number,
): [number, number] {
  const wishLen = Math.hypot(wish[0], wish[1])
  if (!onGround && wishLen < 1e-6) return [vel[0], vel[1]]

  const scale = wishLen > 1e-6 ? (maxSpeed * Math.min(wishLen, 1)) / wishLen : 0
  const target: [number, number] = [wish[0] * scale, wish[1] * scale]

  // counter-strafe: pushing against your own motion brakes harder than just letting go
  const opposing = wish[0] * vel[0] + wish[1] * vel[1] < 0
  const groundRate = wishLen < 1e-6 ? MOVE.friction : opposing ? MOVE.counterStrafe : MOVE.accel
  const rate = onGround ? groundRate : MOVE.airAccel
  const dx = target[0] - vel[0]
  const dz = target[1] - vel[1]
  const dist = Math.hypot(dx, dz)
  if (dist < 1e-9) return [vel[0], vel[1]]

  const step = Math.min(rate * dt, dist)
  const next: [number, number] = [vel[0] + (dx / dist) * step, vel[1] + (dz / dist) * step]

  const s = Math.hypot(next[0], next[1])
  const cap = onGround ? maxSpeed : Math.max(maxSpeed, Math.hypot(vel[0], vel[1]))
  return s > cap ? [(next[0] / s) * cap, (next[1] / s) * cap] : next
}
