const { SlashCommandBuilder, PermissionsBitField, ChannelType } = require("discord.js");

const commands = [
  new SlashCommandBuilder().setName("antiraid").setDescription("VOID GUARDIAN full Anti-Raid protection")
    .addSubcommand(s=>s.setName("setup").setDescription("Initialize Anti-Raid protection"))
    .addSubcommand(s=>s.setName("enable").setDescription("Enable automatic raid protection"))
    .addSubcommand(s=>s.setName("disable").setDescription("Disable automatic raid protection"))
    .addSubcommand(s=>s.setName("status").setDescription("Show Anti-Raid status"))
    .addSubcommand(s=>s.setName("config").setDescription("Show current Anti-Raid configuration"))
    .addSubcommand(s=>s.setName("threshold").setDescription("Set join-burst detection threshold")
      .addIntegerOption(o=>o.setName("joins").setDescription("Joins in the detection window").setMinValue(3).setMaxValue(30).setRequired(true))
      .addIntegerOption(o=>o.setName("seconds").setDescription("Detection window in seconds").setMinValue(5).setMaxValue(60).setRequired(true)))
    .addSubcommand(s=>s.setName("lockdown").setDescription("Manually lock text channels"))
    .addSubcommand(s=>s.setName("unlock").setDescription("Restore channel permissions after lockdown"))
    .addSubcommand(s=>s.setName("logs").setDescription("Set this channel for Anti-Raid logs"))
    .addSubcommand(s=>s.setName("test").setDescription("Test Anti-Raid detection and permissions"))

,
  new SlashCommandBuilder().setName("antiraid-whitelist").setDescription("Manage trusted Anti-Raid members")
    .addSubcommand(s=>s.setName("add").setDescription("Trust a member").addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true)))
    .addSubcommand(s=>s.setName("remove").setDescription("Remove trusted member").addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true)))
    .addSubcommand(s=>s.setName("list").setDescription("List trusted members"))
].map(c=>c.toJSON());

