// Multiplayer lobby: who is online, quick matchmaking, rooms and invites.
//
// Solana stays the authority for every game. A room code is the name of an on-chain
// battle, the host opens it with create_battle and the guest enters it with join_battle,
// so the program checks every seat. This service only helps two people find each other.
//
// State lives in one small JSON document. On Vercel it is kept in Redis (Upstash REST),
// because separate function instances do not share memory; locally it stays in memory.
// Writes use compare-and-swap, so two players acting at the same moment never overwrite
// each other.

export const SEEN_FOR = 20000; // a player disappears 20 s after their last check-in
const REFRESH_AFTER = 8000; // an unchanged player re-saves their check-in this often
const INVITE_FOR = 120000;
const PAIR_FOR = 90000; // time for a matched pair to open and join their battle
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WALLET = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CODE = /^[A-Za-z0-9]{4,32}$/;

export function newCode(random = Math.random) {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(random() * CODE_CHARS.length)];
  return code;
}

const blank = () => ({ players: {}, invites: [], pairs: {} });

export function memoryStore() {
  let raw = '';
  return {
    async read() {
      return raw;
    },
    async swap(before, after) {
      if (raw !== before) return false;
      raw = after;
      return true;
    },
  };
}

// Upstash Redis over its REST API, so no client library or open socket is needed.
const SWAP = `local c = redis.call('GET', KEYS[1])
if (c == false and ARGV[1] == '') or c == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'PX', 86400000)
  return 1
end
return 0`;
export function redisStore(url, token, key = 'rift-relics:lobby') {
  async function run(command) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw Error('Lobby store ' + r.status);
    return (await r.json()).result;
  }
  return {
    async read() {
      return (await run(['GET', key])) ?? '';
    },
    async swap(before, after) {
      return (await run(['EVAL', SWAP, '1', key, before, after])) === 1;
    },
  };
}

export function storeFromEnv(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? redisStore(url, token) : memoryStore();
}

function tidy(doc, now) {
  for (const [wallet, p] of Object.entries(doc.players)) if (now - p.at > SEEN_FOR) delete doc.players[wallet];
  for (const [code, pair] of Object.entries(doc.pairs)) {
    const gone = !doc.players[pair.host] || !doc.players[pair.guest];
    const started = doc.players[pair.guest]?.inGame || doc.players[pair.host]?.inGame;
    if (gone || started || now - pair.at > PAIR_FOR) delete doc.pairs[code];
  }
  // An invite lasts while its host is online and still holding that room open.
  doc.invites = doc.invites.filter((i) => {
    const host = doc.players[i.from];
    const to = doc.players[i.to];
    return now - i.at < INVITE_FOR && host?.hosting === i.code && !host.inGame && to && !to.inGame;
  });
}

const pairOf = (doc, wallet) => Object.entries(doc.pairs).find(([, p]) => p.host === wallet || p.guest === wallet);

function status(p, doc, wallet) {
  if (p.inGame) return 'game';
  if (pairOf(doc, wallet)) return 'matched';
  if (p.queued) return 'queue';
  if (p.hosting) return 'room';
  return 'idle';
}

// Pairs the longest-waiting players. Whoever already holds an open battle hosts, so a
// room that is waiting can be filled straight from the queue.
function matchmake(doc, now, random) {
  const waiting = Object.entries(doc.players)
    .filter(([w, p]) => p.queued && !p.inGame && !pairOf(doc, w))
    .sort((a, b) => a[1].queued - b[1].queued);
  while (waiting.length >= 2) {
    const first = waiting.shift();
    const second = waiting.shift();
    const [host, guest] = !first[1].hosting && second[1].hosting ? [second, first] : [first, second];
    let code = host[1].hosting;
    while (!code || doc.pairs[code]) code = newCode(random);
    doc.pairs[code] = { host: host[0], guest: guest[0], at: now };
    host[1].queued = 0;
    guest[1].queued = 0;
  }
}

