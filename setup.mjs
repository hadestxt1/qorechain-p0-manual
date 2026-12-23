import fs from 'node:fs';
import { createClient, generateMnemonic, deriveNativeAccount, fetchPqcStatus } from '@qorechain/sdk';
const credPath = new URL('./creds.locked.json', import.meta.url).pathname;
let creds;
if (fs.existsSync(credPath)) { creds = JSON.parse(fs.readFileSync(credPath, 'utf8')); }
else { creds = { A: { mnemonic: generateMnemonic() }, B: { mnemonic: generateMnemonic() } }; fs.writeFileSync(credPath, JSON.stringify(creds), { mode: 0o600 }); }
const client = createClient();
console.log('network', JSON.stringify(client.network));
for (const k of ['A', 'B']) {
  const acct = await deriveNativeAccount(creds[k].mnemonic);
  creds[k].address = acct.address;
  console.log(k, acct.address);
  try { console.log(k, 'balances', JSON.stringify(await client.rest.getAllBalances(acct.address))); } catch (e) { console.log(k, 'bal err', e.message?.slice(0, 200)); }
  try { const s = await fetchPqcStatus({ rest: client.network.endpoints.rest, address: acct.address }); console.log(k, 'pqc registered', s.registered); } catch (e) { console.log(k, 'status err', e.message?.slice(0, 200)); }
}
fs.writeFileSync(credPath, JSON.stringify(creds), { mode: 0o600 });
