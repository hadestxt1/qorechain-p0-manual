// Registrasi PQC akun unified C/D lewat EthNativeSigner (eth_secp256k1).
import fs from 'node:fs';
import { EthNativeSigner, buildRegisterPqcKeyMsg, createClient, deriveNativeAccount, derivePqcCanonical, deriveUnifiedAccount, directSignerFromPrivateKey, fetchPqcStatus, signProofOfPossession } from '@qorechain/sdk';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
const creds = JSON.parse(fs.readFileSync(new URL('./creds.locked.json', import.meta.url), 'utf8'));
const client = createClient();
const rest = client.network.endpoints.rest;
const chainId = client.network.chainId;
const acctA = await deriveNativeAccount(creds.A.mnemonic);
const txA = await client.connectTx(await directSignerFromPrivateKey(acctA.privateKey, 'qor'),
  { pqcKeypair: derivePqcCanonical(acctA.address, creds.A.mnemonic) });
const transport = txA.client;

async function accountSeq(address) {
  const r = await (await fetch(`${rest}/cosmos/auth/v1beta1/accounts/${address}`)).json();
  const a = r.account?.base_account || r.account;
  return { accountNumber: BigInt(a.account_number), sequence: BigInt(a.sequence) };
}

for (const [label, mnemonic] of [['C', creds.A.mnemonic], ['D', creds.B.mnemonic]]) {
  const u = await deriveUnifiedAccount(mnemonic);
  console.log(label, u.cosmos, u.evm);
  console.log(label, 'balances', show(await client.rest.getAllBalances(u.cosmos)));
  const status = await fetchPqcStatus({ rest, address: u.cosmos });
  console.log(label, 'pqc-status', show(status).slice(0, 300));
  if (status.registered) { console.log(label, 'sudah terdaftar'); continue; }
  const signer = new EthNativeSigner(u, { rest, signMode: 'classical' });
  const seq = await accountSeq(u.cosmos);
  console.log(label, 'seq', show(seq));
  const proof = signProofOfPossession({ keypair: u.pqc, chainId, account: u.cosmos });
  const msg = buildRegisterPqcKeyMsg(u.cosmos, { pqcKeypair: u.pqc, chainId, proofOfPossession: proof });
  const r = await signer.signAndBroadcast(transport, {
    chainId, ...seq, messages: [msg],
    fee: { amount: [{ denom: 'uqor', amount: '200000' }], gas: '1000000' },
  });
  console.log(label, 'register code', r.code, 'hash', r.transactionHash, (r.rawLog || '').slice(0, 300));
  await sleep(2000);
  console.log(label, 'pqc-status-after', show(await fetchPqcStatus({ rest, address: u.cosmos })).slice(0, 300));
}
console.log('SELESAI: lanjut node p2-matrix2.mjs');
