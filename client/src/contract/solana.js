import {
  address,
  createSolanaRpc,
  pipe,
  createTransactionMessage,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  appendTransactionMessageInstruction,
  compileTransaction,
  getTransactionEncoder,
  getBase64Decoder,
  getBase64Encoder,
  getBase58Decoder,
  getAddressEncoder,
  getProgramDerivedAddress,
  getU64Decoder,
  getI64Decoder,
  getU64Encoder,
  getU32Encoder,
  getU32Decoder,
  getStructDecoder,
  getAddressDecoder,
  getArrayDecoder,
  getU8Decoder,
  addDecoderSizePrefix,
  getUtf8Decoder,
  generateKeyPairSigner,
  createKeyPairSignerFromPrivateKeyBytes,
  signTransaction,
  AccountRole,
  signBytes,
} from '@solana/kit';
import { createRpc, DEVNET_RPC, isTransient } from './rpc.js';
import {
  TOKEN_PROGRAM_ADDRESS,
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  findAssociatedTokenPda,
} from '@solana-program/token';
import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system';

export const programAddress = address('7ikpaNADxnUhvxC39ty9pDwfHpLfgxBvMzkis4yDF1zf');
const localUrl = 'http://127.0.0.1:8899';
const bytes = (s) => new TextEncoder().encode(s);
const key = (a) => getAddressEncoder().encode(a);
const u32 = (n) => getU32Encoder().encode(n);
const pub = getAddressDecoder(),
  byte = getU8Decoder(),
  num = getU32Decoder(),
  str = addDecoderSizePrefix(getUtf8Decoder(), num);
const playerLayout = getStructDecoder([
  ['playerAddress', pub],
  ['battle', pub],
  ['mint', pub],
  ['count', num],
  ['health', byte],
  ['mana', num],
  ['att', byte],
  ['kind', byte],
  ['playerName', str],
  ['cardName', str],
]);
const pair = (item) => getArrayDecoder(item, { size: 2 });
const soloLayout = getStructDecoder([
  ['owner', pub],
  ['nonce', num],
  ['round', num],
  ['status', byte],
  ['health', pair(byte)],
  ['mana', pair(num)],
  ['attack', pair(byte)],
  ['last', byte],
  ['session', pub],
  ['relic', pub],
  ['bonus', byte],
]);
const relicLayout = getStructDecoder([
  ['owner', pub],
  ['origin', pub],
  ['edition', num],
  ['art', byte],
  ['rarity', byte],
  ['ask', getU64Decoder()],
  ['sales', num],
  ['lastPrice', getU64Decoder()],
]);
const battleLayout = getStructDecoder([
  ['players', getArrayDecoder(pub, { size: 2 })],
  ['winner', pub],
  ['battleStatus', byte],
  ['moves', getArrayDecoder(byte, { size: 2 })],
  ['round', num],
  ['name', str],
]);
const pda = async (...seeds) => (await getProgramDerivedAddress({ programAddress, seeds }))[0];
const playerKey = (owner) => pda('player', key(owner));
const battleKey = (name) => pda('battle', name);
// Gasless online battles: the browser keys allowed to play each seat.
const seatsLayout = getStructDecoder([
  ['battle', pub],
  ['sessions', getArrayDecoder(pub, { size: 2 })],
  ['movedAt', getI64Decoder()],
]);
export const IDLE_SECONDS = 45;
const seatsKey = async (battle) => pda('seats', key(battle));
const decodeAs = (layout, a) => layout.decode(getBase64Encoder().encode(a.data[0]), 8);
const discriminator = async (name) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(name))).slice(0, 8);
// Read-only access for the admin stats, which decode the same accounts outside a wallet session.
export const layouts = { Player: playerLayout, Solo: soloLayout, Relic: relicLayout, Battle: battleLayout };
export const accountTag = async (type) => getBase58Decoder().decode(await discriminator('account:' + type));
export const duelKey = (owner) => pda('duel', key(owner));
export const vaultKey = () => pda('vault');
export { playerKey, battleKey };
const writable = (address) => ({ address, role: AccountRole.WRITABLE });
const readonly = (address) => ({ address, role: AccountRole.READONLY });
export const delegation = address('DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh');
const magic = address('Magic11111111111111111111111111111111111111');
const commit = [readonly(magic), writable(address('MagicContext1111111111111111111111111111111'))];
const acl = address('ACLseoPoyC3cBqoUtkbjZ4aDrkurZW86v19pXz2XQnp1');
const eu = createRpc('https://devnet-eu.magicblock.app');
const teeUrl = 'https://devnet-tee.magicblock.app';
const derive = async (programAddress, ...seeds) =>
  (await getProgramDerivedAddress({ programAddress, seeds }))[0];
