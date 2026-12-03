# notifier

Small internal service that posts autodev events to Slack. Callers (the deployer, cron jobs, later jira-code and mr-reviewer) send plain HTTP to it and never hold a Slack token.

## API

`GET /api/health` returns `{ok, slackConfigured}`.

`POST /notify` with a JSON body:

| field | |
|---|---|
| `text` | required, message text (max 3000 chars) |
| `level` | `info` (default), `success`, `warn`, `error`; picks the emoji prefix |
| `channel` | channel ID; defaults to `SLACK_DEFAULT_CHANNEL` |
| `key` | optional; a later call with the same key edits the earlier message instead of posting a new one (e.g. "deploying" then "deployed") |

Returns `{ok, updated, ts}`. Errors: 400 bad input, 403 channel not allowed, 502 Slack rejected it, 503 no token.

```bash
curl -X POST http://notifier:3105/notify -H 'content-type: application/json' \
  -d '{"text":"deploying jira-code","key":"deploy"}'
```

`key` state is in memory, so it resets when the service restarts (the next call posts a fresh message).

## Config

See `.env.example`. In the autodev stack these live in `workspaces/notifier/config/.env`.

Slack app: bot token scope `chat:write` only (no user scopes). Invite the bot to each channel it posts in.

## Develop

```bash
npm test                      # runs against a fake Slack API, no token needed
SLACK_BOT_TOKEN=xoxb-... SLACK_DEFAULT_CHANNEL=C... npm start
```