function view(doc, wallet, now) {
  const me = doc.players[wallet];
  const pair = pairOf(doc, wallet);
  const other = pair && (pair[1].host === wallet ? pair[1].guest : pair[1].host);
  return {
    me: me && { wallet, name: me.name, status: status(me, doc, wallet), hosting: me.hosting || null },
    online: Object.entries(doc.players)
      .filter(([w]) => w !== wallet)
      .map(([w, p]) => ({ wallet: w, name: p.name, status: status(p, doc, w) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    invites: doc.invites
      .filter((i) => i.to === wallet)
      .map((i) => ({ code: i.code, from: i.from, name: doc.players[i.from]?.name ?? 'A player', at: i.at })),
    match: pair ? {
      code: pair[0],
      role: pair[1].host === wallet ? 'host' : 'guest',
      opponent: { wallet: other, name: doc.players[other]?.name ?? 'Opponent' },
      at: pair[1].at,
    } : null,
    searching: Object.values(doc.players).filter((p) => p.queued).length,
    now,
  };
}

class Refused extends Error {}

// names(wallet) returns the player's registered on-chain name, or null if unregistered.
export function lobby({ store = memoryStore(), names, clock = Date.now, random = Math.random } = {}) {
  const known = new Map();
  async function nameOf(wallet) {
    const hit = known.get(wallet);
    if (hit && clock() - hit.at < 600000) return hit.name;
    const name = await names(wallet);
    if (name) {
      if (known.size >= 5000) known.delete(known.keys().next().value);
      known.set(wallet, { name, at: clock() });
    }
    return name;
  }

  // Applies one action to the shared document, retrying if someone else wrote first.
  async function update(wallet, act) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const raw = await store.read();
      const doc = raw ? JSON.parse(raw) : blank();
      const now = clock();
      const before = JSON.stringify(doc);
      tidy(doc, now);
      const result = act(doc, now);
      tidy(doc, now);
      matchmake(doc, now, random);
      const after = JSON.stringify(doc);
      // Most check-ins change nothing, so they cost one read and no write.
      if (after === before) return { ...view(doc, wallet, now), ...result };
      if (await store.swap(raw, after)) return { ...view(doc, wallet, now), ...result };
      await new Promise((ok) => setTimeout(ok, 20 + random() * 60 * (attempt + 1)));
    }
    throw Error('The lobby is busy. Try again.');
  }

  const actions = {
    // Check-in. The client reports what Solana says about it: the open battle it hosts
    // (if any) and whether it is in a game.
    hello(doc, now, me, body) {
      const hosting = typeof body.hosting === 'string' && CODE.test(body.hosting) ? body.hosting : '';
      const inGame = !!body.inGame;
      const changed = me.hosting !== hosting || me.inGame !== inGame;
      if (changed || now - me.at >= REFRESH_AFTER) me.at = now;
      me.hosting = hosting;
      me.inGame = inGame;
      if (inGame) me.queued = 0;
    },
    queue(doc, now, me) {
      if (me.inGame) throw new Refused('You are already in a game.');
      if (!me.queued) me.queued = now;
    },
    leave(doc, now, me, body, wallet) {
      me.queued = 0;
      const pair = pairOf(doc, wallet);
      if (pair) {
        delete doc.pairs[pair[0]];
        // The other player goes back to the front of the queue.
        const other = doc.players[pair[1].host === wallet ? pair[1].guest : pair[1].host];
        if (other && !other.inGame) other.queued = pair[1].at - 1;
      }
      doc.invites = doc.invites.filter((i) => i.from !== wallet);
    },
    invite(doc, now, me, body, wallet) {
      if (!me.hosting) throw new Refused('Open a room before inviting someone.');
      const to = String(body.to ?? '').trim();
      if (!to) throw new Refused('Enter a player name.');
      const matches = Object.entries(doc.players).filter(
        ([w, p]) => w !== wallet && (w === to || p.name.toLowerCase() === to.toLowerCase()),
      );
      if (!matches.length) throw new Refused(`${to} is not online right now. Send them the room code instead.`);
      if (matches.length > 1) throw new Refused(`More than one ${to} is online. Use Invite next to their name.`);
      const [target, p] = matches[0];
      if (p.inGame) throw new Refused(`${p.name} is in a game right now.`);
      doc.invites = doc.invites.filter((i) => !(i.to === target && i.code === me.hosting));
      doc.invites.push({ from: wallet, to: target, code: me.hosting, at: now });
      return { invited: p.name };
    },
    dismiss(doc, now, me, body, wallet) {
      doc.invites = doc.invites.filter((i) => !(i.to === wallet && i.code === body.code));
    },
    bye(doc, now, me, body, wallet) {
      actions.leave(doc, now, me, body, wallet);
      delete doc.players[wallet];
    },
  };

  async function act(wallet, body) {
    if (!WALLET.test(wallet ?? '')) throw new Refused('Invalid wallet.');
    const action = actions[body.action] ? body.action : 'hello';
    const name = action === 'bye' ? 'gone' : await nameOf(wallet);
    if (!name) throw new Refused('Register a player before playing online.');
    return update(wallet, (doc, now) => {
      if (action === 'bye' && !doc.players[wallet]) return {};
      const me = (doc.players[wallet] ??= { name, at: now, hosting: '', inGame: false, queued: 0 });
      if (action !== 'bye') me.name = name;
      if (action !== 'hello') {
        me.at = now;
        actions.hello(doc, now, me, { hosting: body.hosting ?? me.hosting, inGame: body.inGame ?? me.inGame });
      }
      return actions[action](doc, now, me, body, wallet) ?? {};
    });
  }

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    if (req.method !== 'POST') return res.writeHead(405).end('{}');
    try {
      const body = await readBody(req);
      res.end(JSON.stringify(await act(body.wallet, body)));
    } catch (e) {
      const refused = e instanceof Refused;
      if (!refused) console.error('lobby', e);
      res.writeHead(refused ? 400 : 503).end(JSON.stringify({ error: refused ? e.message : 'Lobby unavailable. Retrying…' }));
    }
  }
  return { act, handle };
}

function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string') return Promise.resolve(JSON.parse(req.body || '{}'));
  return new Promise((ok, fail) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 4096) {
        req.destroy?.();
        fail(new Refused('Too large.'));
      }
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(raw || '{}'));
      } catch {
        fail(new Refused('Invalid request.'));
      }
    });
    req.on('error', fail);
  });
}