const ringLayout = getStructDecoder([
  ['battle', pub],
  ['players', pair(pub)],
  ['health', pair(byte)],
  ['mana', pair(num)],
  ['attack', pair(byte)],
  ['moves', pair(byte)],
  ['round', num],
  ['winner', byte],
  ['sealed', byte],
]);
async function delegateKeys(target) {
  return [
    writable(await pda('buffer', key(target))),
    writable(await derive(delegation, 'delegation', key(target))),
    writable(await derive(delegation, 'delegation-metadata', key(target))),
    writable(target),
    readonly(programAddress),
    readonly(delegation),
    readonly(SYSTEM_PROGRAM_ADDRESS),
  ];
}
// One throwaway key per match signs rollup turns, so play needs no wallet pop-ups.
// It holds no SOL and the program only accepts it for this player's current match.
const sessions = new Map();
async function sessionFor(owner, fresh) {
  const slot = 'rift-relics-session:' + owner;
  const store = globalThis.localStorage;
  let seed = !fresh && (sessions.get(slot) || store?.getItem(slot));
  if (!seed) {
    seed = getBase64Decoder().decode(crypto.getRandomValues(new Uint8Array(32)));
    store?.setItem(slot, seed);
  }
  sessions.set(slot, seed);
  return createKeyPairSignerFromPrivateKeyBytes(getBase64Encoder().encode(seed));
}
async function read(rpc, id) {
  return (await rpc.getAccountInfo(id, { encoding: 'base64', commitment: 'confirmed' }).send()).value;
}
async function privateKeys(b) {
  return [await pda('ring', key(b.pubkey)), await pda('veil', key(b.pubkey))];
}
async function authenticate(wallet, account) {
  const feature = wallet.features['solana:signMessage'];
  if (!feature) throw Error('Private play requires a wallet with message signing.');
  return teeLogin(account.address, async (message) => (await feature.signMessage({ account, message }))[0].signature);
}
// Signs MagicBlock's TEE challenge and returns an RPC that carries the session token.
async function teeLogin(pubkey, signMessage) {
  const { challenge } = await (await fetch(teeUrl + '/auth/challenge?pubkey=' + pubkey)).json();
  if (typeof challenge !== 'string' || !challenge.length) throw Error('TEE challenge unavailable.');
  const signature = await signMessage(bytes(challenge));
  const { token } = await (
    await fetch(teeUrl + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pubkey,
        challenge,
        signature: getBase58Decoder().decode(signature),
      }),
    })
  ).json();
  if (!token) throw Error('TEE authentication failed.');
  return createRpc(teeUrl + '?token=' + encodeURIComponent(token));
}
function encodeName(name) {
  if (!/^[A-Za-z0-9]{1,32}$/.test(name)) throw Error('Use 1–32 letters or digits.');
  return [...u32(name.length), ...bytes(name)];
}
async function confirm(rpc, sig, fast = false) {
  // Rollup blocks land in tens of milliseconds, so poll them much faster than Solana.
  for (let i = 0; i < (fast ? 600 : 120); i++) {
    await new Promise((r) => setTimeout(r, fast ? 40 : 500));
    const {
      value: [s],
    } = await rpc
      .getSignatureStatuses([sig], !fast && i > 10 ? { searchTransactionHistory: true } : undefined)
      .send();
    if (s?.err) throw Error('Transaction failed. Check the current battle and retry.');
    if ((fast && s) || ['confirmed', 'finalized'].includes(s?.confirmationStatus)) return;
  }
  throw Error('Confirmation timed out. Check the battle before retrying.');
}

