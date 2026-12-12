/** The real stages behind each Zama action, in order. A screen advances only when the code reaches the next one. */
export const DECRYPT_STEPS = [
  { id: 'load', label: 'Load Zama', hint: 'Loading the Zama encryption kit in this browser' },
  { id: 'permit', label: 'Sign', hint: 'Your key signs a one-day permit for a throw-away key' },
  { id: 'open', label: 'Open', hint: 'The Zama key network re-locks it for you; this browser opens it' },
] as const

export const OFFER_STEPS = [
  { id: 'seal', label: 'Seal', hint: 'Encrypting your offer in this browser, with a proof' },
  { id: 'chain', label: 'Compare', hint: 'The contract compares two locked numbers, about a minute' },
  { id: 'open', label: 'Open', hint: 'Opening the price and what you paid, for you only' },
] as const

export const VAULT_STEPS = [
  { id: 'sign', label: 'Sign', hint: 'Your key signs the request' },
  { id: 'chain', label: 'Draw', hint: 'Zama randomness draws on-chain, about 20 to 60 seconds' },
  { id: 'open', label: 'Open', hint: 'Opening your coins in this browser' },
] as const

export const CRATE_STEPS = [
  VAULT_STEPS[0],
  { id: 'chain', label: 'Draw', hint: 'The chain draws your crate and the Zama key network proves the tier' },
  VAULT_STEPS[2],
] as const

export type DecryptStep = (typeof DECRYPT_STEPS)[number]['id']
export type OfferStep = (typeof OFFER_STEPS)[number]['id']
export type VaultStep = (typeof VAULT_STEPS)[number]['id']
export type StepState = 'done' | 'active' | 'todo'

/** Where each step stands when `current` is the one running. An unknown step leaves all of them to do. */
export function stepStates(steps: ReadonlyArray<{ id: string }>, current: string): StepState[] {
  const at = steps.findIndex((s) => s.id === current)
  return steps.map((_, i) => (at < 0 || i > at ? 'todo' : i < at ? 'done' : 'active'))
}
