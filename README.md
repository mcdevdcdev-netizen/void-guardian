# 乂 VOID GUARDIAN 乂

Discord.js v14 Anti-Nuke V2 bot. Slash commands only.

## Render environment variables
- `DISCORD_TOKEN`: bot token (never commit it)
- `CLIENT_ID`: Discord application ID
- `OWNER_ID`: optional extra owner account ID
- `DATA_DIR`: optional persistent storage path; attach a Render persistent disk and set this path if you want saved whitelist and structure snapshots to survive restarts.

Build command: `npm install`
Start command: `npm start`

## Slash commands
- `/antinuke enable` — animated setup, saves server structure snapshots, enables automatic protection.
- `/antinuke disable`
- `/antinuke status`
- `/whitelist add user`
- `/whitelist remove user`
- `/whitelist list`
- `/logs setup` — sets the current channel as the live security log channel.

## Required Discord configuration
Enable **Server Members Intent** in the Developer Portal. Invite the bot with the `bot` and `applications.commands` scopes. Grant View Audit Log, Ban Members, Manage Channels, Manage Roles, View Channels, Send Messages, and Embed Links. Put the bot's highest role above roles it must manage.

## Notes
Discord audit logs can arrive late or be unavailable. The bot only bans an executor when it can identify that executor from a recent matching audit-log entry. Deleted channel/category/role structures are recreated from saved snapshots; Discord does not allow restoring deleted messages or guaranteeing every unsupported channel setting. Use a persistent Render disk for durable snapshots and whitelist data.
