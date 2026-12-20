import test from "node:test";
import assert from "node:assert/strict";
import { decode, outcome, parseSolToLamports } from "./src/market.js";
import { buildTrophy } from "./src/trophy.js";
import { generateKeyPairSigner, getTransactionDecoder } from "@solana/kit";

test("one basis point is a directional call", () => {
  assert.equal(outcome(100, 100.01), "Rise");
  assert.equal(outcome(100, 99.99), "Fall");
  assert.equal(outcome(100, 100.00999999), "Hold");
  assert.equal(outcome(100, 100), "Hold");
});
test("SOL price scaling, ownership and freshness", () => {
  const data = Buffer.alloc(134);
  data.writeBigInt64LE(5523000000n, 73);
  data.writeBigInt64LE(100n, 93);
  const account = {
    owner: "PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd",
    data: [data.toString("base64")],
  };
  assert.equal(decode(account, 100000).price, 55.23);
  assert.throws(() => decode(account, 110000));
  assert.throws(() => decode({ ...account, owner: "wrong" }, 100000));
});
test("trophy mint signs and leaves wallet signature pending", async () => {
  const payer = await generateKeyPairSigner();
  const { transaction, mint } = await buildTrophy(
    payer.address,
    1461600n,
    {
      blockhash: "11111111111111111111111111111111",
      lastValidBlockHeight: 100n,
    },
    "Hold",
  );
  const { signatures } = getTransactionDecoder().decode(transaction);
  assert.equal(signatures[payer.address], null);
  assert.equal(signatures[mint].length, 64);
});
test("parseSolToLamports converts exact decimals and rejects out-of-range prices", () => {
  assert.deepEqual(parseSolToLamports("0.29"), { lamports: 290_000_000n, display: "0.29" });
  assert.deepEqual(parseSolToLamports(" .5 "), { lamports: 500_000_000n, display: "0.5" });
  assert.deepEqual(parseSolToLamports("0.000000001"), { lamports: 1n, display: "0.000000001" });
  assert.deepEqual(parseSolToLamports("1"), { lamports: 1_000_000_000n, display: "1" });
  assert.equal(parseSolToLamports("0"), null);
  assert.equal(parseSolToLamports("0.0"), null);
  assert.equal(parseSolToLamports("1.000000001"), null);
  assert.equal(parseSolToLamports("-0.1"), null);
  assert.equal(parseSolToLamports("abc"), null);
});
