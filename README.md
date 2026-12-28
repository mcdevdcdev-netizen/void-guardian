# 乂 VOID GUARDIAN 乂

Phoenix-themed Discord moderation bot built with Discord.js v14.

## Prefix
The default prefix is a single dot: `.`

## Commands
- `.help`, `.ping`, `.server`, `.userinfo [@user]`
- `.purge <1-100>`
- `.kick @user [reason]`
- `.ban @user [reason]`
- `.timeout @user <minutes>`
- `.lock`, `.unlock`
- `.setwelcome #channel`
- `.setlogs #channel`
- `.upload all emojis` (requires individual image files in the `emojis/` folder)

## Render deployment
Create a **Background Worker** from this repository:
- Build command: `npm install`
- Start command: `npm start`
- Environment variable: `DISCORD_TOKEN` = your newly reset Discord bot token
- Optional environment variable: `PREFIX` = `.`

## Discord Developer Portal
Enable **Message Content Intent** and **Server Members Intent**. Grant only the permissions needed by enabled commands, including View Channels, Send Messages, Embed Links, Read Message History, Manage Messages, Kick Members, Ban Members, Moderate Members, Manage Channels and Manage Expressions for emoji uploads.

Never commit your real bot token. Store it only as a private Render environment variable.
