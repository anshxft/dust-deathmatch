# Deploying Dust Deathmatch (free tiers)

Two pieces: the **game** (static site → Vercel) and the **chain server** (Node → Render). Do the server first, you need its URL for the game.

The private key goes **only** in the host's secret environment settings. Never commit it, never put it in a `VITE_*` variable (those are baked into the public JS).

## 1. Chain server on Render

1. Push this repo to GitHub (private repo is fine).
2. Go to https://render.com → sign up with GitHub.
3. **New → Web Service** → pick the repo.
4. Settings:
   - Root Directory: `contracts`
   - Runtime: Node
   - Build Command: `npm ci && npm run compile`
   - Start Command: `npm run server:sepolia`
   - Instance type: Free
5. **Environment** → add:
   | Key | Value |
   |---|---|
   | `PRIVATE_KEY` | the test wallet key (Secret) |
   | `SEPOLIA_RPC_URL` | optional, e.g. an Infura/Alchemy Sepolia URL |
   | `HOST` | `0.0.0.0` |
   | `DUSTLOOT_ADDRESS` | `0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219` |
   | `DUSTVAULT_ADDRESS` | `0x2E3CE9a96d38E46304E817A4aF5f27960Af12a17` (daily vault; omit to disable `/vault`) |
   | `DUSTARENA_ADDRESS` | `0x014da3D94f7ea8f0CeA52eb8F4F432D413Cf408F` (sealed crates and match rewards; omit to disable `/arena`) |
   | `BLACKMARKET_ADDRESS` | `0x2a7Fd86D0b92d3201756E943d5CC3B2387fd7456` (black market; needs `DUSTARENA_ADDRESS`) |
   | `ALLOWED_ORIGINS` | your Vercel URL, e.g. `https://dust-deathmatch.vercel.app` (fill after step 2, then redeploy) |
   | `MAX_MATCHES_PER_HOUR` | optional, default 20 |
   | `MAX_CRATES_PER_MATCH` | optional, default 16 |
   | `RATE_LIMIT_PER_MIN` | optional, default 30 |
   Render sets `PORT` itself.
6. **Settings → Health Check Path**: `/health`.
7. Deploy. Open `https://<name>.onrender.com/health` → should show `ok: true` and the contract address.

Note: free Render services sleep after ~15 min idle; the first request then takes ~1 minute. Open `/health` before recording or judging.
Railway works the same way (Root `contracts`, same build/start commands, same variables).

## 2. Game on Vercel

1. https://vercel.com → sign up with GitHub → **Add New → Project** → pick the repo.
2. Framework preset: Vite (auto). Root directory: repo root. Build: `npm run build`, output `dist` (defaults).
3. **Environment Variables**: `VITE_CHAIN_API` = `https://<name>.onrender.com` (no trailing slash needed).
4. Deploy. Copy the Vercel URL into Render's `ALLOWED_ORIGINS`, save, and let Render redeploy.

## 3. Check

- Open the Vercel URL, play a match, open a crate. The verify screen should link Sepolia Etherscan transactions.
- Keep the test wallet topped up with Sepolia ETH from a faucet. Caps above limit spend if the URL gets public traffic.
