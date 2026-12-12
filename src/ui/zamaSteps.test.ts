import { describe, expect, it } from 'vitest'
import { DECRYPT_STEPS, OFFER_STEPS, stepStates, VAULT_STEPS } from './zamaSteps'

describe('stepStates', () => {
  it('marks earlier steps done, the running one active and the rest to do', () => {
    expect(stepStates(DECRYPT_STEPS, 'permit')).toEqual(['done', 'active', 'todo'])
    expect(stepStates(OFFER_STEPS, 'seal')).toEqual(['active', 'todo', 'todo'])
    expect(stepStates(VAULT_STEPS, 'open')).toEqual(['done', 'done', 'active'])
  })

  it('leaves everything to do for a step it does not know', () => {
    expect(stepStates(VAULT_STEPS, 'permit')).toEqual(['todo', 'todo', 'todo'])
  })
})
