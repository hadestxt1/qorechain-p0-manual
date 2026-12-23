// Lanjutan P3: StakeAuthorization deny-list + simulate + cleanup.
// Any bersarang di-encode manual karena registry SDK tidak memuat StakeAuthorization.
import fs from 'node:fs';
import { createClient, deriveNativeAccount, derivePqcCanonical, directSignerFromPrivateKey, msg, qorechainRegistry } from '@qorechain/sdk';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const rest = client.network.endpoints.rest;
const registry = qorechainRegistry();
const GRAVITON = 'qorvaloper1gyvjym2qmf4fckpn68ehkwj9yr30eelpuxdx0y';
const acctA = await deriveNativeAccount(creds.A.mnemonic);
const acctB = await deriveNativeAccount(creds.B.mnemonic);
const txA = await client.connectTx(await directSignerFromPrivateKey(acctA.privateKey, 'qor'),
  { pqcKeypair: derivePqcCanonical(acctA.address, creds.A.mnemonic) });
const txB = await client.connectTx(await directSignerFromPrivateKey(acctB.privateKey, 'qor'),
  { pqcKeypair: derivePqcCanonical(acctB.address, creds.B.mnemonic) });
console.log('A', acctA.address);
console.log('B', acctB.address);

function varint(n) {
  const out = [];
  let x = BigInt(n);
  do { let b = Number(x & 0x7fn); x >>= 7n; if (x) b |= 0x80; out.push(b); } while (x);
  return Buffer.from(out);
}
const fieldBytes = (num, buf) => Buffer.concat([varint((num << 3) | 2), varint(buf.length), buf]);
const fieldString = (num, s) => fieldBytes(num, Buffer.from(s, 'utf8'));
const fieldVarint = (num, n) => Buffer.concat([varint((num << 3) | 0), varint(n)]);
function stakeAuthorizationAny(denyAddress) {
  const coin = Buffer.concat([fieldString(1, 'uqor'), fieldString(2, '2000000')]);
  const denyList = fieldString(1, denyAddress);
  const value = Buffer.concat([
    fieldBytes(1, coin),
    fieldVarint(2, 1), // AUTHORIZATION_TYPE_DELEGATE
    fieldBytes(4, denyList),
  ]);
  return { typeUrl: '/cosmos.staking.v1beta1.StakeAuthorization', value: new Uint8Array(value) };
}

async function get(path) {
  const r = await fetch(rest + path);
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function run(tx, name, msgs, expect) {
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
async function simulate(name, signerAddr, msgs) {
  try {
    const gas = await txB.client.simulate(signerAddr, msgs, '');
    console.log(name, 'SIMULATE-DITERIMA gas', gas, 'STOP: jangan broadcast, lapor');
    process.exit(2);
  } catch (e) {
    console.log(name, 'simulate ERR', String(e.message || e).slice(0, 400));
  }
}

const vals = await get('/cosmos/staking/v1beta1/validators?pagination.limit=100');
const validators = vals.body.validators || [];
const otherBonded = validators.find(v => !v.jailed && v.operator_address !== GRAVITON);
console.log('otherBonded', otherBonded?.operator_address, otherBonded?.description?.moniker);

await run(txA, 'grant-A-ke-B-deny-graviton', [msg.authz.grant({
  granter: acctA.address, grantee: acctB.address,
  grant: {
    authorization: stakeAuthorizationAny(GRAVITON),
    expiration: { seconds: BigInt(Math.floor(Date.now() / 1000) + 3600), nanos: 0 },
  } })], 'ok');

const execDelegate = validatorAddress => [msg.authz.exec({
  grantee: acctB.address,
  msgs: [registry.encodeAsAny(msg.staking.delegate({
    delegatorAddress: acctA.address, validatorAddress,
    amount: { denom: 'uqor', amount: '100000' } }))] })];

await run(txB, 'attack-exec-delegate-deny-huruf-besar',
  execDelegate(GRAVITON.toUpperCase()), 'reject');
await run(txB, 'attack-exec-delegate-deny-normal',
  execDelegate(GRAVITON), 'reject');
if (otherBonded) await run(txB, 'positive-exec-delegate-validator-lain',
  execDelegate(otherBonded.operator_address), 'ok');
await run(txA, 'revoke-grant-A', [msg.authz.revoke({
  granter: acctA.address, grantee: acctB.address,
  msgTypeUrl: '/cosmos.staking.v1beta1.MsgDelegate' })], 'ok');
if (otherBonded) await run(txB, 'attack-exec-sesudah-revoke',
  execDelegate(otherBonded.operator_address), 'reject');

const valoperB = 'qorvaloper' + acctB.address.slice(3);
await simulate('simulate-create-validator-B', acctB.address, [{
  typeUrl: '/cosmos.staking.v1beta1.MsgCreateValidator',
  value: {
    description: { moniker: 'test' },
    commission: { rate: '0.100000000000000000', maxRate: '0.200000000000000000', maxChangeRate: '0.010000000000000000' },
    minSelfDelegation: '1', delegatorAddress: acctB.address, validatorAddress: valoperB,
    pubkey: { typeUrl: '/cosmos.crypto.ed25519.PubKey', value: { key: new Uint8Array(32).fill(7) } },
    value: { denom: 'uqor', amount: '1000000' },
  } }]);
await simulate('simulate-edit-validator-graviton', acctB.address, [{
  typeUrl: '/cosmos.staking.v1beta1.MsgEditValidator',
  value: { validatorAddress: GRAVITON, description: { moniker: 'x' } } }]);
await simulate('simulate-withdraw-commission-graviton', acctB.address, [{
  typeUrl: '/cosmos.distribution.v1beta1.MsgWithdrawValidatorCommission',
  value: { validatorAddress: GRAVITON } }]);

const delB = await get(`/cosmos/staking/v1beta1/delegations/${acctB.address}`);
for (const d of delB.body.delegation_responses || []) {
  await run(txB, 'cleanup-undelegate-B', [msg.staking.undelegate({
    delegatorAddress: acctB.address, validatorAddress: d.delegation.validator_address,
    amount: { denom: 'uqor', amount: d.balance.amount } })], 'ok');
}
const delA = await get(`/cosmos/staking/v1beta1/delegations/${acctA.address}`);
console.log('delegations-A-akhir', show(delA.body).slice(0, 600));
console.log('balances-A', show(await client.rest.getAllBalances(acctA.address)));
console.log('balances-B', show(await client.rest.getAllBalances(acctB.address)));
console.log('SELESAI: screenshot hasil lengkapnya.');
