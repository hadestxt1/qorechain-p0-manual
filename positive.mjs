import fs from 'node:fs';
import { createClient, deriveNativeAccount, derivePqcCanonical, directSignerFromPrivateKey, ensurePqcRegistered, fetchPqcStatus } from '@qorechain/sdk';
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const acct = await deriveNativeAccount(creds.A.mnemonic);
const pqc = derivePqcCanonical(acct.address, creds.A.mnemonic);
const signer = await directSignerFromPrivateKey(acct.privateKey, 'qor');
const tx = await client.connectTx(signer, { pqcKeypair: pqc });
console.log('A', acct.address);
try { const r = await ensurePqcRegistered(tx, { pqcKeypair: pqc, rest: client.network.endpoints.rest }); console.log('positive register', JSON.stringify(r).slice(0, 500)); }
catch (e) { console.log('positive ERR', String(e.message || e).slice(0, 500)); }
const s = await fetchPqcStatus({ rest: client.network.endpoints.rest, address: acct.address });
console.log('pqc registered', s.registered);
