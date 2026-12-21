/* eslint-disable prefer-destructuring */
import React, { useEffect, useRef, useState } from 'react';

import styles from '../styles';
import { ActionButton, Alert, Card, GameInfo, PlayerInfo } from '../components';
import { useGlobalContext } from '../context';
import {
  attackSound,
  defenseSound,
  player01 as player01Icon,
  player02 as player02Icon,
} from '../assets';

import Arena from '../components/Arena';
import { isTransient } from '../contract/rpc';
import { IDLE_SECONDS } from '../contract/solana';
import { playAudio } from '../utils/animation.js';

const Battle = () => {
  const {
    contract,
    solo,
    leaveSolo,
    startSolo,
    refreshNow,
    gameData,
    battleGround,
    walletAddress,
    setErrorMessage,
    showAlert,
    player1Ref,
    player2Ref,
  } = useGlobalContext();

  const [thinking, setThinking] = useState(false);
  const [pending, lock] = useState(false);
  const [latency, setLatency] = useState(null);
  const [stuck, setStuck] = useState(false);
  const moveRef = useRef(null);
  // The deciding turn commits to Solana by itself. Offer a manual commit only if it stalls.
  const settling = !!(solo?.delegated && solo.status !== 1);
  useEffect(() => {
    setStuck(false);
    if (!settling) return;
    const id = setTimeout(() => setStuck(true), 25000);
    return () => clearTimeout(id);
  }, [settling]);
  const battle = gameData.activeBattle;
  // Ticks while a gasless opponent is thinking, to offer the idle-win claim on time.
  const [now, setNow] = useState(Date.now());
  const watching = !solo && battle?.gasless && battle.battleStatus === 1;
  useEffect(() => {
    if (!watching) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [watching]);
  // Keyboard shortcuts during live combat: A = Attack, D = Defend.
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      const key = e.key.toLowerCase();
      if (key === 'a') moveRef.current?.(1);
      else if (key === 'd') moveRef.current?.(2);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!solo && battle?.battleStatus !== 1) return null;
  const local = contract?.network === 'local';
  const player1 = solo?.human ?? gameData.players.find((p) => p.playerAddress === walletAddress);
  if (!player1) return null;
  const player2 = {
    ...(solo?.cpu ?? gameData.players.find((p) => p.playerAddress !== walletAddress)),
    att: 'X',
    def: 'X',
  };
  async function run(fn) {
    if (pending) return;
    lock(true);
    try {
      await fn();
      await refreshNow();
    } catch (e) {
      setErrorMessage(e);
    } finally {
      lock(false);
    }
  }
  // A wallet-signed battle at round one is a private room still being set up on the TEE.
  const privateSetup =
    !solo &&
    contract?.network === 'devnet' &&
    !battle.gasless &&
    (!!battle.step || (!battle.privateMode && !battle.round && !battle.moves.some(Boolean)));
  const host = !solo && battle.players[0] === walletAddress;
  const settleStep = battle?.step === 'Commit result' || battle?.step === 'Finish battle';
  const signedIn = battle?.privateMode ? battle.step !== 'Authenticate TEE' : !!battle?.authenticated;
  // Runs the private setup (or settlement) one wallet approval at a time. Only the host opens
  // and seals the arena; the guest only signs in. If the other player finishes a step first,
  // the next read picks up from there.
  async function advancePrivate() {
    for (let i = 0; i < 12; i++) {
      const b = (await contract.snapshot()).activeBattle;
      if (!b || b.battleStatus !== 1 || (b.privateMode && !b.step)) return;
      const settle = b.step === 'Commit result' || b.step === 'Finish battle';
      const needsLogin = b.privateMode ? b.step === 'Authenticate TEE' : !b.authenticated;
      if (!needsLogin && !settle && b.players[0] !== walletAddress) return;
      if (b.step?.startsWith('Syncing')) {
        await new Promise((ok) => setTimeout(ok, 1500));
        continue;
      }
      try {
        await contract.privateStep(b);
      } catch (e) {
        const again = (await contract.snapshot()).activeBattle;
        if (again && again.step === b.step && again.privateMode === b.privateMode) throw e;
      }
      await refreshNow();
      if (needsLogin && b.players[0] !== walletAddress) return;
    }
  }
  const waiting =
    pending ||
    privateSetup ||
    battle?.step ||
    (solo ? thinking || !!solo.result : battle.moves[battle.players.indexOf(walletAddress)] !== 0);
  const makeAMove = async (choice) => {
    if (waiting) return;
    try {
      if (choice === 1 && player1.mana < 3) throw Error('Defend to recover mana. Attacking costs 3.');
      playAudio(choice === 1 ? attackSound : defenseSound).catch(() => {});
      if (!solo) {
        lock(true);
        try {
          const started = performance.now();
          await contract.play(battle, choice);
          if (battle.gasless || battle.privateMode) setLatency(Math.round(performance.now() - started));
          await refreshNow();
        } finally {
          lock(false);
        }
        return;
      }
      setThinking(true);
      const priorRound = solo.round;
      const started = performance.now();
      await contract.turn(solo, choice);
      setLatency(Math.round(performance.now() - started));
      // Sync immediately instead of sleeping blindly, so turns feel instant and stale-round clicks cannot happen.
      let updated = null;
      for (let i = 0; i < 6; i++) {
        updated = await refreshNow();
        const m = updated?.match;
        if (!m || m.round !== priorRound || m.status !== 1) break;
        await new Promise((done) => setTimeout(done, 120));
      }
      // On a knockout, leave a short beat so the final impact animation lands before the result modal opens.
      if (updated?.match && updated.match.status !== 1) {
        await new Promise((done) => setTimeout(done, 450));
      }
    } catch (error) {
      // A rollup hiccup on the deciding turn clears on the next poll; only show real failures.
      if (!(solo?.delegated && isTransient(error))) setErrorMessage(error);
    } finally {
      setThinking(false);
    }
  };
  moveRef.current = makeAMove;

  return (
    <div className={`arena ${styles.flexBetween} ${styles.gameContainer} ${battleGround}`}>
      <Arena
        fighters={[player1, player2]}
        refs={[player1Ref, player2Ref]}
        round={solo ? solo.round : battle.round}
      />
      {showAlert?.status && <Alert type={showAlert.type} message={showAlert.message} />}

      <PlayerInfo player={player2} playerIcon={player02Icon} mt />

      <div className={`${styles.flexCenter} flex-col arena-table`}>
        <Card card={player2} title={player2?.playerName} cardRef={player2Ref} playerTwo />

        {solo ? (
          <div
            hidden={!!solo.result}
            className="text-plate-ink text-center bg-ink/85 border-[3px] border-ink py-2 px-4 max-w-[420px]"
            aria-live="polite"
          >
            <strong className="font-display font-bold uppercase text-base">
              {solo.delegated ? 'MagicBlock Ephemeral Rollup' : local ? 'Local practice' : 'Solana devnet'}, round{' '}
              {solo.round + 1}
            </strong>
            {solo.delegated && (
              <p className="text-xs text-plate-ink/75">
                No fees and no wallet pop-ups.
                {latency ? ' Last turn confirmed in ' + latency + ' ms.' : ''}
              </p>
            )}
            {solo.bonus > 0 && <p className="text-xs text-[#e8c547]">Equipped card adds {solo.bonus} HP.</p>}
            <p className="text-sm">{solo.summary || 'Attack costs 3 mana. Defend restores 3.'}</p>
          </div>
        ) : (
          <div className="bg-ink/85 border-[3px] border-ink text-plate-ink p-3 text-center max-w-[420px]" aria-live="polite">
            {battle.gasless ? (
              <>
                <strong className="font-display font-bold uppercase text-base">
                  MagicBlock Ephemeral Rollup, round {battle.round + 1}
                </strong>
                <p className="text-xs text-plate-ink/75">
                  No fees and no wallet pop-ups.{latency ? ' Last move confirmed in ' + latency + ' ms.' : ''}
                </p>
              </>
            ) : privateSetup || battle.privateMode ? (
              <>
                <strong className="font-display font-bold uppercase text-base">
                  MagicBlock private battle{privateSetup ? '' : ', round ' + (battle.round + 1)}
                </strong>
                <p className="text-xs text-plate-ink/75">
                  {privateSetup && !settleStep
                    ? "Moves are sealed in MagicBlock's TEE until both players have chosen."
                    : 'Your move stays hidden from your opponent until the round resolves.'}
                  {!privateSetup && latency ? ' Last move sealed in ' + latency + ' ms.' : ''}
                </p>
                {privateSetup &&
                  (settleStep ? (
                    <button className="link text-plate-ink" disabled={pending} onClick={() => run(advancePrivate)}>
                      {pending ? 'Approve in your wallet…' : 'Settle the result on Solana'}
                    </button>
                  ) : !signedIn ? (
                    <button className="link text-plate-ink" disabled={pending} onClick={() => run(advancePrivate)}>
                      {pending
                        ? 'Approve in your wallet…'
                        : host && !battle.privateMode
                          ? 'Set up the private arena'
                          : 'Sign in to the private rollup (no fee)'}
                    </button>
                  ) : host ? (
                    <button
                      className="link text-plate-ink"
                      disabled={pending || battle.step?.startsWith('Syncing')}
                      onClick={() => run(advancePrivate)}
                    >
                      {pending ? 'Approve in your wallet…' : 'Continue setup: ' + (battle.step || 'open the private arena')}
                    </button>
                  ) : (
                    <p className="text-sm">
                      {battle.privateMode ? 'Your opponent is sealing the arena…' : 'Waiting for your opponent to open the private arena…'}
                    </p>
                  ))}
                {privateSetup && !settleStep && !signedIn && (
                  <p className="text-xs text-plate-ink/75 mt-1">
                    {host && !battle.privateMode
                      ? 'One sign-in, then four approvals: open the arena (about 0.003 test SOL), hand the scoreboard and moves to the TEE, and seal the moves.'
                      : battle.privateMode
                        ? 'One message signature so the TEE knows it is you. Your session ended, so sign in again to keep playing.'
                        : 'One message signature so the TEE knows it is you. Your opponent opens the arena.'}
                  </p>
                )}
              </>
            ) : (
              <strong>Public battle on Solana</strong>
            )}
            {!privateSetup && waiting && <p>Waiting for your opponent…</p>}
            {battle.gasless &&
              (() => {
                const seat = battle.players.indexOf(walletAddress);
                if (!battle.moves[seat] || battle.moves[1 - seat]) return null;
                // A small margin for the rollup's clock, which can trail the browser's.
                const left = Math.ceil((battle.movedAt + (IDLE_SECONDS + 3) * 1000 - now) / 1000);
                return left > 0 ? (
                  <p className="text-xs text-plate-ink/75">If they do not move in {left} s, you can claim the win.</p>
                ) : (
                  <button
                    type="button"
                    className="link text-plate-ink"
                    disabled={pending}
                    onClick={() => run(() => contract.claimIdle(battle))}
                  >
                    {pending ? 'Claiming…' : 'Opponent is away. Claim the win'}
                  </button>
                );
              })()}
          </div>
        )}
        <div className="flex items-center flex-row">
          <ActionButton
            label="Attack"
            disabled={waiting}
            handleClick={() => makeAMove(1)}
            restStyles="sm:mr-10 mr-4"
          />

          <Card card={player1} title={player1?.playerName} cardRef={player1Ref} restStyles="mt-3" />

          <ActionButton
            label="Defend"
            disabled={waiting}
            handleClick={() => makeAMove(2)}
            restStyles="sm:ml-10 ml-4"
          />
        </div>
      </div>

      <PlayerInfo player={player1} playerIcon={player01Icon} />

      {solo?.status === 1 && (
        <button
          className="btn-secondary absolute top-3 left-3 !py-1.5 !px-3 text-sm"
          disabled={pending}
          onClick={() => run(leaveSolo)}
        >
          Forfeit
        </button>
      )}
      {solo?.result && !thinking ? (
        <div
          className="fixed inset-0 z-[9] bg-ink/70 overflow-y-auto px-5 flex items-center justify-center"
          role="dialog"
          aria-label="Battle result"
        >
          <div className="relative bg-ash cast-grain border-[3px] border-ink shadow-cast w-full max-w-[520px] p-8 sm:p-10 flex flex-col items-start gap-4 text-ink">
          <h1 className={styles.headText}>{solo.result}</h1>
          <p className="text-ink-2">
            Round {solo.round}. {solo.summary}
          </p>
          {local && solo.status === 2 ? (
            <>
              <p>Local practice win. Only devnet battles earn tradable cards.</p>
              <button className={styles.btn} onClick={() => window.location.assign('/')}>
                Start fresh or connect a devnet wallet
              </button>
              <p className="text-sm">This ends your temporary local session.</p>
            </>
          ) : settling ? (
            <>
              <p className="text-ink-2">Committing the result from MagicBlock to Solana…</p>
              {stuck && (
                <button className={styles.btn} disabled={pending} onClick={() => run(() => contract.returnSolo())}>
                  {pending ? 'Confirming…' : 'Commit result manually'}
                </button>
              )}
            </>
          ) : solo.status === 2 ? (
            <>
              <p className="text-ink-2">You won one sealed card. Revealing it pays devnet rent, network and VRF fees.</p>
              <button
                className={styles.btn}
                disabled={pending}
                onClick={() => run(() => contract.claim(solo))}
              >
                {pending ? 'Requesting randomness…' : 'Reveal with MagicBlock VRF'}
              </button>
              <button className="link" disabled={pending} onClick={leaveSolo}>
                Save for later and return to lobby
              </button>
            </>
          ) : (
            <>
              <button className={styles.btn} disabled={pending} onClick={() => run(startSolo)}>
                Play again
              </button>
              <button className="link" disabled={pending} onClick={leaveSolo}>
                Return to lobby
              </button>
            </>
          )}
          </div>
        </div>
      ) : (
        <GameInfo />
      )}
    </div>
  );
};

export default Battle;
