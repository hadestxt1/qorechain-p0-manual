// Akun unified C/D dari mnemonic A/B: byte alamat Cosmos = EVM.
// Danai dari A, daftarkan PQC, simpan kredensial lokal (jangan commit).
import fs from 'node:fs';
import { createClient, deriveNativeAccount, derivePqcCanonical, deriveUnifiedAccount, directSignerFromPrivateKey, ensurePqcRegistered, fetchEvmWindow, msg } from '@qorechain/sdk';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const rest = client.network.endpoints.rest;
const acctA = await deriveNativeAccount(creds.A.mnemonic);
const txA = await client.connectTx(await directSignerFromPrivateKey(acctA.privateKey, 'qor'),
  { pqcKeypair: derivePqcCanonical(acctA.address, creds.A.mnemonic) });

const uni = {};
for (const [label, mnemonic, fund] of [['C', creds.A.mnemonic, '5000000'], ['D', creds.B.mnemonic, '2000000']]) {
  const u = await deriveUnifiedAccount(mnemonic);
  uni[label] = { mnemonic, cosmos: u.cosmos, evm: u.evm };
  console.log(label, u.cosmos, u.evm);
  console.log(label, 'balances-before', show(await client.rest.getAllBalances(u.cosmos)));
  const bal = await client.rest.getAllBalances(u.cosmos);
  const uqorBal = BigInt((bal.balances || []).find(b => b.denom === 'uqor')?.amount || '0');
  if (uqorBal < BigInt(fund)) {
    const r = await txA.signAndBroadcast([msg.bank.send({
      fromAddress: acctA.address, toAddress: u.cosmos,
      amount: [{ denom: 'uqor', amount: fund }] })], 'auto');
    console.log(label, 'fund OK code', r.code, 'hash', r.transactionHash);
    await sleep(2000);
  }
  const priv = Uint8Array.from(Buffer.from(u.privateKey.slice(2), 'hex'));
  const tx = await client.connectTx(await directSignerFromPrivateKey(priv, 'qor'), { pqcKeypair: u.pqc });
  try {
    const r = await ensurePqcRegistered(tx, { pqcKeypair: u.pqc, rest });
    console.log(label, 'register', show(r).slice(0, 300));
  } catch (e) { console.log(label, 'register ERR', String(e.message || e).slice(0, 300)); }
  await sleep(2000);
  console.log(label, 'balances-after', show(await client.rest.getAllBalances(u.cosmos)));
  console.log(label, 'window', show(await fetchEvmWindow({ rest, address: u.cosmos })).slice(0, 300));
}
fs.writeFileSync(new URL('./unified-creds.locked.json', import.meta.url), JSON.stringify(uni, null, 2), { mode: 0o600 });
console.log('SELESAI: unified-creds.locked.json tersimpan lokal, jangan commit. Lanjut node p2-matrix2.mjs');
