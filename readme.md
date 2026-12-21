# Rift Relics

**Win a card. Reveal its rarity. Fight with it, or sell it.**

### ▶ Play now: [rift-relics.vercel.app](https://rift-relics.vercel.app/)

Needs a Solana wallet (Phantom, Solflare or Backpack) set to **devnet**, plus test SOL from [faucet.solana.com](https://faucet.solana.com).

Rift Relics is a real-time card battler on Solana devnet built with the MagicBlock stack. You beat the computer on an Ephemeral Rollup with zero fees and no wallet pop-ups. MagicBlock VRF reveals your victory card's rarity. That rarity has a measurable value: equip the card and your win rate goes up, or list it in the Victory Market and earn SOL. Every sale pays a royalty to the player who originally won the card.

[![Program on devnet](https://img.shields.io/badge/devnet-program%20live-14F195?logo=solana)](https://explorer.solana.com/address/7ikpaNADxnUhvxC39ty9pDwfHpLfgxBvMzkis4yDF1zf?cluster=devnet)
![Anchor 1.0.1](https://img.shields.io/badge/Anchor-1.0.1-blue)
![MagicBlock ER, VRF, Oracle, TEE](https://img.shields.io/badge/MagicBlock-ER%20%C2%B7%20VRF%20%C2%B7%20Oracle%20%C2%B7%20TEE-7f46f0)

![Battle on a MagicBlock Ephemeral Rollup](docs/screenshots/06-battle-rollup.jpg)

## Contents

1. [The game loop](#1-the-game-loop)
2. [Screenshots](#2-screenshots)
3. [Combat maths](#3-combat-maths)
4. [The computer opponent](#4-the-computer-opponent)
5. [Victory cards and VRF maths](#5-victory-cards-and-vrf-maths)
6. [Card value: what rarity is worth in battle](#6-card-value-what-rarity-is-worth-in-battle)
7. [Market economics](#7-market-economics)
8. [Real-time play on the Ephemeral Rollup](#8-real-time-play-on-the-ephemeral-rollup)
9. [Costs per action](#9-costs-per-action)
10. [Online PvP and private moves](#10-online-pvp-and-private-moves)
11. [Live market effects](#11-live-market-effects)
12. [On-chain architecture](#12-on-chain-architecture)
13. [Verification](#13-verification)
14. [Run it yourself](#14-run-it-yourself)
15. [Limits](#15-limits)

## 1. The game loop

```mermaid
flowchart LR
    A[Register<br/>1 signature] --> B[Battle the computer<br/>1 signature, then 0 pop-ups]
    B -->|win| C[Reveal card<br/>MagicBlock VRF]
    B -->|lose| B
    C --> D{Fight or sell?}
    D -->|equip| E[+3 / +6 / +10 HP<br/>next battles]
    E --> B
    D -->|list| F[Victory Market<br/>2.5% vault · 2.5% royalty]
    F -->|buyer equips| E
```

| Step | What happens | Wallet signatures |
|---|---|---|
| Register | Creates your player account and mints a one-of-one SPL card with mint authority revoked | 1 |
| Start a battle | Opens the match and delegates it to the MagicBlock EU Ephemeral Rollup in **one transaction** | 1 |
| Play turns | Signed by a match-scoped session key in the browser. Zero fees | **0** |
| Final blow | The same instruction commits the result and returns the match to Solana | 0 |
| Reveal card | Requests MagicBlock VRF; the callback sets rarity and art | 1 |
| Equip, list or buy | Equip is local; listing and buying are one transaction each | 0 or 1 |

## 2. Screenshots

All screenshots come from the live devnet program at 1440 × 900.

| | |
|---|---|
| ![Home](docs/screenshots/01-home.jpg) **Home.** Connect a devnet wallet and register. | ![Lobby](docs/screenshots/02-lobby.jpg) **Lobby.** Fight the computer, open the market or play online. |
| ![Battle start](docs/screenshots/06-battle-start.jpg) **Round 1 on the rollup.** The equipped Common card adds 3 HP, shown as gold segments (28 HP). | ![Mid battle](docs/screenshots/06-battle-rollup.jpg) **Round 3.** "Last turn confirmed in 597 ms", zero fees, no pop-ups. |
| ![Victory](docs/screenshots/07-victory.jpg) **Victory.** The final blow already committed the result to Solana. | ![Revealed card](docs/screenshots/08-revealed-card.jpg) **VRF reveal.** The new card appears in your collection. |
| ![My cards](docs/screenshots/03-market-my-cards.jpg) **My cards.** Equip a card for battle or set a price. | ![For sale](docs/screenshots/04-market-for-sale.jpg) **For sale.** Floor price, a USD reference from the MagicBlock oracle, and the exact payout split. |
| ![Leaderboard](docs/screenshots/05-leaderboard.jpg) **Leaderboard.** Champions ranked by cards won. | |

## 3. Combat maths

Both fighters choose **Attack** or **Defend** at the same time. Choices resolve together, then both strengths reroll.

### 3.1 Starting state

| Stat | Player | Computer |
|---|---|---|
| Health $H$ | $25 + B$, where $B$ is the equipped card bonus in computer battles (section 6); 25 in PvP | 25 |
| Mana $M$ | 10 | 10 |

### 3.2 Strength roll

Each round every fighter gets an attack strength $A \in \{1,\dots,9\}$ and a defense strength $D = 10 - A$. The program hashes on-chain data with SHA-256 and takes one byte $b \in \{0,\dots,255\}$:

$$A = \begin{cases} b \bmod 10 & \text{if } b \bmod 10 \neq 0 \\ 5 & \text{if } b \bmod 10 = 0 \end{cases}$$

Because $256 = 25 \times 10 + 6$, the residues 0 to 5 occur 26 times and 6 to 9 occur 25 times. Residue 0 maps to 5, so 5 occurs $26 + 26 = 52$ times:

| $A$ | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|
| Byte outcomes | 26 | 26 | 26 | 26 | 52 | 25 | 25 | 25 | 25 |
| Probability | 10.16% | 10.16% | 10.16% | 10.16% | 20.31% | 9.77% | 9.77% | 9.77% | 9.77% |

$$\mathbb{E}[A] = \frac{26(1+2+3+4) + 52 \cdot 5 + 25(6+7+8+9)}{256} = \frac{1270}{256} \approx 4.961, \qquad \mathbb{E}[D] \approx 5.039$$

A fighter sees their own $A$ and $D$ before choosing. The opponent's values are hidden in the UI.

### 3.3 Mana

| Move | Cost | Rule |
|---|---|---|
| Attack | $M \leftarrow M - 3$ | Only allowed when $M \geq 3$ |
| Defend | $M \leftarrow M + 3$ | Always allowed, no cap |

From 10 mana a fighter can attack three times in a row ($10 \to 7 \to 4 \to 1$) and must then defend.

### 3.4 Damage

When fighter $i$ is attacked by fighter $j$:

$$\text{damage}_i = \begin{cases} A_j & \text{if } i \text{ attacks} \\ \max(0,\; A_j - D_i) = \max(0,\; A_j + A_i - 10) & \text{if } i \text{ defends} \end{cases}$$

Health never drops below 0: $H_i \leftarrow \max(0, H_i - \text{damage}_i)$.

| You \ Opponent | Attack | Defend |
|---|---|---|
| **Attack** | You take $A_{opp}$, they take $A_{you}$ | They take $\max(0, A_{you} - D_{opp})$; you take 0 |
| **Defend** | You take $\max(0, A_{opp} - D_{you})$; they take 0 | Nobody takes damage; both gain 3 mana |

**Value of defending.** Over all $9 \times 9$ strength pairs, a defender takes no damage with probability **56.97%**, and expected damage falls from $\mathbb{E}[A] = 4.961$ to

$$\mathbb{E}\big[\max(0, A_j + A_i - 10)\big] = 1.358,$$

a **72.6% reduction**. Defending also restores 3 mana.

### 3.5 Knockouts

| Mode | Simultaneous knockout |
|---|---|
| vs computer | The player wins (the computer's health is checked first) |
| Online PvP | The battle creator wins (original host-first rule) |

## 4. The computer opponent

The computer decides before seeing your move, using its own strength $A_c$, its mana $M_c$, your health $H_p$ and your mana $M_p$:

```
if M_c < 3                          → Defend   (cannot attack)
else if A_c ≥ H_p or M_p < 3        → Attack   (lethal, or you cannot attack back)
else                                → Attack with probability p, otherwise Defend
```

| Situation | Target odds | Exact rule | Exact probability |
|---|---|---|---|
| Strong roll: $A_c \geq 6$ | 85% | $100b < 85 \cdot 256$, so $b \leq 217$ | $218/256 = 85.16\%$ |
| Normal: $A_c < 6$ and $M_c \geq 6$ | 55% | $b \leq 140$ | $141/256 = 55.08\%$ |
| Low mana: $A_c < 6$ and $3 \leq M_c < 6$ | 35% | $b \leq 89$ | $90/256 = 35.16\%$ |

## 5. Victory cards and VRF maths

Each win can be claimed once. `claim_relic` sends a request to the MagicBlock VRF queue **in the same transaction** that marks the win as claimed. If the request fails, the whole transaction rolls back and the win stays claimable. The card account is created sealed. Only the VRF callback, which the program verifies came from the VRF program, can set its rarity and art. A sealed card cannot be listed.

The callback receives 32 random bytes $r_0 \dots r_{31}$.

**Rarity** uses the last byte $r_{31}$:

| Rarity | Byte range | Outcomes | Probability | Battle bonus $B$ |
|---|---|---|---|---|
| Legendary | 0 to 12 | 13 | **5.08%** | +10 HP |
| Rare | 13 to 63 | 51 | **19.92%** | +6 HP |
| Common | 64 to 255 | 192 | **75.00%** | +3 HP |

$$\mathbb{E}[B] = \frac{192 \cdot 3 + 51 \cdot 6 + 13 \cdot 10}{256} = \frac{1012}{256} \approx 3.95 \text{ HP}$$

**Art** (one of 30 characters) uses rejection sampling on the other 31 bytes, so the rarity byte is never reused:

$$\text{art} = r_k \bmod 30, \quad k = \min\{\,i \in [0, 30] : r_i < 240\,\}$$

$240 = 8 \times 30$, so each artwork is exactly equally likely ($1/30$). The fallback when all 31 bytes are $\geq 240$ has probability $(16/256)^{31} \approx 4.7 \times 10^{-38}$.

## 6. Card value: what rarity is worth in battle

Equip a revealed card you own and the next computer battle starts with $H = 25 + B$. The program enforces three rules:

1. You must own the card: `relic.owner == signer`.
2. It must be revealed: `rarity > 0`.
3. It must **not be listed**: `ask == 0`. Every holder chooses between fighting with a card and selling it.

Win rates from 300,000 simulated matches per row, using the exact rules above and a simple strategy (attack when $A \geq 4$ or the computer cannot attack, otherwise defend). Reproduce them with `node client/odds.mjs`.

| Equipped card | Starting HP | Win rate | Gain over no card | Average rounds |
|---|---|---|---|---|
| None | 25 | 82.6% | — | 10.4 |
| Common | 28 | 91.3% | +8.7 pts | 10.9 |
| Rare | 31 | 96.0% | +13.4 pts | 11.1 |
| Legendary | 35 | 98.8% | +16.2 pts | 11.2 |

The losses are what make cards valuable: a Legendary cuts the loss rate from 17.4% to 1.2%, **14.5 times fewer defeats**.

## 7. Market economics

### 7.1 Listing

$$0 < \text{ask} \leq 1{,}000{,}000{,}000 \text{ lamports } (1 \text{ SOL})$$

A buyer must pass the exact current price (`price == ask`), so a seller cannot change the price under a pending purchase. Buying your own card is rejected.

### 7.2 Payout split

For a sale at price $p$ in lamports, using integer division as on-chain:

$$\text{fee} = \left\lfloor \frac{p}{40} \right\rfloor \;(2.5\%), \qquad \text{royalty} = \begin{cases} \left\lfloor \frac{p}{40} \right\rfloor & \text{if winner} \neq \text{seller} \\ 0 & \text{if the winner is selling} \end{cases}, \qquad \text{seller} = p - \text{fee} - \text{royalty}$$

| Recipient | Resale | Original winner sells |
|---|---|---|
| Seller | 95% | 97.5% |
| Original winner (royalty) | 2.5% | — |
| Fee vault | 2.5% | 2.5% |

**Worked example, resale at 0.1 SOL** ($p = 100{,}000{,}000$): fee 2,500,000, royalty 2,500,000, seller 95,000,000 lamports. Sum: 100,000,000. ✓

The first sale ever also tops the vault up to its rent-exempt minimum, which the buyer pays:

$$\text{top-up} = \max\big(0,\; \text{rent}(0) - \text{vault balance}\big), \qquad \text{rent}(0) = 329{,}600 \text{ lamports on devnet}$$

### 7.3 Market statistics

All statistics derive from on-chain accounts:

| Statistic | Formula |
|---|---|
| Cards won | Number of card accounts |
| Floor (per rarity) | $\min(\text{ask})$ over listed cards of that rarity |
| Sales | $\sum$ card `sales` counters |
| Volume | $(\text{vault balance} - \text{rent}(0)) \times 40$, exact to within 39 lamports per sale because of the floor in the fee |
| Leaderboard | Cards grouped by original winner, sorted by count, then best rarity |
| USD reference | $\text{price}_{SOL} \times \text{SOL/USD}$ from the MagicBlock oracle |

## 8. Real-time play on the Ephemeral Rollup

```mermaid
sequenceDiagram
    participant W as Wallet
    participant B as Browser
    participant S as Solana devnet
    participant E as MagicBlock EU rollup
    B->>B: generate session key (0 SOL)
    W->>S: start_solo(session) + delegate_solo (one tx, one signature)
    S-->>E: match account delegated
    loop every turn
        B->>E: fast_turn signed by session key (0 fees)
    end
    B->>E: final fast_turn
    E->>S: commit_and_undelegate (same instruction)
    W->>S: claim_relic → VRF request
```

**Session-key rule.** `fast_turn` accepts a signer only if

$$\text{signer} = \text{match.owner} \;\lor\; \text{signer} = \text{match.session}$$

A fresh key is written into the match account at `start_solo`, so it is valid for one match only. It holds no SOL, cannot touch any other account, and only the rollup turn and commit instructions (`fast_turn`, `return_solo`) accept it. If the browser loses the key, the wallet can still sign turns.

**Measured on devnet** (`node client/devnet.e2e.mjs`):

| Step | Time |
|---|---|
| Start and delegate (one signature) | 2.7 s to 3.0 s |
| Turn on the rollup (session key) | **0.59 s median** over 13 turns |
| Result back on Solana after the final blow | Automatic, no extra transaction |

## 9. Costs per action

Devnet rent is $(128 + \text{bytes}) \times 2{,}575$ lamports per account (mainnet's standard rate is 6,960). Account sizes include the 8-byte Anchor discriminator.

| Action | Accounts created | Bytes | Rent (lamports) | Paid |
|---|---|---|---|---|
| Register | Player + card mint + token account | 187 + 82 + 165 | 811,125 + 540,750 + 754,475 = **2,106,350** | once |
| First computer battle | Match account | 127 | **656,625** | once, then reused |
| Every later battle | — | — | 0 rent; one network fee plus any MagicBlock delegation fee | per battle |
| Turns | — | — | **0** | rollup |
| Claim a win | Card account | 98 | **581,950** + VRF request fee | per win |
| Open an online room | Battle + seats accounts | 147 + 112 | **708,125** + 618,000 (refunded on close) | per room |
| Take the second seat | MagicBlock delegation deposits | — | refunded when the battle returns to Solana | per online battle |
| Online turns | — | — | **0** | rollup |
| Private arena | Scoreboard + move account + permission funding | 124 + 10 | 648,900 + 355,350 + 2,000,000 | per private battle |
| Buy a card | — | — | the price + one network fee | per sale |

Each signature costs the standard 5,000-lamport network fee on Solana.

## 10. Online PvP and private moves

- **Finding an opponent.** Every game is two players. *Find a match* pairs the two players who have waited longest; the first one opens the battle on Solana and the other joins it automatically, each with one wallet approval. After that, no turn needs the wallet. *Create a room* opens a battle whose name is a six-character code (no look-alike characters) to share as a code or a link. A room host can invite any online player by name, or with Invite next to their name; the invite appears for that player, and Accept takes the second seat. Anyone with the code can also type it in.
- **Who is online.** The lobby lists players on the Play online screen with their status: in the lobby, looking for a match, waiting in a room, starting a match or in game. Players in a game cannot be invited. Leaving the screen removes a player at once; a closed tab drops off within 20 seconds. The host can close a room before anyone joins and recover the rent.
- **Gasless turns (MagicBlock Ephemeral Rollup).** Opening a room stores a throwaway browser key for the host; taking the second seat stores one for the guest. The guest's single join transaction takes the seat and delegates the battle, both player records and the seats account to the rollup. Each turn is then signed by the browser key on the rollup: no fees, no pop-ups, about 0.8 s median per move on devnet. The round resolves when the second move lands; stale or duplicate moves are rejected. The deciding move (knockout or forfeit) commits and undelegates all four accounts in the same instruction, so the result is back on Solana with no extra step. If an opponent stops answering, the player who has moved can claim the win after 45 seconds. A key only works for its own seat in its own battle and holds no SOL.
- **Older battles.** Battles opened before the upgrade, and private battles, still use the original wallet-signed path (`create_battle`, `join_battle`, `play`).
- **Private mode (MagicBlock TEE).** The scoreboard and a separate move account are delegated to the TEE rollup. The move account gets a permission with **no reader members**, so neither player can read the other's choice before resolving. Health, mana and readiness flags stay public. Choices are cleared after each round. Commit and finish after a knockout settle the battle on Solana. A stalled session can be ended by forfeit, which counts as a loss.

## 11. Live market effects

**Arena.** The battle screen reads SOL/USD from the MagicBlock oracle every 1.8 s and turns price movement into wind for the particle effects:

$$\Delta = \left(\frac{\text{price}}{\text{price}_{\text{first}}} - 1\right) \times 100\%, \qquad \text{wind} = \tanh(18\,\Delta)$$

Damage drives the physics: card recoil is $8 + 4d$ px for $d$ damage, impact shards number $12 + 5d$, and cards return on a damped spring $e^{-8t}\cos(22t)$. The oracle changes how battles look, never their odds. Quotes older than 6 s are rejected.

## 12. On-chain architecture

**Program:** [`7ikpaNADxnUhvxC39ty9pDwfHpLfgxBvMzkis4yDF1zf`](https://explorer.solana.com/address/7ikpaNADxnUhvxC39ty9pDwfHpLfgxBvMzkis4yDF1zf?cluster=devnet) (Anchor 1.0.1, `ephemeral-rollups-sdk` 0.18)
**Fee vault:** [`DdSDo74SkV2nBNCiPsX2G7giVKPRgkm8qcqbiRX1Ma4Y`](https://explorer.solana.com/address/DdSDo74SkV2nBNCiPsX2G7giVKPRgkm8qcqbiRX1Ma4Y?cluster=devnet)

| Account | Seeds | Purpose |
|---|---|---|
| Player | `["player", wallet]` | Name, card mint, PvP health, mana and strength |
| Card mint | `["card", wallet, index]` | One-of-one SPL token, mint authority revoked |
| Match | `["duel", wallet]` | Computer battle state, session key, equipped card and bonus |
| Card (relic) | `["relic", match, match number]` | Owner, original winner, rarity, art, ask, sales, last price |
| Fee vault | `["vault"]` | Receives 2.5% of every sale |
| Battle | `["battle", name]` | Online lobby and public PvP state |
| Seats | `["seats", battle]` | Browser keys for each seat and the last move time, for gasless PvP |
| Scoreboard / moves | `["ring", battle]`, `["veil", battle]` | Private PvP on the TEE rollup |

| Instruction | Layer | Purpose |
|---|---|---|
| `mint_card` | Solana | Register and mint the player card |
| `start_solo` + `delegate_solo` | Solana | Open a computer battle with an optional equipped card, then delegate it |
| `fast_turn` | Rollup | Play a turn; the final turn commits and undelegates |
| `solo_turn` | Solana | Fallback turn without the rollup |
| `return_solo` | Rollup | Manual commit if an automatic one stalls |
| `claim_relic` → `reveal_card` | Solana + VRF | Claim a win and receive the VRF callback |
| `list_relic`, `buy_relic` | Solana | List, delist and buy with the fee split |
| `open_room`, `close_room`, `take_seat`, `delegate_seat` | Solana | Gasless PvP: rooms, seats with browser keys, hand-off to the rollup |
| `arena_turn` | Ephemeral Rollup | Gasless PvP turn, forfeit or idle claim; the deciding call commits and undelegates |
| `create_battle`, `join_battle`, `cancel_battle`, `play`, `quit_battle` | Solana | Wallet-signed PvP (older battles, private mode) |
| `open_ring`, `delegate_ring`, `seal`, `hidden_turn`, `return_ring`, `finish_ring`, `forfeit_private` | Solana + TEE | Private PvP |

Source: [lib.rs](solana/programs/rift_relics/src/lib.rs), [solo.rs](solana/programs/rift_relics/src/solo.rs), [arena.rs](solana/programs/rift_relics/src/arena.rs), [private.rs](solana/programs/rift_relics/src/private.rs). Client: [solana.js](client/src/contract/solana.js).

## 13. Verification

| Check | Command | Result |
|---|---|---|
| Devnet end to end: one-signature start, session-key turns, auto commit, VRF, sale, equip | `REQUIRE_SESSION=1 node devnet.e2e.mjs` | Passed |
| Fee vault and royalty amounts, equip rules | `node fixture.local.mjs` | Passed (exact lamport checks) |
| Registration, PvP, quit, full knockout | `node battle.local.mjs` | Passed |
| Devnet multiplayer: quick match and a full gasless game on the rollup (wallets pay nothing for turns), idle-opponent claim, invite by name, forfeit, close room, join by code, and the older wallet-signed path | `BASE=http://localhost:4173 node lobby.e2e.mjs` (with `npm run build && npx vite preview`) | Passed, 32 / 32 transactions confirmed |
| Devnet private PvP on the MagicBlock TEE: two wallets authenticate, open the private arena, delegate the scoreboard and the move account, seal moves, play hidden turns to a knockout, commit and finish on Solana. Each round, after player 1 moves, both players' TEE sessions and the public rollup try to read the move | `node tee.e2e.mjs` (in `client`) | Passed: no reader saw a submitted move, hidden turns about 1.3 s median, battle settled on Solana |
| Computer victory and VRF rollback | `node market.local.mjs` | Passed |
| Unit tests | `node --test` | 20 / 20 passed |
| Game odds | `node odds.mjs` | Section 3 to 6 numbers |
| Program bytes | `node deploy.devnet.mjs` | Devnet program matches the build byte for byte |

## 14. Run it yourself

**Play on devnet.** Use a Wallet Standard wallet (Phantom, Solflare or Backpack) set to devnet, with test SOL from [faucet.solana.com](https://faucet.solana.com).

```sh
cd client
npm ci --legacy-peer-deps
npm run dev
```

**Local validator.** Requires Rust, the Solana CLI with `cargo-build-sbf`, and Node 24 or newer.

```sh
cd solana
cargo build-sbf --tools-version v1.52
solana-test-validator --bind-address 127.0.0.1 --ledger target/ledger \
  --bpf-program 7ikpaNADxnUhvxC39ty9pDwfHpLfgxBvMzkis4yDF1zf target/deploy/rift_relics.so
```

```sh
cd client
node battle.local.mjs && node market.local.mjs && node --test
VITE_LOCAL_VALIDATOR=true npm run build && npm run preview -- --host 127.0.0.1
```

Each **Play on local Solana** click creates a temporary funded signer. The local validator has no MagicBlock rollup or VRF, so local wins are practice only.

**Devnet build and upgrade.** Devnet requires [Anza platform tools v1.57](https://github.com/anza-xyz/platform-tools/releases/tag/v1.57) extracted under `solana/target/compiler57`:

```sh
cd solana
export T="$PWD/target/compiler57"
export PATH="$T/rust/bin:$T/llvm/bin:$PATH" RUSTC="$T/rust/bin/rustc"
export CC_sbpfv3_solana_solana="$T/llvm/bin/clang" AR_sbpfv3_solana_solana="$T/llvm/bin/llvm-ar"
mkdir -p target/devnet
cargo build --locked --release --target sbpfv3-solana-solana
llvm-objcopy --strip-all target/sbpfv3-solana-solana/release/rift_relics.so target/devnet/rift_relics.so
cd ../client && node deploy.devnet.mjs
```

The deploy script is resumable and verifies the on-chain bytes. Never commit keypairs; `solana/target` is git-ignored.

**Hosting on Vercel.** Import the repository and set the root directory to `client`. [vercel.json](client/vercel.json) builds with Vite and falls back to `index.html` for app routes. [api/lobby.js](client/api/lobby.js) runs the multiplayer lobby (who is online, quick match, rooms and invites). Separate function instances do not share memory, so the lobby keeps its state in Upstash Redis: add a Redis store from the Vercel Storage tab, which sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` (the `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` names work too). Without them it falls back to memory, which is fine locally but splits players across instances on Vercel.

## 15. Limits

- Devnet only. Test assets have no monetary value. No audit.
- Battle strengths and the computer's choices come from slot-based hashes, which are predictable. They decide entertainment outcomes only. Card rarity, the part with market value, uses VRF.
- The lobby is unauthenticated: it trusts the wallet address a browser reports. It can only show players, pair them and pass room codes. Seats and moves are checked by the program on Solana.
- Private PvP on the TEE rollup is verified with two wallets, by script ([tee.e2e.mjs](client/tee.e2e.mjs)) and in the browser. It is a separate lobby choice (**Private battle**): each hidden move is a wallet approval, and the host approves four setup transactions. Quick match and rooms stay gasless.
