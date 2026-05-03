import 'dotenv/config';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import Database from 'better-sqlite3';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.join(__dirname, '..');
const app = Fastify({ logger: true });
const db = new Database(path.join(root, 'kurz.db'));
const PRICE_CENTS = 4999;
const REVOLUT_API_BASE = process.env.REVOLUT_ENV === 'sandbox'
  ? 'https://sandbox-merchant.revolut.com/api/1.0'
  : 'https://merchant.revolut.com/api/1.0';
const REVOLUT_API_VERSION = process.env.REVOLUT_API_VERSION || '2025-12-04';

app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (req, body, done) => {
  try {
    req.rawBody = body;
    done(null, body.length ? JSON.parse(body.toString()) : {});
  } catch (err) { done(err); }
});

db.exec(`CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  order_id TEXT UNIQUE,
  paid INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);`);

const columns = db.prepare('PRAGMA table_info(purchases)').all().map(c => c.name);
if (columns.includes('session_id') && !columns.includes('order_id')) {
  db.exec('ALTER TABLE purchases ADD COLUMN order_id TEXT UNIQUE');
}

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: String(process.env.SMTP_SECURE || 'false') === 'true',
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
});

function makeCode() { return crypto.randomBytes(4).toString('hex').toUpperCase(); }

async function revolutRequest(endpoint, options = {}) {
  if (!process.env.REVOLUT_SECRET_KEY) throw new Error('Chýba REVOLUT_SECRET_KEY v .env');
  const response = await fetch(`${REVOLUT_API_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Authorization': `Bearer ${process.env.REVOLUT_SECRET_KEY}`,
      'Revolut-Api-Version': REVOLUT_API_VERSION,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!response.ok) throw new Error(data.message || data.error || `Revolut API chyba: ${response.status}`);
  return data;
}

async function sendAccessEmail(email, code) {
  if (!process.env.SMTP_HOST || !process.env.MAIL_FROM) {
    app.log.warn(`E-mail nie je nastavený. Kód pre ${email}: ${code}`);
    return;
  }
  await transporter.sendMail({
    from: process.env.MAIL_FROM,
    to: email,
    subject: 'Tvoj prístupový kód k výživovému kurzu',
    text: `Ďakujeme za nákup. Tvoj doživotný prístupový kód je: ${code}\nKurz otvoríš tu: ${process.env.BASE_URL}/kurz.html`,
    html: `<h2>Ďakujeme za nákup</h2><p>Tvoj doživotný prístupový kód je:</p><h1>${code}</h1><p>Kurz otvoríš tu: <a href="${process.env.BASE_URL}/kurz.html">${process.env.BASE_URL}/kurz.html</a></p>`
  });
}

async function markPaidAndSend(orderId) {
  const row = db.prepare('SELECT * FROM purchases WHERE order_id=?').get(orderId);
  if (!row || row.paid) return;
  db.prepare('UPDATE purchases SET paid=1 WHERE order_id=?').run(orderId);
  await sendAccessEmail(row.email, row.code);
}

app.register(fastifyStatic, { root: path.join(root, 'public'), prefix: '/' });

app.post('/api/create-checkout-session', async (req, reply) => {
  try {
    const { email } = req.body || {};
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return reply.code(400).send({ error: 'Zadaj platný e-mail.' });
    const code = makeCode();
    const order = await revolutRequest('/orders', {
      method: 'POST',
      body: JSON.stringify({
        amount: PRICE_CENTS,
        currency: 'EUR',
        description: 'Doživotný výživový kurz',
        capture_mode: 'automatic',
        redirect_url: `${process.env.BASE_URL}/dakujeme.html`,
        merchant_order_ext_ref: `kurz-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        customer: { email },
        line_items: [{
          name: 'Doživotný výživový kurz',
          type: 'service',
          quantity: { value: 1 },
          unit_price_amount: PRICE_CENTS,
          total_amount: PRICE_CENTS,
          description: 'Online kurz o chudnutí, priberaní, kalóriách a zdravej strave.'
        }]
      })
    });
    const orderId = order.id || order.order_id;
    const checkoutUrl = order.checkout_url || order.hosted_checkout_url;
    if (!orderId || !checkoutUrl) throw new Error('Revolut nevrátil order id alebo checkout_url. Skontroluj Merchant API nastavenia.');
    db.prepare('INSERT INTO purchases (email, code, order_id, paid) VALUES (?, ?, ?, 0)').run(email, code, orderId);
    reply.send({ url: checkoutUrl });
  } catch (err) {
    req.log.error(err);
    reply.code(500).send({ error: err.message || 'Platbu sa nepodarilo spustiť.' });
  }
});

app.post('/api/revolut-webhook', async (req, reply) => {
  try {
    const event = req.body || {};
    const eventType = event.event || event.type;
    const orderId = event.order_id || event.orderId || event.data?.id || event.data?.order_id;
    if ((eventType === 'ORDER_COMPLETED' || eventType === 'ORDER_AUTHORISED') && orderId) {
      const order = await revolutRequest(`/orders/${orderId}`, { method: 'GET' });
      const state = order.state || order.status;
      if (state === 'completed' || state === 'authorised') await markPaidAndSend(orderId);
    }
    reply.send({ received: true });
  } catch (err) {
    req.log.error(err);
    reply.code(500).send({ error: 'Webhook sa nepodarilo spracovať.' });
  }
});

app.post('/api/verify-payment', async (req, reply) => {
  try {
    const { orderId } = req.body || {};
    if (!orderId) return reply.code(400).send({ error: 'Chýba orderId.' });
    const order = await revolutRequest(`/orders/${orderId}`, { method: 'GET' });
    const state = order.state || order.status;
    if (state === 'completed' || state === 'authorised') await markPaidAndSend(orderId);
    reply.send({ state });
  } catch (err) { reply.code(500).send({ error: err.message }); }
});

app.post('/api/unlock', async (req, reply) => {
  const { code } = req.body || {};
  const row = db.prepare('SELECT email, created_at FROM purchases WHERE code=? AND paid=1').get(String(code || '').trim().toUpperCase());
  if (!row) return reply.code(401).send({ error: 'Kód nie je platný alebo platba ešte nebola potvrdená.' });
  reply.send({ ok: true, email: row.email, lifetime: true });
});

app.get('/api/config', async () => ({ price: '49,99 €', provider: 'Revolut' }));

app.listen({ port: Number(process.env.PORT || 3000), host: '0.0.0.0' });
