import { useState } from 'react'
import { BlackMarket } from './BlackMarket'
import { ChevronIcon, LockIcon } from './icons'
import { RewardsVault } from './RewardsVault'
import { VaultPanel } from './VaultPanel'

const TABS = [
  { id: 'rewards', label: 'Rewards' },
  { id: 'market', label: 'Black market' },
  { id: 'daily', label: 'Daily' },
] as const
type Tab = (typeof TABS)[number]['id']

/**
 * The Zama vault: match rewards, the black market and the daily vault behind one card.
 * Once opened, all three stay mounted, so an offer in flight survives a tab switch or closing the card.
 */
export function VaultCard({ open, onOpen }: { open: boolean; onOpen: (open: boolean) => void }) {
  const [used, setUsed] = useState(false)
  const [tab, setTab] = useState<Tab>('rewards')
  /** Bumped after each offer: the rewards tab reloads and locks again, its old number is out of date. */
  const [offers, setOffers] = useState(0)

  const toggle = () => {
    onOpen(!open)
    setUsed(true)
  }

  return (
    <section data-vault={open ? 'open' : 'closed'} className={`glass flex min-h-0 flex-col self-end overflow-hidden ${open ? 'w-full' : 'shrink-0'}`}>
      <button type="button" aria-expanded={open} onClick={toggle} className="flex w-full shrink-0 items-center gap-2 px-3 py-1.5 text-left text-base font-bold uppercase tracking-wide hover:bg-white/5">
        <LockIcon size={18} className="text-fhe" />
        <span className="flex-1 pr-2">Zama vault</span>
        <ChevronIcon open={open} size={18} className="text-white/60" />
      </button>
      {used && (
        <div className={open ? 'flex min-h-0 flex-col' : 'hidden'}>
          <p className="shrink-0 px-3 text-xs text-white/55">
            <span className="text-fhe">Yellow</span> is encrypted on-chain. Built with Zama FHEVM, on the Sepolia test network.
          </p>
          <div className="mt-2 flex shrink-0 gap-1 border-b border-white/10 px-2" aria-label="Vault sections">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => setTab(id)}
                className={`flex-1 border-b-[3px] py-1.5 text-sm font-bold uppercase tracking-wider transition-colors ${tab === id ? 'border-fhe text-white' : 'border-transparent text-ink/60 hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 overflow-y-auto p-2">
            <div hidden={tab !== 'rewards'}>
              <RewardsVault key={offers} />
            </div>
            <div hidden={tab !== 'market'}>
              <BlackMarket onSettled={() => setOffers((n) => n + 1)} />
            </div>
            <div hidden={tab !== 'daily'}>
              <VaultPanel />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
