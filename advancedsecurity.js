const { SlashCommandBuilder, PermissionsBitField, AuditLogEvent } = require("discord.js");

const commands = [
  new SlashCommandBuilder().setName("antivirus").setDescription("VOID GUARDIAN bot-account security scan")
    .addSubcommand(s=>s.setName("scan").setDescription("Scan server bots and kick high-risk untrusted bots")),
  new SlashCommandBuilder().setName("security").setDescription("VOID GUARDIAN Advanced Security")
    .addSubcommand(s=>s.setName("setup").setDescription("Enable advanced security monitoring"))
    .addSubcommand(s=>s.setName("enable").setDescription("Enable advanced security"))
    .addSubcommand(s=>s.setName("disable").setDescription("Disable advanced security monitoring"))
    .addSubcommand(s=>s.setName("status").setDescription("Show advanced security status"))
    .addSubcommand(s=>s.setName("scan").setDescription("Scan server roles and dangerous permissions"))
].map(x=>x.toJSON());

function install(client,{get,save,OWNER_ID}) {
  const activity = new Map();
  const defaults = { advancedSecurity:false, advancedSecurityStats:{ threats:0, blocked:0, lastThreat:null } };
  const dangerous = PermissionsBitField.Flags.Administrator |
    PermissionsBitField.Flags.ManageGuild |
    PermissionsBitField.Flags.ManageRoles |
    PermissionsBitField.Flags.ManageChannels |
    PermissionsBitField.Flags.ManageWebhooks |
    PermissionsBitField.Flags.BanMembers |
    PermissionsBitField.Flags.KickMembers;
  function cfg(id) {
    const s=get(id);
    for(const [k,v] of Object.entries(defaults)) if(s[k]===undefined) s[k]=v;
    if(!s.advancedSecurityStats) s.advancedSecurityStats={threats:0,blocked:0,lastThreat:null};
    return s;
  }
  function trusted(g,id) {
    const s=cfg(g.id);
    return id===g.ownerId || id===client.user?.id || (!!OWNER_ID&&id===OWNER_ID) ||
      (s.whitelist||[]).includes(id) || (s.raidWhitelist||[]).includes(id);
  }
  async function audit(g,type,targetId) {
    try {
      const logs=await g.fetchAuditLogs({type,limit:8});
      return logs.entries.find(e=>(!targetId||e.target?.id===targetId)&&Date.now()-e.createdTimestamp<12000)||null;
    } catch { return null; }
  }
  async function report(g,title,details,blocked=false) {
    const s=cfg(g.id); s.advancedSecurityStats.threats++;
    if(blocked) s.advancedSecurityStats.blocked++;
    s.advancedSecurityStats.lastThreat=new Date().toISOString(); save(g.id);
    const channelId=s.log||s.raidLog, ch=channelId&&g.channels.cache.get(channelId);
    if(ch?.isTextBased()) await ch.send({embeds:[{color:0xE50914,title:"乂 VOID GUARDIAN 乂 • "+title,description:details,timestamp:new Date().toISOString(),footer:{text:"ADVANCED SECURITY • Threat Monitoring"}}]}).catch(()=>{});
  }
  async function contain(g,entry,label,target) {
    const id=entry?.executor?.id;
    if(!id) { await report(g,"SUSPICIOUS ACTION",label+"\nTarget: "+target+"\nExecutor not verified; manual review required."); return false; }
    if(trusted(g,id)) { await report(g,"TRUSTED ADMIN ACTION",label+" by <@"+id+">\nTarget: "+target); return false; }
    const member=await g.members.fetch(id).catch(()=>null);
    let blocked=false;
    if(member?.bannable) blocked=await member.ban({reason:"VOID GUARDIAN Advanced Security: unauthorized destructive action"}).then(()=>true).catch(()=>false);
    await report(g,"THREAT DETECTED",label+"\nTarget: "+target+"\nExecutor: <@"+id+">\nAutomatic containment: "+(blocked?"Executor banned":"Could not ban executor — check permissions and role hierarchy"),blocked);
    return blocked;
  }
  async function scan(g) {
    const me=g.members.me||await g.members.fetchMe().catch(()=>null);
    const findings=[];
    for(const role of g.roles.cache.values()) {
      if(role.id===g.id||role.managed) continue;
      const bits=role.permissions.bitfield & dangerous;
      if(bits) findings.push("• "+role.name+" — "+new PermissionsBitField(bits).toArray().join(", "));
    }
    return {findings,canManageRoles:!!me?.permissions.has(PermissionsBitField.Flags.ManageRoles)};
  }
  client.on("roleUpdate",async(oldRole,newRole)=>{
    const g=newRole.guild,s=cfg(g.id); if(!s.advancedSecurity) return;
    const added=newRole.permissions.bitfield & ~oldRole.permissions.bitfield & dangerous;
    if(!added) return;
    const entry=await audit(g,AuditLogEvent.RoleUpdate,newRole.id);
    await contain(g,entry,"DANGEROUS ROLE PERMISSIONS ADDED: "+new PermissionsBitField(added).toArray().join(", "),newRole.name);
    if(!trusted(g,entry?.executor?.id)) {
      await newRole.setPermissions(oldRole.permissions,{reason:"VOID GUARDIAN: rollback unauthorized dangerous permission grant"}).then(()=>report(g,"ROLE PERMISSION ROLLBACK","Restored previous permissions for role "+newRole.name,true)).catch(()=>report(g,"ROLLBACK FAILED","Could not restore role "+newRole.name+"; check bot role hierarchy."));
    }
  });
  client.on("webhookUpdate",async channel=>{
    const g=channel.guild,s=cfg(g.id); if(!s.advancedSecurity) return;
    const entry=await audit(g,AuditLogEvent.WebhookCreate);
    if(entry) await contain(g,entry,"WEBHOOK CREATED",channel.name);
    const hooks=await channel.fetchWebhooks().catch(()=>null);
    if(hooks) for(const hook of hooks.values()) {
      if(entry?.target?.id===hook.id && !trusted(g,entry.executor?.id)) {
        await hook.delete("VOID GUARDIAN: webhook created by untrusted executor").then(()=>report(g,"SUSPICIOUS WEBHOOK REMOVED","Removed webhook "+(hook.name||hook.id),true)).catch(()=>{});
      }
    }
  });
  client.on("guildBanAdd",async ban=>{
    const g=ban.guild,s=cfg(g.id); if(!s.advancedSecurity) return;
    const now=Date.now(),list=(activity.get(g.id)||[]).filter(x=>now-x.time<15000);
    list.push({time:now,type:"ban"}); activity.set(g.id,list);
    if(list.filter(x=>x.type==="ban").length>=5) {
      const entry=await audit(g,AuditLogEvent.MemberBanAdd,ban.user.id);
      await contain(g,entry,"MASS BAN DETECTED","5+ bans in 15 seconds");
    }
  });
  client.on("guildMemberRemove",async member=>{
    const g=member.guild,s=cfg(g.id); if(!s.advancedSecurity) return;
    const entry=await audit(g,AuditLogEvent.MemberKick,member.id);
    if(!entry) return;
    const now=Date.now(),list=(activity.get(g.id)||[]).filter(x=>now-x.time<15000);
    list.push({time:now,type:"kick"}); activity.set(g.id,list);
    if(list.filter(x=>x.type==="kick").length>=5) await contain(g,entry,"MASS KICK DETECTED","5+ kicks in 15 seconds");
  });
  client.on("interactionCreate",async i=>{
    if(!i.isChatInputCommand()||!["security","antivirus"].includes(i.commandName)||!i.guild) return;
    const g=i.guild,s=cfg(g.id),sub=i.options.getSubcommand();
    const owner=i.user.id===g.ownerId||(OWNER_ID&&i.user.id===OWNER_ID);
    if(!owner) return i.reply({content:"Only the server owner can run Antivirus scans or configure Advanced Security.",ephemeral:true});
    if(i.commandName==="antivirus"&&sub==="scan") {
      await i.deferReply({ephemeral:true});
      await g.members.fetch().catch(()=>null);
      const botMembers=[...g.members.cache.values()].filter(m=>m.user.bot&&m.id!==client.user?.id);
      const flagged=[],kicked=[],failed=[];
      const F=PermissionsBitField.Flags;
      for(const bot of botMembers) {
        if(trusted(g,bot.id)) continue;
        const p=bot.permissions;
        const admin=p.has(F.Administrator);
        const manageGuild=p.has(F.ManageGuild), manageRoles=p.has(F.ManageRoles), manageChannels=p.has(F.ManageChannels), manageWebhooks=p.has(F.ManageWebhooks);
        const elevated=[admin&&"Administrator",manageGuild&&"Manage Server",manageRoles&&"Manage Roles",manageChannels&&"Manage Channels",manageWebhooks&&"Manage Webhooks"].filter(Boolean);
        if(!elevated.length) continue;
        const highRisk=admin||(manageGuild&&(manageRoles||manageChannels))||(manageRoles&&manageChannels&&manageWebhooks);
        flagged.push({bot,elevated,highRisk});
        if(highRisk) {
          if(bot.kickable) { const ok=await bot.kick("VOID GUARDIAN Antivirus: untrusted bot has high-risk server permissions").then(()=>true).catch(()=>false); (ok?kicked:failed).push(bot.user.tag); }
          else failed.push(bot.user.tag+" (not kickable — check role hierarchy)");
        }
      }
      const lines=flagged.slice(0,20).map(x=>"- "+x.bot.user.tag+" — "+x.elevated.join(", ")+(x.highRisk?" — HIGH RISK":" — review manually"));
      return i.editReply("**乂 VOID GUARDIAN 乂 • ANTIVIRUS SCAN**\\nBots scanned: "+botMembers.length+"\\nElevated-permission bots: "+flagged.length+"\\nHigh-risk bots kicked: "+kicked.length+"\\nKick failures: "+failed.length+"\\n\\n"+(lines.join("\\n")||"No untrusted bots with elevated permissions found.")+(failed.length?"\\n\\n**Could not kick:** "+failed.slice(0,10).join(", "):"")+"\\n\\n**Important:** This checks permissions, not malware. Trusted/whitelisted bots are never kicked; lower-risk elevated bots are listed for manual review.");
    }
    if(sub==="disable") { s.advancedSecurity=false; save(g.id); return i.reply({content:"Advanced Security monitoring disabled. Anti-Nuke and Anti-Raid settings were not changed.",ephemeral:true}); }
    if(sub==="status") return i.reply({content:"**VOID GUARDIAN • ADVANCED SECURITY**\nStatus: "+(s.advancedSecurity?"ENABLED":"DISABLED")+"\nThreat events recorded: "+s.advancedSecurityStats.threats+"\nAutomatic containment successes: "+s.advancedSecurityStats.blocked+"\nLast threat: "+(s.advancedSecurityStats.lastThreat||"None")+"\nMonitors: dangerous role-permission grants, webhook creation, mass bans and mass kicks.",ephemeral:true});
    if(sub==="scan") {
      await i.deferReply({ephemeral:true}); const r=await scan(g);
      return i.editReply("**ADVANCED SECURITY SCAN**\nManage Roles permission: "+(r.canManageRoles?"Available":"Missing")+"\nDangerous permission roles: "+r.findings.length+"\n"+(r.findings.slice(0,25).join("\n")||"No dangerous role permission grants found.")+"\n\nScan is read-only; it does not change roles.");
    }
    s.advancedSecurity=true; save(g.id);
    return i.reply({content:"Advanced Security monitoring ENABLED. Active monitors: dangerous role-permission grants with rollback attempt, suspicious webhook creation/removal, mass-ban detection and mass-kick detection. Alerts use your configured /logs channel. Automatic bans require View Audit Log and Ban Members permissions; trusted admins are excluded.",ephemeral:true});
  });
}
module.exports={commands,install};
