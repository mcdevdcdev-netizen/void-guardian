const { SlashCommandBuilder, PermissionsBitField, AuditLogEvent } = require("discord.js");

const commands = [
  new SlashCommandBuilder().setName("monitor").setDescription("VOID GUARDIAN Security Monitoring")
    .addSubcommand(s=>s.setName("setup").setDescription("Enable full security monitoring and use this channel for alerts"))
    .addSubcommand(s=>s.setName("enable").setDescription("Enable security event monitoring"))
    .addSubcommand(s=>s.setName("disable").setDescription("Disable security event monitoring"))
    .addSubcommand(s=>s.setName("status").setDescription("Show monitoring status and event statistics"))
    .addSubcommand(s=>s.setName("scan").setDescription("Read-only scan of server security configuration"))
    .addSubcommand(s=>s.setName("logs").setDescription("Set this channel as the monitoring alert channel"))
].map(x=>x.toJSON());

function install(client,{get,save,OWNER_ID}) {
  const counters=new Map(), recent=new Map();
  const defaults={monitorEnabled:false,monitorLog:null,monitorStats:{events:0,critical:0,lastEvent:null}};
  const dangerous=PermissionsBitField.Flags.Administrator|PermissionsBitField.Flags.ManageGuild|PermissionsBitField.Flags.ManageRoles|PermissionsBitField.Flags.ManageChannels|PermissionsBitField.Flags.ManageWebhooks|PermissionsBitField.Flags.BanMembers|PermissionsBitField.Flags.KickMembers|PermissionsBitField.Flags.ManageGuildExpressions;
  function cfg(id){const s=get(id);for(const [k,v] of Object.entries(defaults))if(s[k]===undefined)s[k]=v;if(!s.monitorStats)s.monitorStats={events:0,critical:0,lastEvent:null};return s;}
  function owner(i){return i.user.id===i.guild.ownerId|| (!!OWNER_ID&&i.user.id===OWNER_ID);}
  async function audit(g,type,target){try{const logs=await g.fetchAuditLogs({type,limit:6});return logs.entries.find(e=>(!target||e.target?.id===target)&&Date.now()-e.createdTimestamp<20000)||null;}catch{return null;}}
  async function alert(g,severity,title,detail,key){
    const s=cfg(g.id);const now=Date.now();const dedupe=g.id+":"+key;
    if(recent.has(dedupe)&&now-recent.get(dedupe)<8000)return;
    recent.set(dedupe,now);
    s.monitorStats.events++;if(severity==="CRITICAL")s.monitorStats.critical++;s.monitorStats.lastEvent=new Date(now).toISOString();save(g.id);
    const channelId=s.monitorLog||s.log||s.raidLog;const ch=channelId&&g.channels.cache.get(channelId);
    if(ch?.isTextBased())await ch.send({embeds:[{color:severity==="CRITICAL"?0xE50914:severity==="HIGH"?0xF97316:0xF5C542,title:"乂 VOID GUARDIAN 乂 • "+severity+" • "+title,description:detail.slice(0,3800),timestamp:new Date(now).toISOString(),footer:{text:"SECURITY MONITORING • Evidence alert only"}}]}).catch(()=>{});
  }
  async function actorLine(g,type,target){const e=await audit(g,type,target);return e?"Executor: <@"+e.executorId+"> (audit log)":"Executor: not confirmed — check Discord Audit Log";}
  async function scan(g){
    await g.roles.fetch().catch(()=>{});await g.channels.fetch().catch(()=>{});
    const findings=[];
    for(const r of g.roles.cache.values()){if(r.id===g.id||r.managed)continue;const bits=r.permissions.bitfield&dangerous;if(bits)findings.push(r.name+": "+new PermissionsBitField(bits).toArray().join(", "));}
    const me=g.members.me||await g.members.fetchMe().catch(()=>null);
    return {roles:findings,manageAudit:!!me?.permissions.has(PermissionsBitField.Flags.ViewAuditLog),manageRoles:!!me?.permissions.has(PermissionsBitField.Flags.ManageRoles),manageChannels:!!me?.permissions.has(PermissionsBitField.Flags.ManageChannels)};
  }
  function enabled(g){return cfg(g.id).monitorEnabled;}
  client.on("channelCreate",async ch=>{if(!ch.guild||!enabled(ch.guild))return;const a=await actorLine(ch.guild,AuditLogEvent.ChannelCreate,ch.id);await alert(ch.guild,"MEDIUM","CHANNEL CREATED","Channel: <#"+ch.id+">\n"+a,"chcreate"+ch.id);});
  client.on("channelDelete",async ch=>{if(!ch.guild||!enabled(ch.guild))return;const a=await actorLine(ch.guild,AuditLogEvent.ChannelDelete,ch.id);await alert(ch.guild,"HIGH","CHANNEL DELETED","Channel: "+ch.name+" ("+ch.id+")\n"+a,"chdelete"+ch.id);});
  client.on("channelUpdate",async(oldCh,newCh)=>{if(!newCh.guild||!enabled(newCh.guild))return;const changes=[];if(oldCh.name!==newCh.name)changes.push("Name: "+oldCh.name+" → "+newCh.name);if(oldCh.parentId!==newCh.parentId)changes.push("Category moved");if(oldCh.permissionOverwrites?.cache?.size!==newCh.permissionOverwrites?.cache?.size)changes.push("Permission overwrite count changed");if(!changes.length)return;const a=await actorLine(newCh.guild,AuditLogEvent.ChannelUpdate,newCh.id);await alert(newCh.guild,"HIGH","CHANNEL SETTINGS CHANGED","Channel: <#"+newCh.id+">\n"+changes.join("\n")+"\n"+a,"chupdate"+newCh.id);});
  client.on("roleCreate",async r=>{if(!enabled(r.guild))return;const a=await actorLine(r.guild,AuditLogEvent.RoleCreate,r.id);const bits=r.permissions.bitfield&dangerous;await alert(r.guild,bits?"HIGH":"MEDIUM","ROLE CREATED","Role: "+r.name+"\nDangerous permissions: "+(bits?new PermissionsBitField(bits).toArray().join(", "):"None detected")+"\n"+a,"rolecreate"+r.id);});
  client.on("roleDelete",async r=>{if(!enabled(r.guild))return;const a=await actorLine(r.guild,AuditLogEvent.RoleDelete,r.id);await alert(r.guild,"CRITICAL","ROLE DELETED","Role: "+r.name+" ("+r.id+")\n"+a,"roledelete"+r.id);});
  client.on("roleUpdate",async(oldR,newR)=>{if(!enabled(newR.guild))return;const added=newR.permissions.bitfield&~oldR.permissions.bitfield&dangerous;const removed=oldR.permissions.bitfield&~newR.permissions.bitfield&dangerous;if(!added&&!removed)return;const a=await actorLine(newR.guild,AuditLogEvent.RoleUpdate,newR.id);await alert(newR.guild,added?"CRITICAL":"HIGH","DANGEROUS ROLE PERMISSIONS CHANGED","Role: "+newR.name+"\nAdded: "+(added?new PermissionsBitField(added).toArray().join(", "):"None")+"\nRemoved: "+(removed?new PermissionsBitField(removed).toArray().join(", "):"None")+"\n"+a,"roleperm"+newR.id);});
  client.on("guildBanAdd",async ban=>{if(!enabled(ban.guild))return;const now=Date.now(),a=(counters.get(ban.guild.id)||[]).filter(x=>now-x.t<20000);a.push({t:now,k:"ban"});counters.set(ban.guild.id,a);const entry=await audit(ban.guild,AuditLogEvent.MemberBanAdd,ban.user.id);await alert(ban.guild,a.filter(x=>x.k==="ban").length>=4?"CRITICAL":"HIGH","MEMBER BANNED","Target: "+ban.user.tag+"\n"+(entry?"Executor: <@"+entry.executorId+">":"Executor: unconfirmed")+"\nBan events in 20 seconds: "+a.filter(x=>x.k==="ban").length,"ban"+ban.user.id);});
  client.on("guildMemberRemove",async m=>{if(!enabled(m.guild))return;const entry=await audit(m.guild,AuditLogEvent.MemberKick,m.id);if(!entry)return;const now=Date.now(),a=(counters.get(m.guild.id)||[]).filter(x=>now-x.t<20000);a.push({t:now,k:"kick"});counters.set(m.guild.id,a);await alert(m.guild,a.filter(x=>x.k==="kick").length>=4?"CRITICAL":"MEDIUM","MEMBER KICKED","Target: "+m.user.tag+"\nExecutor: <@"+entry.executorId+">\nKick events in 20 seconds: "+a.filter(x=>x.k==="kick").length,"kick"+m.id);});
  client.on("guildMemberUpdate",async(oldM,newM)=>{if(!enabled(newM.guild))return;const before=new Set(oldM.roles.cache.keys()),added=newM.roles.cache.filter(r=>!before.has(r.id)&&((r.permissions.bitfield&dangerous)!==0n));if(!added.size)return;const entry=await audit(newM.guild,AuditLogEvent.MemberRoleUpdate,newM.id);await alert(newM.guild,"HIGH","DANGEROUS ROLE ASSIGNED","Member: <@"+newM.id+">\nRoles: "+added.map(r=>r.name).join(", ")+"\n"+(entry?"Executor: <@"+entry.executorId+">":"Executor: unconfirmed"),"memberrole"+newM.id);});
  client.on("guildUpdate",async(oldG,newG)=>{if(!enabled(newG))return;const changes=[];for(const k of ["name","verificationLevel","explicitContentFilter","defaultMessageNotifications","mfaLevel"])if(oldG[k]!==newG[k])changes.push(k+": "+oldG[k]+" → "+newG[k]);if(!changes.length)return;const entry=await audit(newG,AuditLogEvent.GuildUpdate,newG.id);await alert(newG,"HIGH","SERVER CONFIGURATION CHANGED",changes.join("\n")+"\n"+(entry?"Executor: <@"+entry.executorId+">":"Executor: unconfirmed"),"guildupdate"+newG.id);});
  client.on("guildEmojiDelete",async(e)=>{if(enabled(e.guild))await alert(e.guild,"MEDIUM","EMOJI DELETED","Emoji: "+e.name,"emojidel"+e.id);});
  client.on("guildStickerDelete",async(st)=>{if(enabled(st.guild))await alert(st.guild,"MEDIUM","STICKER DELETED","Sticker: "+st.name,"stickerdel"+st.id);});
  client.on("webhookUpdate",async ch=>{if(!enabled(ch.guild))return;const e=await audit(ch.guild,AuditLogEvent.WebhookCreate);if(e)await alert(ch.guild,"HIGH","WEBHOOK CHANGE","Channel: <#"+ch.id+">\nExecutor: <@"+e.executorId+">\nReview webhook name, destination and permissions.","webhook"+ch.id);});
  client.on("inviteCreate",async inv=>{if(enabled(inv.guild))await alert(inv.guild,"MEDIUM","INVITE CREATED","Code: "+inv.code+"\nChannel: "+(inv.channel?"<#"+inv.channel.id+">":"Unknown")+"\nInviter: "+(inv.inviter?"<@"+inv.inviter.id+">":"Unknown"),"invitecreate"+inv.code);});
  client.on("inviteDelete",async inv=>{if(enabled(inv.guild))await alert(inv.guild,"LOW","INVITE DELETED","Code: "+inv.code,"invitedel"+inv.code);});
  client.on("interactionCreate",async i=>{
    if(!i.isChatInputCommand()||i.commandName!=="monitor"||!i.guild)return;
    const g=i.guild,s=cfg(g.id),sub=i.options.getSubcommand();
    if(!owner(i))return i.reply({content:"Only the server owner can configure Security Monitoring.",ephemeral:true});
    if(sub==="disable"){s.monitorEnabled=false;save(g.id);return i.reply({content:"Security Monitoring disabled. Anti-Nuke, Anti-Raid and AutoMod settings are unchanged.",ephemeral:true});}
    if(sub==="status")return i.reply({content:"**VOID GUARDIAN • SECURITY MONITORING**\nStatus: "+(s.monitorEnabled?"ACTIVE":"DISABLED")+"\nEvents recorded: "+s.monitorStats.events+"\nCritical alerts: "+s.monitorStats.critical+"\nLast event: "+(s.monitorStats.lastEvent||"None")+"\nAlert channel: "+(s.monitorLog?"<#"+s.monitorLog+">":"Uses /logs or Anti-Raid log channel")+"\nCoverage: channels, roles, dangerous permissions, member role grants, bans, kicks, server settings, webhooks, invites, emoji and sticker deletions.",ephemeral:true});
    if(sub==="logs"){s.monitorLog=i.channelId;save(g.id);return i.reply({content:"Security Monitoring alerts will be sent to <#"+i.channelId+">.",ephemeral:true});}
    if(sub==="scan"){await i.deferReply({ephemeral:true});const x=await scan(g);return i.editReply("**SECURITY CONFIGURATION SCAN**\nView Audit Log: "+(x.manageAudit?"Available":"MISSING")+"\nManage Roles: "+(x.manageRoles?"Available":"MISSING")+"\nManage Channels: "+(x.manageChannels?"Available":"MISSING")+"\nRoles with dangerous permissions: "+x.roles.length+"\n"+(x.roles.slice(0,20).join("\n")||"No dangerous permission roles found.")+"\n\nRead-only scan. No role or permission was changed.");}
    if(sub==="setup"){s.monitorLog=i.channelId;s.monitorEnabled=true;save(g.id);return i.reply({content:"Security Monitoring is ACTIVE. This channel is now the alert destination. Run /monitor scan to check bot permissions and high-risk roles. Monitoring records and reports events; it does not automatically punish users based on uncertain audit-log attribution.",ephemeral:true});}
    s.monitorEnabled=true;save(g.id);return i.reply({content:"Security Monitoring enabled. Alerts use the configured monitoring channel, /logs channel or Anti-Raid log channel.",ephemeral:true});
  });
}
module.exports={commands,install};
