require("dotenv").config();
const { commands: antiRaidCommands, install: installAntiRaid } = require("./antiraid");
const { commands: advancedSecurityCommands, install: installAdvancedSecurity } = require("./advancedsecurity");
const { commands: verificationCommands, install: installVerification } = require("./verification");
const { commands: monitorCommands, install: installMonitor } = require("./securitymonitor");
const { commands: punishmentCommands, install: installPunishment } = require("./punishment");
const { commands: securityPlusCommands, install: installSecurityPlus } = require("./securityextras");
const { commands: guardCommands, install: installGuard } = require("./securityguard");
const fs=require("node:fs"), path=require("node:path");
const {Client,GatewayIntentBits,PermissionsBitField,EmbedBuilder,REST,Routes,SlashCommandBuilder,AuditLogEvent,ChannelType,AutoModerationRuleTriggerType,AutoModerationRuleEventType,AutoModerationActionType,AutoModerationActionExecution,ActionRowBuilder,ButtonBuilder,ButtonStyle}=require("discord.js");
const TOKEN=process.env.DISCORD_TOKEN, CLIENT_ID=process.env.CLIENT_ID, OWNER_ID=process.env.OWNER_ID||"1578992006716199004", OWNER_NAME="vynox66", DIR=process.env.DATA_DIR||path.join(__dirname,"data");
if(!TOKEN||!CLIENT_ID) throw new Error("Set DISCORD_TOKEN and CLIENT_ID in Railway environment variables.");
fs.mkdirSync(DIR,{recursive:true});
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildModeration,GatewayIntentBits.GuildWebhooks,GatewayIntentBits.GuildInvites,GatewayIntentBits.GuildExpressions,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent]});
const db=new Map(), joins=new Map();
const PREMIUM_FILE=path.join(DIR,"premium.json");
let premiumCache=null;
function premiumStore(){if(premiumCache)return premiumCache;try{premiumCache=JSON.parse(fs.readFileSync(PREMIUM_FILE,"utf8"))}catch{premiumCache={}}return premiumCache}
function savePremium(){fs.writeFileSync(PREMIUM_FILE,JSON.stringify(premiumStore(),null,2))}
function validSnowflake(id){return /^\d{17,20}$/.test(id)}
function hasPremium(guildId){const record=premiumStore()[guildId];if(!record)return false;if(record.type==="permanent")return true;const expiry=Date.parse(record.expiresAt||"");if(Number.isFinite(expiry)&&expiry>Date.now())return true;if(record.type==="temporary"){delete premiumStore()[guildId];savePremium()}return false}
const fresh=()=>({enabled:false,whitelist:[],log:null,channels:{},roles:{},automod:{enabled:false,ruleIds:[],lastSetup:null}});
function get(id){if(!db.has(id)){let s=fresh();try{s={...s,...JSON.parse(fs.readFileSync(path.join(DIR,id+".json"),"utf8"))}}catch{}db.set(id,s)}return db.get(id)}
function save(id){fs.writeFileSync(path.join(DIR,id+".json"),JSON.stringify(get(id),null,2))}
function embed(t,d,c=0xE50914){return new EmbedBuilder().setColor(c).setTitle("乂 VOID GUARDIAN 乂 • "+t).setDescription(d).setFooter({text:"VOID GUARDIAN • Anti-Nuke V2"}).setTimestamp()}
function safe(g,id){return id===g.ownerId||id===client.user.id||(OWNER_ID&&id===OWNER_ID)||get(g.id).whitelist.includes(id)}
async function log(g,t,d,c=0xE50914){const id=get(g.id).log,ch=id&&g.channels.cache.get(id);if(ch?.isTextBased())await ch.send({embeds:[embed(t,d,c)]}).catch(()=>{})}
async function audit(g,type,target){try{const a=await g.fetchAuditLogs({type,limit:8});return a.entries.find(x=>x.target?.id===target&&Date.now()-x.createdTimestamp<15000)||null}catch{return null}}
function chData(ch){return{name:ch.name,type:ch.type,parentId:ch.parentId,position:ch.rawPosition,topic:ch.topic||null,nsfw:ch.nsfw||false,slow:ch.rateLimitPerUser||0,overwrites:ch.permissionOverwrites?.cache.map(x=>({id:x.id,type:x.type,allow:x.allow.bitfield.toString(),deny:x.deny.bitfield.toString()}))||[]}}
function saveSnapshot(g){const s=get(g.id);for(const ch of g.channels.cache.values())s.channels[ch.id]=chData(ch);for(const r of g.roles.cache.values())if(r.id!==g.id&&!r.managed)s.roles[r.id]={name:r.name,color:r.color,hoist:r.hoist,mentionable:r.mentionable,permissions:r.permissions.bitfield.toString(),position:r.position};save(g.id)}
async function punish(g,entry,action,target){const id=entry?.executor?.id;if(!id){await log(g,"ATTACK DETECTED","Action: "+action+"\nTarget: "+target+"\nExecutor could not be verified; no ban issued.");return}if(safe(g,id)){await log(g,"TRUSTED ACTION",action+" by <@"+id+">",0xF5C542);return}const m=await g.members.fetch(id).catch(()=>null);const ok=m?.bannable?await m.ban({reason:"VOID GUARDIAN Anti-Nuke V2: unauthorized destructive action"}).then(()=>true).catch(()=>false):false;await log(g,"NUKE ATTACK DETECTED", "Action: "+action+"\nTarget: "+target+"\nExecutor: <@"+id+">\nAuto-ban: "+(ok?"Successful":"Failed — check Ban Members permission and bot role"))}
async function restoreChannel(g,data){const ovs=data.overwrites.filter(o=>o.id===g.id||g.roles.cache.has(o.id)||g.members.cache.has(o.id)).map(o=>({id:o.id,type:o.type,allow:BigInt(o.allow),deny:BigInt(o.deny)}));const opts={name:data.name,type:data.type,permissionOverwrites:ovs,reason:"VOID GUARDIAN automatic restore"};if(data.parentId&&data.type!==ChannelType.GuildCategory&&g.channels.cache.has(data.parentId))opts.parent=data.parentId;if(data.type===ChannelType.GuildText||data.type===ChannelType.GuildAnnouncement){opts.topic=data.topic||undefined;opts.nsfw=data.nsfw;opts.rateLimitPerUser=data.slow}const made=await g.channels.create(opts);await made.setPosition(data.position).catch(()=>{});return made}
async function deletedChannel(ch){const g=ch.guild,s=get(g.id);if(!s.enabled||!hasPremium(g.id))return;const entry=await audit(g,AuditLogEvent.ChannelDelete,ch.id);await punish(g,entry,"CHANNEL/CATEGORY DELETE",ch.name);const data=s.channels[ch.id]||chData(ch);try{const made=await restoreChannel(g,data);s.channels[made.id]=chData(made);delete s.channels[ch.id];save(g.id);await log(g,"CHANNEL RESTORED","Restored: "+made.name,0x22C55E)}catch(e){await log(g,"RESTORE FAILED","Channel: "+ch.name+"\n"+String(e.message).slice(0,250))}}
async function deletedRole(r){const g=r.guild,s=get(g.id);if(!s.enabled||!hasPremium(g.id))return;const entry=await audit(g,AuditLogEvent.RoleDelete,r.id);await punish(g,entry,"ROLE DELETE",r.name);const d=s.roles[r.id]||{name:r.name,color:r.color,hoist:r.hoist,mentionable:r.mentionable,permissions:r.permissions.bitfield.toString(),position:r.position};try{const made=await g.roles.create({name:d.name,color:d.color,hoist:d.hoist,mentionable:d.mentionable,permissions:BigInt(d.permissions),reason:"VOID GUARDIAN automatic restore"});await made.setPosition(d.position).catch(()=>{});s.roles[made.id]=d;delete s.roles[r.id];save(g.id);await log(g,"ROLE RESTORED","Restored: "+made.name,0x22C55E)}catch(e){await log(g,"RESTORE FAILED","Role: "+r.name+"\n"+String(e.message).slice(0,250))}}

