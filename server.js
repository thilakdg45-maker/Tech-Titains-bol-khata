/*
 * Bol Khata server — zero dependencies (plain Node.js).
 * Serves the voice app and a small JSON API for the credit ledger.
 * Starts without any API key. An optional OPENAI_API_KEY enables an
 * AI fallback for sentences the built-in parser cannot understand.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { buildSeed } = require('./seed');

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? path.join(os.tmpdir(), 'bolkhata-data') : path.join(__dirname, 'data'));
const DATA_FILE = path.join(DATA_DIR, 'khata.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const OPENAI_API_KEY = (process.env.OPENAI_API_KEY || '').trim();
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const DAY = 24 * 60 * 60 * 1000;

/* ---------------------------- storage ---------------------------- */

let db = null;

function load() {
  try {
    db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (_) {
    db = buildSeed(Date.now());
    save();
  }
}

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE); // atomic replace, so a crash never leaves half a file
}

const newId = () => crypto.randomBytes(6).toString('hex');

/* --------------------------- ledger logic --------------------------- */

function balanceOf(customerId) {
  return db.transactions
    .filter((t) => t.customerId === customerId)
    .reduce((sum, t) => sum + (t.type === 'credit' ? t.amount : -t.amount), 0);
}

// Payments settle the oldest credit first; returns how old the oldest unpaid credit is.
function oldestUnpaidDays(customerId, now) {
  const txs = db.transactions.filter((t) => t.customerId === customerId).sort((a, b) => a.timestamp - b.timestamp);
  let paid = txs.filter((t) => t.type === 'payment').reduce((s, t) => s + t.amount, 0);
  for (const t of txs.filter((x) => x.type === 'credit')) {
    if (paid >= t.amount) { paid -= t.amount; continue; }
    return Math.floor((now - t.timestamp) / DAY);
  }
  return null;
}

function customerView(c, now = Date.now()) {
  const credits = db.transactions.filter((t) => t.customerId === c.id && t.type === 'credit');
  const lastCredit = credits.reduce((m, t) => Math.max(m, t.timestamp), 0);
  return {
    ...c,
    balance: balanceOf(c.id),
    lastCreditAt: lastCredit || null,
    oldestUnpaidDays: oldestUnpaidDays(c.id, now),
  };
}

function stateView() {
  const now = Date.now();
  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const today = db.transactions.filter((t) => t.timestamp >= startOfToday.getTime());
  return {
    settings: db.settings,
    customers: db.customers.map((c) => customerView(c, now)).sort((a, b) => b.balance - a.balance),
    transactions: [...db.transactions].sort((a, b) => b.timestamp - a.timestamp).slice(0, 50),
    today: {
      credit: today.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0),
      paid: today.filter((t) => t.type === 'payment').reduce((s, t) => s + t.amount, 0),
    },
    config: { aiKeySet: Boolean(OPENAI_API_KEY) },
  };
}

function summary(days) {
  const since = Date.now() - days * DAY;
  const recent = db.transactions.filter((t) => t.timestamp >= since);
  const top = db.customers.map((c) => customerView(c)).filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance)[0];
  return {
    days,
    credit: recent.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0),
    paid: recent.filter((t) => t.type === 'payment').reduce((s, t) => s + t.amount, 0),
    count: recent.length,
    top: top ? { id: top.id, name: top.name, aliases: top.aliases, balance: top.balance } : null,
  };
}

function reminders(olderThanDays) {
  const now = Date.now();
  return db.customers
    .map((c) => customerView(c, now))
    .filter((c) => c.balance > 0 && c.oldestUnpaidDays !== null && c.oldestUnpaidDays >= olderThanDays)
    .sort((a, b) => b.balance - a.balance);
}

/* ------------------------------ AI fallback ------------------------------ */

async function aiParse(text, customers) {
  const system = [
    'You convert a shopkeeper\'s spoken sentence (Hindi, Kannada, English or mixed) into JSON for a credit ledger.',
    'Return only JSON: {"intent": one of ADD_CREDIT, ADD_PAYMENT, CHECK_BALANCE, WEEKLY_SUMMARY, SEND_REMINDERS, UNDO or null,',
    '"customer_name": string or null (use the closest known customer name if one fits), "amount": number or null, "confidence": 0..1}.',
    'ADD_CREDIT = customer took goods on credit (udhaar). ADD_PAYMENT = customer paid money back.',
    'Known customers: ' + customers.map((c) => c.name).join(', '),
  ].join(' ');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + OPENAI_API_KEY },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: text }],
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('AI service returned ' + res.status);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

