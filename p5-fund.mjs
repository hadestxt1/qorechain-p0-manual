// Danai wallet QoreX uji dari A: 5 QOR testnet.
import fs from 'node:fs';
import { createClient, deriveNativeAccount, derivePqcCanonical, directSignerFromPrivateKey, msg } from '@qorechain/sdk';

const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const acctA = await deriveNativeAccount(creds.A.mnemonic);
const txA = await client.connectTx(await directSignerFromPrivateKey(acctA.privateKey, 'qor'),
  { pqcKeypair: derivePqcCanonical(acctA.address, creds.A.mnemonic) });
const TO = 'qor1fhspjrtgdqf05ga4awkus4vkv6vad67e64tm9y';
console.log('from', acctA.address, 'to', TO);
const r = await txA.signAndBroadcast([msg.bank.send({
  fromAddress: acctA.address, toAddress: TO,
  amount: [{ denom: 'uqor', amount: '5000000' }] })], 'auto');
console.log('fund OK code', r.code, 'hash', r.transactionHash);
console.log('balances-to', JSON.stringify(await client.rest.getAllBalances(TO)));
