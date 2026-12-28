require("dotenv").config();
const fs = require("node:fs");
const path = require("node:path");
const {
  Client, GatewayIntentBits, Partials, EmbedBuilder, PermissionsBitField,
  ChannelType
} = require("discord.js");

const TOKEN = process.env.DISCORD_TOKEN;
const PREFIX = process.env.PREFIX || ".";
const RED = 0xE50914;
const GOLD = 0xFFD700;
const ORANGE = 0xFF4500;

if (!TOKEN) {
  console.error("Missing DISCORD_TOKEN environment variable.");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ],
  partials: [Partials.Channel]
});

const settings = new Map();
const recentMessages = new Map();

function embed(title, description, color = RED) {
  return new EmbedBuilder()
    .setColor(color)
    .setTitle(`乂 VOID GUARDIAN 乂 • ${title}`)
    .setDescription(description)
    .setFooter({ text: "VOID GUARDIAN • Phoenix Protection" })
    .setTimestamp();
}

function guildSettings(guildId) {
  if (!settings.has(guildId)) settings.set(guildId, { welcomeChannel: null, logChannel: null });
  return settings.get(guildId);
}

async function logAction(guild, description) {
  const channelId = guildSettings(guild.id).logChannel;
  const channel = channelId && guild.channels.cache.get(channelId);
  if (channel?.isTextBased()) await channel.send({ embeds: [embed("MODERATION LOG", description, GOLD)] }).catch(() => {});
}

client.once("ready", () => {
  console.log(`VOID GUARDIAN online as ${client.user.tag}`);
  client.user.setActivity("over your server | .help");
});

client.on("guildMemberAdd", async member => {
  const channelId = guildSettings(member.guild.id).welcomeChannel;
  const channel = channelId && member.guild.channels.cache.get(channelId);
  if (channel?.isTextBased()) {
    await channel.send({
      embeds: [embed("NEW GUARDIAN ARRIVAL", `Welcome ${member} to **${member.guild.name}**!\nYou are member **#${member.guild.memberCount}**.`, GOLD)]
    }).catch(() => {});
  }
});