const AUTOMOD_KEYWORDS=[
"free nitro","nitro giveaway","claim nitro","discord nitro free","steam gift","free robux","free minecraft account","crypto giveaway","double your money","send bitcoin","wallet verification","verify your wallet","seed phrase","recovery phrase","private key","connect your wallet","claim your reward","you won a prize","limited time reward","click to claim","urgent account verification","account will be disabled","account suspended","security alert verify","discord support team","discord staff here","official discord moderator","password reset required","login to verify","confirm your password","enter your password","token grabber","discord token","grab your token","qr code login","scan this qr","fake nitro","nitro generator","free nitro generator","steamcommunity gift","steamcommunity bonus","gift inventory","free gift link","airdrop claim","claim airdrop","guaranteed profit","investment opportunity","double crypto","send us your crypto","recover your funds","payment failed verify","billing issue verify","your account is locked","your account is hacked","suspicious login detected","verify immediately","act now","click this link","visit my website","join my server for reward","mass invite","server partnership spam","dm me for nitro","dm for free","free followers","free subscribers","free likes","free views","buy followers","buy members","cheap nitro","cheap accounts","account marketplace","sell discord account","discord account for sale","boosting service","free boost","server boost giveaway","steam key giveaway","free game key","free gift card","gift card generator","paypal refund claim","cashapp giveaway","bank details required","card details required","one time password","otp verification","send otp","share your code","verification code required","support ticket payment","moderator application fee","staff recruitment fee","download this file","run this program","disable antivirus","suspicious attachment","malware download","phishing website","fake login page","impersonation account","official announcement reward"
];
// Discord allows a limited number of AutoMod rules per server. Reserve 3 slots
// for native spam, mention-spam and preset filters; use the other 3 for all keywords.
const AUTOMOD_GROUPS=[
 {name:"VG • Scam & Giveaway Filter",words:AUTOMOD_KEYWORDS.slice(0,34)},
 {name:"VG • Phishing & Credential Filter",words:AUTOMOD_KEYWORDS.slice(34,67)},
 {name:"VG • Spam & Malware Filter",words:AUTOMOD_KEYWORDS.slice(67)}
];
async function setupAutoMod(g){
 const s=get(g.id), results={created:[],skipped:[],failed:[]};
 const me=g.members.me||await g.members.fetchMe().catch(()=>null);
 if(!me?.permissions.has(PermissionsBitField.Flags.ManageGuild))throw new Error("Bot needs Manage Server permission to create native AutoMod rules.");
 const existing=await g.autoModerationRules.fetch();
 const actions=[{type:AutoModerationActionType.BlockMessage,metadata:{customMessage:"Blocked by VOID GUARDIAN AutoMod."}}];
 const alertActions=()=>[...actions,...(s.log?[{type:AutoModerationActionType.SendAlertMessage,metadata:{channel:s.log}}]:[])];
 for(const group of AUTOMOD_GROUPS){
  try{
   const old=existing.find(r=>r.name===group.name);
   if(old){results.skipped.push(group.name);continue}
   const rule=await g.autoModerationRules.create({name:group.name,eventType:AutoModerationRuleEventType.MessageSend,triggerType:AutoModerationRuleTriggerType.Keyword,triggerMetadata:{keywordFilter:group.words},actions:alertActions(),enabled:true,reason:"VOID GUARDIAN AutoMod V2 setup"});
   results.created.push(group.name);s.automod.ruleIds.push(rule.id);
  }catch(e){results.failed.push(group.name+": "+String(e.message).slice(0,100))}
 }
 const native=[
  {name:"VG • Discord Spam Detection",triggerType:AutoModerationRuleTriggerType.Spam,triggerMetadata:{},actions:alertActions()},
  {name:"VG • Mention Spam Detection",triggerType:AutoModerationRuleTriggerType.MentionSpam,triggerMetadata:{mentionTotalLimit:5},actions:alertActions()},
  {name:"VG • Flagged Words Detection",triggerType:AutoModerationRuleTriggerType.KeywordPreset,triggerMetadata:{presets:[1,2,3]},actions:alertActions()}
 ];
 for(const spec of native){
  try{
   if(existing.some(r=>r.name===spec.name)){results.skipped.push(spec.name);continue}
   const rule=await g.autoModerationRules.create({name:spec.name,eventType:AutoModerationRuleEventType.MessageSend,...spec,enabled:true,reason:"VOID GUARDIAN AutoMod V2 setup"});
   results.created.push(spec.name);s.automod.ruleIds.push(rule.id);
  }catch(e){results.failed.push(spec.name+": "+String(e.message).slice(0,100))}
 }
 s.automod.enabled=results.created.length+results.skipped.length>0;
 s.automod.lastSetup=new Date().toISOString();save(g.id);
 return results;
}

