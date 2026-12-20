import React, { useState } from 'react';
import Connect from '../components/OnboardModal';
import { CustomButton, CustomInput, PageHOC } from '../components';
import { useGlobalContext } from '../context';

const Home = () => {
  const { contract, checkingPlayer, refreshNow, setErrorMessage, setShowAlert } = useGlobalContext();
  const [playerName, setPlayerName] = useState('');
  const [registering, setRegistering] = useState(false);
  const handleClick = async () => {
    if (registering || !playerName.trim()) return;
    setRegistering(true);
    try {
      await contract.mintCard(playerName);
      setShowAlert({ status: true, type: 'success', message: 'Player registered and card minted!' });
      await refreshNow();
    } catch (e) {
      setErrorMessage(e);
    } finally {
      setRegistering(false);
    }
  };
  return (
    <>
      <p className="text-ink-2 mb-6 max-w-[52ch]">
        {contract?.network === 'local'
          ? 'Local practice with a temporary player. No tradable rewards.'
          : 'Connect a devnet wallet, beat the computer and keep the card you win. Test SOL covers fees and rent.'}
      </p>
      {!contract ? (
        <Connect />
      ) : checkingPlayer ? (
        <p role="status" className="text-ink">
          Checking player account…
        </p>
      ) : (
        <div className="flex flex-col">
          {contract.network === 'devnet' && (
            <p className="text-ink-2 mb-3">
              Devnet wallet {contract.owner.slice(0, 5)}…{contract.owner.slice(-5)}.{' '}
              <a className="link" href="https://faucet.solana.com/" target="_blank" rel="noreferrer">
                Get test SOL
              </a>
            </p>
          )}
          <CustomInput
            label="Name"
            placeHolder="Enter your player name"
            value={playerName}
            handleValueChange={setPlayerName}
            onEnter={handleClick}
          />

          <CustomButton
            disabled={registering || !playerName.trim()}
            title={registering ? 'Registering…' : 'Register'}
            handleClick={handleClick}
            restStyles="mt-6"
          />
        </div>
      )}
    </>
  );
};

export default PageHOC(
  Home,
  <>
    Fight. Reveal. <br /> Trade the Rift.
  </>,
  <>Beat the computer, reveal what you won, then fight with it or sell it.</>,
);
