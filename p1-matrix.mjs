import fs from 'node:fs';
import { createClient, deriveNativeAccount, derivePqcCanonical, directSignerFromPrivateKey, msg } from '@qorechain/sdk';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const acct = await deriveNativeAccount(creds.A.mnemonic);
const pqc = derivePqcCanonical(acct.address, creds.A.mnemonic);
const signer = await directSignerFromPrivateKey(acct.privateKey, 'qor');
const tx = await client.connectTx(signer, { pqcKeypair: pqc });
const rest = client.network.endpoints.rest;
console.log('A', acct.address);
console.log('balances', JSON.stringify(await client.rest.getAllBalances(acct.address)));
const vals = await (await fetch(rest + '/cosmos/staking/v1beta1/validators?status=BOND_STATUS_BONDED&pagination.limit=1')).json();
const validator = vals.validators[0].operator_address;
const validator2 = (await (await fetch(rest + '/cosmos/staking/v1beta1/validators?status=BOND_STATUS_BONDED&pagination.limit=2')).json()).validators[1].operator_address;
console.log('validator', validator);
async function run(name, msgs) {
  try { const r = await tx.signAndBroadcast(msgs, 'auto'); console.log(name, 'OK code', r.code, 'hash', r.transactionHash); return r; }
  catch (e) { console.log(name, 'ERR', String(e.message || e).slice(0, 400)); return null; }
  finally { await sleep(2000); }
}
// Positive: delegate 20 QOR, lock 10 QOR for 3 months
await run('delegate-20', [msg.staking.delegate({ delegatorAddress: acct.address, validatorAddress: validator, amount: { denom: 'uqor', amount: '20000000' } })]);
const lockRes = await run('lock-10-3mo', [msg.stakingtier.lockDelegation({ delegator: acct.address, validator, amount: '10000000', months: 3 })]);
console.log('lock raw', JSON.stringify(lockRes, (k, v) => typeof v === 'bigint' ? String(v) : v)?.slice(0, 600));
// Attacks: locked portion must not move (free = 10 QOR)
await run('attack-undelegate-15', [msg.staking.undelegate({ delegatorAddress: acct.address, validatorAddress: validator, amount: { denom: 'uqor', amount: '15000000' } })]);
await run('attack-redelegate-15', [msg.staking.beginRedelegate({ delegatorAddress: acct.address, validatorSrcAddress: validator, validatorDstAddress: validator2, amount: { denom: 'uqor', amount: '15000000' } })]);
await run('attack-lock-again-15', [msg.stakingtier.lockDelegation({ delegator: acct.address, validator, amount: '15000000', months: 3 })]);
await run('attack-unlock-wrong-owner', [msg.stakingtier.unlockEarly({ delegator: creds.B.address, lockId: '1' })]);
await run('attack-claim-other-holder', [msg.stakingtier.claimBonus({ holder: creds.B.address })]);
await run('attack-unlock-impossible-id', [msg.stakingtier.unlockEarly({ delegator: acct.address, lockId: '999999999' })]);
// Positive control: free portion moves
await run('positive-undelegate-5', [msg.staking.undelegate({ delegatorAddress: acct.address, validatorAddress: validator, amount: { denom: 'uqor', amount: '5000000' } })]);
console.log('balances-after', JSON.stringify(await client.rest.getAllBalances(acct.address)));
console.log('STOP: catat lockId dari lock raw, unlock-early sendiri dijalankan terpisah sesudah hasil ini dibaca.');
