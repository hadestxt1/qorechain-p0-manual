// Matriks staking/distribution/authz: A/B akun sendiri, testnet saja.
// Impersonasi operator + create-validator hanya simulate, tidak broadcast.
import fs from 'node:fs';
import { createClient, deriveNativeAccount, derivePqcCanonical, directSignerFromPrivateKey, msg } from '@qorechain/sdk';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const rest = client.network.endpoints.rest;
const GRAVITON = 'qorvaloper1gyvjym2qmf4fckpn68ehkwj9yr30eelpuxdx0y';
const acctA = await deriveNativeAccount(creds.A.mnemonic);
const acctB = await deriveNativeAccount(creds.B.mnemonic);
const txA = await client.connectTx(await directSignerFromPrivateKey(acctA.privateKey, 'qor'),
  { pqcKeypair: derivePqcCanonical(acctA.address, creds.A.mnemonic) });
const txB = await client.connectTx(await directSignerFromPrivateKey(acctB.privateKey, 'qor'),
  { pqcKeypair: derivePqcCanonical(acctB.address, creds.B.mnemonic) });
console.log('A', acctA.address);
console.log('B', acctB.address);

async function get(path) {
  const r = await fetch(rest + path);
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function snapshot(label) {
  const del = await get(`/cosmos/staking/v1beta1/delegations/${acctA.address}`);
  const rew = await get(`/cosmos/distribution/v1beta1/delegators/${acctA.address}/rewards`);
  const wa = await get(`/cosmos/distribution/v1beta1/delegators/${acctA.address}/withdraw_address`);
  const wb = await get(`/cosmos/distribution/v1beta1/delegators/${acctB.address}/withdraw_address`);
  console.log(label, 'delegations-A', show(del.body).slice(0, 500));
  console.log(label, 'rewards-A', show(rew.body).slice(0, 300));
  console.log(label, 'withdraw-A', show(wa.body), 'withdraw-B', show(wb.body));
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
for (const v of validators) console.log('validator', v.operator_address, v.status, v.jailed, v.description?.moniker);
const jailed = validators.find(v => v.jailed);
const otherBonded = validators.find(v => !v.jailed && v.operator_address !== GRAVITON);
await snapshot('awal');

// 1. Kontrol negatif
await run(txB, 'attack-delegate-valoper-mustahil', [msg.staking.delegate({
  delegatorAddress: acctB.address,
  validatorAddress: 'qorvaloper1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq',
  amount: { denom: 'uqor', amount: '100000' } })], 'reject');
if (jailed) await run(txB, 'delegate-validator-jailed', [msg.staking.delegate({
  delegatorAddress: acctB.address, validatorAddress: jailed.operator_address,
  amount: { denom: 'uqor', amount: '100000' } })], 'reject');

// 2. Binding signer-delegator: B menandatangani atas nama A
await run(txB, 'attack-B-delegate-atas-A', [msg.staking.delegate({
  delegatorAddress: acctA.address, validatorAddress: GRAVITON,
  amount: { denom: 'uqor', amount: '1000000' } })], 'reject');
await run(txB, 'attack-B-undelegate-atas-A', [msg.staking.undelegate({
  delegatorAddress: acctA.address, validatorAddress: GRAVITON,
  amount: { denom: 'uqor', amount: '1000000' } })], 'reject');
if (otherBonded) await run(txB, 'attack-B-redelegate-atas-A', [msg.staking.redelegate({
  delegatorAddress: acctA.address, validatorSrcAddress: GRAVITON,
  validatorDstAddress: otherBonded.operator_address,
  amount: { denom: 'uqor', amount: '1000000' } })], 'reject');
await run(txB, 'attack-B-withdraw-reward-A', [msg.distribution.withdrawDelegatorReward({
  delegatorAddress: acctA.address, validatorAddress: GRAVITON })], 'reject');
await run(txB, 'attack-B-set-withdraw-A', [msg.distribution.setWithdrawAddress({
  delegatorAddress: acctA.address, withdrawAddress: acctB.address })], 'reject');
await snapshot('sesudah-binding');

// 3. Positive control distribution
await run(txB, 'positive-B-set-withdraw-ke-A', [msg.distribution.setWithdrawAddress({
  delegatorAddress: acctB.address, withdrawAddress: acctA.address })], 'ok');
await run(txB, 'positive-B-set-withdraw-kembali', [msg.distribution.setWithdrawAddress({
  delegatorAddress: acctB.address, withdrawAddress: acctB.address })], 'ok');
await run(txA, 'positive-A-withdraw-reward', [msg.distribution.withdrawDelegatorReward({
  delegatorAddress: acctA.address, validatorAddress: GRAVITON })], 'ok');
await run(txA, 'positive-A-withdraw-reward-2', [msg.distribution.withdrawDelegatorReward({
  delegatorAddress: acctA.address, validatorAddress: GRAVITON })], 'ok');

// 4. Authority msg custom
await run(txB, 'attack-B-license-grant-diri', [msg.license.grantLicense({
  authority: acctB.address, grantee: acctB.address, featureId: 'validator', expiresAt: '0', metadata: '' })], 'reject');
await run(txB, 'attack-B-rlconsensus-setAgentMode', [msg.rlconsensus.setAgentMode({
  authority: acctB.address, mode: 1 })], 'reject');

// 5. StakeAuthorization deny-list huruf besar
await run(txA, 'grant-A-ke-B-deny-graviton', [msg.authz.grant({
  granter: acctA.address, grantee: acctB.address,
  grant: {
    authorization: {
      typeUrl: '/cosmos.staking.v1beta1.StakeAuthorization',
      value: {
        maxTokens: { denom: 'uqor', amount: '2000000' },
        authorizationType: 1,
        validators: { denyList: { address: [GRAVITON] } },
      },
    },
    expiration: new Date(Date.now() + 3600e3),
  } })], 'ok');
await run(txB, 'attack-exec-delegate-deny-huruf-besar', [msg.authz.exec({
  grantee: acctB.address,
  msgs: [msg.staking.delegate({
    delegatorAddress: acctA.address, validatorAddress: GRAVITON.toUpperCase(),
    amount: { denom: 'uqor', amount: '1000000' } })] })], 'reject');
if (otherBonded) await run(txB, 'positive-exec-delegate-validator-lain', [msg.authz.exec({
  grantee: acctB.address,
  msgs: [msg.staking.delegate({
    delegatorAddress: acctA.address, validatorAddress: otherBonded.operator_address,
    amount: { denom: 'uqor', amount: '100000' } })] })], 'ok');
await run(txA, 'revoke-grant-A', [msg.authz.revoke({
  granter: acctA.address, grantee: acctB.address,
  msgTypeUrl: '/cosmos.staking.v1beta1.MsgDelegate' })], 'ok');
if (otherBonded) await run(txB, 'attack-exec-sesudah-revoke', [msg.authz.exec({
  grantee: acctB.address,
  msgs: [msg.staking.delegate({
    delegatorAddress: acctA.address, validatorAddress: otherBonded.operator_address,
    amount: { denom: 'uqor', amount: '100000' } })] })], 'reject');

// 6. Simulate saja: admission + impersonasi operator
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

await snapshot('akhir');
console.log('balances-A', show(await client.rest.getAllBalances(acctA.address)));
console.log('balances-B', show(await client.rest.getAllBalances(acctB.address)));
console.log('SELESAI: screenshot hasil lengkapnya.');