const cmds=[
new SlashCommandBuilder().setName("antinuke").setDescription("Automatic Anti-Nuke V2").addSubcommand(x=>x.setName("enable").setDescription("Enable all protection modules")).addSubcommand(x=>x.setName("disable").setDescription("Disable Anti-Nuke")).addSubcommand(x=>x.setName("status").setDescription("Show Anti-Nuke status")),
new SlashCommandBuilder().setName("whitelist").setDescription("Manage trusted members").addSubcommand(x=>x.setName("add").setDescription("Trust a member").addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))).addSubcommand(x=>x.setName("remove").setDescription("Untrust a member").addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))).addSubcommand(x=>x.setName("list").setDescription("Show trusted members")),
new SlashCommandBuilder().setName("logs").setDescription("Security logs").addSubcommand(x=>x.setName("setup").setDescription("Use this channel for live logs")),
new SlashCommandBuilder().setName("help").setDescription("Open the VOID GUARDIAN custom help menu"),
new SlashCommandBuilder().setName("automod").setDescription("VOID GUARDIAN AutoMod V2").addSubcommand(x=>x.setName("setup").setDescription("Create native AutoMod protections")).addSubcommand(x=>x.setName("enable").setDescription("Enable existing AutoMod rules")).addSubcommand(x=>x.setName("disable").setDescription("Disable VOID GUARDIAN AutoMod rules")).addSubcommand(x=>x.setName("status").setDescription("Show AutoMod status and rule counts")).addSubcommand(x=>x.setName("config").setDescription("Show configured protection groups")).addSubcommand(x=>x.setName("logs").setDescription("Set this channel for AutoMod alerts")),
new SlashCommandBuilder().setName("premium").setDescription("Bot owner premium access controls").addSubcommandGroup(group=>group.setName("access").setDescription("Manage premium access for a server").addSubcommand(x=>x.setName("give").setDescription("Give permanent premium access").addStringOption(o=>o.setName("server_id").setDescription("Target Discord server ID").setRequired(true))).addSubcommand(x=>x.setName("temporary").setDescription("Give premium access until a date/time").addStringOption(o=>o.setName("end_time").setDescription("End time in ISO format, e.g. 2027-01-31T23:59:00Z").setRequired(true)).addStringOption(o=>o.setName("server_id").setDescription("Target Discord server ID").setRequired(true))).addSubcommand(x=>x.setName("remove").setDescription("Remove premium access").addStringOption(o=>o.setName("server_id").setDescription("Target Discord server ID").setRequired(true)))),
...antiRaidCommands,
...advancedSecurityCommands,
...verificationCommands,
...monitorCommands,
...punishmentCommands,
...securityPlusCommands,
...guardCommands
].map(x=>typeof x?.toJSON==='function'?x.toJSON():x);
client.once("clientReady",async()=>{console.log("VOID GUARDIAN online: "+client.user.tag);try{await new REST({version:"10"}).setToken(TOKEN).put(Routes.applicationCommands(CLIENT_ID),{body:cmds});console.log("Slash commands registered: "+cmds.length)}catch(e){console.error("SLASH COMMAND REGISTRATION FAILED:",e);console.error("Check CLIENT_ID, bot application, and command definitions; bot will continue online.")}for(const g of client.guilds.cache.values()){await g.channels.fetch().catch(e=>console.error("Channel fetch failed for "+g.id,e));await g.roles.fetch().catch(e=>console.error("Role fetch failed for "+g.id,e));try{saveSnapshot(g)}catch(e){console.error("Snapshot failed for "+g.id,e)}}client.user.setActivity("Anti-Nuke V2 | /antinuke")});
async function sendJoinHelp(g){
 await g.channels.fetch().catch(()=>{});
 const me=g.members.me||await g.members.fetchMe().catch(()=>null);
 const canSend=ch=>{if(!ch||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch.type))return false;const p=me?ch.permissionsFor(me):null;return !!p?.has([PermissionsBitField.Flags.ViewChannel,PermissionsBitField.Flags.SendMessages,PermissionsBitField.Flags.EmbedLinks])};
 const candidates=[g.systemChannel,...[...g.channels.cache.values()].sort((a,b)=>(a.rawPosition??999)-(b.rawPosition??999))].filter((ch,index,arr)=>ch&&arr.indexOf(ch)===index&&canSend(ch));
 for(const ch of candidates){try{await ch.send({...helpPayload(0),content:"<a:config:1581298831260254241> **VOID GUARDIAN is now protecting this server.**\nUse the help menu below to explore commands.",allowedMentions:{parse:[]}});console.log("Join help sent in "+g.id+" #"+ch.name);return true}catch(e){console.error("Could not send join help in "+g.id+" #"+ch.name,e.message)}}
 console.warn("No channel with View Channel, Send Messages and Embed Links permissions in "+g.id);return false;
}
client.on("guildCreate",async g=>{await g.channels.fetch().catch(()=>{});await g.roles.fetch().catch(()=>{});saveSnapshot(g);await sendJoinHelp(g)});
client.on("channelCreate",ch=>{if(ch.guild){const s=get(ch.guild.id);s.channels[ch.id]=chData(ch);save(ch.guild.id)}});
client.on("roleCreate",r=>{const s=get(r.guild.id);s.roles[r.id]={name:r.name,color:r.color,hoist:r.hoist,mentionable:r.mentionable,permissions:r.permissions.bitfield.toString(),position:r.position};save(r.guild.id)});
client.on("channelDelete",deletedChannel);client.on("roleDelete",deletedRole);
client.on("guildMemberAdd",async m=>{const s=get(m.guild.id);if(!s.enabled||!hasPremium(m.guild.id))return;if(m.user.bot){const a=await audit(m.guild,AuditLogEvent.BotAdd,m.id),id=a?.executor?.id;if(id&&!safe(m.guild,id)){const actor=await m.guild.members.fetch(id).catch(()=>null);if(actor?.bannable)await actor.ban({reason:"VOID GUARDIAN: unauthorized bot addition"}).catch(()=>{});if(m.bannable)await m.ban({reason:"VOID GUARDIAN: unauthorized bot"}).catch(()=>{});await log(m.guild,"UNAUTHORIZED BOT BLOCKED","Bot: "+m.user.tag+"\nAdded by: <@"+id+">")}else await log(m.guild,"BOT ADD DETECTED","Could not verify bot inviter; review audit log.");return}const now=Date.now(),a=(joins.get(m.guild.id)||[]).filter(t=>now-t<10000);a.push(now);joins.set(m.guild.id,a);if(a.length>=8)await log(m.guild,"RAID DETECTED",a.length+" members joined within 10 seconds.")});
const HELP_PAGES=[
{title:"HOME • SECURITY COMMAND CENTER",body:"<a:config:1581298831260254241> **VOID GUARDIAN**\nAdvanced Discord server protection and moderation.\n\n<:green_check:1581300414131867779> Anti-Nuke V2\n<:green_check:1581300414131867779> Anti-Raid Protection\n<:green_check:1581300414131867779> Advanced Security\n<:green_check:1581300414131867779> Verification System\n<:green_check:1581300414131867779> Security Monitoring\n\nUse the buttons below to browse command categories."},
{title:"ANTI-NUKE & ANTI-RAID",body:"**Anti-Nuke**\n/antinuke enable • /antinuke disable • /antinuke status\n/whitelist add • /whitelist remove • /whitelist list\n\n**Anti-Raid**\n/antiraid setup • /antiraid enable • /antiraid disable\n/antiraid status • /antiraid config • /antiraid threshold\n/antiraid lockdown • /antiraid unlock • /antiraid logs • /antiraid test\n/antiraid-whitelist add • remove • list"},
{title:"SECURITY & MONITORING",body:"**Advanced Security**\n/security setup • /security enable • /security disable\n/security status • /security scan\n\n**Security Monitoring**\n/monitor setup • /monitor enable • /monitor disable\n/monitor status • /monitor scan • /monitor logs\n\n**Extra Guard**\n/guard setup • /guard status • /guard disable"},
{title:"AUTOMOD & VERIFICATION",body:"**Native AutoMod**\n/automod setup • /automod enable • /automod disable\n/automod status • /automod config • /automod logs\n\n**Verification**\n/verification setup • /verification status\n/verification disable • /verification panel"},
{title:"MODERATION & BACKUP",body:"**Punishment**\n/punish warn • timeout • untimeout\n/punish kick • ban • unban\n/punish warnings • clearwarnings\n\n**Security Plus**\n/securityplus setup • /securityplus status\n/securityplus backup • /securityplus restore\n\n**Logs**\n/logs setup"}
];
function helpPayload(page){
const p=HELP_PAGES[page],e=embed(p.title,p.body,0x171717).setFooter({text:"乂 VOID GUARDIAN 乂 • Page "+(page+1)+"/"+HELP_PAGES.length+" • Use buttons to navigate"});
const row=new ActionRowBuilder().addComponents(
new ButtonBuilder().setCustomId("vghelp:first").setLabel("Home").setEmoji("<a:config:1581298831260254241>").setStyle(ButtonStyle.Secondary).setDisabled(page===0),
new ButtonBuilder().setCustomId("vghelp:prev").setLabel("Back").setEmoji("<:1stplace:1581299164925665381>").setStyle(ButtonStyle.Secondary).setDisabled(page===0),
new ButtonBuilder().setCustomId("vghelp:next").setLabel("Next").setEmoji("<a:online:1581298615928885379>").setStyle(ButtonStyle.Primary).setDisabled(page===HELP_PAGES.length-1),
new ButtonBuilder().setCustomId("vghelp:close").setLabel("Close").setEmoji("<:red_x:1581997772964499490>").setStyle(ButtonStyle.Danger)
);
return {embeds:[e],components:[row]};
}
client.on("interactionCreate",async i=>{
if(i.isButton()&&i.customId.startsWith("vghelp:")){
const current=Number(i.message.embeds[0]?.footer?.text?.match(/Page (\d+)\//)?.[1]||1)-1;
const action=i.customId.split(":")[1];
if(action==="close")return i.update({components:[],embeds:[embed("HELP MENU CLOSED","Run **/help** to open the command menu again.",0x555555)]});
const next=action==="first"?0:action==="prev"?Math.max(0,current-1):Math.min(HELP_PAGES.length-1,current+1);
return i.update(helpPayload(next));
}
if(!i.isChatInputCommand()||!i.guild)return;
const g=i.guild,s=get(g.id),sub=i.options.getSubcommand(false),owner=i.user.id===g.ownerId||(OWNER_ID&&i.user.id===OWNER_ID);
if(i.commandName==="help")return i.reply({...helpPayload(0),ephemeral:true});
if(i.commandName==="premium"){
 if(i.user.id!==OWNER_ID)return i.reply({embeds:[embed("OWNER ONLY","This command is restricted to VOID GUARDIAN owner **"+OWNER_NAME+"**.")],ephemeral:true});
 const action=i.options.getSubcommand(),serverId=i.options.getString("server_id",true);
 if(!validSnowflake(serverId))return i.reply({embeds:[embed("INVALID SERVER ID","Enter a valid Discord server ID (17–20 digits).")],ephemeral:true});
 const store=premiumStore();
 if(action==="give"){store[serverId]={type:"permanent",grantedBy:i.user.id,grantedAt:new Date().toISOString(),expiresAt:null};savePremium();return i.reply({embeds:[embed("PREMIUM ACCESS GRANTED","<:green_check:1581300414131867779> Permanent premium access enabled.\n**Server ID:** `"+serverId+"`\n**Owner:** "+OWNER_NAME,0x22C55E)],ephemeral:true})}
 if(action==="temporary"){const raw=i.options.getString("end_time",true),end=Date.parse(raw);if(!Number.isFinite(end)||end<=Date.now())return i.reply({embeds:[embed("INVALID END TIME","Provide a future date/time in ISO format, for example `2027-01-31T23:59:00Z`.")],ephemeral:true});store[serverId]={type:"temporary",grantedBy:i.user.id,grantedAt:new Date().toISOString(),expiresAt:new Date(end).toISOString()};savePremium();return i.reply({embeds:[embed("TEMPORARY PREMIUM GRANTED","<:green_check:1581300414131867779> Temporary premium access enabled.\n**Server ID:** `"+serverId+"`\n**Expires:** <t:"+Math.floor(end/1000)+":F>\n**Owner:** "+OWNER_NAME,0x22C55E)],ephemeral:true})}
 if(action==="remove"){if(!store[serverId])return i.reply({embeds:[embed("NO PREMIUM RECORD","No premium access record exists for server `"+serverId+"`.")],ephemeral:true});delete store[serverId];savePremium();return i.reply({embeds:[embed("PREMIUM ACCESS REMOVED","<:green_check:1581300414131867779> Premium access removed from server `"+serverId+"`.",0x22C55E)],ephemeral:true})}
}

if(i.commandName==="automod"){
 if(!owner)return i.reply({embeds:[embed("ACCESS DENIED","Only the server owner can configure AutoMod.")],ephemeral:true});
  if(sub!=="status"&&sub!=="config"&&!hasPremium(g.id))return i.reply({embeds:[embed("PREMIUM REQUIRED","AutoMod V2 is a VOID GUARDIAN Premium feature. Ask the bot owner to grant premium access to this server.")],ephemeral:true});
 if(sub==="logs"){s.log=i.channelId;save(g.id);return i.reply({embeds:[embed("AUTOMOD ALERT CHANNEL", "AutoMod alerts will be sent to <#"+i.channelId+">. Run /automod setup again to attach alert actions to newly created rules.",0x22C55E)]})}
 if(sub==="config")return i.reply({embeds:[embed("AUTOMOD V2 CONFIGURATION","**100 keyword entries** across 3 native keyword rules.\n**Additional native rules:** spam, mention spam, and commonly flagged words.\n**Actions:** block message and send alert to the configured log channel.\n\nDiscord's per-server native AutoMod rule cap prevents creating 100 separate native rules in one server.",0xF5C542)]});
 if(sub==="status"){const rules=await g.autoModerationRules.fetch().catch(()=>null);return i.reply({embeds:[embed("AUTOMOD STATUS","Status: "+(s.automod.enabled?"ENABLED":"NOT SET UP")+"\nNative rules in server: "+(rules?.size??"Unavailable")+"\nVOID GUARDIAN rules created: "+s.automod.ruleIds.length+"\nKeyword entries in setup pack: 100\nAlert channel: "+(s.log?"<#"+s.log+">":"Not configured"),s.automod.enabled?0x22C55E:0xF5C542)]})}
 if(sub==="disable"||sub==="enable"){
  await i.deferReply({ephemeral:true});const rules=await g.autoModerationRules.fetch();let changed=0,failed=0;
  for(const r of rules.values()){if(!r.name.startsWith("VG •"))continue;try{await r.edit({enabled:sub==="enable",reason:"VOID GUARDIAN AutoMod V2 "+sub});changed++}catch{failed++}}
  s.automod.enabled=sub==="enable";save(g.id);
  return i.editReply({embeds:[embed("AUTOMOD "+sub.toUpperCase(),(sub==="enable"?"Enabled ":"Disabled ")+changed+" VOID GUARDIAN native rules.\nFailed: "+failed,failed?0xF5C542:0x22C55E)]});
 }
 await i.deferReply();try{const r=await setupAutoMod(g);const details="**Created:** "+r.created.length+"\n**Already existed:** "+r.skipped.length+"\n**Failed:** "+r.failed.length+"\n**Keyword entries:** 100 across 3 keyword rules\n**Additional rules:** spam, mention spam, flagged words\n**Total VOID GUARDIAN rules:** "+(r.created.length+r.skipped.length)+"\n\n"+(r.failed.length?"**Errors:**\n"+r.failed.join("\n").slice(0,1200):"All available setup rules processed.");return i.editReply({embeds:[embed("AUTOMOD V2 SETUP REPORT",details,r.failed.length?0xF5C542:0x22C55E)]})}catch(e){return i.editReply({embeds:[embed("AUTOMOD SETUP FAILED",String(e.message).slice(0,1500))]})}
}

if(i.commandName==="antinuke"){if(!owner)return i.reply({embeds:[embed("ACCESS DENIED","Only the server owner can change Anti-Nuke.")],ephemeral:true});if(sub==="status")return i.reply({embeds:[embed("SECURITY STATUS","Anti-Nuke: "+(s.enabled?"ENABLED":"DISABLED")+"\nWhitelist: "+s.whitelist.length+"\nLive logs: "+(s.log?"Configured":"Not configured"),s.enabled?0x22C55E:0xF5C542)]});if(sub==="disable"){s.enabled=false;save(g.id);return i.reply({embeds:[embed("ANTI-NUKE DISABLED","Automatic protection is now off.",0xF5C542)]})}if(!hasPremium(g.id))return i.reply({embeds:[embed("PREMIUM REQUIRED","Anti-Nuke V2 is a VOID GUARDIAN Premium feature. Ask the bot owner to grant premium access to this server with `/premium access give`.")],ephemeral:true});await i.deferReply();const ok="<:green_check:1581300414131867779>",cfg="<a:config:1581298831260254241>",online="<a:online:1581298615928885379>",steps=["Preparing Anti-Nuke V2 security setup","Loading server security configuration","Fetching current channels and categories","Fetching server roles and role positions","Creating server structure snapshot","Saving channel names and channel types","Saving category links and channel positions","Saving permission overwrite snapshots","Saving role permissions and role settings","Enabling automatic server-owner immunity","Enabling bot-account immunity","Loading trusted-member whitelist","Enabling channel deletion detection","Enabling category deletion detection","Enabling deleted-channel restoration","Enabling role deletion detection","Enabling deleted-role restoration","Enabling audit-log executor verification","Enabling unauthorized bot-add detection","Enabling join-burst / raid alerts","Connecting this channel to security logs","Preparing restore and attack event reports"];const e=embed("ANTI-NUKE V2 • SECURITY INITIALIZATION",cfg+" **Starting full security initialization...**\n\n"+steps.map(x=>"<a:config:1581298831260254241> "+x).join("\n"));await i.editReply({embeds:[e]});for(let n=0;n<steps.length;n++){if(n===2){await g.channels.fetch().catch(()=>{});await g.roles.fetch().catch(()=>{});saveSnapshot(g)}if(n===20&&!s.log)s.log=i.channelId;e.setDescription(cfg+" **Installing protection modules**\n\n"+steps.map((x,j)=>(j<=n?ok:"<a:config:1581298831260254241>")+" "+x).join("\n")+"\n\n**Progress:** "+(n+1)+"/"+steps.length);await i.editReply({embeds:[e]}).catch(()=>{});await new Promise(r=>setTimeout(r,350))}s.enabled=true;save(g.id);const done=embed("SETUP COMPLETED • ANTI-NUKE ENABLED",ok+" **VOID GUARDIAN Anti-Nuke V2 is now enabled.**\n\n"+online+" **Protection status:** ACTIVE\n"+ok+" Server structure backup: SAVED\n"+ok+" Channel/category delete detection + restore: ON\n"+ok+" Role delete detection + restore: ON\n"+ok+" Audit-log executor verification: ON\n"+ok+" Owner and bot immunity: ON\n"+ok+" Trusted whitelist: "+s.whitelist.length+" member(s)\n"+ok+" Unauthorized bot-add detection: ON\n"+ok+" Join-burst / raid alerts: ON\n"+ok+" Live security logs: <#"+s.log+">\n\n**Security response**\nUnauthorized channel/category or role deletion is logged, the verified executor is targeted for an automatic ban, and the deleted structure is recreated where the bot has the required permissions.\n\n**Note:** Raid detection currently sends alerts; it does not automatically kick/ban joining members. Some restores may be limited by Discord permissions or role hierarchy.",0x22C55E);await i.editReply({embeds:[done]});return log(g,"ANTI-NUKE SETUP COMPLETED","Anti-Nuke V2 enabled by <@"+i.user.id+">. Structure snapshot saved; live protection logs connected.",0x22C55E)}
if(i.commandName==="whitelist"){if(!owner)return i.reply({embeds:[embed("ACCESS DENIED","Only the server owner can edit whitelist.")],ephemeral:true});if(sub==="list")return i.reply({embeds:[embed("TRUSTED MEMBERS",s.whitelist.length?s.whitelist.map(x=>"<@"+x+">").join("\n"):"No members added.",0xF5C542)]});const u=i.options.getUser("user",true);if(u.id===g.ownerId||u.id===client.user.id)return i.reply({embeds:[embed("PROTECTED","Owner and bot are protected automatically.")],ephemeral:true});if(sub==="add"&&!s.whitelist.includes(u.id))s.whitelist.push(u.id);if(sub==="remove")s.whitelist=s.whitelist.filter(x=>x!==u.id);save(g.id);return i.reply({embeds:[embed("WHITELIST UPDATED",u.tag+(sub==="add"?" is trusted.":" removed from whitelist."),0xF5C542)]})}
if(i.commandName==="logs"){if(!owner)return i.reply({embeds:[embed("ACCESS DENIED","Only the server owner can configure logs.")],ephemeral:true});s.log=i.channelId;save(g.id);return i.reply({embeds:[embed("LIVE LOGS CONNECTED","Security events will appear in <#"+i.channelId+">.",0x22C55E)]})}});
client.on("error",e=>console.error(e));process.on("unhandledRejection",e=>console.error(e));installAntiRaid(client,{get,save,OWNER_ID});installAdvancedSecurity(client,{get,save,OWNER_ID});installVerification(client,{get,save,OWNER_ID});installMonitor(client,{get,save,OWNER_ID});installPunishment(client,{get,save,OWNER_ID});installSecurityPlus(client,{get,save,OWNER_ID,hasPremium});installGuard(client,{get,save,OWNER_ID});
client.login(TOKEN).catch(e=>{console.error("DISCORD LOGIN FAILED:",e);process.exitCode=1;setTimeout(()=>process.exit(1),1000)});
