import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useGlobalContext } from '../context';
import { CustomButton, PageHOC } from '../components';
import styles from '../styles';

const STATUS = {
  idle: 'In the lobby',
  queue: 'Looking for a match',
  room: 'Waiting in a room',
  matched: 'Starting a match',
  game: 'In game',
};
const INVITABLE = new Set(['idle', 'queue', 'room']);

function Panel({ title, children, className = '' }) {
  return (
    <section className={'bg-plate border-[3px] border-ink shadow-cast p-5 ' + className}>
      {title && <h2 className="font-display font-bold uppercase text-xl mb-3">{title}</h2>}
      {children}
    </section>
  );
}

function useSeconds(since) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!since) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [since]);
  if (!since) return 0;
  return Math.max(0, Math.floor((now - since) / 1000));
}
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const field = styles.input.replace('sm:max-w-[60%]', '') + ' w-full uppercase tracking-widest figure';

const JoinBattle = () => {
  const {
    lobby,
    unavailable,
    hosting,
    joining,
    opening,
    joinRoom,
    openRoom,
    closeRoom,
    invite,
    findMatch,
    stopSearching,
    declineInvite,
    setErrorMessage,
    setShowAlert,
    startSolo,
    contract,
  } = useGlobalContext();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [code, setCode] = useState(() => new URLSearchParams(search).get('code')?.toUpperCase() ?? '');
  useEffect(() => {
    const incoming = new URLSearchParams(search).get('code')?.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (incoming) setCode(incoming);
  }, [search]);
  const [friend, setFriend] = useState('');
  const [busy, setBusy] = useState('');
  const [searchStart, setSearchStart] = useState(0);
  const status = lobby?.me?.status;
  const match = lobby?.match;
  const online = lobby?.online ?? [];
  const invites = lobby?.invites ?? [];
  useEffect(() => {
    setSearchStart((s) => (status === 'queue' ? s || Date.now() : 0));
  }, [status]);
  const waited = useSeconds(searchStart);

  async function run(label, fn) {
    if (busy) return;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setErrorMessage(e);
    } finally {
      setBusy('');
    }
  }
  async function copy(text, what) {
    try {
      await navigator.clipboard.writeText(text);
      setShowAlert({ status: true, type: 'success', message: what + ' copied.' });
    } catch {
      setErrorMessage(`Copy failed. The code is ${hosting}.`);
    }
  }
  const link = hosting && `${window.location.origin}/join-battle?code=${hosting}`;
  // Rooms opened with a browser key are gasless. Wallet-signed rooms play privately on the TEE.
  const [privateRoom, setPrivateRoom] = useState(false);
  useEffect(() => {
    let live = true;
    setPrivateRoom(false);
    if (hosting && contract) contract.gasless(hosting).then((g) => live && setPrivateRoom(!g), () => {});
    return () => {
      live = false;
    };
  }, [hosting, contract]);

  let main;
  if (match) {
    const host = match.role === 'host';
    main = (
      <Panel title={`Matched with ${match.opponent.name}`}>
        <p className="text-ink-2" aria-live="polite">
          {host
            ? hosting === match.code
              ? `Battle open. Waiting for ${match.opponent.name} to join…`
              : 'Approve the battle in your wallet to open it.'
            : `Waiting for ${match.opponent.name} to open the battle, then approve joining in your wallet.`}
        </p>
        <button type="button" className="link mt-3" onClick={() => run('leave', stopSearching)}>
          Cancel
        </button>
      </Panel>
    );
  } else if (hosting) {
    main = (
      <Panel title={privateRoom ? 'Your private room' : 'Your room'}>
        <p className="text-ink-2 mb-2">
          Share this code. The first player to join plays you.
          {privateRoom && ' Moves stay sealed in MagicBlock\'s TEE until both players have chosen.'}
        </p>
        <div className="flex flex-wrap items-center gap-4 mb-4">
          <span className="figure font-display font-bold text-5xl tracking-[0.2em] text-ink">{hosting}</span>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary !py-1.5 !px-3 text-sm" onClick={() => copy(hosting, 'Room code')}>
              Copy code
            </button>
            <button type="button" className="btn-secondary !py-1.5 !px-3 text-sm" onClick={() => copy(link, 'Invite link')}>
              Copy link
            </button>
          </div>
        </div>
        <form
          className="flex flex-wrap gap-2 items-end mb-4"
          onSubmit={(e) => {
            e.preventDefault();
            run('invite', async () => {
              if (await invite(friend)) setFriend('');
            });
          }}
        >
          <label className="flex-1 min-w-[200px]">
            <span className={styles.label + ' block'}>Invite a player by name</span>
            <input
              className={field.replace(' uppercase tracking-widest figure', '')}
              value={friend}
              maxLength={44}
              placeholder="Player name"
              onChange={(e) => setFriend(e.target.value.replace(/[^A-Za-z0-9]/g, ''))}
            />
          </label>
          <button type="submit" className="btn-primary !py-3" disabled={!friend || !!busy}>
            {busy === 'invite' ? 'Sending…' : 'Send invite'}
          </button>
        </form>
        <p className="text-ink font-medium" aria-live="polite">
          {status === 'queue'
            ? `Also searching for a match · ${clock(waited)}`
            : 'Waiting for an opponent. Keep this tab open.'}
        </p>
        <div className="flex flex-wrap gap-x-5 gap-y-2 mt-3">
          {status === 'queue' ? (
            <button type="button" className="link" onClick={() => run('leave', stopSearching)}>
              Stop searching
            </button>
          ) : (
            <button type="button" className="link" onClick={() => run('queue', findMatch)}>
              Also find a random opponent
            </button>
          )}
          <button type="button" className="link" onClick={() => navigate('/battleground')}>
            Choose battleground
          </button>
          <button type="button" className="link text-ember-deep" disabled={!!busy} onClick={() => run('close', closeRoom)}>
            {busy === 'close' ? 'Closing…' : 'Close room'}
          </button>
        </div>
      </Panel>
    );
  } else if (status === 'queue') {
    main = (
      <Panel title="Finding an opponent">
        <p className="figure text-4xl font-display font-bold mb-2" aria-live="off">
          {clock(waited)}
        </p>
        <p className="text-ink-2 mb-4" aria-live="polite">
          {lobby.searching > 1
            ? `${lobby.searching} players searching. Pairing you now…`
            : 'You are first in line. The next player who searches plays you.'}
        </p>
        <CustomButton secondary title="Cancel search" handleClick={() => run('leave', stopSearching)} />
      </Panel>
    );
  } else {
    main = (
      <Panel title="Play a person">
        <div className="flex flex-wrap gap-3 mb-3">
          <CustomButton title="Find a match" disabled={!lobby || !!busy} handleClick={() => run('queue', findMatch)} />
          <CustomButton
            secondary
            title={opening && busy === 'room' ? 'Approve in wallet…' : 'Create a room'}
            disabled={!lobby || !!busy || !!opening}
            handleClick={() => run('room', openRoom)}
          />
          <CustomButton
            secondary
            title={busy === 'private' ? 'Approve in wallet…' : 'Private battle'}
            disabled={!lobby || !!busy || !!opening || contract?.network !== 'devnet'}
            handleClick={() => run('private', () => openRoom(true))}
          />
        </div>
        <p className="text-ink-2">
          Find a match pairs you with the next player who is searching. A room gives you a code to share or
          invite a friend into. Both play gasless on MagicBlock.
          {lobby?.searching ? ` ${lobby.searching} searching now.` : ''}
        </p>
        <p className="text-ink-2 mt-2">
          A private battle opens a room whose moves are sealed in MagicBlock&apos;s TEE, so neither player sees the
          other&apos;s choice until the round resolves. Each move asks your wallet to approve.
        </p>
      </Panel>
    );
  }

  return (
    <div className="grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6 items-start">
      <div className="flex flex-col gap-6 min-w-0">
        {invites.map((i) => (
          <section
            key={i.code + i.from}
            className="bg-ink text-plate-ink border-[3px] border-ink shadow-cast p-5 flex flex-wrap items-center justify-between gap-4"
            role="alert"
          >
            <p>
              <strong className="font-display uppercase text-xl">{i.name}</strong> invited you to a battle in room{' '}
              <span className="figure">{i.code}</span>.
            </p>
            <div className="flex gap-3">
              <CustomButton
                title={joining === i.code ? 'Joining…' : 'Accept'}
                disabled={!!joining}
                handleClick={() => joinRoom(i.code)}
              />
              <button type="button" className="link text-plate-ink" onClick={() => declineInvite(i.code)}>
                Decline
              </button>
            </div>
          </section>
        ))}
        {!lobby && (
          <p role="status" className="text-ink-2">
            {unavailable ? 'Lobby unavailable. Retrying…' : 'Connecting to the lobby…'}
          </p>
        )}
        {main}
        {!hosting && !match && (
          <Panel title="Join with a code">
            <form
              className="flex flex-wrap gap-2 items-end"
              onSubmit={(e) => {
                e.preventDefault();
                joinRoom(code);
              }}
            >
              <label className="flex-1 min-w-[180px]">
                <span className="sr-only">Room code</span>
                <input
                  className={field}
                  value={code}
                  maxLength={32}
                  placeholder="K7M2QX"
                  onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())}
                />
              </label>
              <button type="submit" className="btn-primary !py-3" disabled={!code || !!joining}>
                {joining && joining === code ? 'Joining…' : 'Join room'}
              </button>
            </form>
          </Panel>
        )}
        <button
          type="button"
          className="link text-ink text-left w-fit"
          disabled={contract?.network !== 'devnet'}
          onClick={startSolo}
        >
          Play vs Computer instead
        </button>
      </div>

      <Panel title={`Online now${lobby ? ` (${online.length})` : ''}`}>
        {lobby && unavailable && <p className="text-ember-deep text-sm mb-2">Reconnecting…</p>}
        {online.length ? (
          <ul className="flex flex-col">
            {online.map((p) => (
              <li key={p.wallet} className="flex items-center justify-between gap-3 py-2 border-b border-ash-3 last:border-0">
                <span className="min-w-0">
                  <span className="font-semibold block truncate">{p.name}</span>
                  <span className={`text-sm ${p.status === 'game' ? 'text-ember-deep font-medium' : 'text-ink-2'}`}>
                    {STATUS[p.status]}
                  </span>
                </span>
                {INVITABLE.has(p.status) && !match && (
                  <button
                    type="button"
                    className="btn-secondary !py-1 !px-3 text-sm shrink-0"
                    disabled={!!busy || !!opening}
                    onClick={() => run('invite', () => invite(p.wallet))}
                  >
                    Invite
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-2">
            {lobby ? 'Nobody else is here yet. Create a room and send the code to a friend.' : '…'}
          </p>
        )}
      </Panel>
    </div>
  );
};

export default PageHOC(
  JoinBattle,
  <>Play online</>,
  <>Find a match, open a room, or invite a friend. Every battle is two players on Solana.</>,
  { wide: true },
);