export async function localPlayer(testSigner) {
  const signer = testSigner ?? (await generateKeyPairSigner());
  const rpc = createSolanaRpc(localUrl);
  await confirm(rpc, await rpc.requestAirdrop(signer.address, 1000000000n).send());
  return game(rpc, signer.address, 'local', async (tx) =>
    getTransactionEncoder().encode(await signTransaction([signer.keyPair], tx)),
  );
}
// Scripted devnet player for end-to-end tests. Never ship a funded key to the browser.
export async function devnetSigner(signer) {
  return game(
    createRpc(DEVNET_RPC),
    signer.address,
    'devnet',
    async (tx) => getTransactionEncoder().encode(await signTransaction([signer.keyPair], tx)),
    () => teeLogin(signer.address, (message) => signBytes(signer.keyPair.privateKey, message)),
  );
}
export async function connectWallet(wallet) {
  const { accounts } = await wallet.features['standard:connect'].connect();
  const account = accounts.find((a) => a.chains.includes('solana:devnet'));
  if (!account) throw Error('Enable Solana devnet in your wallet.');
  const rpc = createRpc(DEVNET_RPC);
  if (
    !(
      await rpc
        .getAccountInfo(programAddress, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } })
        .send()
    ).value?.executable
  )
    throw Error('The battle program has not been deployed to devnet yet.');
  return game(
    rpc,
    address(account.address),
    'devnet',
    async (tx) => {
      const [result] = await wallet.features['solana:signTransaction'].signTransaction({
        account,
        chain: 'solana:devnet',
        transaction: getTransactionEncoder().encode(tx),
      });
      return result.signedTransaction;
    },
    () => authenticate(wallet, account),
  );
}

