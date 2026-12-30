const {
  SlashCommandBuilder, PermissionsBitField, EmbedBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle
}=require("discord.js");

const commands=[
  new SlashCommandBuilder().setName("verification").setDescription("VOID GUARDIAN Advanced Verification")
    .addSubcommand(s=>s.setName("setup").setDescription("Create CAPTCHA verification panel")
      .addRoleOption(o=>o.setName("verified_role").setDescription("Role granted after successful verification").setRequired(true))
      .addChannelOption(o=>o.setName("channel").setDescription("Channel where the verification panel will be posted").setRequired(true))
      .addRoleOption(o=>o.setName("unverified_role").setDescription("Optional role assigned to new members")))
    .addSubcommand(s=>s.setName("status").setDescription("Show verification configuration"))
    .addSubcommand(s=>s.setName("disable").setDescription("Disable verification automation"))
    .addSubcommand(s=>s.setName("panel").setDescription("Post another verification panel in this channel"))
].map(x=>x.toJSON());

function install(client,{get,save,OWNER_ID}) {
  const challenges=new Map(), attempts=new Map(), cooldowns=new Map();
  const defaults={verification:{enabled:false,verifiedRole:null,unverifiedRole:null,channel:null,success:0,failed:0}};
  function cfg(id){const s=get(id);if(!s.verification)s.verification={...defaults.verification};return s.verification}
  function owner(i){return i.user.id===i.guild.ownerId||(OWNER_ID&&i.user.id===OWNER_ID)}
  function makePanel(){return {embeds:[new EmbedBuilder().setColor(0x171717).setTitle("乂 VOID GUARDIAN 乂 • SERVER VERIFICATION").setDescription("**Welcome to the server.**\n\nPress the button below to complete the security check. You must solve a short CAPTCHA before receiving access.\n\n<:green_check:1581300414131867779> Human verification\n<:green_check:1581300414131867779> Anti-bot protection\n<:green_check:1581300414131867779> Secure role assignment").setFooter({text:"VOID GUARDIAN • Verification System"})],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("vg_verify_start").setLabel("Verify Account").setStyle(ButtonStyle.Success))]}}
  function math(){const a=2+Math.floor(Math.random()*8),b=1+Math.floor(Math.random()*8);return {question:a+" + "+b,answer:String(a+b)}}
  async function log(g,text){const s=cfg(g.id),id=get(g.id).log||get(g.id).raidLog,ch=id&&g.channels.cache.get(id);if(ch?.isTextBased())await ch.send({embeds:[new EmbedBuilder().setColor(0x22C55E).setTitle("乂 VOID GUARDIAN 乂 • VERIFICATION").setDescription(text).setTimestamp()]}).catch(()=>{})}
  client.on("guildMemberAdd",async member=>{
    const s=cfg(member.guild.id);if(!s.enabled||!s.unverifiedRole)return;
    const role=member.guild.roles.cache.get(s.unverifiedRole);if(!role)return;
    await member.roles.add(role,"VOID GUARDIAN: new member verification gate").catch(e=>console.error("Verification role assignment failed:",e.message));
    await log(member.guild,"Unverified member joined: <@"+member.id+">. Unverified role applied.");
  });
  client.on("interactionCreate",async i=>{
    if(!i.guild)return;
    if(i.isChatInputCommand()&&i.commandName==="verification"){
      const s=cfg(i.guild.id),sub=i.options.getSubcommand();
      if(!owner(i))return i.reply({content:"Only the server owner can configure verification.",ephemeral:true});
      if(sub==="status")return i.reply({embeds:[new EmbedBuilder().setColor(s.enabled?0x22C55E:0xF5C542).setTitle("VOID GUARDIAN • VERIFICATION STATUS").setDescription("Status: "+(s.enabled?"ENABLED":"DISABLED")+"\nVerified role: "+(s.verifiedRole?"<@&"+s.verifiedRole+">":"Not set")+"\nUnverified role: "+(s.unverifiedRole?"<@&"+s.unverifiedRole+">":"Not set")+"\nPanel channel: "+(s.channel?"<#"+s.channel+">":"Not set")+"\nSuccessful verifications: "+s.success+"\nFailed attempts: "+s.failed)],ephemeral:true});
      if(sub==="disable"){s.enabled=false;save(i.guild.id);return i.reply({content:"Verification automation disabled. Existing member roles were not changed.",ephemeral:true})}
      let role,channel;
      if(sub==="setup"){role=i.options.getRole("verified_role",true);channel=i.options.getChannel("channel",true);const un=i.options.getRole("unverified_role");s.verifiedRole=role.id;s.unverifiedRole=un?.id||null;s.channel=channel.id;}
      else {role=s.verifiedRole&&i.guild.roles.cache.get(s.verifiedRole);channel=i.channel;}
      if(!role||!channel?.isTextBased())return i.reply({content:"Configure the verified role and a text channel with /verification setup first.",ephemeral:true});
      const me=i.guild.members.me||await i.guild.members.fetchMe().catch(()=>null);
      if(!me?.permissions.has(PermissionsBitField.Flags.ManageRoles)||role.position>=me.roles.highest.position)return i.reply({content:"I need Manage Roles permission and my highest role must be above the verified role (and unverified role).",ephemeral:true});
      if(s.unverifiedRole){const ur=i.guild.roles.cache.get(s.unverifiedRole);if(ur&&ur.position>=me.roles.highest.position)return i.reply({content:"Move my bot role above the unverified role too.",ephemeral:true})}
      s.enabled=true;save(i.guild.id);
      await channel.send(makePanel());
      return i.reply({content:"Verification enabled. CAPTCHA panel posted in <#"+channel.id+">. New joins will receive the unverified role when configured.",ephemeral:true});
    }
    if(i.isButton()&&i.customId==="vg_verify_start"){
      const s=cfg(i.guild.id);if(!s.enabled)return i.reply({content:"Verification is currently unavailable. Please contact server staff.",ephemeral:true});
      const member=await i.guild.members.fetch(i.user.id).catch(()=>null);
      if(!member)return i.reply({content:"Could not find your server membership.",ephemeral:true});
      if(s.verifiedRole&&member.roles.cache.has(s.verifiedRole))return i.reply({content:"You are already verified.",ephemeral:true});
      const key=i.guild.id+":"+i.user.id,now=Date.now(),last=cooldowns.get(key)||0;
      if(now-last<8000)return i.reply({content:"Please wait a few seconds before trying again.",ephemeral:true});
      cooldowns.set(key,now);const q=math();challenges.set(key,{answer:q.answer,expires:now+120000});
      const modal=new ModalBuilder().setCustomId("vg_verify_captcha").setTitle("VOID GUARDIAN CAPTCHA");
      const field=new TextInputBuilder().setCustomId("answer").setLabel("Solve: "+q.question+" = ?").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(3);
      modal.addComponents(new ActionRowBuilder().addComponents(field));
      return i.showModal(modal);
    }
    if(i.isModalSubmit()&&i.customId==="vg_verify_captcha"){
      const s=cfg(i.guild.id),key=i.guild.id+":"+i.user.id,challenge=challenges.get(key);
      if(!s.enabled)return i.reply({content:"Verification is currently disabled.",ephemeral:true});
      if(!challenge||Date.now()>challenge.expires){challenges.delete(key);return i.reply({content:"CAPTCHA expired. Press Verify Account to try again.",ephemeral:true})}
      const answer=i.fields.getTextInputValue("answer").trim();
      if(answer!==challenge.answer){challenges.delete(key);s.failed++;save(i.guild.id);return i.reply({content:"CAPTCHA incorrect. Please start again.",ephemeral:true})}
      challenges.delete(key);const member=await i.guild.members.fetch(i.user.id).catch(()=>null);
      const role=s.verifiedRole&&i.guild.roles.cache.get(s.verifiedRole);
      if(!member||!role)return i.reply({content:"Verification role is missing. Please contact staff.",ephemeral:true});
      const me=i.guild.members.me||await i.guild.members.fetchMe().catch(()=>null);
      if(!me?.permissions.has(PermissionsBitField.Flags.ManageRoles)||role.position>=me.roles.highest.position)return i.reply({content:"The bot cannot assign the verified role. Contact staff.",ephemeral:true});
      try{
        await member.roles.add(role,"VOID GUARDIAN CAPTCHA passed");
        if(s.unverifiedRole&&member.roles.cache.has(s.unverifiedRole))await member.roles.remove(s.unverifiedRole,"VOID GUARDIAN CAPTCHA passed");
        s.success++;save(i.guild.id);await log(i.guild,"<@"+member.id+"> successfully completed CAPTCHA verification.");
        return i.reply({content:"Verification successful. You now have access to the server.",ephemeral:true});
      }catch(e){return i.reply({content:"Role assignment failed. Please contact staff. "+String(e.message).slice(0,120),ephemeral:true})}
    }
  });
}
module.exports={commands,install};
