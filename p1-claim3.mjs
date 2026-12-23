// Daftarkan PQC untuk B dulu, lalu claim lintas holder dua arah.
import fs from 'node:fs';
import { createClient, deriveNativeAccount, derivePqcCanonical, directSignerFromPrivateKey, ensurePqcRegistered, msg } from '@qorechain/sdk';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const rest = client.network.endpoints.rest;
const acctA = await deriveNativeAccount(creds.A.mnemonic);
const acctB = await deriveNativeAccount(creds.B.mnemonic);
const pqcA = derivePqcCanonical(acctA.address, creds.A.mnemonic);
const pqcB = derivePqcCanonical(acctB.address, creds.B.mnemonic);
const txA = await client.connectTx(await directSignerFromPrivateKey(acctA.privateKey, 'qor'), { pqcKeypair: pqcA });
const txB = await client.connectTx(await directSignerFromPrivateKey(acctB.privateKey, 'qor'), { pqcKeypair: pqcB });

console.log('A', acctA.address);
console.log('B', acctB.address, 'balances', show(await client.rest.getAllBalances(acctB.address)));
try {
  const r = await ensurePqcRegistered(txB, { pqcKeypair: pqcB, rest });
  console.log('register-B', show(r).slice(0, 400));
} catch (e) { console.log('register-B ERR', String(e.message || e).slice(0, 400)); }
await sleep(2000);

async function run(tx, name, holder) {
  try {
    const r = await tx.signAndBroadcast([msg.stakingtier.claimBonus({ holder })], 'auto');
    console.log(name, 'OK code', r.code, 'hash', r.transactionHash);
  } catch (e) { console.log(name, 'ERR', String(e.message || e).slice(0, 500)); }
  await sleep(2000);
}

await run(txB, 'attack-B-claim-holder-A', acctA.address);
await run(txB, 'control-B-claim-holder-B', acctB.address);
await run(txA, 'attack-A-claim-holder-B', acctB.address);
console.log('balances-A-after', show(await client.rest.getAllBalances(acctA.address)));
console.log('balances-B-after', show(await client.rest.getAllBalances(acctB.address)));
