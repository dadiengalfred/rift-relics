// Devnet end to end for private PvP on MagicBlock's TEE rollup with the two test keypairs:
// open the private arena, delegate the scoreboard and the move account, seal the moves,
// play to a knockout with hidden turns, then commit and finish on Solana. Between turns it
// checks that nobody, neither player nor a public reader, can read a submitted move.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createKeyPairSignerFromBytes, createSolanaRpc, getBase58Decoder, getProgramDerivedAddress, getAddressEncoder, signBytes } from '@solana/kit';
import { devnetSigner } from './src/contract/solana.js';

const TEE = 'https://devnet-tee.magicblock.app';
const PROGRAM = '7ikpaNADxnUhvxC39ty9pDwfHpLfgxBvMzkis4yDF1zf';
const DELEGATION = 'DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh';
const load = async (f) =>
  createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(await readFile('../solana/target/deploy/' + f, 'utf8'))));
const wait = (ms) => new Promise((d) => setTimeout(d, ms));
const sa = await load('devtest1-keypair.json');
const sb = await load('devtest2-keypair.json');
const a = await devnetSigner(sa);
const b = await devnetSigner(sb);
const devnet = createSolanaRpc('https://api.devnet.solana.com');
const publicEr = createSolanaRpc('https://devnet-eu.magicblock.app');

// A separate TEE session per player, used only to try reading the hidden moves.
async function teeReader(signer) {
  const { challenge } = await (await fetch(TEE + '/auth/challenge?pubkey=' + signer.address)).json();
  const sig = await signBytes(signer.keyPair.privateKey, new TextEncoder().encode(challenge));
  const { token } = await (await fetch(TEE + '/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pubkey: signer.address, challenge, signature: getBase58Decoder().decode(sig) }),
  })).json();
  assert.ok(token, 'TEE login for ' + signer.address);
  return createSolanaRpc(TEE + '?token=' + encodeURIComponent(token));
}
const read = async (rpc, id) => {
  try { return (await rpc.getAccountInfo(id, { encoding: 'base64', commitment: 'confirmed' }).send()).value; }
  catch (e) { return { denied: e.message.slice(0, 120) }; }
};
async function snap(p) {
  for (let i = 0; ; i++) {
    try { return await p.snapshot(); } catch (e) { if (!e.quiet || i > 20) throw e; await wait(1000); }
  }
}
async function until(fn, what, tries = 80) {
  for (let i = 0; i < tries; i++) {
    const v = await fn().catch(() => null);
    if (v) return v;
    await wait(1500);
  }
  throw Error('Timed out waiting for ' + what);
}
const t0 = Date.now();
const log = (...m) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's', ...m);

// Start from a clean state, or resume a private battle these two wallets already share.
const resume = (await snap(a)).activeBattle;
for (const p of [a, b]) {
  const x = (await snap(p)).activeBattle;
  assert.ok(!x || (x.privateMode && x.pubkey === resume?.pubkey), `${p.owner} is already in battle ${x?.name}; clear it first`);
}
const before = [await devnet.getBalance(sa.address).send(), await devnet.getBalance(sb.address).send()].map((r) => r.value);
log('balances', before.map((v) => (Number(v) / 1e9).toFixed(3) + ' SOL').join(', '));

const name = resume?.name ?? 'TEE' + Math.random().toString(36).slice(2, 7).toUpperCase();
if (!resume) {
  await a.createBattle(name);
  await b.joinBattle(name);
}
let battle = await until(async () => { const x = (await snap(a)).activeBattle; return x?.battleStatus === 1 && x; }, 'battle start');
log('battle', name, battle.pubkey, resume ? 'resumed' : 'started on Solana');

// Both players sign MagicBlock's TEE challenge (a message signature, no transaction).
await a.privateStep(battle);
await b.privateStep(battle);
log('both players authenticated with the TEE');

const enc = getAddressEncoder();
const [veil] = await getProgramDerivedAddress({ programAddress: PROGRAM, seeds: ['veil', enc.encode(battle.pubkey)] });
const [ring] = await getProgramDerivedAddress({ programAddress: PROGRAM, seeds: ['ring', enc.encode(battle.pubkey)] });

