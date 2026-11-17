# Ghost Highway: Design Doc

Date: 2026-11-16
Status: SUPERSEDED on 2026-11-17 by `2026-11-17-dust-deathmatch-design.md` (racing dropped for the Zama program)
Name: "Ghost Highway" is a working name; it can change.

## 1. Kya aur kyun

Ek browser racing game jo link kholte hi chalne lage, aur realistic dikhe: raat ka sheher, geeli sadak, lights ki reflections.

Twist: har player ki best race ek **ghost gaadi** ban jaati hai. Jab aap race karte ho, to track par hazaaron asli players ke chamakte ghosts saath daudte hain, aur lagta hai poori duniya ek saath race kar rahi hai. Pehli baar khelne wale ko yahi cheez chaunkayegi.

Arc chain ka kaam: lap time aur ghost ka record chain par rehta hai. Isse leaderboard par bharosa ho sakta hai, aur aapki ghost hamesha ke liye highway ka hissa ban jaati hai. Yahi player ki "contribution" hai.

Kyun: ye user ka pehla game hai, aur maksad hai ki log ise pasand karein aur ye mehnat se bana hua lage. Bada "best" game (Unreal mein, full realistic) baad mein banega.

## 2. Goals

- Link kholo aur 10 second ke andar race shuru ho jaye. Koi download, login ya wallet nahi chahiye.
- Pehle 30 second mein "wow" lage: lighting, reflections, speed ka ehsaas, aur ghosts ki nadi.
- Gaadi chalane mein mazaa aaye: realistic jaisi feel, lekin khelne mein maafi dene wali (forgiving).
- PC aur phone dono par chale. Device dekh ke graphics quality apne aap set ho.
- Ghost aur lap record Arc par jaye, lekin player ko chain mehsoos na ho.

## 3. Non-goals (v1 mein nahi)

- Live multiplayer (sab ek saath real-time). Ghosts recorded hote hain, live nahi.
- Kai tracks ya kai gaadiyan. v1 mein 1 track aur 1-2 gaadiyan.
- Open world, story, ya GTA jaisa sheher ghoomna.
- Gaadi customization aur shop.
- Token, NFT, ya "earn" wala koi system.

## 4. Anti-goals (agar ye hua to fail maana jayega, chahe game chal raha ho)

- Khelne se pehle wallet connect, signup ya gas pay karna pade.
- Phone par game atke, ya 30 FPS se neeche chale.
- Gaadi ki handling frustrating ho, chahe graphics kitne bhi achhe hon.
- Graphics mix-match lagein (alag-alag style ke assets).
- Kisi existing game ki copy lage (naam, gaadiyan, track, look).

## 5. Constraints

- **Platform:** browser. WebGPU jahan mile, warna WebGL fallback.
- **Devices:** gaming PC (target: user ka RTX 3050 laptop) par high quality 60 FPS, mid-range phone par low quality 30+ FPS.
- **Assets:** sirf CC0 ya khud banaye hue (Kenney, Quaternius, Poly Haven, free sound libraries). User ke Fab assets (Ready Map Vol 2, AdaptivePathfindingSystem) use nahi honge: wo sirf Unreal format mein hain aur un par "Allows usage with AI: No" hai.
- **Brands:** koi asli car brand, logo ya modelling nahi. Gaadiyan apne design ki hongi.
- **Folder:** sirf `C:\Users\alanl\OneDrive\Desktop\arc game`. `near hackathon` / `sooth` ko kabhi touch nahi karna.
- **OneDrive:** ye folder OneDrive mein hai. `node_modules` sync ko slow kar sakta hai. Zarurat padi to project OneDrive ke bahar shift karenge.

## 6. Approaches (jo socha gaya)

| Raasta | Fayda | Nuksaan |
|---|---|---|
| **A. Three.js / React Three Fiber + Rapier** (chuna gaya) | User ke react-kit mein pehle se hai; post-processing tools strong; WebGPU + WebGL fallback; sab code mein, isliye Claude poora bana aur test kar sakta hai | Visual editor nahi; scene code se banta hai |
| B. Babylon.js | Physics aur WebGPU built-in | Existing setup Three.js ka hai; effects ke tools kam |
| C. Unity / Godot web export | Visual editor | Web build bhaari, phone par slow; editor ka kaam user ko karna padta |
| (Pehle hata diya) Unreal | Sabse realistic; user ke Fab assets chalte | Browser mein nahi chalta; editor-heavy; kai mahine |

