import { connectChain, useChain } from '../chain/chainStore'

// kept to what a judge needs without opening the README
const WHY = [
  'If crate contents were public, rivals would know your loot before you use it.',
  'If the bounty were public, everyone would hunt the marked player at once.',
  'If balances were public, anyone could see who is rich.',
]

/** The lobby's live/offline line, above Start: what a match started now will and will not record. */
export function ChainStatus() {
  const mode = useChain((s) => s.mode)
  const waking = useChain((s) => s.waking)
  const reason = useChain((s) => s.offlineReason)
  const color = mode === 'online' ? 'text-success' : 'text-warn'
  return (
    <div className="mb-2 text-sm short:mb-0 short:w-full" aria-live="polite">
      <div className={`flex items-center gap-2 font-bold ${color}`}>
        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full bg-current ${mode === 'checking' ? 'animate-pulse' : ''}`} />
        <span className="flex-1">
          {mode === 'online' ? 'Zama FHE · Sepolia live' : mode === 'checking' ? (waking ? 'Waking the chain server, can take a few minutes' : 'Connecting to the chain') : 'Offline practice'}
        </span>
        {mode === 'offline' && (
          <button type="button" className="btn-quiet px-2 py-0.5 text-sm" onClick={() => void connectChain()}>
            Retry
          </button>
        )}
      </div>
      {mode === 'offline' && <p className="text-ink/70">{reason ? `The ${reason.replace(/^the /i, '')}. ` : ''}A match played now is not recorded on-chain.</p>}
      {mode === 'checking' && <p className="text-ink/70 short:hidden">Wait for green to have crates and rewards recorded on-chain.</p>}
      <details className="short:hidden">
        <summary className="cursor-pointer text-fhe underline decoration-dotted underline-offset-2">Why FHE matters here</summary>
        <ul className="mt-1 space-y-0.5 text-ink/75">
          {WHY.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>
    </div>
  )
}