// Setup: open the arena on Solana, delegate both accounts, seal the moves on the TEE.
let setupTx = 0;
for (let i = 0; i < 30; i++) {
  battle = (await snap(a)).activeBattle;
  if (battle.privateMode && !battle.step) break;
  if (battle.step?.startsWith('Syncing')) { await wait(1500); continue; }
  const label = battle.privateMode ? battle.step : 'Open private arena';
  const t = Date.now();
  await a.privateStep(battle);
  setupTx++;
  log('setup:', label, `(${Date.now() - t} ms)`);
}
assert.ok(battle.privateMode && !battle.step, 'private arena ready, got step ' + battle.step);
assert.equal((await read(devnet, veil))?.owner, DELEGATION, 'move account is delegated');
assert.equal((await read(devnet, ring))?.owner, DELEGATION, 'scoreboard is delegated');

const readers = { 'player 1 TEE session': await teeReader(sa), 'player 2 TEE session': await teeReader(sb), 'public rollup': publicEr };
const privacy = [];
// A reader learns the move only if it sees player 1's real choice in the move account.
async function probeVeil(round, seat, choice) {
  for (const [who, rpc] of Object.entries(readers)) {
    const v = await read(rpc, veil);
    const moves = v?.data ? [...Buffer.from(v.data[0], 'base64').subarray(8, 10)] : null;
    privacy.push({ round, who, made: choice, result: v?.denied ? 'denied' : !moves ? 'not visible' : 'stale copy: ' + moves.join(',') });
    assert.ok(!moves || moves[seat] !== choice, `${who} read player 1's move in round ${round}: ${moves}`);
  }
}

// Play to a knockout. Player 1 moves first each round; before player 2 moves we try to read
// player 1's choice from every angle.
const times = [];
for (let r = 0; r < 60; r++) {
  const sA = await snap(a);
  battle = sA.activeBattle;
  if (!battle?.privateMode || battle.step) break;
  const me = (p) => battle.players.indexOf(p.owner);
  const pick = (s, p) => (s.players.find((x) => x.playerAddress === p.owner)?.mana >= 3 && Math.random() < 0.8 ? 1 : 2);
  let t = Date.now();
  const seatA = battle.players.indexOf(a.owner);
  if (!battle.moves[seatA]) {
    const choice = pick(sA, a);
    await a.play(battle, choice);
    times.push(Date.now() - t);
    await probeVeil(battle.round, seatA, choice);
  }
  const sB = await snap(b);
  t = Date.now();
  await b.play(sB.activeBattle, pick(sB, b));
  times.push(Date.now() - t);
  const after = await until(async () => { const s = await snap(a); const x = s.activeBattle; return x && (x.round > battle.round || x.step) && s; }, 'round ' + battle.round);
  log(`round ${battle.round + 1}: hp ${after.players.map((p) => p.health).join(' / ')}, mana ${after.players.map((p) => p.mana).join(' / ')}`);
  void me;
}
battle = (await snap(a)).activeBattle;
assert.ok(battle?.step === 'Commit result', 'knockout reached, got step ' + battle?.step);

// Settle: commit and undelegate from the TEE, then finish on Solana.
for (let i = 0; i < 30; i++) {
  battle = (await snap(a)).activeBattle;
  if (!battle) break;
  if (battle.step?.startsWith('Syncing') || !battle.step) { await wait(1500); continue; }
  const label = battle.step;
  await a.privateStep(battle).catch(async (e) => { log(label, 'retry:', e.message); await wait(2000); });
  log('settle:', label);
  await wait(1500);
}
const done = await until(async () => {
  const s = await snap(a);
  const x = s.battles.find((y) => y.name === name);
  return x?.battleStatus === 2 && !s.activeBattle && !(await snap(b)).activeBattle && x;
}, 'battle finished on Solana');
assert.equal((await read(devnet, ring))?.owner, PROGRAM, 'scoreboard is back on Solana');
const after = [await devnet.getBalance(sa.address).send(), await devnet.getBalance(sb.address).send()].map((r) => r.value);
times.sort((x, y) => x - y);
console.table(privacy);
log(`DONE ${name}: winner ${done.winner}, ${times.length} hidden turns, median ${times[times.length >> 1]} ms,`,
  `setup tx ${setupTx}, SOL spent ${before.map((v, i) => (Number(v - after[i]) / 1e9).toFixed(4)).join(' / ')}`);
