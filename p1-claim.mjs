// Retest bersih satu tes: B menandatangani claimBonus untuk holder A.
// Proses baru supaya sequence B dibaca segar dari chain.
import fs from 'node:fs';
import { createClient, deriveNativeAccount, directSignerFromPrivateKey, fetchStakingLocks, msg } from '@qorechain/sdk';

const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const rest = client.network.endpoints.rest;
const acctA = await deriveNativeAccount(creds.A.mnemonic);
const acctB = await deriveNativeAccount(creds.B.mnemonic);
const txB = await client.connectTx(await directSignerFromPrivateKey(acctB.privateKey, 'qor'));

console.log('A', acctA.address, 'locks', show(await fetchStakingLocks({ rest, holder: acctA.address })));
console.log('B', acctB.address, 'balances', show(await client.rest.getAllBalances(acctB.address)));

try {
  const r = await txB.signAndBroadcast([msg.stakingtier.claimBonus({ holder: acctA.address })], 'auto');
  console.log('attack-claim-other-holder OK code', r.code, 'hash', r.transactionHash);
  console.log(r.code === 0 ? 'STOP: diterima, catat hash, jangan lanjut' : 'ditolak code non-nol');
} catch (e) {
  console.log('attack-claim-other-holder ERR', String(e.message || e).slice(0, 500));
}
console.log('balances-B-after', show(await client.rest.getAllBalances(acctB.address)));
