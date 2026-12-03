# CLAUDE.md

Guidance for Claude Code in this repo.

## Purpose

`notifier` is the single place autodev talks to Slack. Other services POST to `/notify`; only this service holds Slack tokens. It is part of the autodev stack (orchestration repo `dev-euston/autodev`, which owns the compose service, port 3105, and `workspaces/notifier/config/`).

Planned, not built: inbound replies and buttons over Slack **Socket Mode** (needs an app-level `xapp-` token with `connections:write`, and `@slack/bolt`).

## Design rules

- **Internal only.** No published port and no public URL. Inbound Slack traffic must use Socket Mode (outbound websocket), never a public Events API endpoint.
- **Bot scopes only.** The app uses a bot token (`xoxb-`) with `chat:write`. No user token or user scopes.
- **No Docker socket, ever.** Anything that changes the stack must go through an existing internal API (for example the deployer's `/cgi-bin/deploy`).
- **Replies, when added:** act only for user IDs in an allowlist, and only for a small explicit set of safe actions (retry a run, show status). No free-text commands. Action routes live in config (`workspaces/notifier/config/`), not in code.
- **Stay generic.** Callers send text, level, channel and key. Don't put Jira, GitHub or deploy logic here.
- It must keep working when the dashboard, jira-code and mr-reviewer are down, since it reports on them.

## Commands

```bash
npm test      # node --test, fake Slack API
npm start     # needs SLACK_BOT_TOKEN, SLACK_DEFAULT_CHANNEL
```

Zero runtime dependencies so far. Adding `@slack/bolt` for Socket Mode will need a lockfile and `npm ci` in the Dockerfile.

## Deployment

Image is built `FROM nas-base:latest` by autodev's `scripts/deploy.sh`. Don't put anything notifier-specific into nas-base. Container runs as `node` (uid 1000).
