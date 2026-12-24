import { createHmac } from 'node:crypto';
const ID = process.env.CPS_CLIENT_ID, SECRET = process.env.CPS_CLIENT_SECRET;
const url = 'https://a-api.coinpayments.net/api/v2/merchant/invoices/22089163-9f70-4464-86c9-330da9ce1612';
const ts = new Date().toISOString().slice(0, 19);
const sig = createHmac('sha256', SECRET).update(`\ufeffGET${url}${ID}${ts}`).digest('base64');
const res = await fetch(url, { headers: {
  'X-CoinPayments-Client': ID, 'X-CoinPayments-Timestamp': ts,
  'X-CoinPayments-Signature': sig } });
console.log(res.status);
console.log((await res.text()).slice(0, 900));
