# Dust Deathmatch: Design Doc

Date: 2026-11-17
Status: draft, approval pending
Supersedes: `2026-11-16-ghost-highway-design.md` (racing game, dropped for the Zama program)
Working name: "Dust Deathmatch" (final name later)

## 1. Kya aur kyun

Browser mein chalne wala, CS2 se *inspired* first-person shooter. Sab kuch apna: naam, map, characters, look. Ek purana western shehar jahan hawa mein dhool udti rehti hai, lekin haath mein modern guns. Deathmatch mode: aap vs 9-11 "pro bots", marne par 5 second mein respawn.

Chain ka kaam (Zama FHE, Ethereum Sepolia):
- **Mystery crates:** map par crates girte hain. Andar kya hai, ye chain par encrypted rehta hai. Odds sabko pata hote hain aur provable hote hain, lekin kholne se pehle koi, server bhi, nateeja nahi jaanta.
- **Secret bounty:** har kuch minute mein chain ki fair randomness se ek player chupke se bounty ban jaata hai. Sirf hints milte hain. Use maaro to bonus.
- Match ke end mein sab reveal hota hai, aur koi bhi verify kar sakta hai ki sab fair tha.

Agar ye sab public hota to sab rare crate aur bounty ke peeche bhaagte, aur game toot jaata. Ye Zama ke test ("public state par game toote") ko pass karta hai.

Kyun: Zama Developer Program Season 5, Confidential Gaming ([link](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming)). Inaam 5,000 cUSDT (top 3). Deadline **14 Dec 2026, 23:59 AOE**. Saath hi user ka maksad: game sach mein mazedaar ho aur mehnat se bana lage.

## 2. Zama ki zaroori shartein (submission)

- Game Zama Protocol par bana ho, **Sepolia testnet** par deploy ho, aur poora ek match end-to-end khela aur verify kiya ja sake.
- Smart contract + frontend + saaf documentation.
- **3 minute video pitch, jisme user khud camera par ho.** AI video ya AI awaaz nahi.
- Project ka ek X post.
- Judging: gameplay/UX, confidentiality design, fairness (randomness chain par aur verifiable), end-to-end functionality, demo quality, code quality (clean, tested, documented).

## 3. Goals

- Link kholo aur 15 second ke andar match mein ho. Practice ke liye wallet nahi chahiye. Chain wala hissa (crates/bounty record) sponsor wallet se chalega, player se kuch nahi maangega.
- Gun feel CS jaisi tight: recoil pattern, headshot, hit marker, aawaz.
- Bots "pro" lagein: map samjhein, cover lein, smoke use karein, insaan jaisi reaction speed se aim karein. Cheater jaise nahi.
- Western dhool wala look jo pehli nazar mein yaad reh jaye.
- PC par 60 FPS (target: user ka RTX 3050 laptop). Phone par chale, halki settings ke saath (phone controls basic).

## 4. Non-goals (14 Dec tak nahi)

- Bomb plant/defuse mode (baad mein, multiplayer ke saath).
- Real-time multiplayer (baad mein, agar game sahi laga).
- Kai maps. Sirf ek map.
- Shop, skins, ranking system.
- Token, NFT, earn.

## 5. Anti-goals (ye hua to fail)

- CS2 ki copy lage (naam, Dust2 jaisa map, characters, guns ka look, sounds).
- Bots bewakoof ya wallhack wale lagein.
- Chain ki wajah se game atke ya ruke. Chain ka kaam background mein ho.
- Khelne se pehle wallet, signup ya gas maange.
- Video mein game adhoora lage.

## 6. Constraints

- Folder: `C:\Users\alanl\OneDrive\Desktop\arc game`. `near hackathon` / `sooth` kabhi touch nahi.
- Kharcha zero: Sepolia test ETH faucet se, hosting aur server free tier par.
- Wallet: user ka existing EVM test wallet. Key sirf `.env` mein, user ne khud daali; `.env` gitignored. Claude key nahi padhega.
- Assets: CC0 ya self-made (Quaternius, Kenney, Poly Haven, Freesound/Sonniss), animations Mixamo se. User ke Fab assets nahi.

