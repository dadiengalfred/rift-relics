import React, { createContext, useCallback, useState, useContext, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

import { useLobby } from './useLobby';
import { friendlyError, isTransient } from '../contract/rpc';
import { newCode } from '../../lobby.js';

const GlobalContext = createContext();
export const useGlobalContext = () => useContext(GlobalContext);
const empty = { players: [], pendingBattles: [], battles: [] };
const INVITE_KEY = 'rift-relics-invite';
const CODE_RE = /^[A-Za-z0-9]{4,32}$/;

export function GlobalContextProvider({ children }) {
  const [battleGround, setBattleGround] = useState(() => {
    const saved = localStorage.getItem('battleground');
    return ['bg-void', 'bg-forge', 'bg-frost', 'bg-grove'].includes(saved) ? saved : 'bg-forge';
  });
  const [battleName, setBattleName] = useState('');
  const [contract, setContract] = useState(null);
  const [gameData, setGameData] = useState(empty);
  const [showAlert, setShowAlert] = useState({ status: false });
  const [loadedContract, setLoadedContract] = useState(null);
  // Finished computer match the player closed, per wallet, so a reload does not reopen it.
  const [closed, setClosed] = useState({});
  // Card the player carries into computer battles. Stored per browser.
  const [equipped, setEquipped] = useState(() => localStorage.getItem('rift-relics-equip') || '');
  function equip(id) {
    localStorage.setItem('rift-relics-equip', id || '');
    setEquipped(id || '');
  }
  const walletAddress = contract?.owner;
  const closedKey = 'rift-relics-dismissed:' + walletAddress;
  const dismissed = walletAddress
    ? closed[walletAddress] ?? (Number(localStorage.getItem(closedKey)) || 0)
    : 0;
  function dismiss(nonce) {
    if (!walletAddress) return;
    setClosed((c) => ({ ...c, [walletAddress]: nonce }));
    if (nonce) localStorage.setItem(closedKey, String(nonce));
    else localStorage.removeItem(closedKey);
  }
  const player1Ref = useRef(),
    player2Ref = useRef();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const mine = gameData.activeBattle;
  // The open room this player hosts on Solana, if any. Its name is the room code.
  const onChain = mine?.battleStatus === 0 && mine.players[0] === walletAddress ? mine.name : '';
  // A room we just opened, until the next Solana read shows it. Without this a check-in
  // sent in between would tell the lobby the room is gone and drop its invites.
  const [opened, setOpened] = useState('');
  useEffect(() => {
    if (onChain || mine?.battleStatus === 1) setOpened('');
  }, [onChain, mine?.battleStatus]);
  const hosting = onChain || opened;
  const inGame = mine?.battleStatus === 1;
  const registered = !!contract && gameData.players.some((p) => p.playerAddress === walletAddress);
  const { lobby, unavailable, send } = useLobby({
    contract,
    active: registered && (pathname === '/join-battle' || !!hosting || inGame),
    hosting,
    inGame,
  });
  const [joining, setJoining] = useState('');
  const [opening, setOpening] = useState('');
  const freeing = useRef(null);
  const startingSolo = useRef(false);
  const leavingSolo = useRef(false);
  const refreshRef = useRef(async () => null);
  const latestRoom = useRef({ onChain: '', hosting: '' });
  latestRoom.current = { onChain, hosting };
  const refreshNow = useCallback(() => refreshRef.current(), []);

  // Preserve an invite link's ?code=... across wallet connection and registration.
  useEffect(() => {
    const code = new URLSearchParams(search).get('code')?.trim().toUpperCase();
    if (code && CODE_RE.test(code) && (!contract || !registered)) {
      sessionStorage.setItem(INVITE_KEY, code);
    }
  }, [search, contract, registered]);

  // A player can sit in one battle at a time, so leave our own open room before joining another.
  // Rooms opened with a browser key play gasless; older rooms use the original path.
  async function dropRoom(code) {
    if (await contract.gasless(code)) await contract.closeRoom(code);
    else await contract.cancelBattle(code);
  }
  async function enter(code) {
    if (await contract.gasless(code)) await contract.takeSeat(code);
    else await contract.joinBattle(code);
  }
  async function leaveOwnRoom(except) {
    const own = latestRoom.current.onChain;
    if (own && own !== except) await dropRoom(own);
  }
  async function joinRoom(input) {
    const code = String(input || '').trim().toUpperCase();
    if (!code) return;
    setJoining(code);
    try {
      const b = await contract.battle(code);
      if (!b) throw Error(`No room with code ${code}. Check the code and try again.`);
      if (b.players[0] === walletAddress) throw Error('That is your own room. Share the code with your opponent.');
      if (b.battleStatus !== 0) throw Error(`The game in room ${code} has already started.`);
      await leaveOwnRoom(code);
      await enter(code);
      send('dismiss', { code }).catch(() => {});
      await refreshRef.current();
    } catch (e) {
      setErrorMessage(e);
    } finally {
      setJoining('');
    }
  }
  // A private room is a wallet-signed battle whose moves are then sealed in MagicBlock's TEE.
  async function openRoom(privateRoom = false) {
    if (latestRoom.current.hosting) return latestRoom.current.hosting;
    const code = newCode(() => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
    setOpening(code);
    try {
      if (privateRoom === true) await contract.createBattle(code);
      else await contract.openRoom(code);
      setOpened(code);
      await send('hello', { hosting: code }).catch(() => {});
      refreshRef.current();
      return code;
    } finally {
      setOpening('');
    }
  }
  async function closeRoom() {
    try {
      if (lobby?.me?.status === 'queue' || lobby?.match) await send('leave');
      if (latestRoom.current.onChain) await dropRoom(latestRoom.current.onChain);
      setOpened('');
      await send('hello', { hosting: '' }).catch(() => {});
      await refreshRef.current();
    } catch (e) {
      setErrorMessage(e);
    }
  }
  async function invite(to) {
    try {
      const code = await openRoom();
      const { invited } = await send('invite', { to, hosting: code });
      setShowAlert({ status: true, type: 'success', message: `Invite sent to ${invited}. Room ${code}.` });
      return true;
    } catch (e) {
      setErrorMessage(e);
      return false;
    }
  }
  // The player's own choice to search. If the lobby drops them (a sleeping background
  // tab misses check-ins), the next check-in puts them back in the queue.
  const [searching, setSearching] = useState(false);
  const findMatch = () => {
    setSearching(true);
    return send('queue').catch(setErrorMessage);
  };
  const stopSearching = () => {
    setSearching(false);
    return send('leave').catch(setErrorMessage);
  };
  const lobbyStatus = lobby?.me?.status;
  useEffect(() => {
    if (lobby?.match || inGame) setSearching(false);
    else if (searching && (lobbyStatus === 'idle' || lobbyStatus === 'room')) send('queue').catch(() => {});
  }, [lobbyStatus, !!lobby?.match, inGame]);
  const declineInvite = (code) => send('dismiss', { code }).catch(setErrorMessage);

  // Quick match: once the lobby pairs two players, the host opens the battle on Solana
  // with the match code and the guest joins it as soon as it appears.
  const pairing = lobby?.match;
  const seating = useRef(null);
  useEffect(() => {
    if (!pairing || inGame || freeing.current === pairing.code) return;
    let stopped = false;
    freeing.current = pairing.code;
    const giveUp = (e) => {
      if (stopped) return;
      setErrorMessage(e);
      send('leave').catch(() => {});
    };
    (async () => {
      if (pairing.role === 'host') {
        if (latestRoom.current.hosting === pairing.code) return;
        try {
          await leaveOwnRoom(pairing.code);
          await contract.openRoom(pairing.code);
          setOpened(pairing.code);
          await send('hello', { hosting: pairing.code }).catch(() => {});
          refreshRef.current();
        } catch (e) {
          giveUp(e);
        }
        return;
      }
      // Guest: wait for the host's battle, then take the second seat.
      for (let i = 0; i < 60 && !stopped; i++) {
        const b = await contract.battle(pairing.code).catch(() => null);
        if (b && b.battleStatus !== 0 && !b.players.includes(walletAddress))
          return giveUp(Error('Someone else took that seat. Searching again…'));
        if (b?.battleStatus === 0 && b.players[0] === pairing.opponent.wallet) {
          // The lobby can briefly drop and restore the match, which re-runs this effect.
          // Only one join per code may be in flight.
          if (seating.current === pairing.code) return;
          seating.current = pairing.code;
          try {
            await leaveOwnRoom(pairing.code);
            await contract.takeSeat(pairing.code);
            await refreshRef.current();
          } catch (e) {
            giveUp(e);
          } finally {
            seating.current = null;
          }
          return;
        }
        await new Promise((ok) => setTimeout(ok, 1500));
      }
      giveUp(Error(`${pairing.opponent.name} did not open the battle. Searching again…`));
    })();
    return () => {
      stopped = true;
    };
  }, [pairing?.code]);
  useEffect(() => {
    if (!pairing) freeing.current = null;
  }, [pairing]);

  const match = gameData.match;
  const fighter = (i) => ({
    health: match.health[i],
    mana: match.mana[i],
    att: match.attack[i],
    def: 10 - match.attack[i],
    playerName: i ? 'Computer' : gameData.players.find((p) => p.playerAddress === walletAddress)?.playerName,
    playerAddress: i ? 'Computer' : walletAddress,
  });
  const solo =
    match &&
    (match.delegated ||
      match.status === 1 ||
      (match.status === 2 && dismissed !== match.nonce && !gameData.activeBattle) ||
      (match.status === 3 && dismissed !== match.nonce && !gameData.activeBattle))
      ? {
          ...match,
          human: fighter(0),
          cpu: fighter(1),
          result: [null, null, 'Victory', 'Defeat', 'Forfeit', 'Claimed'][match.status],
          summary: match.last ? (match.last === 1 ? 'Computer attacked' : 'Computer defended') : '',
        }
      : null;
  async function startSolo() {
    if (match?.status === 2) return dismiss(0);
    if (!contract) return setErrorMessage('Connect a Solana devnet wallet to play the computer.');
    if (startingSolo.current) return;
    startingSolo.current = true;
    try {
      let relic = null;
      if (equipped) {
        const card = (await contract.market()).find((c) => c.pubkey === equipped);
        // Sold or listed cards cannot fight. Drop the stale choice instead of failing.
        if (card?.owner === contract.owner && card.rarity && !card.ask) relic = card.pubkey;
        else equip('');
      }
      await contract.startSolo(match?.nonce || 0, relic);
      await refreshRef.current();
    } catch (e) {
      setErrorMessage(e);
    } finally {
      startingSolo.current = false;
    }
  }
  async function leaveSolo() {
    if (!solo) return;
    if (solo.status === 3 || solo.status === 2) {
      dismiss(solo.nonce);
      return;
    }
    if (leavingSolo.current) return;
    if (solo.status === 1 && window.confirm('Forfeit this match? No card will be awarded.')) {
      leavingSolo.current = true;
      try {
        await contract.turn(solo, 0);
        await refreshRef.current();
      } catch (e) {
        setErrorMessage(e);
      } finally {
        leavingSolo.current = false;
      }
    }
  }
  function setErrorMessage(error) {
    const message = friendlyError(error);
    setShowAlert({ status: true, type: 'failure', message: message.slice(0, 150) });
  }
  // Local browser tests only (VITE_TEST_WALLETS=true at build time, never set on Vercel).
  useEffect(() => {
    // eslint-disable-next-line no-undef
    if (!__TEST_WALLETS__) return;
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) return;
    window.testWallet = async (n) => {
      const [{ createKeyPairSignerFromBytes }, { devnetSigner }] = await Promise.all([
        import('@solana/kit'),
        import('../contract/solana'),
      ]);
      const bytes = await (await fetch('/api/test-wallet/' + n)).json();
      setContract(await devnetSigner(await createKeyPairSignerFromBytes(Uint8Array.from(bytes))));
    };
  }, []);
  useEffect(() => {
    if (!showAlert.status) return;
    const id = setTimeout(() => setShowAlert({ status: false }), 5000);
    return () => clearTimeout(id);
  }, [showAlert]);
  useEffect(() => {
    setGameData(empty);
    setOpened('');
    if (!contract) {
      refreshRef.current = async () => null;
      return;
    }
    let stopped = false,
      timer,
      previous,
      settling = 0,
      inFlight = null;

    function schedule(ms) {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(tick, ms);
    }

    async function poll() {
      let defer = false;
      try {
        const next = await contract.snapshot();
        if (stopped) return null;
        setLoadedContract(contract);
        const prior = previous?.activeBattle;

        if (prior?.battleStatus === 1) {
          // A gasless battle reports its result on the rollup before Solana catches up.
          let ended =
            next.battles.find((b) => b.pubkey === prior.pubkey && b.battleStatus === 2) ??
            (next.activeBattle?.pubkey === prior.pubkey && next.activeBattle.battleStatus === 2
              ? next.activeBattle
              : null);
          // Right after a battle returns to Solana, the player is already free but the
          // finished battle may not be listed yet. Read it directly, and keep the battle
          // screen until the result can be shown.
          if (!ended && !next.activeBattle) {
            const b = await contract.battle(prior.name).catch(() => null);
            if (stopped) return null;
            if (b?.battleStatus === 2) ended = b;
            else if (settling++ < 15) {
              defer = true;
              schedule(800);
              return null;
            }
          }
          settling = 0;
          if (ended) {
            const won = ended.winner === walletAddress;
            setShowAlert({
              status: true,
              type: won ? 'success' : 'failure',
              message: won ? 'You won the battle!' : 'You lost the battle!',
            });
            setBattleName('');
            // Back to the online lobby, ready for the next match.
            navigate('/join-battle');
          }
        }
        if (previous?.match?.status === 2 && next.match?.status === 5) navigate('/market');
        if (JSON.stringify(previous) !== JSON.stringify(next)) setGameData(next);
        previous = next;
        return next;
      } catch (e) {
        // Background refreshes retry on the next tick, so devnet hiccups need no pop-up.
        if (!stopped && !e.quiet && !isTransient(e)) setErrorMessage(e);
        return null;
      } finally {
        if (!stopped && !defer) {
          const fast =
            previous?.activeBattle?.privateMode || previous?.activeBattle?.gasless || previous?.match?.delegated;
          const hidden = typeof document !== 'undefined' && document.hidden && !fast;
          schedule(fast ? 600 : hidden ? 5000 : 1800);
        }
      }
    }

    async function tick() {
      if (stopped) return null;
      clearTimeout(timer);
      if (inFlight) return inFlight;
      inFlight = poll().finally(() => {
        inFlight = null;
      });
      return inFlight;
    }

    refreshRef.current = async () => {
      if (stopped) return null;
      if (inFlight) await inFlight.catch(() => {});
      return tick();
    };

    const onVisible = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      refreshRef.current = async () => null;
    };
  }, [contract]);
  useEffect(() => {
    // The admin dashboard has its own login and never follows the game's wallet flow.
    if (pathname === '/admin') return;
    let target;
    if (solo) {
      if (pathname !== '/battleground' || solo.result) target = '/computer';
    } else if (!contract || !gameData.players.length) target = '/';
    else if (pathname === '/battleground') return;
    else if (gameData.activeBattle?.battleStatus === 1) target = '/battle/' + gameData.activeBattle.name;
    else if (hosting && pathname !== '/market') target = '/join-battle';
    else {
      const invited = sessionStorage.getItem(INVITE_KEY);
      if (invited) {
        sessionStorage.removeItem(INVITE_KEY);
        navigate('/join-battle?code=' + encodeURIComponent(invited), { replace: true });
        return;
      }
      if (!['/join-battle', '/market'].includes(pathname)) target = '/create-battle';
    }
    if (target && target !== pathname) navigate(target, { replace: true });
  }, [gameData, contract, pathname, solo, hosting]);
  return (
    <GlobalContext.Provider
      value={{
        solo,
        equipped,
        equip,
        leaveSolo,
        startSolo,
        refreshNow,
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
        contract,
        checkingPlayer: !!contract && loadedContract !== contract,
        setContract,
        gameData,
        walletAddress,
        player1Ref,
        player2Ref,
        battleGround,
        setBattleGround,
        battleName,
        setBattleName,
        setErrorMessage,
        showAlert,
        setShowAlert,
      }}
    >
      {children}
    </GlobalContext.Provider>
  );
}