function game(rpc, owner, network, sign, login) {
  let tee;
  let busy = false;
  async function ix(name, accounts, args = [], signer = owner) {
    return {
      programAddress,
      accounts: [{ address: signer, role: AccountRole.WRITABLE_SIGNER }, ...accounts],
      data: Uint8Array.from([...(await discriminator('global:' + name)), ...args]),
    };
  }
  async function send(name, accounts, args = [], endpoint = rpc, session) {
    return submit([await ix(name, accounts, args, session?.address)], endpoint, session, name);
  }
  async function submit(ixs, endpoint = rpc, session, name) {
    if (busy) throw Error('Wait for the previous transaction.');
    busy = true;
    try {
      if (network === 'devnet' && name === 'mint_card') {
        const { value: balance } = await rpc.getBalance(owner, { commitment: 'confirmed' }).send();
        if (!balance) throw Error('Your wallet needs devnet SOL. Use Get test SOL, then register again.');
      }
      const { value } = await endpoint.getLatestBlockhash({ commitment: 'confirmed' }).send();
      const message = ixs.reduce(
        (m, i) => appendTransactionMessageInstruction(i, m),
        pipe(
          createTransactionMessage({ version: 0 }),
          (m) => setTransactionMessageFeePayer(session?.address ?? owner, m),
          (m) => setTransactionMessageLifetimeUsingBlockhash(value, m),
        ),
      );
      const compiled = compileTransaction(message);
      const signed = session
        ? getTransactionEncoder().encode(await signTransaction([session.keyPair], compiled))
        : await sign(compiled);
      const sig = await endpoint
        .sendTransaction(getBase64Decoder().decode(signed), {
          encoding: 'base64',
          preflightCommitment: 'confirmed',
        })
        .send();
      await confirm(endpoint, sig, endpoint !== rpc);
      lists.clear();
      soloCache = null;
      return sig;
    } finally {
      busy = false;
    }
  }
  // getProgramAccounts is heavily rate-limited on public devnet, so each list is cached
  // briefly, refreshed after every transaction we send, and served stale if a refresh fails.
  const lists = new Map();
  const LIST_TTL = 5000;
  let soloCache = null;
  async function list(type, layout, fresh = false) {
    const hit = lists.get(type);
    if (!fresh && hit && (hit.pending || Date.now() - hit.at < LIST_TTL)) return hit.pending ?? hit.rows;
    const pending = (async () => {
      const tag = getBase58Decoder().decode(await discriminator('account:' + type));
      const rows = await rpc
        .getProgramAccounts(programAddress, {
          commitment: 'confirmed',
          encoding: 'base64',
          filters: [{ memcmp: { offset: 0n, encoding: 'base58', bytes: tag } }],
        })
        .send();
      return rows.map(({ pubkey, account }) => ({
        pubkey,
        ...layout.decode(getBase64Encoder().encode(account.data[0]), 8),
      }));
    })();
    lists.set(type, { ...hit, pending });
    try {
      const rows = await pending;
      lists.set(type, { rows, at: Date.now() });
      return rows;
    } catch (e) {
      if (hit?.rows && isTransient(e)) {
        lists.set(type, { rows: hit.rows, at: Date.now() - LIST_TTL / 2 });
        return hit.rows;
      }
      lists.delete(type);
      throw e;
    }
  }
  async function snapshot() {
    const id = await pda('duel', key(owner));
    // While an active solo match is delegated to the EU rollup, read it directly from the
    // rollup on fast ticks instead of hammering Solana devnet every 600 ms.
    if (soloCache && Date.now() - soloCache.at < LIST_TTL) {
      const account = await read(eu, id);
      if (account?.owner === programAddress) {
        const match = soloLayout.decode(getBase64Encoder().encode(account.data[0]), 8);
        match.delegated = true;
        if (match.status === 1) return { ...soloCache.base, match };
      }
      // Match ended or undelegated: fall through to Solana to observe settlement immediately.
      soloCache = null;
    }
    const battles = await list('Battle', battleLayout);
    // A copy: the battle list is cached between reads, and the private flags below are per read.
    let activeBattle = battles.find((b) => b.battleStatus !== 2 && b.players.includes(owner));
    if (activeBattle) activeBattle = { ...activeBattle };
    // Both players of a running battle, in seat order (status 3 is a private battle).
    const owners = [1, 3].includes(activeBattle?.battleStatus) ? activeBattle.players : [owner];
    const { value } = await rpc
      .getMultipleAccounts([...(await Promise.all(owners.map(playerKey))), id], {
        commitment: 'confirmed',
        encoding: 'base64',
      })
      .send();
    const delegated = value.at(-1)?.owner === delegation;
    const account = delegated ? await read(eu, id) : value.at(-1);
    // Normal for a few seconds while the rollup hands the match back to Solana.
    if (delegated && account?.owner !== programAddress)
      throw Object.assign(Error('Waiting for MagicBlock to sync this match…'), { quiet: true });
    const match =
      account?.owner === programAddress
        ? soloLayout.decode(getBase64Encoder().encode(account.data[0]), 8)
        : null;
    let players;
    if (value[0]?.owner === delegation) {
      // This player is in a gasless online battle, which lives on the rollup.
      const arena = await arenaOnRollup(await playerKey(owner));
      activeBattle = arena.battle;
      players = arena.players;
    } else {
      players = value
        .slice(0, -1)
        .filter(Boolean)
        .map((a) => {
          if (a.owner !== programAddress) throw Error('Invalid player account');
          const p = playerLayout.decode(getBase64Encoder().encode(a.data[0]), 8);
          return { ...p, def: 10 - p.att };
        });
    }
    if (activeBattle?.battleStatus === 3) {
      const b = activeBattle;
      b.privateMode = true;
      b.battleStatus = 1;
      const [ring, veil] = await privateKeys(b);
      const base = await read(rpc, ring);
      const delegated = base?.owner === delegation;
      // Keep the base-layer forfeit path accessible even if the TEE session expires.
      const data = delegated
        ? tee
          ? await read(tee, ring).catch(() => {
              tee = null;
              return null;
            })
          : null
        : base;
      const state =
        data?.owner === programAddress ? ringLayout.decode(getBase64Encoder().encode(data.data[0]), 8) : null;
      if (state) {
        b.moves = state.moves;
        b.round = state.round;
        players.forEach((p, i) =>
          Object.assign(p, {
            health: state.health[i],
            mana: state.mana[i],
            att: state.attack[i],
            def: 10 - state.attack[i],
          }),
        );
      }
      b.step = !tee
        ? 'Authenticate TEE'
        : !state
          ? 'Syncing private arena…'
          : state.winner
            ? delegated
              ? 'Commit result'
              : 'Finish battle'
            : !delegated
              ? 'Delegate scoreboard'
              : (await read(rpc, veil))?.owner !== delegation
                ? 'Delegate moves'
                : !state.sealed
                  ? 'Seal moves'
                  : null;
    }
    if (activeBattle?.battleStatus === 1 && !activeBattle.privateMode) activeBattle.authenticated = !!tee;
    if (match) match.delegated = delegated;
    const base = { players, battles, pendingBattles: battles.filter((b) => !b.battleStatus), activeBattle };
    soloCache = match?.delegated && match.status === 1 && !activeBattle ? { at: Date.now(), base } : null;
    return { match, ...base };
  }
  // Reads a delegated online battle from the rollup: the battle, both player records and
  // the seats. Right after a join or a result the rollup may still be syncing.
  async function arenaOnRollup(me) {
    const syncing = () => Object.assign(Error('Syncing the battle with MagicBlock…'), { quiet: true });
    const mine = await read(eu, me);
    if (mine?.owner !== programAddress) throw syncing();
    const battleId = playerLayout.decode(getBase64Encoder().encode(mine.data[0]), 8).battle;
    const b = await read(eu, battleId);
    if (b?.owner !== programAddress) throw syncing();
    const battle = decodeAs(battleLayout, b);
    const keys = await Promise.all([
      playerKey(battle.players[0]),
      playerKey(battle.players[1]),
      seatsKey(battleId),
    ]);
    const {
      value: [one, two, seat],
    } = await eu.getMultipleAccounts(keys, { encoding: 'base64', commitment: 'confirmed' }).send();
    if ([one, two, seat].some((a) => a?.owner !== programAddress)) throw syncing();
    const seats = decodeAs(seatsLayout, seat);
    return {
      battle: {
        ...battle,
        pubkey: battleId,
        gasless: true,
        sessions: seats.sessions,
        movedAt: Number(seats.movedAt) * 1000,
      },
      players: [one, two].map((a) => {
        const p = decodeAs(playerLayout, a);
        return { ...p, def: 10 - p.att };
      }),
    };
  }
  async function arenaKeys(b) {
    return [
      writable(b.pubkey),
      ...(await Promise.all(b.players.map(async (p) => writable(await playerKey(p))))),
      writable(await seatsKey(b.pubkey)),
      ...commit,
    ];
  }
  async function arenaTurn(b, choice) {
    const session = await sessionFor('pvp:' + owner);
    const seat = b.players.indexOf(owner);
    // A key from another browser cannot sign. Fall back to the wallet, still free.
    const mine = session.address === b.sessions?.[seat] ? session : undefined;
    return send('arena_turn', await arenaKeys(b), [...u32(b.round), choice], eu, mine);
  }
  async function seats(b) {
    return [
      writable(await battleKey(b.name)),
      ...(await Promise.all(b.players.map(async (p) => writable(await playerKey(p))))),
    ];
  }
  async function lobby(name) {
    return [writable(await playerKey(owner)), writable(await battleKey(name))];
  }
  return {
    owner,
    network,
    snapshot,
    async returnSolo() {
      const session = await sessionFor(owner);
      return send('return_solo', [writable(await pda('duel', key(owner))), ...commit], [], eu, session);
    },
    async privateStep(b) {
      const [ring, veil] = await privateKeys(b);
      if (!tee) {
        tee = await login();
        return;
      }
      if (!b.privateMode)
        return send('open_ring', [
          ...(await seats(b)),
          writable(ring),
          writable(veil),
          readonly(SYSTEM_PROGRAM_ADDRESS),
        ]);
      if (b.step === 'Finish battle') return send('finish_ring', [...(await seats(b)), readonly(ring)]);
      if (b.step === 'Commit result')
        return send('return_ring', [writable(ring), writable(veil), ...commit], [], tee);
      if (b.step === 'Seal moves')
        return send(
          'seal',
          [
            writable(ring),
            writable(veil),
            writable(await derive(acl, 'permission:', key(veil))),
            writable(address('MagicVau1t999999999999999999999999999999999')),
            readonly(magic),
            readonly(acl),
          ],
          [],
          tee,
        );
      const hidden = b.step === 'Delegate moves';
      if (hidden || b.step === 'Delegate scoreboard')
        return send(
          'delegate_ring',
          [readonly(b.pubkey), ...(await delegateKeys(hidden ? veil : ring))],
          [Number(hidden)],
        );
    },
    async hidden(b, choice) {
      if (!tee || b.step) throw Error('Complete private setup first.');
      return send(
        'hidden_turn',
        [...(await privateKeys(b)).map(writable), readonly(magic)],
        [choice, ...u32(b.round)],
        tee,
      );
    },
    // One wallet signature opens the match and hands it to the MagicBlock rollup.
    async startSolo(nonce = 0, relic = null) {
      const id = await pda('duel', key(owner));
      const session = await sessionFor(owner, true);
      const start = await ix(
        'start_solo',
        [
          writable(await playerKey(owner)),
          writable(id),
          // Anchor reads the program id as "no card equipped".
          readonly(relic ?? programAddress),
          readonly(SYSTEM_PROGRAM_ADDRESS),
        ],
        [...u32(nonce), ...key(session.address)],
      );
      if (network !== 'devnet') return submit([start]);
      return submit([start, await ix('delegate_solo', await delegateKeys(id))]);
    },
    async turn(s, choice) {
      const id = await pda('duel', key(owner));
      const args = [...u32(s.nonce), ...u32(s.round), choice];
      if (s.delegated) {
        const session = await sessionFor(owner);
        // A key from another browser cannot sign. Fall back to the wallet.
        const mine = session.address === s.session ? session : undefined;
        if (!mine && globalThis.process?.env?.REQUIRE_SESSION) throw Error('Session key missing');
        return send('fast_turn', [writable(id), ...commit], args, eu, mine);
      }
      return send('solo_turn', [writable(id)], args);
    },
    async claim(s) {
      const id = await pda('duel', key(owner));
      return send('claim_relic', [
        writable(id),
        writable(await pda('relic', key(id), u32(s.nonce))),
        writable(address('Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh')),
        readonly(SYSTEM_PROGRAM_ADDRESS),
        readonly(await pda('identity')),
        readonly(address('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz')),
        readonly(address('SysvarS1otHashes111111111111111111111111111')),
      ]);
    },
    async market({ fresh = false } = {}) {
      return list('Relic', relicLayout, fresh);
    },
    // Cheap direct read for specific relic PDAs (e.g. sealed cards awaiting VRF reveal).
    async relicsByIds(ids) {
      if (!ids?.length) return [];
      const { value } = await rpc
        .getMultipleAccounts(ids, { commitment: 'confirmed', encoding: 'base64' })
        .send();
      return value
        .map((a, i) => (a?.owner === programAddress ? { pubkey: ids[i], ...decodeAs(relicLayout, a) } : null))
        .filter(Boolean);
    },
    async players() {
      return list('Player', playerLayout);
    },
    async vault() {
      const id = await pda('vault');
      const [{ value }, rent] = await Promise.all([
        rpc.getBalance(id, { commitment: 'confirmed' }).send(),
        rpc.getMinimumBalanceForRentExemption(0n).send(),
      ]);
      return { address: id, lamports: value, rent };
    },
    async listCard(card, price) {
      return send('list_relic', [writable(card.pubkey)], getU64Encoder().encode(price));
    },
    async buy(card) {
      return send(
        'buy_relic',
        [
          writable(card.pubkey),
          writable(card.owner),
          writable(card.origin),
          writable(await pda('vault')),
          readonly(SYSTEM_PROGRAM_ADDRESS),
        ],
        getU64Encoder().encode(card.ask),
      );
    },
    async mintCard(name, index = 0) {
      const encoded = encodeName(name);
      const mint = await pda('card', key(owner), u32(index));
      const [ata] = await findAssociatedTokenPda({ mint, owner, tokenProgram: TOKEN_PROGRAM_ADDRESS });
      return send(
        'mint_card',
        [
          writable(await playerKey(owner)),
          writable(mint),
          writable(ata),
          readonly(TOKEN_PROGRAM_ADDRESS),
          readonly(ASSOCIATED_TOKEN_PROGRAM_ADDRESS),
          readonly(SYSTEM_PROGRAM_ADDRESS),
        ],
        [...u32(index), ...encoded],
      );
    },
    // The battle behind a room code, or null if no such room exists.
    async battle(name) {
      if (!/^[A-Za-z0-9]{1,32}$/.test(name)) return null;
      const a = await read(rpc, await battleKey(name));
      if (a?.owner !== programAddress) return null;
      return battleLayout.decode(getBase64Encoder().encode(a.data[0]), 8);
    },
    // True if this room plays gasless on the rollup (it has seats for browser keys).
    async gasless(name) {
      const a = await read(rpc, await seatsKey(await battleKey(name)));
      return a?.owner === programAddress;
    },
    async openRoom(name) {
      const encoded = encodeName(name);
      const session = await sessionFor('pvp:' + owner, true);
      const id = await battleKey(name);
      return send(
        'open_room',
        [...(await lobby(name)), writable(await seatsKey(id)), readonly(SYSTEM_PROGRAM_ADDRESS)],
        [...encoded, ...key(session.address)],
      );
    },
    async closeRoom(name) {
      const id = await battleKey(name);
      return send('close_room', [...(await lobby(name)), writable(await seatsKey(id))]);
    },
    // One signature: take the second seat, then hand the battle, both player records and
    // the seats to the rollup so every turn after this is free.
    async takeSeat(name) {
      const id = await battleKey(name);
      const b = await this.battle(name);
      if (!b) throw Error('No room with that code.');
      // Already seated (a repeated join): nothing to do.
      if (b.players.includes(owner) && b.battleStatus === 1) return;
      if (b.battleStatus !== 0) throw Error('That room already has two players.');
      const session = await sessionFor('pvp:' + owner, true);
      const seatId = await seatsKey(id);
      const take = await ix('take_seat', [...(await lobby(name)), writable(seatId)], [...key(session.address)]);
      const hand = async (kind, target) =>
        ix('delegate_seat', [readonly(id), ...(await delegateKeys(target))], [kind]);
      return submit([
        take,
        await hand(1, await playerKey(b.players[0])),
        await hand(2, await playerKey(owner)),
        await hand(3, seatId),
        await hand(0, id),
      ]);
    },
    async createBattle(name) {
      const encoded = encodeName(name);
      return send('create_battle', [...(await lobby(name)), readonly(SYSTEM_PROGRAM_ADDRESS)], encoded);
    },
    async joinBattle(name) {
      return send('join_battle', await lobby(name));
    },
    async cancelBattle(name) {
      return send('cancel_battle', await lobby(name));
    },
    async play(b, choice) {
      if (b.gasless) return arenaTurn(b, choice);
      if (b.privateMode) return this.hidden(b, choice);
      return send('play', await seats(b), [choice, ...u32(b.round)]);
    },
    // Claims the win when the opponent has not moved for IDLE_SECONDS (gasless only).
    // The rollup's clock can trail the browser's by a few seconds, so a claim made right at
    // the limit may be refused as early. Rollup turns are free: retry for a short while.
    async claimIdle(b) {
      for (let i = 0; ; i++) {
        try {
          return await arenaTurn(b, 3);
        } catch (e) {
          if (i >= 6) throw e;
          await new Promise((ok) => setTimeout(ok, 2000));
        }
      }
    },
    async quitBattle(b) {
      if (b.gasless) return arenaTurn(b, 0);
      if (b.privateMode) return send('forfeit_private', await seats(b));
      return send('quit_battle', await seats(b));
    },
  };
}
