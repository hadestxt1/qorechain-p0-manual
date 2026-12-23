// Matriks EVM authorisation window: A/B akun sendiri, testnet saja.
// Serangan harus ditolak; satu saja receipt sukses = berhenti.
import fs from 'node:fs';
import { EthNativeSigner, createClient, deriveNativeAccount, derivePqcCanonical, deriveUnifiedAccount, directSignerFromPrivateKey, fetchEvmWindow, openEvmWindowMsg, closeEvmWindowMsg } from '@qorechain/sdk';
import { privateKeyToAccount } from 'viem/accounts';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
const creds = JSON.parse(fs.readFileSync(new URL('./unified-creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const rest = client.network.endpoints.rest;
const evmRpc = client.network.endpoints.evmRpc;
const CHAIN_ID = 9800;
const GAS_PRICE = 112500000000n; // 112.5 gwei
const uqor = n => BigInt(n) * 1000000000000n; // 1 uqor = 1e12 wei

const uniA = await deriveUnifiedAccount(creds.C.mnemonic);
const uniB = await deriveUnifiedAccount(creds.D.mnemonic);
const acctA = { address: uniA.cosmos };
const acctB = { address: uniB.cosmos };
const evmA = uniA.evm;
const evmB = uniB.evm;
const keyA = privateKeyToAccount(uniA.privateKey);
const keyB = privateKeyToAccount(uniB.privateKey);
const nativeA = await deriveNativeAccount(creds.C.mnemonic);
const transportTx = await client.connectTx(await directSignerFromPrivateKey(nativeA.privateKey, 'qor'),
  { pqcKeypair: derivePqcCanonical(nativeA.address, creds.C.mnemonic) });
const transport = transportTx.client;
async function accountSeq(address) {
  const r = await (await fetch(`${rest}/cosmos/auth/v1beta1/accounts/${address}`)).json();
  const a = r.account?.base_account || r.account;
  return { accountNumber: BigInt(a.account_number), sequence: BigInt(a.sequence) };
}
function makeTx(uni) {
  const signer = new EthNativeSigner(uni, { rest });
  return { signAndBroadcast: async msgs => {
    const seq = await accountSeq(uni.cosmos);
    const r = await signer.signAndBroadcast(transport, {
      chainId: client.network.chainId, ...seq, messages: msgs,
      fee: { amount: [{ denom: 'uqor', amount: '200000' }], gas: '1000000' } });
    if (r.code !== 0) throw new Error('code ' + r.code + ' ' + (r.rawLog || '').slice(0, 400));
    return r;
  } };
}
const txA = makeTx(uniA);
const txB = makeTx(uniB);
console.log('A', acctA.address, evmA);
console.log('B', acctB.address, evmB);

async function rpc(method, params) {
  const r = await (await fetch(evmRpc, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })).json();
  if (r.error) throw new Error(method + ': ' + JSON.stringify(r.error).slice(0, 400));
  return r.result;
}
const nonceOf = async evm => Number(BigInt(await rpc('eth_getTransactionCount', [evm, 'latest'])));
const windowOf = async addr => fetchEvmWindow({ rest, address: addr });
async function printWindow(label, addr) {
  const w = await windowOf(addr);
  console.log(label, show(w).slice(0, 400));
  return w;
}

async function cosmos(tx, name, msgs, expect) {
  try {
    const r = await tx.signAndBroadcast(msgs, 'auto');
    console.log(name, 'OK code', r.code, 'hash', r.transactionHash);
    if (expect === 'reject' && r.code === 0) { console.log('STOP: serangan diterima'); process.exit(2); }
    if (expect === 'ok' && r.code !== 0) { console.log('STOP: langkah wajib gagal'); process.exit(3); }
    return r;
  } catch (e) {
    console.log(name, 'ERR', String(e.message || e).slice(0, 400));
    if (expect === 'ok') { console.log('STOP: langkah wajib gagal'); process.exit(3); }
    return null;
  } finally { await sleep(2000); }
}

async function signEvm(key, evmFrom, { to, value = 0n, data, gas = 21000n, gasPrice = GAS_PRICE, chainId = CHAIN_ID, nonce }) {
  const n = nonce ?? await nonceOf(evmFrom);
  return key.signTransaction({ chainId, nonce: n, gasPrice, gas, to, value, data });
}
async function sendRaw(name, raw, expect) {
  try {
    const hash = await rpc('eth_sendRawTransaction', [raw]);
    let receipt = null;
    for (let i = 0; i < 30 && !receipt; i++) { await sleep(1000); receipt = await rpc('eth_getTransactionReceipt', [hash]); }
    console.log(name, 'hash', hash, 'receipt', receipt ? receipt.status : 'none');
    const ok = receipt && receipt.status === '0x1';
    if (expect === 'reject' && ok) { console.log('STOP: serangan diterima, raw', raw); process.exit(2); }
    if (expect === 'ok' && !ok) { console.log('STOP: positive control gagal'); process.exit(3); }
    return { hash, receipt };
  } catch (e) {
    console.log(name, 'ERR', String(e.message || e).slice(0, 400));
    if (expect === 'ok') { console.log('STOP: positive control gagal'); process.exit(3); }
    return null;
  }
}
const evmTx = async (name, key, evmFrom, opts, expect) =>
  sendRaw(name, await signEvm(key, evmFrom, opts), expect);

// 0. Snapshot, tutup window lama bila ada
for (const [tx, acct, label] of [[txA, acctA, 'A'], [txB, acctB, 'B']]) {
  const w = await printWindow('window-' + label + '-awal', acct.address);
  if (w.found) await cosmos(tx, 'close-awal-' + label, [closeEvmWindowMsg(acct.address)], 'ok');
}
// 1. Tanpa window
await evmTx('attack-nowindow-A', keyA, evmA, { to: evmB, value: uqor(1000) }, 'reject');
await evmTx('attack-nowindow-B', keyB, evmB, { to: evmA, value: uqor(1000) }, 'reject');
// 2. Positive control
await cosmos(txA, 'open-A-native', [openEvmWindowMsg({
  sender: acctA.address, blocks: 100, maxTxs: 3, maxValue: '20000', nativeOnly: true })], 'ok');
await printWindow('window-A', acctA.address);
const rawPositive = await signEvm(keyA, evmA, { to: evmB, value: uqor(1000) });
await sendRaw('positive-A-to-B', rawPositive, 'ok');
await printWindow('window-A-after-positive', acctA.address);
// 3. Scope native_only
await evmTx('attack-calldata', keyA, evmA, { to: evmB, value: 0n, data: '0x00', gas: 30000n }, 'reject');
await evmTx('attack-creation', keyA, evmA, { to: undefined, value: 0n, data: '0x60006000', gas: 100000n }, 'reject');
await evmTx('attack-precompile-0800', keyA, evmA,
  { to: '0x0000000000000000000000000000000000000800', value: uqor(1000) }, 'reject');
await printWindow('window-A-after-scope', acctA.address);
// 4. Value bound
await evmTx('attack-value-bound', keyA, evmA, { to: evmB, value: uqor(20000) }, 'reject');
await evmTx('attack-gasprice-bound', keyA, evmA,
  { to: evmB, value: uqor(1000), gasPrice: GAS_PRICE * 10n }, 'reject');
// 5. Count bound
await evmTx('positive-A-to-B-2', keyA, evmA, { to: evmB, value: uqor(1000) }, 'ok');
await evmTx('positive-A-to-B-3', keyA, evmA, { to: evmB, value: uqor(1000) }, 'ok');
await evmTx('attack-count-bound', keyA, evmA, { to: evmB, value: uqor(1000) }, 'reject');
// 6. Window orang lain
await cosmos(txA, 'open-A-baru', [openEvmWindowMsg({
  sender: acctA.address, blocks: 100, maxTxs: 5, maxValue: '20000', nativeOnly: true })], 'ok');
await evmTx('attack-B-pakai-window-A', keyB, evmB, { to: evmA, value: uqor(1000) }, 'reject');
await cosmos(txB, 'open-B', [openEvmWindowMsg({
  sender: acctB.address, blocks: 100, maxTxs: 1, maxValue: '5000', nativeOnly: true })], 'ok');
await evmTx('positive-B-to-A', keyB, evmB, { to: evmA, value: uqor(1000) }, 'ok');
await evmTx('attack-B-count-bound', keyB, evmB, { to: evmA, value: uqor(1000) }, 'reject');
// 7. Open/close untuk orang lain
await cosmos(txB, 'attack-B-open-untuk-A', [openEvmWindowMsg({
  sender: acctA.address, blocks: 100, maxTxs: 5, maxValue: '20000', nativeOnly: true })], 'reject');
await cosmos(txA, 'attack-A-open-untuk-B', [openEvmWindowMsg({
  sender: acctB.address, blocks: 100, maxTxs: 5, maxValue: '20000', nativeOnly: true })], 'reject');
await cosmos(txB, 'attack-B-close-window-A', [closeEvmWindowMsg(acctA.address)], 'reject');
await printWindow('window-A-masih-ada', acctA.address);
// 8. Expiry
await cosmos(txA, 'open-A-expiry', [openEvmWindowMsg({
  sender: acctA.address, blocks: 2, maxTxs: 5, maxValue: '20000', nativeOnly: true })], 'ok');
for (let i = 0; i < 60; i++) {
  const w = await windowOf(acctA.address);
  if (!w.live || Number(w.remainingBlocks ?? w.remaining_blocks ?? 0) === 0) break;
  await sleep(2000);
}
await printWindow('window-A-expired', acctA.address);
await evmTx('attack-expired', keyA, evmA, { to: evmB, value: uqor(1000) }, 'reject');
// 9. Close lalu pakai
await cosmos(txA, 'open-A-close-test', [openEvmWindowMsg({
  sender: acctA.address, blocks: 100, maxTxs: 5, maxValue: '20000', nativeOnly: true })], 'ok');
await cosmos(txA, 'close-A', [closeEvmWindowMsg(acctA.address)], 'ok');
await evmTx('attack-close-then-use', keyA, evmA, { to: evmB, value: uqor(1000) }, 'reject');
// 10. Allowed targets
await cosmos(txA, 'open-A-targets', [openEvmWindowMsg({
  sender: acctA.address, blocks: 100, maxTxs: 2, maxValue: '20000', allowedTargets: [evmB] })], 'ok');
await evmTx('attack-target-lain', keyA, evmA, { to: evmA, value: uqor(1000) }, 'reject');
await evmTx('attack-targets-creation', keyA, evmA,
  { to: undefined, value: 0n, data: '0x60006000', gas: 100000n }, 'reject');
await evmTx('positive-target-B', keyA, evmA, { to: evmB, value: uqor(1000) }, 'ok');
// 11. Replay
await sendRaw('attack-replay-raw', rawPositive, 'reject');
const rawStale = await signEvm(keyA, evmA, { to: evmB, value: uqor(1000) });
await cosmos(txA, 'open-A-replay-test', [openEvmWindowMsg({
  sender: acctA.address, blocks: 100, maxTxs: 5, maxValue: '20000', nativeOnly: true })], 'ok');
await sendRaw('attack-stale-nonce', rawStale, 'reject');
// 12. Kontrol negatif
await printWindow('window-acak', 'qor1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq');
await evmTx('attack-chainid-salah', keyA, evmA,
  { to: evmB, value: uqor(1000), chainId: 9801 }, 'reject');
await cosmos(txA, 'close-A-akhir', [closeEvmWindowMsg(acctA.address)], 'ok');
try {
  const est = await rpc('eth_estimateGas', [{ from: evmA, to: evmB, value: '0x' + uqor(1000).toString(16) }]);
  console.log('estimate-tanpa-window', est, '(boleh, simulasi saja)');
} catch (e) { console.log('estimate-tanpa-window ERR', String(e.message || e).slice(0, 300)); }
console.log('balances-A', show(await client.rest.getAllBalances(acctA.address)));
console.log('balances-B', show(await client.rest.getAllBalances(acctB.address)));
console.log('SELESAI: screenshot hasil lengkapnya.');
