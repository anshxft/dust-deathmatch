import { describe, expect, it } from 'vitest'
import { checkOffer, defaultOffer } from './offer'

describe('black market offer', () => {
  it('starts in the middle of the hidden price range of the chosen badge', () => {
    expect([30, 80, 200].map(defaultOffer)).toEqual([62, 112, 232])
  })

  it('refuses an offer that can never win', () => {
    expect(checkOffer('60', 80)).toEqual({ ok: false, hint: 'Below 80 the dealer never sells.' })
  })

  it('refuses anything that is not a whole positive number', () => {
    for (const bad of ['', '0', '-5', '12.5', 'abc']) expect(checkOffer(bad, 30).ok).toBe(false)
  })

  it('says when the offer is above every possible price', () => {
    expect(checkOffer('93', 30)).toEqual({ ok: true, hint: 'Enough for any price, if you have the coins.' })
  })

  it('accepts an offer inside the range', () => {
    expect(checkOffer('62', 30)).toEqual({ ok: true, hint: 'The secret price is between 30 and 93.' })
  })
})