/* -------------------------------- HTTP -------------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e5) { reject(new Error('Body too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(rel)));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, { error: 'Forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) {
      // Single-page app: unknown paths show the app.
      return fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, html) => {
        if (e2) return send(res, 404, { error: 'Not found' });
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(html);
      });
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

function validAmount(a) {
  return typeof a === 'number' && Number.isFinite(a) && a > 0 && a <= 10000000;
}

const routes = {
  'GET /api/health': () => [200, { ok: true }],

  'GET /api/state': () => [200, stateView()],

  'GET /api/summary': (q) => [200, summary(Math.max(1, Math.min(90, parseInt(q.get('days') || '7', 10) || 7)))],

  'GET /api/reminders': (q) => [200, reminders(Math.max(0, parseInt(q.get('olderThanDays') || '7', 10) || 0))],

  'GET /api/customers/:id': (q, body, id) => {
    const c = db.customers.find((x) => x.id === id);
    if (!c) return [404, { error: 'Customer not found' }];
    const history = db.transactions.filter((t) => t.customerId === id).sort((a, b) => b.timestamp - a.timestamp);
    return [200, { customer: customerView(c), history }];
  },

  'POST /api/customers': (q, body) => {
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name) return [400, { error: 'Name is required' }];
    const aliases = Array.isArray(body.aliases) ? body.aliases.map(String).filter(Boolean).slice(0, 5) : [];
    const phone = String(body.phone || '').replace(/[^\d]/g, '').slice(-10);
    const c = { id: newId(), name, aliases, phone, createdAt: Date.now() };
    db.customers.push(c);
    save();
    return [201, { customer: customerView(c) }];
  },

  'POST /api/transactions': (q, body) => {
    const c = db.customers.find((x) => x.id === body.customerId);
    if (!c) return [404, { error: 'Customer not found' }];
    if (!['credit', 'payment'].includes(body.type)) return [400, { error: 'type must be credit or payment' }];
    const amount = Math.round(Number(body.amount));
    if (!validAmount(amount)) return [400, { error: 'Invalid amount' }];
    // Idempotent: an offline entry retried twice is saved once.
    if (body.clientId) {
      const dup = db.transactions.find((t) => t.clientId === body.clientId);
      if (dup) return [200, { transaction: dup, customer: customerView(c), duplicate: true }];
    }
    const t = {
      id: newId(),
      clientId: body.clientId ? String(body.clientId).slice(0, 40) : null,
      customerId: c.id,
      type: body.type,
      amount,
      timestamp: Number(body.timestamp) && Number(body.timestamp) <= Date.now() ? Number(body.timestamp) : Date.now(),
      rawTranscript: String(body.rawTranscript || '').slice(0, 300),
      via: body.via === 'text' ? 'text' : 'voice',
    };
    db.transactions.push(t);
    save();
    return [201, { transaction: t, customer: customerView(c) }];
  },

  'POST /api/undo': () => {
    if (!db.transactions.length) return [200, { removed: null }];
    const last = db.transactions.reduce((a, b) => (b.timestamp >= a.timestamp ? b : a));
    db.transactions = db.transactions.filter((t) => t.id !== last.id);
    save();
    const c = db.customers.find((x) => x.id === last.customerId);
    return [200, { removed: last, customer: c ? customerView(c) : null }];
  },

  'POST /api/settings': (q, body) => {
    if (typeof body.shopName === 'string') db.settings.shopName = body.shopName.trim().slice(0, 60) || db.settings.shopName;
    if (['hi', 'kn', 'en'].includes(body.language)) db.settings.language = body.language;
    save();
    return [200, { settings: db.settings }];
  },

  'POST /api/reset-demo': () => {
    const settings = db.settings;
    db = buildSeed(Date.now());
    db.settings = { ...db.settings, ...settings };
    save();
    return [200, stateView()];
  },

  'POST /api/ai-parse': async (q, body) => {
    if (!OPENAI_API_KEY) return [503, { error: 'key not set', message: 'AI fallback is off: OPENAI_API_KEY is not set. The built-in parser still works.' }];
    const text = String(body.text || '').slice(0, 300);
    if (!text) return [400, { error: 'text is required' }];
    try {
      return [200, { result: await aiParse(text, db.customers) }];
    } catch (e) {
      return [502, { error: 'AI service unavailable', message: e.message }];
    }
  },
};

function matchRoute(method, pathname) {
  const exact = routes[method + ' ' + pathname];
  if (exact) return { handler: exact, param: null };
  const m = pathname.match(/^\/api\/customers\/([a-z0-9]+)$/i);
  if (m && method === 'GET') return { handler: routes['GET /api/customers/:id'], param: m[1] };
  return null;
}

const app = async (req, res) => {
  if (!db) load();
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);
  const route = matchRoute(req.method, url.pathname);
  if (!route) return send(res, 404, { error: 'Unknown endpoint' });
  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    const [status, payload] = await route.handler(url.searchParams, body, route.param);
    send(res, status, payload);
  } catch (e) {
    send(res, 400, { error: e.message || 'Bad request' });
  }
};

const server = http.createServer(app);

load();
if (!process.env.VERCEL) {
  server.listen(PORT, () => {
    console.log(`Bol Khata running on http://localhost:${PORT}`);
    console.log(OPENAI_API_KEY ? 'AI fallback: enabled' : 'AI fallback: key not set (built-in parser only)');
  });
}

module.exports = app;
module.exports.server = server;
