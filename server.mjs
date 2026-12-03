// Slack notifier: internal HTTP endpoint that posts to Slack with a bot token.
// Zero dependencies (Node's fetch + http). See CLAUDE.md for the design rules.
import http from 'node:http';

const PORT = Number(process.env.PORT || 3105);
const TOKEN = process.env.SLACK_BOT_TOKEN || '';
const DEFAULT_CHANNEL = process.env.SLACK_DEFAULT_CHANNEL || '';
const ALLOWED = (process.env.SLACK_ALLOWED_CHANNELS || '')
  .split(',').map((s) => s.trim()).filter(Boolean);
const SLACK_API = process.env.SLACK_API_URL || 'https://slack.com/api';
const MAX_BODY = 16 * 1024;
const MAX_KEYS = 500;

const ICONS = { info: ':information_source:', success: ':white_check_mark:', warn: ':warning:', error: ':rotating_light:' };

// key -> {channel, ts}: lets a later notify with the same key update the earlier message.
const sent = new Map();

async function slack(method, body) {
  const res = await fetch(`${SLACK_API}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw Object.assign(new Error(data.error || `slack http ${res.status}`), { slack: true });
  return data;
}

export async function notify({ text, level = 'info', key, channel }) {
  if (!TOKEN) throw Object.assign(new Error('SLACK_BOT_TOKEN not set'), { status: 503 });
  if (typeof text !== 'string' || !text.trim()) throw Object.assign(new Error('text is required'), { status: 400 });
  if (!(level in ICONS)) throw Object.assign(new Error(`level must be one of ${Object.keys(ICONS).join(', ')}`), { status: 400 });
  if (key !== undefined && (typeof key !== 'string' || key.length > 200)) throw Object.assign(new Error('key must be a string up to 200 chars'), { status: 400 });
  const ch = channel || DEFAULT_CHANNEL;
  if (!ch) throw Object.assign(new Error('no channel given and SLACK_DEFAULT_CHANNEL not set'), { status: 400 });
  if (ALLOWED.length && !ALLOWED.includes(ch)) throw Object.assign(new Error(`channel ${ch} not allowed`), { status: 403 });

  const full = `${ICONS[level]} ${text.slice(0, 3000)}`;
  const prev = key && sent.get(key);
  if (prev && prev.channel === ch) {
    try {
      await slack('chat.update', { channel: prev.channel, ts: prev.ts, text: full });
      return { ok: true, updated: true, ts: prev.ts };
    } catch (err) {
      if (!err.slack) throw err; // message gone or not editable: fall through and post a new one
    }
  }
  const data = await slack('chat.postMessage', { channel: ch, text: full });
  if (key) {
    sent.delete(key);
    sent.set(key, { channel: data.channel, ts: data.ts });
    if (sent.size > MAX_KEYS) sent.delete(sent.keys().next().value);
  }
  return { ok: true, updated: false, ts: data.ts };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('body too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

export const server = http.createServer(async (req, res) => {
  const path = (req.url || '').split('?')[0];
  try {
    if (req.method === 'GET' && path === '/api/health') return send(res, 200, { ok: true, slackConfigured: Boolean(TOKEN) });
    if (req.method === 'POST' && path === '/notify') {
      let input;
      try { input = JSON.parse(await readBody(req) || '{}'); } catch (e) { if (e.status) throw e; throw Object.assign(new Error('invalid JSON'), { status: 400 }); }
      return send(res, 200, await notify(input || {}));
    }
    send(res, 404, { ok: false, error: 'not found' });
  } catch (err) {
    const status = err.status || (err.slack ? 502 : 500);
    if (status >= 500) console.error('notify failed:', err.message);
    send(res, status, { ok: false, error: err.message });
  }
});

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!TOKEN) console.warn('warning: SLACK_BOT_TOKEN not set; /notify will return 503');
  server.listen(PORT, () => console.log(`notifier listening on :${PORT}`));
}
