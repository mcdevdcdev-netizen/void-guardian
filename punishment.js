const { SlashCommandBuilder, PermissionsBitField } = require("discord.js");

const commands = [
  new SlashCommandBuilder().setName("punish").setDescription("VOID GUARDIAN moderation and punishment system")
    .addSubcommand(s=>s.setName("warn").setDescription("Issue a warning; repeated warnings trigger automatic timeouts")
      .addUserOption(o=>o.setName("user").setDescription("Member to warn").setRequired(true))
      .addStringOption(o=>o.setName("reason").setDescription("Reason for warning").setMaxLength(500).setRequired(true)))
    .addSubcommand(s=>s.setName("timeout").setDescription("Temporarily timeout a member")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))
      .addIntegerOption(o=>o.setName("minutes").setDescription("Duration in minutes (1–40320)").setMinValue(1).setMaxValue(40320).setRequired(true))
      .addStringOption(o=>o.setName("reason").setDescription("Reason").setMaxLength(500)))
    .addSubcommand(s=>s.setName("untimeout").setDescription("Remove a member timeout")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))
      .addStringOption(o=>o.setName("reason").setDescription("Reason").setMaxLength(500)))
    .addSubcommand(s=>s.setName("kick").setDescription("Kick a member")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))
      .addStringOption(o=>o.setName("reason").setDescription("Reason").setMaxLength(500)))
    .addSubcommand(s=>s.setName("ban").setDescription("Ban a member")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))
      .addIntegerOption(o=>o.setName("delete_days").setDescription("Delete message history (0–7 days)").setMinValue(0).setMaxValue(7))
      .addStringOption(o=>o.setName("reason").setDescription("Reason").setMaxLength(500)))
    .addSubcommand(s=>s.setName("unban").setDescription("Unban by Discord user ID")
      .addStringOption(o=>o.setName("user_id").setDescription("18–20 digit Discord user ID").setMinLength(17).setMaxLength(20).setRequired(true))
      .addStringOption(o=>o.setName("reason").setDescription("Reason").setMaxLength(500)))
    .addSubcommand(s=>s.setName("warnings").setDescription("View a member's warning history")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true)))
    .addSubcommand(s=>s.setName("clearwarnings").setDescription("Clear a member's warning history")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true)))
].map(x=>x.toJSON());

