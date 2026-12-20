import test from 'node:test';
import assert from 'node:assert/strict';
import { SolanaError, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR } from '@solana/kit';
import { friendlyError, isTransient, programError } from './src/contract/rpc.js';

test('friendlyError decodes Anchor GameError codes from hex and decimal logs', () => {
  assert.equal(
    programError(Error('Error processing Instruction 0: custom program error: 0x1774')),
    'Move already submitted or round changed. Refreshing…',
  );
  assert.equal(
    friendlyError({
      message: 'Transaction simulation failed',
      context: { __code: -32002, logs: ['Program log: AnchorError occurred. Error Code: Mana. Error Number: 6006.'] },
    }),
    'Attack requires 3 mana. Defend to recover mana.',
  );
  assert.equal(
    friendlyError(Error('custom program error: 0x1778')),
    'Equip a revealed, unlisted card you own.',
  );
});

test('friendlyError prioritizes wallet rejection and out-of-SOL over generic server errors', () => {
  const rejected = Object.assign(Error('User rejected the request.'), { code: 4001 });
  assert.equal(friendlyError(rejected), 'Transaction cancelled in wallet.');
  assert.equal(isTransient(rejected), false);

  const emptyWallet = new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, { statusCode: 200 });
  emptyWallet.context = {
    __code: -32002,
    logs: ['Transfer: insufficient lamports 0, need 2106350'],
  };
  assert.match(friendlyError(emptyWallet), /Not enough devnet SOL/);
  assert.equal(isTransient(emptyWallet), false);
});

test('friendlyError handles expired blockhashes and rate limits', () => {
  assert.equal(friendlyError(Error('Blockhash not found')), 'Transaction expired. Please try again.');
  const limited = new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, { statusCode: 429 });
  assert.match(friendlyError(limited), /rate limited/i);
  assert.equal(isTransient(limited), true);
  assert.equal(isTransient(new TypeError('Failed to fetch')), true);
});
