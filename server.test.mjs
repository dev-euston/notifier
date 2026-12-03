import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// Fake Slack API
const calls = [];
const fake = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c));
  req.on('end', () => {
    const method = req.url.slice(1);
    const body = JSON.parse(b);
    calls.push({ method, body, auth: req.headers.authorization });
    res.setHeader('content-type', 'application/json');
    if (body.channel === 'Cbad') return res.end(JSON.stringify({ ok: false, error: 'channel_not_found' }));
    res.end(JSON.stringify({ ok: true, channel: body.channel, ts: '1.' + calls.length }));
  });
});
await new Promise((r) => fake.listen(0, r));
process.env.SLACK_API_URL = `http://127.0.0.1:${fake.address().port}`;
process.env.SLACK_BOT_TOKEN = 'xoxb-test';
process.env.SLACK_DEFAULT_CHANNEL = 'C1';
process.env.SLACK_ALLOWED_CHANNELS = 'C1,C2,Cbad';
const { server } = await import('./server.mjs');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const post = (b) => fetch(`${base}/notify`, { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) });

test.after(() => { server.close(); fake.close(); });

test('health', async () => {
  const r = await fetch(`${base}/api/health`);
  assert.deepEqual(await r.json(), { ok: true, slackConfigured: true });
});

test('posts to default channel with bearer token and level icon', async () => {
  const r = await post({ text: 'hi', level: 'success' });
  assert.equal(r.status, 200);
  const c = calls.at(-1);
  assert.equal(c.method, 'chat.postMessage');
  assert.equal(c.body.channel, 'C1');
  assert.equal(c.body.text, ':white_check_mark: hi');
  assert.equal(c.auth, 'Bearer xoxb-test');
});

test('same key updates the earlier message', async () => {
  await post({ text: 'deploying', key: 'deploy' });
  const r = await post({ text: 'deployed', level: 'success', key: 'deploy' });
  assert.equal((await r.json()).updated, true);
  assert.equal(calls.at(-1).method, 'chat.update');
});

test('validation and allowlist', async () => {
  assert.equal((await post({})).status, 400);
  assert.equal((await post('nope')).status, 400);
  assert.equal((await post({ text: 'x', level: 'loud' })).status, 400);
  assert.equal((await post({ text: 'x', channel: 'C9' })).status, 403);
});

test('slack error becomes 502', async () => {
  const r = await post({ text: 'x', channel: 'Cbad' });
  assert.equal(r.status, 502);
  assert.equal((await r.json()).error, 'channel_not_found');
});
