const {SlashCommandBuilder,PermissionsBitField}=require("discord.js");
const commands=[new SlashCommandBuilder().setName("guard").setDescription("Extra threat detection protections").addSubcommand(s=>s.setName("setup").setDescription("Enable ghost-ping, mass-mention and impersonation alerts")).addSubcommand(s=>s.setName("disable").setDescription("Disable extra threat detection")).addSubcommand(s=>s.setName("status").setDescription("Show extra threat detection status"))].map(x=>x.toJSON());
function install(client,{get,save,OWNER_ID}){
 const defaults={guard:{enabled:false,ghostPing:true,massMention:true,impersonation:true,mentionLimit:5}};
 const cache=new Map();
 const cfg=id=>{const s=get(id);if(!s.guard)s.guard={...defaults.guard};return s.guard};
 const trusted=(g,id)=>id===g.ownerId||id===client.user.id||!!(OWNER_ID&&id===OWNER_ID)||!!get(g.id).whitelist?.includes(id);
 const log=async(g,title,body)=>{const s=get(g.id),id=s.monitorLog||s.log||s.raidLog,ch=id&&g.channels.cache.get(id);if(ch?.isTextBased())await ch.send({embeds:[{color:0xE11D48,title:"乂 VOID GUARDIAN 乂 • "+title,description:body,timestamp:new Date().toISOString()}]}).catch(()=>{});};
 client.on("messageCreate",async m=>{
  if(!m.guild||m.author.bot)return;const c=cfg(m.guild.id);if(!c.enabled)return;
  const count=m.mentions.users.size+m.mentions.roles.size+(m.mentions.everyone?5:0);
  if(c.massMention&&count>=c.mentionLimit&&!trusted(m.guild,m.author.id)){
   await m.delete().catch(()=>{});const member=m.member,me=m.guild.members.me;
   if(member&&me?.permissions.has(PermissionsBitField.Flags.ModerateMembers))await member.timeout(5*60*1000,"VOID GUARDIAN: mass mention abuse").catch(()=>{});
   await log(m.guild,"MASS MENTION BLOCKED","Author: <@"+m.author.id+">\nMention count: "+count+"\nMessage deleted; 5-minute timeout attempted.");
   return;
  }
  if(c.ghostPing&&(m.mentions.users.size||m.mentions.roles.size||m.mentions.everyone))cache.set(m.id,{guild:m.guild.id,channel:m.channelId,author:m.author.id,content:m.content.slice(0,900),mentions:[...m.mentions.users.keys(),...m.mentions.roles.keys()],everyone:m.mentions.everyone,at:Date.now()});
 });
 client.on("messageDelete",async m=>{
  const x=cache.get(m.id);if(!x)return;cache.delete(m.id);const c=cfg(x.guild);if(!c.enabled||!c.ghostPing||Date.now()-x.at>120000)return;
  const g=client.guilds.cache.get(x.guild);if(!g||trusted(g,x.author))return;
  await log(g,"POSSIBLE GHOST PING","Author: <@"+x.author+">\nChannel: <#"+x.channel+">\nDeleted content: "+(x.content||"[content unavailable]")+"\nOriginal mentions: "+(x.mentions.map(id=>"<@"+id+">").join(" ")||(x.everyone?"@everyone":"none"))+"\nReview context before taking action.");
 });
 client.on("guildMemberUpdate",async(oldM,newM)=>{
  const c=cfg(newM.guild.id);if(!c.enabled||!c.impersonation||trusted(newM.guild,newM.id))return;
  const name=(newM.nickname||newM.user.username||"").toLowerCase().replace(/[^a-z0-9]/g,"");
  const staff=newM.guild.members.cache.filter(m=>m.id!==newM.id&&(m.id===newM.guild.ownerId||m.permissions.has(PermissionsBitField.Flags.Administrator)||m.permissions.has(PermissionsBitField.Flags.ManageGuild)));
  for(const m of staff.values()){
   const target=(m.nickname||m.user.username||"").toLowerCase().replace(/[^a-z0-9]/g,"");
   if(target.length>=4&&(name===target||name===target+"admin"||name==="admin"+target||name===target+"mod")){await log(newM.guild,"POSSIBLE STAFF IMPERSONATION","Member: <@"+newM.id+">\nSimilar to: <@"+m.id+">\nNickname: "+(newM.nickname||newM.user.username)+"\nAlert only; no automatic punishment.");break;}
  }
 });
 client.on("interactionCreate",async i=>{
  if(!i.isChatInputCommand()||i.commandName!=="guard"||!i.guild)return;
  if(i.user.id!==i.guild.ownerId&&!(OWNER_ID&&i.user.id===OWNER_ID))return i.reply({content:"Only the server owner can configure these protections.",ephemeral:true});
  const c=cfg(i.guild.id),sub=i.options.getSubcommand();
  if(sub==="setup"){c.enabled=true;save(i.guild.id);return i.reply({content:"**EXTRA GUARD PROTECTION ENABLED**\nMass mention blocking: ON (5+ mentions → delete + 5-minute timeout attempt)\nGhost-ping detection: ON (cached deleted messages; alert only)\nStaff impersonation alerts: ON (alert only)\nLogs use your configured security log channel.",ephemeral:true});}
  if(sub==="disable"){c.enabled=false;save(i.guild.id);return i.reply({content:"Extra Guard protections disabled.",ephemeral:true});}
  return i.reply({content:"**EXTRA GUARD STATUS**\nStatus: "+(c.enabled?"ACTIVE":"DISABLED")+"\nMass mention: "+(c.massMention?"ON":"OFF")+"\nGhost ping: "+(c.ghostPing?"ON":"OFF")+"\nStaff impersonation: "+(c.impersonation?"ON":"OFF"),ephemeral:true});
 });
}
module.exports={commands,install};