## 7. Approaches (jo socha gaya)

| Raasta | Kyun chuna / chhoda |
|---|---|
| **Real-time FPS + chain par encrypted crates/bounty, bots server par** (chuna) | CS jaisi feel; Zama ke suggested examples (mystery box, private randomness) se seedha match; bots ka plan browser se chhupa |
| Turn-based fog of war tactical | Zama ke liye strong, lekin real-time shooting ki feel nahi |
| Bomb mode vs bots | Bots ko team plan karna padta (mushkil AI); chupi cheez sirf bots ka plan, judges ko kam zaroori lagega |
| Racing (Ghost Highway) | Zama ka test fail: lap time chhupane ki zarurat nahi; real-time racing chain par nahi |

## 8. User ke faisle

- CS2-inspired, sab apna, feel badhiya.
- Pehle pro bots, real-time multiplayer baad mein agar sahi laga.
- Deathmatch, 10-12 players, 5 second respawn.
- Western, dhool udti rahe, old-time feel, modern guns.
- Graphics achhe; PC aur phone dono.
- Same test wallet jo pehle se hai.

## 9. Claude ke calls (user check kar le)

- **Map:** chhota western shehar: saloon, sheriff office, paani ki tanki, toota train station, windmill, main road; galiyan, chhatein, khidkiyan.
- **Look:** dhalti shaam ki sunehri roshni, lambi parchhaiyan, garam purani-photo tone; hawa ke saath dhool ki parat, tumbleweed, goli/kadam se zameen ki dhool.
- **Guns (v1):** 1 rifle, 1 pistol, 1 sniper, smoke, flash. Crates se rare variants.
- **Match:** 10 minute ya 30 kills, jo pehle ho.
- **Tech:** Vite + React + TypeScript + React Three Fiber + Rapier + three-mesh-bvh (hit detection) + recast-navigation (bots) + post-processing; bot server Node + WebSocket (Colyseus ya plain `ws`); contracts Zama FHEVM Hardhat template + OpenZeppelin Confidential Contracts; browser mein Zama Relayer SDK.
- **Chain flow:** match shuru par contract crate contents aur bounty order encrypted random se banata hai. Crate khulne par sirf us crate ka nateeja reveal hota hai. Match end par poora reveal aur verify. Server sponsor wallet se transactions bhejta hai.

## 10. Build ka order

1. **Movement + shooting core:** FPS controller, ek gun, test room, recoil, hit detection, hit marker.
2. **Western map v1:** blockout se layout, phir assets, lighting, dhool. PC/phone quality presets.
3. **Bots:** navmesh, ghoomna, ladna, cover, aim tuning. Bot server.
4. **Deathmatch loop:** spawn/respawn, score, timer, HUD, kill feed.
5. **Zama contracts:** encrypted crates + bounty + reveal/verify, tests, Sepolia deploy.
6. **Game ↔ chain jodna:** crates aur bounty game mein, end-of-match "verify" screen.
7. **Polish:** guns ki awaaz aur feel, animations (Mixamo), menu, loading, phone controls.
8. **Submission:** README/docs, deploy (Vercel + free server), video script (user record karega), X post. **Target: 10 Dec tak feature-complete**, 4 din buffer.

Har step ke baad game chalne layak hoga aur user khel ke dekh sakega.

## 11. Khule sawaal

- Koi nahi, jo design rokta ho. Sponsor wallet ke liye user ka existing test wallet chalega.

## 12. Builder par chhoda gaya

- Recoil patterns, bot difficulty ke exact numbers (playtest se).
- Crate odds ke exact percentages.
- Contract ka exact structure aur FHE operations (Zama docs ke hisaab se).
- Bot server hosting ka exact free provider.
- Mid-match crate open ka latency handle karna (khulte waqt animation, taaki chain ka wait chhup jaye).
