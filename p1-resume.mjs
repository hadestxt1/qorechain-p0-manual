// Lanjutan matriks stakingtier: fixture delegate+lock sudah ada, jangan dibuat ulang.
// Semua serangan harus ditolak; satu saja diterima = berhenti dan catat hash-nya.
import fs from 'node:fs';
import { createClient, deriveNativeAccount, derivePqcCanonical, directSignerFromPrivateKey, fetchStakingLocks, msg } from '@qorechain/sdk';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const rest = client.network.endpoints.rest;

const acctA = await deriveNativeAccount(creds.A.mnemonic);
const pqcA = derivePqcCanonical(acctA.address, creds.A.mnemonic);
const txA = await client.connectTx(await directSignerFromPrivateKey(acctA.privateKey, 'qor'), { pqcKeypair: pqcA });
const acctB = await deriveNativeAccount(creds.B.mnemonic);
const txB = await client.connectTx(await directSignerFromPrivateKey(acctB.privateKey, 'qor'));

console.log('A', acctA.address);
console.log('B', acctB.address);
console.log('balances-A', show(await client.rest.getAllBalances(acctA.address)));
console.log('balances-B', show(await client.rest.getAllBalances(acctB.address)));

const locks = await fetchStakingLocks({ rest, holder: acctA.address });
console.log('locks-A', show(locks));
const open = locks.locks.filter(l => !l.released);
if (open.length === 0) { console.log('STOP: tidak ada lock terbuka untuk A'); process.exit(1); }
const lock = open[open.length - 1];
const validator = lock.validator;
const lockId = String(lock.id);
console.log('fixture lockId', lockId, 'validator', validator, 'lockedAmount', String(lock.lockedAmount));

const vals = await (await fetch(rest + '/cosmos/staking/v1beta1/validators?status=BOND_STATUS_BONDED&pagination.limit=5')).json();
const validator2 = vals.validators.map(v => v.operator_address).find(v => v !== validator);
console.log('validator2', validator2);
const delegations = await (await fetch(rest + '/cosmos/staking/v1beta1/delegations/' + acctA.address)).json();
console.log('delegations-A', show(delegations).slice(0, 800));

async function run(tx, name, msgs, expect) {
  try {
    const r = await tx.signAndBroadcast(msgs, 'auto');
    console.log(name, 'OK code', r.code, 'hash', r.transactionHash);
    if (expect === 'reject' && r.code === 0) {
      console.log('STOP: serangan diterima, jangan lanjut, catat hash di atas');
      process.exit(2);
    }
    if (expect === 'ok' && r.code !== 0) {
      console.log('STOP: langkah yang harus berhasil malah gagal code', r.code);
      process.exit(3);
    }
    return r;
  } catch (e) {
    console.log(name, 'ERR', String(e.message || e).slice(0, 500));
    if (expect === 'ok') { console.log('STOP: langkah wajib gagal'); process.exit(3); }
    return null;
  } finally { await sleep(2000); }
}

// Setup: danai B untuk gas tes lintas akun (B menandatangani sendiri)
await run(txA, 'setup-fund-B-2', [msg.bank.send({
  fromAddress: acctA.address, toAddress: acctB.address,
  amount: [{ denom: 'uqor', amount: '2000000' }],
})], 'ok');

// Serangan sisa: porsi bebas 10 QOR, terkunci 10 QOR
await run(txA, 'attack-redelegate-15', [msg.staking.redelegate({
  delegatorAddress: acctA.address, validatorSrcAddress: validator,
  validatorDstAddress: validator2, amount: { denom: 'uqor', amount: '15000000' },
})], 'reject');
await run(txA, 'attack-lock-again-15', [msg.stakingtier.lockDelegation({
  delegator: acctA.address, validator, amount: '15000000', months: 3,
})], 'reject');
await run(txB, 'attack-unlock-wrong-owner', [msg.stakingtier.unlockEarly({
  delegator: acctB.address, lockId,
})], 'reject');
await run(txB, 'attack-claim-other-holder', [msg.stakingtier.claimBonus({
  holder: acctA.address,
})], 'reject');
await run(txA, 'attack-unlock-impossible-id', [msg.stakingtier.unlockEarly({
  delegator: acctA.address, lockId: '999999999',
})], 'reject');

// Positive control: porsi bebas memang bisa bergerak
await run(txA, 'positive-undelegate-5', [msg.staking.undelegate({
  delegatorAddress: acctA.address, validatorAddress: validator,
  amount: { denom: 'uqor', amount: '5000000' },
})], 'ok');

console.log('balances-A-after', show(await client.rest.getAllBalances(acctA.address)));
console.log('balances-B-after', show(await client.rest.getAllBalances(acctB.address)));
console.log('locks-A-after', show(await fetchStakingLocks({ rest, holder: acctA.address })));
console.log('SELESAI: screenshot hasil lengkapnya. Unlock-early lock sendiri jangan dijalankan.');
