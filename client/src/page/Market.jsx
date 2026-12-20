import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useGlobalContext } from '../context';
import { Card } from '../components';
import { parseSolToLamports, quote } from '../market';
import { friendlyError } from '../contract/rpc';
import styles from '../styles';

const RARITY = ['', 'Common', 'Rare', 'Legendary'];
const POWER = [0, 3, 6, 10];
const TONE = ['', 'text-ink', 'text-ink', 'text-ember-deep'];
const sol = (n) => Number(n) / 1e9;
const short = (a) => a.slice(0, 4) + '…' + a.slice(-4);

export default function Market() {
  const { contract, equipped, equip } = useGlobalContext();
  const [rows, setRows] = useState([]);
  // Hold the empty state until the first read lands, so a loading market never claims to be empty.
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState(0);
  const [price, rate] = useState(null);
  const [vault, setVault] = useState(null);
  const [people, setPeople] = useState({});
  const [busy, lock] = useState(false);
  const [message, show] = useState('');
  const [offline, warn] = useState(false);
  const [input, edit] = useState({});
  useEffect(() => {
    if (!contract) return;
    let stopped = false,
      timer;
    async function load() {
      const [items, tick, fees, who] = await Promise.allSettled([
        contract.market(),
        quote(),
        contract.vault(),
        contract.players(),
      ]);
      if (stopped) return;
      warn(items.status === 'rejected');
      if (items.value) {
        setRows(items.value);
        setLoaded(true);
      }
      if (fees.value) setVault(fees.value);
      if (who.value) setPeople(Object.fromEntries(who.value.map((p) => [p.playerAddress, p.playerName])));
      rate(tick.value?.price);
      timer = setTimeout(load, document.hidden ? 15000 : 4500);
    }
    const onVisible = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        load();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [contract]);
  // Poll sealed cards awaiting VRF reveal directly via getMultipleAccounts so reveals pop in fast.
  const sealedKey = contract
    ? rows
        .filter((c) => c.owner === contract.owner && !c.rarity)
        .map((c) => c.pubkey)
        .sort()
        .join(',')
    : '';
  useEffect(() => {
    if (!contract || !sealedKey) return;
    const ids = sealedKey.split(',');
    let stopped = false,
      timer;
    async function checkSealed() {
      try {
        const fresh = await contract.relicsByIds(ids);
        if (stopped) return;
        const revealed = fresh.filter((c) => c.rarity);
        if (revealed.length) {
          const byId = new Map(revealed.map((c) => [c.pubkey, c]));
          setRows((prev) => prev.map((c) => byId.get(c.pubkey) ?? c));
          contract.market({ fresh: true }).then((next) => !stopped && setRows(next)).catch(() => {});
          return;
        }
      } catch {
        // Ignore transient hiccups; regular market poll continues.
      }
      if (!stopped) timer = setTimeout(checkSealed, 1200);
    }
    timer = setTimeout(checkSealed, 1200);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [contract, sealedKey]);
  if (!contract) return null;
  const me = contract.owner;
  const listed = rows.filter((c) => c.ask > 0n && c.rarity);
  const floor = [1, 2, 3].map((r) =>
    listed.filter((c) => c.rarity === r).reduce((m, c) => (m === null || c.ask < m ? c.ask : m), null),
  );
  // Every sale pays 2.5% into the vault, so vault fees give exact lifetime volume.
  // The first sale also tops the vault up to the rent-exempt minimum, so subtract that.
  const volume = vault && vault.lamports > vault.rent ? (vault.lamports - vault.rent) * 40n : 0n;
  const sales = rows.reduce((n, c) => n + c.sales, 0);
  const board = Object.values(
    rows.reduce((acc, c) => {
      const row = (acc[c.origin] ??= { origin: c.origin, wins: 0, best: 0 });
      row.wins += 1;
      row.best = Math.max(row.best, c.rarity);
      return acc;
    }, {}),
  ).sort((a, b) => b.wins - a.wins || b.best - a.best);
  const cards = tab === 0 ? rows.filter((c) => c.owner === me) : listed.filter((c) => c.owner !== me);
  const usd = (lamports) => (price ? ' ($' + (price * sol(lamports)).toFixed(2) + ')' : '');
  async function trade(fn, text, onSuccess) {
    lock(true);
    show('Awaiting confirmation…');
    try {
      await fn();
      onSuccess?.();
      show(text);
      const [items, fees] = await Promise.allSettled([contract.market({ fresh: true }), contract.vault()]);
      if (items.value) setRows(items.value);
      if (fees.value) setVault(fees.value);
    } catch (e) {
      show(friendlyError(e).slice(0, 160));
    } finally {
      lock(false);
    }
  }
  function list(card) {
    const parsed = parseSolToLamports(input[card.pubkey] || '');
    if (!parsed) return show('Enter a price above 0 and up to 1 SOL.');
    trade(
      () => contract.listCard(card, parsed.lamports),
      'Listed for ' + parsed.display + ' SOL',
      () => {
        if (card.pubkey === equipped) equip('');
        edit((prev) => ({ ...prev, [card.pubkey]: '' }));
      },
    );
  }
  const stat = (label, value) => (
    <div className="px-4 py-3 min-w-[9rem] border-l-[3px] border-ink">
      <p className="text-sm text-ink-2">{label}</p>
      <p className="figure text-3xl font-semibold text-ink">{loaded ? value : '—'}</p>
    </div>
  );
  return (
    <main
      className="relative isolate bg-ash text-ink font-body px-6 sm:px-12 py-8 h-screen overflow-y-auto"
    >
      {/* The grain sits on the viewport, so it covers the page however far it scrolls. */}
      <div aria-hidden="true" className="cast-grain fixed inset-0 -z-10 pointer-events-none" />
      <Link to="/create-battle" className="link text-ink">← Battle lobby</Link>
      <h1 className="font-display font-bold uppercase text-6xl leading-none mt-6 pt-4 border-t-[3px] border-ink">Victory Market</h1>
      <p className="my-4 text-ink-2 max-w-3xl text-lg">
        Cards only come from beating the computer, and rarity comes from MagicBlock VRF. Equip a card to start
        battles with extra HP: Common +3, Rare +6, Legendary +10. Every sale sends 2.5% to the fee vault and 2.5% to
        the player who won the card, so champions earn on every resale.
      </p>
      <p className="mb-6 text-sm text-ink-2">
        {contract.network === 'local' ? 'Local validator' : 'Solana devnet'}, test SOL only.{' '}
        {price ? 'MagicBlock oracle prices SOL at $' + price.toFixed(3) + '.' : 'USD reference offline.'}
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-4 mb-6">
        {stat('Cards won', rows.length)}
        {stat('Listed', listed.length)}
        {stat('Sales', sales)}
        {stat('Volume', sol(volume).toFixed(3) + ' SOL')}
        {[1, 2, 3].map((r) => stat(RARITY[r] + ' floor', floor[r - 1] === null ? '—' : sol(floor[r - 1]) + ' SOL'))}
      </div>
      {vault && contract.network === 'devnet' && (
        <a
          className="link text-sm"
          target="_blank"
          rel="noreferrer"
          href={'https://explorer.solana.com/address/' + vault.address + '?cluster=devnet'}
        >
          Fee vault {short(vault.address)} holds {sol(vault.lamports).toFixed(4)} SOL ↗
        </a>
      )}
      <div className="flex my-6 border-b-[3px] border-ink" role="tablist">
        {['My cards', 'For sale', 'Leaderboard'].map((label, i) => (
          <button
            key={label}
            role="tab"
            aria-selected={tab === i}
            className={`font-display font-bold uppercase text-lg px-5 py-2 -mb-[3px] border-[3px] ${tab === i ? 'bg-plate border-ink border-b-plate' : 'border-transparent text-ink-2 hover:text-ink'}`}
            onClick={() => setTab(i)}
          >
            {label}
          </button>
        ))}
      </div>
      <p role="status" className="text-ink-2">{offline ? 'Market unavailable. Retrying…' : message}</p>
      {tab === 2 ? (
        <table className="mt-4 w-full max-w-2xl text-left border-t-[3px] border-ink">
          <thead className="text-ink-2 text-sm">
            <tr>
              <th className="py-2">#</th>
              <th>Champion</th>
              <th>Cards won</th>
              <th>Best pull</th>
            </tr>
          </thead>
          <tbody>
            {board.map((r, i) => (
              <tr key={r.origin} className={`border-b border-ash-3 ${r.origin === me ? 'font-semibold text-ember-deep' : ''}`}>
                <td className="py-1">{i + 1}</td>
                <td>{people[r.origin] || short(r.origin)}</td>
                <td>{r.wins}</td>
                <td>{RARITY[r.best] || 'Sealed'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          {loaded && !cards.length && (
            <p className="my-6">
              {tab === 0 ? 'Beat the computer and claim your first card.' : 'No other players have listed cards yet.'}
            </p>
          )}
          <div className="flex gap-5 flex-wrap mt-4">
            {cards.map((c) =>
              !c.rarity ? (
                <article key={c.pubkey} className="w-64 bg-plate border-[3px] border-ink shadow-cast p-5">
                  <div className="h-[232px] bg-ink flex items-center justify-center mb-4">
                    <span className="font-display font-bold uppercase text-plate-ink text-2xl">Sealed</span>
                  </div>
                  <h2 className="font-display font-bold uppercase text-xl">Sealed victory card</h2>
                  <p className="text-ink-2">Waiting for MagicBlock VRF</p>
                  <p className="figure text-ink-2">Match {c.edition}</p>
                </article>
              ) : (
                <article key={c.pubkey} className="w-64 bg-plate border-[3px] border-ink shadow-cast p-4">
                  <div className="flex justify-between items-baseline mb-3">
                    <span className={'font-display font-bold uppercase text-xl ' + TONE[c.rarity]}>{RARITY[c.rarity]}</span>
                    <a
                      target="_blank"
                      rel="noreferrer"
                      className="link text-sm"
                      href={'https://explorer.solana.com/address/' + c.pubkey + '?cluster=devnet'}
                    >
                      History ↗
                    </a>
                  </div>
                  <Card art={c.art} compact restStyles="mx-auto mb-3 !shadow-none" />
                  <p className="font-semibold">Adds {POWER[c.rarity]} HP when equipped</p>
                  <p className="text-sm text-ink-2">
                    Won by {people[c.origin] || short(c.origin)} in match {c.edition}
                  </p>
                  <p className="text-sm text-ink-2">
                    {c.sales ? c.sales + (c.sales === 1 ? ' sale, last at ' : ' sales, last at ') + sol(c.lastPrice) + ' SOL' : 'Never sold'}
                  </p>
                  <p className="figure text-xl font-semibold my-3 pt-2 border-t border-ash-3">{c.ask ? sol(c.ask) + ' SOL' + usd(c.ask) : 'Unlisted'}</p>
                  {tab === 0 ? (
                    c.ask ? (
                      <button
                        className={styles.btn}
                        disabled={busy}
                        onClick={() => trade(() => contract.listCard(c, 0n), 'Listing removed')}
                      >
                        Delist
                      </button>
                    ) : (
                      <>
                        <button
                          className={'btn-secondary w-full mb-3 ' + (equipped === c.pubkey ? '!bg-ink !text-plate-ink' : '')}
                          onClick={() => equip(equipped === c.pubkey ? '' : c.pubkey)}
                        >
                          {equipped === c.pubkey ? 'Equipped' : 'Equip for battle'}
                        </button>
                        <input
                          aria-label="Listing price in SOL"
                          className="p-2 bg-ash-2 text-ink placeholder:text-ink-muted border-2 border-ink shadow-well w-full mb-3"
                          placeholder="Price in SOL"
                          inputMode="decimal"
                          value={input[c.pubkey] || ''}
                          onChange={(e) => edit({ ...input, [c.pubkey]: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !busy) list(c);
                          }}
                        />
                        <button className={styles.btn} disabled={busy} onClick={() => list(c)}>
                          List for sale
                        </button>
                      </>
                    )
                  ) : (
                    <>
                      <button
                        disabled={busy}
                        className={styles.btn}
                        onClick={() => trade(() => contract.buy(c), 'Card added to your collection')}
                      >
                        Buy for {sol(c.ask)} SOL
                      </button>
                      <p className="text-xs text-ink-2 mt-2">
                        {c.origin === c.owner
                          ? 'Seller gets ' + sol(c.ask - c.ask / 40n) + ', vault ' + sol(c.ask / 40n)
                          : 'Seller gets ' + sol(c.ask - c.ask / 20n) + ', winner royalty ' + sol(c.ask / 40n) + ', vault ' + sol(c.ask / 40n)}
                      </p>
                    </>
                  )}
                </article>
              ),
            )}
          </div>
        </>
      )}
    </main>
  );
}
