# Rift Relics — MagicBlock Blitz v11 submission

**Win a card. Reveal its rarity. Fight with it, or sell it.**

- Live game: https://rift-relics.vercel.app/
- Source: https://github.com/dadiengalfred/rift-relics

A real-time card battler where every collectible is won in combat, rarity is decided by MagicBlock VRF, and rarity has real value in the next fight. That gives the market a reason to exist.

## The loop

1. **Fight** the computer on a MagicBlock Ephemeral Rollup. One wallet signature opens the match and delegates it to the rollup. Every turn after that is signed by a temporary in-browser key the program accepts for this match only. No fees, no wallet pop-ups.
2. **Settle automatically.** The deciding blow commits the match and returns it to Solana in the same instruction. No "finalize" step.
3. **Reveal** a sealed victory card with MagicBlock VRF. Common, Rare or Legendary, plus one of 30 original relic artworks, set by the verified callback.
4. **Play the market.** Equip a card to start battles with +3, +6 or +10 HP. A listed card cannot be equipped, so every holder chooses between fighting with it and selling it.
5. **Earn on resale.** Each sale pays 2.5% to the fee vault and 2.5% to the player who originally won the card. Champions earn every time their card trades.

## MagicBlock stack used

| Feature | Where | Status |
|---|---|---|
| Ephemeral Rollups | Solo matches delegated on start, session-key turns (0.59 s median, zero fees, no pop-ups), auto commit and undelegate on the final turn | Verified on devnet |
| Ephemeral Rollups (PvP) | Online battles: one wallet approval to join, then both players' turns run on the rollup with browser keys (about 0.8 s median, zero fees, no pop-ups); the deciding move settles on Solana | Verified on devnet with two wallets |
| VRF | Victory card rarity and art (`claim_relic` → `reveal_card` callback) | Verified on devnet |
| Price oracle | Live SOL/USD from the ER oracle drives arena wind and light, and USD references in the market | Verified on devnet |
| Private ER (TEE) | **Private battle** in the lobby: hidden PvP moves in a private account with no readers | Verified on devnet with two wallets, by script and in the browser: neither player's TEE session nor the public rollup could read a submitted move |

## On-chain addresses (devnet)

- Program: `7ikpaNADxnUhvxC39ty9pDwfHpLfgxBvMzkis4yDF1zf`
- Fee vault (PDA `["vault"]`): `DdSDo74SkV2nBNCiPsX2G7giVKPRgkm8qcqbiRX1Ma4Y`
- Upgrade authority and deployer wallet: `2VARqWsJrnKreeMoypJfqH1QWGuAHoT2SbrEvP2VBbjL`

## Why it is fun without knowing crypto

Combat is simultaneous attack or defend with mana and a rerolled strength each round, shown with physics-driven card lunges, recoil and shields. Crypto shows up as things players feel: instant turns, a mystery card reveal, a card that makes you stronger, and a price tag.

## Demo script (2 minutes)

1. Connect a devnet wallet and register (one signature mints the player card).
2. **Play vs Computer**: one signature. Point at the badge "MagicBlock Ephemeral Rollup · Zero fees · No wallet pop-ups · Last turn confirmed in N ms". Play 4–6 turns quickly.
3. Win. The result commits to Solana by itself. Click **Reveal with MagicBlock VRF** and show the rarity.
4. Open **Victory market**: stats bar (cards won, floor by rarity, volume from vault fees), equip the card, start a new match at 31 HP.
5. List the card. Switch to a second wallet, buy it, then show the seller, royalty and vault split, the leaderboard and the explorer link.

## Honest limits

Test assets only. The computer's moves come from slot hashes, which are predictable. Card rarity uses VRF. The multiplayer lobby is unauthenticated; seats and moves are checked on-chain. No audit.
