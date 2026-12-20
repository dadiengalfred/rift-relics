export const feed = "ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu";
export function decode(account, now = Date.now()) {
  if (account?.owner !== "PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd")
    throw Error("Unexpected oracle owner");
  const bytes = Uint8Array.from(atob(account.data[0]), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const price = Number(view.getBigInt64(73, true)) / 1e8;
  const time = Number(view.getBigInt64(93, true)) * 1000;
  if (price <= 0 || Math.abs(now - time) > 6000)
    throw Error("Invalid or stale quote");
  return { price, time };
}
export async function quote() {
  const res = await fetch("https://devnet.magicblock.app", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getAccountInfo",
      params: [feed, { encoding: "base64" }],
    }),
    signal: AbortSignal.timeout(3500),
  });
  return decode((await res.json()).result?.value);
}
export function outcome(open, close) {
  const entry = Math.round(open * 1e8);
  const move = Math.round(close * 1e8) - entry;
  return Math.abs(move) * 10000 < entry ? "Hold" : move > 0 ? "Rise" : "Fall";
}
// Exact decimal SOL -> lamports parser for market listings (above 0 and up to 1 SOL).
export function parseSolToLamports(raw) {
  let clean = String(raw ?? "").trim();
  if (clean.startsWith(".")) clean = "0" + clean;
  if (!/^(0|1)(\.\d{1,9})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  const lamports = BigInt(whole) * 1_000_000_000n + BigInt(frac.padEnd(9, "0"));
  if (lamports <= 0n || lamports > 1_000_000_000n) return null;
  return { lamports, display: clean };
}
