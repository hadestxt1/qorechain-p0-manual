import { createHmac } from 'node:crypto';
const ID = process.env.CPS_CLIENT_ID, SECRET = process.env.CPS_CLIENT_SECRET;
const url = 'https://a-api.coinpayments.net/api/v2/merchant/invoices';
const ts = new Date().toISOString().slice(0, 19);
const sig = createHmac('sha256', SECRET).update(`\ufeffGET${url}${ID}${ts}`).digest('base64');
const res = await fetch(url, { headers: {
  'X-CoinPayments-Client': ID, 'X-CoinPayments-Timestamp': ts,
  'X-CoinPayments-Signature': sig } });
console.log(res.status);

console.log((await res.text()).slice(0, 2000));
