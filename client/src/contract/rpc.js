import {
  createDefaultRpcTransport,
  createSolanaRpcFromTransport,
  isSolanaError,
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
} from '@solana/kit';

// Public devnet rate-limits each IP. Set VITE_DEVNET_RPC to a dedicated endpoint to avoid it.
export const DEVNET_RPC = import.meta.env?.VITE_DEVNET_RPC || 'https://api.devnet.solana.com';

const RETRY_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Matches GameError in solana/programs/rift_relics/src/lib.rs (Anchor custom error codes 6000+).
const GAME_ERRORS = {
  6000: 'Use 1 to 32 letters or digits.',
  6001: 'You are already in a battle or that action is busy.',
  6002: 'That battle or card is no longer available.',
  6003: 'You are not a participant in this battle.',
  6004: 'Move already submitted or round changed. Refreshing…',
  6005: 'Choose attack or defend.',
  6006: 'Attack requires 3 mana. Defend to recover mana.',
  6007: 'Listing changed or is no longer available.',
  6008: 'Equip a revealed, unlisted card you own.',
};

const transientStatus = (e) =>
  isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR) && RETRY_STATUS.has(e.context?.statusCode);

// JSON-RPC server errors (-32000 to -32099), such as a rollup account mid-undelegation.
const serverError = (e) => isSolanaError(e) && e.context?.__code <= -32000 && e.context?.__code >= -32099;

function errorTexts(error) {
  const parts = [];
  for (let e = error, i = 0; e && i < 5; e = e.cause, i++) {
    if (e.message) parts.push(e.message);
    if (Array.isArray(e.context?.logs)) parts.push(...e.context.logs);
    if (typeof e.context?.code === 'number') parts.push('custom program error: ' + e.context.code);
  }
  return parts.join('\n');
}

function userRejected(error) {
  for (let e = error, i = 0; e && i < 4; e = e.cause, i++) {
    if (e.code === 4001 || /user rejected|user cancelled|user canceled|rejected the request/i.test(e.message || ''))
      return true;
  }
  return false;
}

// Decode Anchor custom program errors from simulation logs or instruction errors.
export function programError(error) {
  const text = errorTexts(error);
  const hex = text.match(/custom program error:\s*0x([0-9a-f]+)/i);
  if (hex) {
    const code = parseInt(hex[1], 16);
    if (GAME_ERRORS[code]) return GAME_ERRORS[code];
  }
  const dec = text.match(/Error Number:\s*(\d+)|custom program error:\s*(\d+)/i);
  if (dec) {
    const code = Number(dec[1] || dec[2]);
    if (GAME_ERRORS[code]) return GAME_ERRORS[code];
  }
  return null;
}

// A failed simulation that ran out of lamports, for fees, rent or a deposit.
function outOfSol(error) {
  return /insufficient lamports|insufficient funds|InsufficientFunds|Attempt to debit an account but found no record/i.test(
    errorTexts(error),
  );
}

function expiredBlockhash(error) {
  return /blockhash not found|block height exceeded/i.test(errorTexts(error));
}

// True for rate limits, brief server errors and dropped connections: safe to retry later.
// Deterministic user/program failures (out of SOL, wallet rejection) are never transient.
export const isTransient = (e) => {
  if (userRejected(e) || outOfSol(e)) return false;
  return serverError(e) || transientStatus(e) || e instanceof TypeError;
};

// Retry rate-limited (429) and briefly failing (5xx) requests with backoff and jitter.
export function createRpc(url, attempts = 6) {
  const base = createDefaultRpcTransport({ url });
  const transport = async (request) => {
    for (let i = 0; ; i++) {
      try {
        return await base(request);
      } catch (e) {
        const network = e instanceof TypeError; // fetch failed (offline, CORS hiccup)
        if (i >= attempts - 1 || !(transientStatus(e) || network)) throw e;
        await sleep(Math.min(8000, 400 * 2 ** i) + Math.random() * 300);
      }
    }
  };
  return createSolanaRpcFromTransport(transport);
}

// Turn transport, wallet and program errors into a sentence a player can act on.
export function friendlyError(error) {
  if (userRejected(error)) return 'Transaction cancelled in wallet.';
  if (isSolanaError(error, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) {
    return error.context?.statusCode === 429
      ? 'Solana devnet is busy (rate limited). Wait a few seconds and try again.'
      : 'Could not reach Solana devnet. Check your connection and try again.';
  }
  const gameMsg = programError(error);
  if (gameMsg) return gameMsg;
  if (outOfSol(error))
    return 'Not enough devnet SOL in your wallet. Get free devnet SOL at faucet.solana.com, then try again.';
  if (expiredBlockhash(error)) return 'Transaction expired. Please try again.';
  if (serverError(error)) return 'Solana devnet could not process that just now. The battle will refresh in a moment.';
  return error?.message || String(error);
}
