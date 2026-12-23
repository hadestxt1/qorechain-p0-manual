// Retest claim-other lewat client Cosmos mentah: signer B eksplisit,
// sequence B dibaca client dari chain, holder tetap A.
import fs from 'node:fs';
import { createClient, deriveNativeAccount, directSignerFromPrivateKey, msg, qorechainRegistry } from '@qorechain/sdk';
import { SigningStargateClient } from '@cosmjs/stargate';

const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const rest = client.network.endpoints.rest;
const rpc = client.network.endpoints.rpc;
const acctA = await deriveNativeAccount(creds.A.mnemonic);
const acctB = await deriveNativeAccount(creds.B.mnemonic);
const signerB = await directSignerFromPrivateKey(acctB.privateKey, 'qor');
const sg = await SigningStargateClient.connectWithSigner(rpc, signerB, { registry: qorechainRegistry() });
const fee = { amount: [{ denom: 'uqor', amount: '45000' }], gas: '300000' };

async function account(addr) {
  const r = await (await fetch(rest + '/cosmos/auth/v1beta1/accounts/' + addr)).json();
  return r.account;
}
console.log('A', acctA.address, show(await account(acctA.address)));
console.log('B', acctB.address, show(await account(acctB.address)));

async function run(name, holder) {
  try {
    const r = await sg.signAndBroadcast(acctB.address, [msg.stakingtier.claimBonus({ holder })], fee);
    console.log(name, 'code', r.code, 'hash', r.transactionHash, 'raw', String(r.rawLog || '').slice(0, 400));
    if (name.includes('other') && r.code === 0) console.log('STOP: diterima, catat hash');
  } catch (e) {
    console.log(name, 'ERR', String(e.message || e).slice(0, 500));
  }
  console.log('B-account-after', show(await account(acctB.address)));
}

await run('attack-claim-other-holder-raw', acctA.address);
await run('control-claim-own-holder-raw', acctB.address);
console.log('balances-B-after', show(await client.rest.getAllBalances(acctB.address)));