client.on("messageCreate", async message => {
  if (!message.guild || message.author.bot) return;

  // Basic anti-spam: repeated bursts are deleted and reported.
  const now = Date.now();
  const history = (recentMessages.get(message.author.id) || []).filter(t => now - t < 6000);
  history.push(now);
  recentMessages.set(message.author.id, history);
  if (history.length >= 6 && message.member?.moderatable) {
    await message.delete().catch(() => {});
    await message.channel.send({ embeds: [embed("ANTI-SPAM", `${message.author}, slow down. Repeated rapid messages were detected.`, ORANGE)] }).then(m => setTimeout(() => m.delete().catch(() => {}), 5000)).catch(() => {});
    return;
  }

  if (!message.content.startsWith(PREFIX)) return;
  const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const command = (args.shift() || "").toLowerCase();
  const member = message.member;
  const isMod = member.permissions.has(PermissionsBitField.Flags.ManageMessages);

  const reply = (title, description, color = RED) =>
    message.reply({ embeds: [embed(title, description, color)] }).catch(() => {});

  if (command === "upload" && args.join(" ").toLowerCase() === "all emojis") {
    if (!member.permissions.has(PermissionsBitField.Flags.ManageGuild) ||
        !member.permissions.has(PermissionsBitField.Flags.ManageEmojisAndStickers)) {
      return reply("ACCESS DENIED", "You need **Manage Server** and **Manage Expressions** permissions to upload emojis.");
    }
    const emojiDir = path.join(__dirname, "emojis");
    if (!fs.existsSync(emojiDir)) {
      return reply("EMOJI PACK NOT FOUND", "Create an `emojis` folder in the bot repository and add individual PNG, GIF, or JPEG emoji files.");
    }
    const files = fs.readdirSync(emojiDir)
      .filter(name => /\.(png|gif|jpe?g|webp)$/i.test(name))
      .sort();
    if (!files.length) {
      return reply("NO EMOJIS FOUND", "The `emojis` folder is empty. Add one image per emoji, then run `.upload all emojis` again.");
    }
    const results = { uploaded: [], failed: [] };
    for (const file of files) {
      const emojiName = path.basename(file, path.extname(file))
        .toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || "void_emoji";
      try {
        const created = await message.guild.emojis.create({
          attachment: path.join(emojiDir, file),
          name: emojiName,
          reason: `Bulk emoji upload by ${message.author.tag}`
        });
        results.uploaded.push(created.name);
      } catch (error) {
        results.failed.push(`${file}: ${error.message?.slice(0, 100) || "upload failed"}`);
      }
    }
    const summary = [
      `**Uploaded:** ${results.uploaded.length}/${files.length}`,
      results.uploaded.length ? results.uploaded.map(name => `<:${name}:${message.guild.emojis.cache.find(e => e.name === name)?.id || ""}>`).join(" ") : "",
      results.failed.length ? `**Failed:**\n${results.failed.slice(0, 8).join("\n")}` : ""
    ].filter(Boolean).join("\n\n");
    return reply("EMOJI UPLOAD REPORT", summary, results.failed.length ? ORANGE : GOLD);
  }

  if (command === "help") {
    return reply("COMMAND CENTER", [
      `**General**\n\`${PREFIX}help\` • \`${PREFIX}ping\` • \`${PREFIX}server\` • \`${PREFIX}userinfo [@user]\``,
      `**Moderation** (Manage Messages / appropriate permissions)\n\`${PREFIX}purge <1-100>\` • \`${PREFIX}kick @user [reason]\` • \`${PREFIX}ban @user [reason]\` • \`${PREFIX}timeout @user <minutes>\``,
      `**Setup** (Manage Server)\n\`${PREFIX}setwelcome #channel\` • \`${PREFIX}setlogs #channel\``,
      "**Channel**\\n\`" + PREFIX + "lock\` • \`" + PREFIX + "unlock\`",
    ].join("\n\n"), GOLD);
  }

  if (command === "ping") return reply("PONG", `Gateway latency: **${client.ws.ping}ms**`, GOLD);
  if (command === "server") return reply("SERVER INTEL", `**Name:** ${message.guild.name}\n**Members:** ${message.guild.memberCount}\n**Created:** <t:${Math.floor(message.guild.createdTimestamp / 1000)}:D>`);
  if (command === "userinfo") {
    const target = message.mentions.members.first() || member;
    return reply("USER INTEL", `**User:** ${target.user.tag}\n**ID:** ${target.id}\n**Joined:** ${target.joinedAt ? `<t:${Math.floor(target.joinedTimestamp / 1000)}:R>` : "Unknown"}`);
  }

  if (command === "setwelcome" || command === "setlogs") {
    if (!member.permissions.has(PermissionsBitField.Flags.ManageGuild)) return reply("ACCESS DENIED", "You need **Manage Server** permission.");
    const channel = message.mentions.channels.first();
    if (!channel || channel.type !== ChannelType.GuildText) return reply("MISSING CHANNEL", `Mention a text channel: \`${PREFIX}${command} #channel\``);
    const key = command === "setwelcome" ? "welcomeChannel" : "logChannel";
    guildSettings(message.guild.id)[key] = channel.id;
    return reply("CONFIGURATION SAVED", `${command === "setwelcome" ? "Welcome" : "Moderation log"} channel set to ${channel}.`, GOLD);
  }

  if (["purge", "kick", "ban", "timeout", "lock", "unlock"].includes(command) && !isMod) {
    return reply("ACCESS DENIED", "You need **Manage Messages** permission to use this command.");
  }

  if (command === "purge") {
    const count = Number(args[0]);
    if (!Number.isInteger(count) || count < 1 || count > 100) return reply("INVALID AMOUNT", `Use \`${PREFIX}purge 1-100\`.`);
    const deleted = await message.channel.bulkDelete(count, true).catch(() => null);
    return reply("PURGE COMPLETE", deleted ? `Deleted **${deleted.size}** recent messages.` : "I could not bulk-delete those messages.");
  }

  if (command === "kick" || command === "ban") {
    const target = message.mentions.members.first();
    if (!target) return reply("TARGET REQUIRED", `Mention a member: \`${PREFIX}${command} @user [reason]\``);
    if (target.id === message.author.id || target.id === client.user.id) return reply("INVALID TARGET", "That target cannot be moderated.");
    const reason = args.slice(1).join(" ") || "No reason provided";
    const result = await target[command]({ reason: `${message.author.tag}: ${reason}` }).then(() => true).catch(() => false);
    if (!result) return reply("ACTION FAILED", "Check my role position and permissions.");
    await logAction(message.guild, `**Action:** ${command}\n**Target:** ${target.user.tag}\n**Moderator:** ${message.author.tag}\n**Reason:** ${reason}`);
    return reply("ACTION COMPLETE", `${target.user.tag} was ${command}ed.\n**Reason:** ${reason}`, GOLD);
  }

  if (command === "timeout") {
    const target = message.mentions.members.first();
    const minutes = Number(args[1]);
    if (!target || !Number.isInteger(minutes) || minutes < 1 || minutes > 40320) return reply("USAGE", `Use \`${PREFIX}timeout @user <minutes>\` (1–40320).`);
    const ok = await target.timeout(minutes * 60000, `By ${message.author.tag}`).then(() => true).catch(() => false);
    if (!ok) return reply("ACTION FAILED", "Check my role position and Moderate Members permission.");
    await logAction(message.guild, `**Action:** timeout\n**Target:** ${target.user.tag}\n**Duration:** ${minutes} minutes\n**Moderator:** ${message.author.tag}`);
    return reply("TIMEOUT APPLIED", `${target.user.tag} timed out for **${minutes} minutes**.`, GOLD);
  }

  if (command === "lock" || command === "unlock") {
    const everyone = message.guild.roles.everyone;
    const ok = await message.channel.permissionOverwrites.edit(everyone, {
      SendMessages: command === "unlock" ? null : false
    }).then(() => true).catch(() => false);
    if (!ok) return reply("ACTION FAILED", "I need Manage Channels permission.");
    return reply("CHANNEL UPDATED", command === "lock" ? "This channel is now locked." : "This channel is unlocked.", GOLD);
  }
});

client.on("error", error => console.error("Discord client error:", error));
process.on("unhandledRejection", error => console.error("Unhandled rejection:", error));

client.login(TOKEN);
