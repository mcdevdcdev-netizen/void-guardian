# 乂 VOID GUARDIAN 乂

Phoenix-themed Discord moderation bot built with Discord.js v14.

## Features in this starter
- Prefix commands using `+`
- Help, ping, server info and user info
- Purge, kick, ban, timeout, lock and unlock
- Welcome-channel and moderation-log channel setup
- Basic anti-spam protection

## Required environment variables
- `DISCORD_TOKEN` — keep this secret; never commit it.
- `PREFIX` — optional, defaults to `+`.

## Run locally
1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Set `DISCORD_TOKEN` in your environment.
4. Run `npm start`.

## Discord Developer Portal
Enable the **Message Content Intent** and **Server Members Intent**. Invite the bot with the permissions it needs for moderation, message management, channel management and sending embeds.

## Important
The starter keeps channel settings in memory, so they reset when the process restarts. Persistent configuration, tickets, backup/restore and advanced AutoMod need a durable storage layer before production use.