User ne **A** chuna, kyunki ye unke setup mein pehle se hai aur Claude ise end-to-end bana sakta hai.

## 7. User ke faisle (jaise unhone kiye)

- Pehla game Arc wala hoga. Bada full-realistic game baad mein.
- Genre: car racing, realistic high graphics.
- PC aur phone dono.
- Tech: raasta A.
- Fab assets is game mein nahi.

## 8. Claude ke calls (user check kar le)

- Track: raat ka neon sheher, geeli sadak. Ek hi track jo bahut polished ho.
- Handling: "sim-cade", yaani realistic weight aur grip, lekin drift aur recovery aasaan.
- Ghost data: race ki position/rotation ~20 baar per second record hogi, compress karke ek chhoti file banegi. Poori file chain par nahi jayegi; chain par sirf lap time, player address aur file ka hash jayega. File ek normal backend storage mein rahegi (jaise Supabase).
- Ek race mein ek saath max ~200-500 ghosts dikhenge (device ke hisaab se), baaki leaderboard mein.
- Tech stack: Vite + React + TypeScript + React Three Fiber + `@react-three/rapier` + `@react-three/postprocessing` + Howler. Project react-kit se copy karke banega.

## 9. Build ka order (phases)

1. **Driving feel prototype:** ek gaadi, saada test track. Handling tab tak tweak karenge jab tak chalane mein mazaa na aaye. User khel ke feedback dega. Ye sabse zaroori phase hai.
2. **Night city track + graphics:** track model, HDRI lighting, geeli sadak ki reflections, bloom, motion blur, baarish. Saath mein PC aur phone ke quality presets.
3. **Lap system + local ghost:** start/finish, lap time, aur apni pichhli best race ka ghost.
4. **Shared ghosts:** backend par ghost upload/download, leaderboard, aur track par bahut saare ghosts.
5. **Arc integration:** lap record chain par. Wallet aur gas player se chhupe rahenge (section 10 dekho).
6. **Polish:** engine aur tyre ki awaaz, menu, phone ke touch controls, loading screen, aur pehle 30 second ka "wow" moment.
7. **Launch:** deploy (jaise Vercel), aur share karne layak link.

Har phase ke end mein game chalne layak hoga, aur user khel ke dekh sakega.

## 10. Khule sawaal (user ka jawab chahiye)

- **Deadline (jawab mil gaya):** koi deadline nahi hai. Har phase ko poora polish karke hi aage badhenge; jaldbaazi mein quality nahi kategi.
- **Chain ka kharcha (jawab mil gaya):** user ka koi kharcha nahi hona chahiye. Isliye records **Arc testnet** par jayenge: game ka ek sponsor wallet sabki taraf se pay karega, aur use free faucet ke test USDC se bhara jayega. Player ko wallet ya gas kuch nahi dikhega. Seemaayein: testnet kabhi reset ho sakta hai, aur faucet ki daily limit hoti hai. Isliye ghost files aur leaderboard ki asli copy backend mein bhi rahegi. Mainnet par shift karna baad ka faisla hai, aur usme kharcha aayega.
- **Baaki sab bhi free tier par:** hosting (jaise Vercel) aur backend (jaise Supabase) ke free plans. Agar game itna chal gaya ki free limit cross ho, tab user se poochh ke hi aage badhenge.

## 11. Builder par chhoda gaya

- Gaadi ki physics ke exact numbers (tuning playtest se aayegi).
- Ghost file ka exact format aur compression.
- Backend ka exact choice aur schema.
- Smart contract ka structure (Arc phase mein `use-arc` skill / Arc Studio ke saath).
- Cheating rokne ka tareeka: v1 mein basic checks (lap time sahi range mein, ghost path track par). Pakka server-side verification baad mein.
