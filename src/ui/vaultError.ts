/** What the player reads when a vault call fails: short plain sentences only, never a stack or a raw provider error. */
export function vaultError(e: unknown): string {
  const m = String((e as Error)?.message ?? e)
  if (/fetch|network|timeout|timed out|econn|failed to load/i.test(m)) return 'The chain server or Zama relayer did not answer. Try again in a moment.'
  if (/reject|denied|cancel/i.test(m)) return 'The request was cancelled.'
  const plain = m.length <= 90 && !/0x|error|exception|[{}\n]/i.test(m)
  return plain ? m : 'Something went wrong. Please try again.'
}