function install(client, { get, save, OWNER_ID }) {
  const windows = new Map();
  const defaults = { raidEnabled:false, raidThreshold:8, raidWindow:10, raidLog:null, raidWhitelist:[], raidLocked:false, raidLockSnapshot:{} };
  function cfg(guildId) {
    const s=get(guildId);
    for (const [k,v] of Object.entries(defaults)) if (s[k]===undefined) s[k]=v;
    return s;
  }
  function trusted(guild, id) {
    const s=cfg(guild.id);
    return id===guild.ownerId || id===client.user?.id || (!!OWNER_ID && id===OWNER_ID) || s.raidWhitelist.includes(id);
  }
  async function sendLog(guild, title, description, color=0xE50914) {
    const s=cfg(guild.id), channel=s.raidLog && guild.channels.cache.get(s.raidLog);
    if(channel?.isTextBased()) await channel.send({embeds:[{color,title:"乂 VOID GUARDIAN 乂 • "+title,description,timestamp:new Date().toISOString(),footer:{text:"VOID GUARDIAN • Anti-Raid"}}]}).catch(()=>{});
  }
  async function lock(guild, reason) {
    const s=cfg(guild.id);
    if(s.raidLocked) return {locked:0,failed:0};
    let locked=0,failed=0;
    for(const ch of guild.channels.cache.values()) {
      if(!ch.isTextBased() || ch.isThread() || ch.type===ChannelType.GuildVoice || ch.type===ChannelType.GuildStageVoice || ch.type===ChannelType.GuildForum || ch.type===ChannelType.GuildMedia) continue;
      const everyone=ch.permissionOverwrites.cache.get(guild.roles.everyone.id);
      const previous=everyone?.deny.bitfield.toString() ?? "0";
      const allowed=everyone?.allow.bitfield.toString() ?? "0";
      try {
        s.raidLockSnapshot[ch.id]={deny:previous,allow:allowed};
        await ch.permissionOverwrites.edit(guild.roles.everyone,{SendMessages:false,AddReactions:false},{reason:"VOID GUARDIAN Anti-Raid lockdown: "+reason});
        locked++;
      } catch { failed++; }
    }
    s.raidLocked=true; save(guild.id);
    await sendLog(guild,"RAID LOCKDOWN","Reason: "+reason+"\nLocked channels: "+locked+"\nFailed: "+failed);
    return {locked,failed};
  }
  async function unlock(guild) {
    const s=cfg(guild.id); let restored=0,failed=0;
    for(const [id,old] of Object.entries(s.raidLockSnapshot||{})) {
      const ch=guild.channels.cache.get(id); if(!ch) continue;
      try {
        await ch.permissionOverwrites.edit(guild.roles.everyone,{SendMessages:BigInt(old.allow)&PermissionsBitField.Flags.SendMessages ? true : (BigInt(old.deny)&PermissionsBitField.Flags.SendMessages ? false : null),AddReactions:BigInt(old.allow)&PermissionsBitField.Flags.AddReactions ? true : (BigInt(old.deny)&PermissionsBitField.Flags.AddReactions ? false : null)},{reason:"VOID GUARDIAN Anti-Raid lockdown cleared"});
        restored++;
      } catch { failed++; }
    }
    s.raidLocked=false; s.raidLockSnapshot={}; save(guild.id);
    await sendLog(guild,"RAID LOCKDOWN CLEARED","Restored channels: "+restored+"\nFailed: "+failed,0x22C55E);
    return {restored,failed};
  }
  client.on("guildMemberAdd", async member => {
    const s=cfg(member.guild.id); if(!s.raidEnabled || member.user.bot || trusted(member.guild,member.id)) return;
    const now=Date.now(), list=(windows.get(member.guild.id)||[]).filter(t=>now-t<s.raidWindow*1000);
    list.push(now); windows.set(member.guild.id,list);
    const ageDays=(now-member.user.createdTimestamp)/86400000;
    if(ageDays<7) await sendLog(member.guild,"NEW ACCOUNT JOINED","Member: <@"+member.id+">\nAccount age: "+Math.max(0,Math.floor(ageDays))+" days. Review this account; age alone is not proof of abuse.",0xF5C542);
    if(list.length>=s.raidThreshold && !s.raidLocked) {
      await sendLog(member.guild,"MASS JOIN RAID DETECTED",list.length+" joins within "+s.raidWindow+" seconds. Automatic lockdown started.");
      await lock(member.guild,"Detected "+list.length+" joins in "+s.raidWindow+" seconds");
    }
  });
  client.on("guildMemberRemove", member => {
    const s=cfg(member.guild.id); if(!s.raidEnabled) return;
  });
  client.on("interactionCreate", async i => {
    if(!i.isChatInputCommand() || !["antiraid","antiraid-whitelist"].includes(i.commandName) || !i.guild) return;
    const guild=i.guild, s=cfg(guild.id), sub=i.options.getSubcommand();
    const owner=i.user.id===guild.ownerId || (!!OWNER_ID && i.user.id===OWNER_ID);
    if(!owner) return i.reply({content:"Only the server owner can configure Anti-Raid protection.",ephemeral:true});
    if(i.commandName==="antiraid-whitelist") {
      const action=sub, user=i.options.getUser("user");
      if(action==="list") return i.reply({content:s.raidWhitelist.length?s.raidWhitelist.map(id=>"<@"+id+">").join("\n"):"No trusted members configured.",ephemeral:true});
      if(user.id===guild.ownerId || user.id===client.user.id) return i.reply({content:"The owner and bot are protected automatically.",ephemeral:true});
      if(action==="add" && !s.raidWhitelist.includes(user.id)) s.raidWhitelist.push(user.id);
      if(action==="remove") s.raidWhitelist=s.raidWhitelist.filter(id=>id!==user.id);
      save(guild.id); return i.reply({content:(action==="add"?"Trusted ":"Removed trust from ")+user.tag+".",ephemeral:true});
    }
    if(sub==="setup" || sub==="enable") {
      s.raidEnabled=true; save(guild.id);
      return i.reply({content:"Anti-Raid protection is ENABLED. Join-burst detection: "+s.raidThreshold+" joins / "+s.raidWindow+" seconds. New-account alerts are active.",ephemeral:true});
    }
    if(sub==="disable") { s.raidEnabled=false; save(guild.id); return i.reply({content:"Automatic Anti-Raid detection disabled. Existing lockdown was not changed; use /antiraid unlock if needed.",ephemeral:true}); }
    if(sub==="status" || sub==="config") return i.reply({content:"**VOID GUARDIAN • ANTI-RAID**\nStatus: "+(s.raidEnabled?"ENABLED":"DISABLED")+"\nJoin threshold: "+s.raidThreshold+" in "+s.raidWindow+" seconds\nNew-account alert: 7-day review threshold\nLockdown: "+(s.raidLocked?"ACTIVE":"OFF")+"\nTrusted members: "+s.raidWhitelist.length+"\nLog channel: "+(s.raidLog?"<#"+s.raidLog+">":"Not configured"),ephemeral:true});
    if(sub==="threshold") { s.raidThreshold=i.options.getInteger("joins",true); s.raidWindow=i.options.getInteger("seconds",true); save(guild.id); return i.reply({content:"Raid threshold updated: "+s.raidThreshold+" joins within "+s.raidWindow+" seconds.",ephemeral:true}); }
    if(sub==="logs") { s.raidLog=i.channelId; save(guild.id); return i.reply({content:"Anti-Raid logs configured in <#"+i.channelId+">.",ephemeral:true}); }
    if(sub==="lockdown" || sub==="unlock") {
      await i.deferReply({ephemeral:true});
      const result=sub==="lockdown"?await lock(guild,"Manual owner lockdown"):await unlock(guild);
      return i.editReply(sub==="lockdown"?"Lockdown complete. Locked: "+result.locked+"; failed: "+result.failed+".":"Unlock complete. Restored: "+result.restored+"; failed: "+result.failed+".");
    }
    if(sub==="test") {
      const me=guild.members.me||await guild.members.fetchMe().catch(()=>null);
      const ok=!!me?.permissions.has(PermissionsBitField.Flags.ManageChannels);
      return i.reply({content:"Anti-Raid test\nManage Channels: "+(ok?"Available":"Missing")+"\nDetection: "+(s.raidEnabled?"Enabled":"Disabled")+"\nLockdown: "+(s.raidLocked?"Active":"Inactive")+"\nThis test does not trigger a real lockdown.",ephemeral:true});
    }
  });
}
module.exports={commands,install};
