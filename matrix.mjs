import fs from 'node:fs';
import { createClient, deriveNativeAccount, derivePqcCanonical, directSignerFromPrivateKey, buildRegisterPqcKeyMsg, fetchPqcStatus } from '@qorechain/sdk';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const acct = await deriveNativeAccount(creds.A.mnemonic);
const pqc = derivePqcCanonical(acct.address, creds.A.mnemonic);
const signer = await directSignerFromPrivateKey(acct.privateKey, 'qor');
const tx = await client.connectTx(signer);
console.log('A', acct.address);
console.log('balances', JSON.stringify(await client.rest.getAllBalances(acct.address)));
const base = buildRegisterPqcKeyMsg(acct.address, { pqcKeypair: pqc, chainId: 'qorechain-diana' });
const variants = [
  ['legacy-no-pop', { typeUrl: '/qorechain.pqc.v1.MsgRegisterPQCKey', value: { sender: acct.address, dilithiumPubkey: pqc.publicKey, ecdsaPubkey: new Uint8Array(), keyType: 'hybrid' } }],
  ['v2-no-pop', base],
  ['v2-invalid-pop', { ...base, value: { ...base.value, proofOfPossession: new Uint8Array(4627).fill(3) } }],
];
for (const [name, msg] of variants) {
  try {
    const r = await tx.signAndBroadcast([msg], 'auto');
    console.log(name, 'BROADCAST', JSON.stringify(r).slice(0, 500));
    if (r && (r.code === 0 || r.code === undefined)) { console.log('ACCEPTED-STOP', name); break; }
  } catch (e) { console.log(name, 'ERR', String(e.message || e).slice(0, 500)); }
  await sleep(2000);
  const s = await fetchPqcStatus({ rest: client.network.endpoints.rest, address: acct.address });
  console.log(name, 'pqc registered', s.registered);
  if (s.registered) { console.log('REGISTERED-STOP', name); break; }
}
