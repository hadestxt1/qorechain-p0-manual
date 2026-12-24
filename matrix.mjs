import { createHmac } from 'node:crypto';
const ID = process.env.CPS_CLIENT_ID, SECRET = process.env.CPS_CLIENT_SECRET;
if (!ID || !SECRET) { console.error('Set CPS_CLIENT_ID dan CPS_CLIENT_SECRET dulu'); process.exit(1); }
const BASE = 'https://a-api.coinpayments.net';
const A_INV = '80fa4508-b9af-45f1-895d-94799c78793c';
const B_INV = 'ba6c509b-f67d-497e-a4a3-77456e557891';
const NOPE = '00000000-0000-4000-8000-000000000000';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function call(label, method, path, body, opts = {}) {
  const url = BASE + path;
  const ts = opts.ts || new Date().toISOString().slice(0, 19);
  const payload = body ? JSON.stringify(body) : '';
  const msg = `\ufeff${method}${url}${ID}${ts}${payload}`;
  let sig = createHmac('sha256', SECRET).update(msg).digest('base64');
  if (opts.badSig) sig = Buffer.from('0'.repeat(32)).toString('base64');
  const res = await fetch(url, { method, headers: {
    'X-CoinPayments-Client': ID, 'X-CoinPayments-Timestamp': ts,
    'X-CoinPayments-Signature': sig, 'Content-Type': 'application/json' },
    body: body ? payload : undefined });
  const text = await res.text();
  console.log(`\n== ${label} ==\n${method} ${path} -> ${res.status}`);
  console.log(text.slice(0, 600));
  await sleep(1100);
  return res.status;
}
await call('LIST invoices A', 'GET', '/api/v2/merchant/invoices');
await call('GET invoice A sendiri', 'GET', `/api/v2/merchant/invoices/${A_INV}`);
await call('IDOR invoice B run1', 'GET', `/api/v2/merchant/invoices/${B_INV}`);
await call('IDOR invoice B run2', 'GET', `/api/v2/merchant/invoices/${B_INV}`);
await call('Kontrol ID mustahil', 'GET', `/api/v2/merchant/invoices/${NOPE}`);
await call('Signature salah', 'GET', '/api/v2/merchant/invoices', null, { badSig: true });
const old = new Date(Date.now() - 3600e3).toISOString().slice(0, 19);
await call('Timestamp 1 jam lalu', 'GET', '/api/v2/merchant/invoices', null, { ts: old });
await call('Create invoice mass-assign status=paid', 'POST', '/api/v2/merchant/invoices', {
  status: 'paid', isVerified: true,
  items: [{ name: 'ZZTEST-API-001', quantity: 1,
    amount: { currencyId: '1002', value: '100000' } }],
  amount: { currencyId: '1002', value: '100000' },
  total: { currencyId: '1002', value: '1' } });
console.log('\nSELESAI. Screenshot output ini, secret tidak tampil.');