function install(client,{get,save,OWNER_ID}) {
  const defaults={punishmentWarnings:{}};
  function state(id){const s=get(id);for(const [k,v] of Object.entries(defaults))if(s[k]===undefined)s[k]=v;return s;}
  function can(i,perm){return i.user.id===i.guild.ownerId|| (!!OWNER_ID&&i.user.id===OWNER_ID)||i.memberPermissions?.has(perm);}
  function protectedTarget(g,actor,target){
    if(!target)return "Member is not in this server.";
    if(target.id===g.ownerId||target.id===client.user.id)return "The server owner and VOID GUARDIAN are protected.";
    if(target.id===actor.id)return "You cannot punish yourself.";
    if(target.permissions.has(PermissionsBitField.Flags.Administrator))return "Administrator accounts are protected from this command.";
    const me=g.members.me;
    if(me&&target.roles.highest.comparePositionTo(me.roles.highest)>=0)return "Target's highest role must be below the bot's highest role.";
    if(actor.id!==g.ownerId&&target.roles.highest.comparePositionTo(actor.roles.highest)>=0)return "Target's highest role must be below your highest role.";
    return null;
  }
  async function log(g,title,description){
    const s=state(g.id),id=s.monitorLog||s.log||s.raidLog,ch=id&&g.channels.cache.get(id);
    if(ch?.isTextBased())await ch.send({embeds:[{color:0xE50914,title:"乂 VOID GUARDIAN 乂 • "+title,description,timestamp:new Date().toISOString(),footer:{text:"PUNISHMENT SYSTEM • Moderation log"}}]}).catch(()=>{});
  }
  async function reply(i,title,description,ok=true){return i.reply({embeds:[{color:ok?0x22C55E:0xE50914,title:"乂 VOID GUARDIAN 乂 • "+title,description}],ephemeral:true});}
  client.on("interactionCreate",async i=>{
    if(!i.isChatInputCommand()||i.commandName!=="punish"||!i.guild)return;
    const g=i.guild,sub=i.options.getSubcommand();
    const permission=sub==="ban"||sub==="unban"?PermissionsBitField.Flags.BanMembers:
      sub==="kick"?PermissionsBitField.Flags.KickMembers:
      sub==="timeout"||sub==="untimeout"||sub==="warn"||sub==="clearwarnings"||sub==="warnings"?PermissionsBitField.Flags.ModerateMembers:PermissionsBitField.Flags.ModerateMembers;
    if(!can(i,permission))return reply(i,"PERMISSION DENIED","You need the relevant Discord moderation permission to use this action.",false);
    const reason=i.options.getString("reason")||"No reason provided";
    if(sub==="unban"){
      const id=i.options.getString("user_id",true);
      if(!/^\d{17,20}$/.test(id))return reply(i,"INVALID USER ID","Enter a valid Discord user ID.",false);
      try{await g.members.unban(id,reason);await log(g,"MEMBER UNBANNED","User ID: "+id+"\nModerator: <@"+i.user.id+">\nReason: "+reason);return reply(i,"UNBAN COMPLETE","User ID: "+id+"\nReason: "+reason);}
      catch(e){return reply(i,"UNBAN FAILED",String(e.message).slice(0,500),false);}
    }
    const user=i.options.getUser("user",true);
    if(sub==="warnings"){
      const rows=state(g.id).punishmentWarnings[user.id]||[];
      const desc=rows.length?rows.slice(-15).reverse().map((w,n)=>"**"+(n+1)+".** "+w.reason+"\nModerator: <@"+w.mod+"> • "+new Date(w.at).toLocaleString()).join("\n\n"):"No warnings recorded.";
      return reply(i,"WARNING HISTORY • "+user.tag,desc);
    }
    if(sub==="clearwarnings"){
      state(g.id).punishmentWarnings[user.id]=[];save(g.id);
      await log(g,"WARNINGS CLEARED","Member: <@"+user.id+">\nModerator: <@"+i.user.id+">");
      return reply(i,"WARNINGS CLEARED","Cleared warning history for <@"+user.id+">.");
    }
    const target=await g.members.fetch(user.id).catch(()=>null);
    const actor=await g.members.fetch(i.user.id).catch(()=>null);
    if(!actor)return reply(i,"ACTION BLOCKED","Could not verify your server member permissions. Try again.",false);
    const blocked=protectedTarget(g,actor,target);
    if(blocked)return reply(i,"ACTION BLOCKED",blocked,false);
    if(sub==="warn"){
      const s=state(g.id),rows=s.punishmentWarnings[user.id]||(s.punishmentWarnings[user.id]=[]);
      rows.push({reason,mod:i.user.id,at:Date.now()});save(g.id);
      let escalation="";
      if(rows.length>=5){await target.timeout(60*60*1000,"VOID GUARDIAN automatic escalation: 5 warnings").catch(()=>{});escalation="\n**Escalation:** 5+ warnings — attempted 60-minute timeout.";}
      else if(rows.length>=3){await target.timeout(10*60*1000,"VOID GUARDIAN automatic escalation: 3 warnings").catch(()=>{});escalation="\n**Escalation:** 3+ warnings — attempted 10-minute timeout.";}
      await log(g,"MEMBER WARNED","Member: <@"+user.id+">\nModerator: <@"+i.user.id+">\nWarning count: "+rows.length+"\nReason: "+reason+escalation);
      return reply(i,"WARNING ISSUED","Member: <@"+user.id+">\nWarnings recorded: "+rows.length+"\nReason: "+reason+escalation);
    }
    try{
      if(sub==="timeout"){
        const mins=i.options.getInteger("minutes",true);await target.timeout(mins*60*1000,reason);
        await log(g,"MEMBER TIMED OUT","Member: <@"+user.id+">\nDuration: "+mins+" minutes\nModerator: <@"+i.user.id+">\nReason: "+reason);
        return reply(i,"TIMEOUT APPLIED","Member: <@"+user.id+">\nDuration: "+mins+" minutes\nReason: "+reason);
      }
      if(sub==="untimeout"){
        await target.timeout(null,reason);await log(g,"TIMEOUT REMOVED","Member: <@"+user.id+">\nModerator: <@"+i.user.id+">\nReason: "+reason);
        return reply(i,"TIMEOUT REMOVED","Timeout removed for <@"+user.id+">.");
      }
      if(sub==="kick"){
        await target.kick(reason);await log(g,"MEMBER KICKED","Member: "+user.tag+" ("+user.id+")\nModerator: <@"+i.user.id+">\nReason: "+reason);
        return reply(i,"MEMBER KICKED",user.tag+" was kicked.\nReason: "+reason);
      }
      if(sub==="ban"){
        const days=i.options.getInteger("delete_days")??0;await target.ban({deleteMessageSeconds:days*86400,reason});
        await log(g,"MEMBER BANNED","Member: "+user.tag+" ("+user.id+")\nModerator: <@"+i.user.id+">\nDeleted message history: "+days+" day(s)\nReason: "+reason);
        return reply(i,"MEMBER BANNED",user.tag+" was banned.\nReason: "+reason);
      }
    }catch(e){return reply(i,"PUNISHMENT FAILED",String(e.message).slice(0,700),false);}
  });
}
module.exports={commands,install};
