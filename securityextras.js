const {SlashCommandBuilder,PermissionsBitField,ChannelType}=require("discord.js");
const commands=[new SlashCommandBuilder().setName("securityplus").setDescription("Additional VOID GUARDIAN protections").addSubcommand(s=>s.setName("setup").setDescription("Enable anti-spam, anti-alt and webhook monitoring")).addSubcommand(s=>s.setName("status").setDescription("Show additional protection status")).addSubcommand(s=>s.setName("backup").setDescription("Save current server structure snapshot")).addSubcommand(s=>s.setName("restore").setDescription("Recreate missing channels and roles from last snapshot"))].map(x=>x.toJSON());
function install(client,{get,save,OWNER_ID,hasPremium=()=>false}) {
 const spam=new Map(), defaults={securityPlus:{enabled:false,antiSpam:true,antiAlt:true,webhookMonitor:true,accountAgeDays:7,spamLimit:6,spamWindowMs:7000}};
 const state=id=>{const s=get(id);if(!s.securityPlus)s.securityPlus={...defaults.securityPlus};return s.securityPlus};
 const owner=i=>i.user.id===i.guild.ownerId|| (!!OWNER_ID&&i.user.id===OWNER_ID);
 const log=async(g,title,description)=>{const s=get(g.id),id=s.monitorLog||s.log||s.raidLog,ch=id&&g.channels.cache.get(id);if(ch?.isTextBased())await ch.send({embeds:[{color:0xE50914,title:"乂 VOID GUARDIAN 乂 • "+title,description,timestamp:new Date().toISOString(),footer:{text:"SECURITY PLUS"}}]}).catch(()=>{});};
 client.on("messageCreate",async m=>{
  if(!m.guild||m.author.bot)return;const cfg=state(m.guild.id);if(!hasPremium(m.guild.id)||!cfg.enabled||!cfg.antiSpam)return;
  const now=Date.now(),key=m.guild.id+":"+m.author.id,arr=(spam.get(key)||[]).filter(t=>now-t<cfg.spamWindowMs);arr.push(now);spam.set(key,arr);
  if(arr.length<cfg.spamLimit)return;
  spam.set(key,[]);const member=m.member;if(!member||member.id===m.guild.ownerId||member.id===client.user.id)return;
  if(get(m.guild.id).whitelist?.includes(member.id))return;
  const me=m.guild.members.me;if(!me?.permissions.has(PermissionsBitField.Flags.ModerateMembers))return;
  await m.channel.send({content:"<@"+member.id+">",allowedMentions:{users:[member.id]}}).then(x=>setTimeout(()=>x.delete().catch(()=>{}),5000)).catch(()=>{});
  await member.timeout(5*60*1000,"VOID GUARDIAN Anti-Spam: message burst").catch(()=>{});
  await log(m.guild,"ANTI-SPAM ACTION",`Member: <@${member.id}>
Messages: ${arr.length} in ${cfg.spamWindowMs/1000} seconds
Action: 5-minute timeout.`);
 });
 client.on("guildMemberAdd",async m=>{
  const cfg=state(m.guild.id);if(!hasPremium(m.guild.id)||!cfg.enabled||!cfg.antiAlt||m.user.bot)return;
  const age=Date.now()-m.user.createdTimestamp;if(age<cfg.accountAgeDays*86400000)await log(m.guild,"NEW ACCOUNT ALERT",`Member: <@${m.id}>
Account age: ${Math.max(0,Math.floor(age/86400000))} day(s)
Threshold: ${cfg.accountAgeDays} days
Action: alert only; no automatic kick.`);
 });
 client.on("webhookUpdate",async ch=>{
  if(!ch.guild)return;const cfg=state(ch.guild.id);if(!hasPremium(ch.guild.id)||!cfg.enabled||!cfg.webhookMonitor)return;
  let entry=null;try{const logs=await ch.guild.fetchAuditLogs({type:50,limit:5});entry=logs.entries.find(e=>Date.now()-e.createdTimestamp<15000&&(!e.extra?.channel||e.extra.channel.id===ch.id));}catch{}
  const actor=entry?.executorId;const trusted=actor===ch.guild.ownerId||actor===client.user.id||(OWNER_ID&&actor===OWNER_ID)||get(ch.guild.id).whitelist?.includes(actor);
  await log(ch.guild,trusted?"WEBHOOK CHANGE":"UNTRUSTED WEBHOOK CHANGE",`Channel: <#${ch.id}>
Executor: ${actor?"<@"+actor+">":"Unverified"}
Review webhook list. No webhook was deleted automatically.`);
 });
 client.on("interactionCreate",async i=>{
  if(!i.isChatInputCommand()||i.commandName!=="securityplus"||!i.guild)return;
  const cfg=state(i.guild.id),sub=i.options.getSubcommand();if(!owner(i))return i.reply({content:"Only the server owner can configure Security Plus.",ephemeral:true});if(sub!=="status"&&sub!=="disable"&&!hasPremium(i.guild.id))return i.reply({content:"<:red_x:1581997772964499490> **PREMIUM REQUIRED**\nSecurity Plus is a VOID GUARDIAN Premium feature. Ask the bot owner to grant premium access to this server.",ephemeral:true});
  if(sub==="setup"){cfg.enabled=true;save(i.guild.id);return i.reply({content:`**VOID GUARDIAN SECURITY PLUS ENABLED**
Anti-Spam: ACTIVE (6 messages / 7 seconds → 5-minute timeout)
Anti-Alt: ACTIVE (accounts younger than 7 days are logged; alert only)
Webhook monitoring: ACTIVE (alerts; no automatic deletion)

Make sure the bot has Moderate Members and View Audit Log.`,ephemeral:true});}
  if(sub==="status")return i.reply({content:`**SECURITY PLUS STATUS**
Status: ${cfg.enabled?"ACTIVE":"DISABLED"}
Anti-Spam: ${cfg.antiSpam?"ON":"OFF"}
Anti-Alt: ${cfg.antiAlt?"ON":"OFF"} (${cfg.accountAgeDays} days)
Webhook monitoring: ${cfg.webhookMonitor?"ON":"OFF"}`,ephemeral:true});
  if(sub==="backup"){await i.guild.channels.fetch().catch(()=>{});await i.guild.roles.fetch().catch(()=>{});const s=get(i.guild.id);s.channels={};s.roles={};for(const ch of i.guild.channels.cache.values()){s.channels[ch.id]={name:ch.name,type:ch.type,parentId:ch.parentId,position:ch.rawPosition,topic:ch.topic||null,nsfw:!!ch.nsfw,slow:ch.rateLimitPerUser||0,overwrites:ch.permissionOverwrites?.cache.map(o=>({id:o.id,type:o.type,allow:o.allow.bitfield.toString(),deny:o.deny.bitfield.toString()}))||[]};}for(const r of i.guild.roles.cache.values())if(r.id!==i.guild.id&&!r.managed)s.roles[r.id]={name:r.name,color:r.color,hoist:r.hoist,mentionable:r.mentionable,permissions:r.permissions.bitfield.toString(),position:r.position};save(i.guild.id);return i.reply({content:"Server structure snapshot saved: "+Object.keys(s.channels).length+" channels/categories and "+Object.keys(s.roles).length+" roles. This is a structure snapshot, not a full Discord backup.",ephemeral:true});}
  if(sub==="restore"){await i.deferReply({ephemeral:true});const s=get(i.guild.id);let channels=0,roles=0,failed=0;for(const [id,d] of Object.entries(s.channels||{})){if(i.guild.channels.cache.has(id)||i.guild.channels.cache.some(c=>c.name===d.name&&c.type===d.type))continue;try{const overwrites=(d.overwrites||[]).filter(o=>o.id===i.guild.id||i.guild.roles.cache.has(o.id)||i.guild.members.cache.has(o.id)).map(o=>({id:o.id,type:o.type,allow:BigInt(o.allow),deny:BigInt(o.deny)}));const opts={name:d.name,type:d.type,permissionOverwrites:overwrites};if(d.parentId&&i.guild.channels.cache.has(d.parentId)&&d.type!==ChannelType.GuildCategory)opts.parent=d.parentId;if(d.type===ChannelType.GuildText||d.type===ChannelType.GuildAnnouncement){opts.topic=d.topic||undefined;opts.nsfw=d.nsfw;opts.rateLimitPerUser=d.slow;}const c=await i.guild.channels.create(opts);await c.setPosition(d.position).catch(()=>{});channels++;}catch{failed++;}}
  for(const [id,d] of Object.entries(s.roles||{})){if(i.guild.roles.cache.has(id)||i.guild.roles.cache.some(r=>r.name===d.name))continue;try{const r=await i.guild.roles.create({name:d.name,color:d.color,hoist:d.hoist,mentionable:d.mentionable,permissions:BigInt(d.permissions),reason:"VOID GUARDIAN snapshot restore"});await r.setPosition(d.position).catch(()=>{});roles++;}catch{failed++;}}
  return i.editReply(`**RESTORE REPORT**
Channels/categories recreated: ${channels}
Roles recreated: ${roles}
Failed: ${failed}
Existing resources were left unchanged. Role/member assignments and messages cannot be restored.`);}
 });
}
module.exports={commands,install};
