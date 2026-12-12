import { PRICE_SPREAD } from '../chain/market'

/** The dealer's price is floor + 0..PRICE_SPREAD-1, drawn on-chain. These help the player pick an offer that can win. */
export const defaultOffer = (floor: number): number => floor + PRICE_SPREAD / 2

export function checkOffer(text: string, floor: number): { ok: boolean; hint: string } {
  const value = Number(text)
  const top = floor + PRICE_SPREAD - 1
  if (!Number.isInteger(value) || value < 1) return { ok: false, hint: 'Enter a whole number of coins.' }
  if (value < floor) return { ok: false, hint: `Below ${floor} the dealer never sells.` }
  if (value >= top) return { ok: true, hint: 'Enough for any price, if you have the coins.' }
  return { ok: true, hint: `The secret price is between ${floor} and ${top}.` }
}
