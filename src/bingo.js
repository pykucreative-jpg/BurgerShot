import {ActionRowBuilder,AttachmentBuilder,ButtonBuilder,ButtonStyle,ChannelType,EmbedBuilder,MessageFlags,PermissionFlagsBits,OverwriteType,StringSelectMenuBuilder} from 'discord.js';
import {config} from './config.js';
import {UserError,formatDate} from './domain.js';
import {renderBingoBoard} from './bingo-board.js';

const ticketName=name=>`bingo-${String(name||'pracownik').replace(/\[[^\]]*\]/g,'').toLocaleLowerCase('pl').replace(/ł/g,'l').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'pracownik'}`;
const access=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.AttachFiles,PermissionFlagsBits.EmbedLinks];
const bingoEvent='swiateczne-2026';
const escapeHtml=value=>String(value||'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const transcriptHtml=(ticket,messages)=>`<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Archiwum Bingo</title><style>body{background:#111;color:#eee;font:15px system-ui,sans-serif;margin:36px;max-width:980px}h1{color:#ff4438}.message{padding:14px 0;border-top:1px solid #3a3a3a}.meta{color:#f7aa45;font-weight:700}.time{color:#999;font-weight:400}pre{white-space:pre-wrap;font:inherit;margin:8px 0}a{color:#74b9ff}</style></head><body><h1>🎱 Moore Club — archiwum Bingo</h1><p><strong>Pracownik:</strong> ${escapeHtml(ticket.user_name)}<br><strong>Ticket:</strong> ${escapeHtml(ticket.channel_name)}<br><strong>Zamknięto:</strong> ${escapeHtml(formatDate(new Date()))}</p>${messages.map(message=>`<section class="message"><div class="meta">${escapeHtml(message.author?.displayName||message.author?.username||'Nieznany użytkownik')} <span class="time">${escapeHtml(formatDate(message.createdAt||message.createdTimestamp))}</span></div><pre>${escapeHtml(message.cleanContent||message.content||'')}</pre>${[...(message.attachments?.values?.()||[])].map(file=>`<a href="${escapeHtml(file.url)}">📎 ${escapeHtml(file.name||'załącznik')}</a>`).join('<br>')}</section>`).join('')}</body></html>`;

export function bingo(db,client,svc,card,{renderBoard=renderBingoBoard}={}){
 const panelPayload={embeds:[card({title:'🎱 MOORE CLUB • BINGO',description:'━━━━━━━━━━━━━━━━━━━━\n\nMasz wykonane zadanie z Bingo? Otwórz prywatne zgłoszenie i wyślij klip albo zdjęcie z numerem zadania.\n\nTicket widzi wyłącznie osoba zgłaszająca oraz Zarząd. Możesz mieć tylko jedno otwarte zgłoszenie.\n\n━━━━━━━━━━━━━━━━━━━━'})],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('bingo:open').setLabel('🎱 Otwórz zgłoszenie Bingo').setStyle(ButtonStyle.Primary))]};
 const completedFor=async userId=>(await db.q('SELECT task_number FROM bingo_completed_tasks WHERE event_key=$1 AND user_id=$2 ORDER BY task_number',[bingoEvent,userId])).rows.map(row=>Number(row.task_number));
 const ticketPayload=async(userId,completed)=>({
  embeds:[card({title:'🎱 ZGŁOSZENIE BINGO',description:`👤 **Pracownik:** <@${userId}>\n\nWyślij klip lub zdjęcie z wykonanym zadaniem i podaj jego **numer**.\n\nZarząd sprawdzi dowód i zaznaczy zaliczone zadanie na Twojej planszy. Tylko Zarząd może zamknąć ticket.\n\n✅ **Zaliczone zadania:** ${completed.length}/15`}),new EmbedBuilder().setImage('attachment://bingo-swiateczne.jpg')],
  files:[new AttachmentBuilder(await renderBoard(completed),{name:'bingo-swiateczne.jpg'})],
  components:[new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('bingo:mark').setPlaceholder('✅ Zarząd: zatwierdź numer zadania').addOptions(Array.from({length:15},(_,index)=>({label:`Zadanie ${index+1}`,value:String(index+1)})))),new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('bingo:close').setLabel('🔒 Zarząd: zamknij').setStyle(ButtonStyle.Danger))],
  allowedMentions:{parse:[]}
 });
 async function panel(){
  const channel=await client.channels.fetch(config.bingoPanelChannel);
  await db.lock('bingo-panel',async()=>{
   const saved=(await db.q("SELECT message_id,channel_id FROM bot_panels WHERE name='bingo' ")).rows[0];
   if(saved&&saved.channel_id===channel.id){try{const message=await channel.messages.fetch(saved.message_id);await message.edit(panelPayload);return;}catch(err){if(err.code!==10008)throw err;}}
   const message=await channel.send(panelPayload);
   await db.q("INSERT INTO bot_panels(name,channel_id,message_id) VALUES('bingo',$1,$2) ON CONFLICT(name) DO UPDATE SET channel_id=$1,message_id=$2",[channel.id,message.id]);
  });
 }
 // Starsze, nadal otwarte tickety otrzymują tę samą planszę bez tworzenia
 // kolejnego kanału ani resetowania wcześniejszych zaliczeń.
 async function ensureBoards(){
  return db.lock('bingo-progress-setup',async()=>{
   const tickets=(await db.q("SELECT channel_id,user_id FROM bingo_tickets WHERE status='open' ORDER BY id")).rows;
   for(const ticket of tickets){
    try{
     await db.lock(`bingo-ticket:${ticket.channel_id}`,async()=>{
     const stillOpen=(await db.q("SELECT user_id FROM bingo_tickets WHERE channel_id=$1 AND status='open'",[ticket.channel_id])).rows[0];
     if(!stillOpen)return;
     const channel=await client.channels.fetch(ticket.channel_id);
     if(!channel?.messages?.fetch||!channel?.send)return;
     let before,current,fullyScanned=false;
     for(let page=0;page<20;page++){
      const messages=[...(await channel.messages.fetch({limit:100,...(before?{before}:{})})).values()];
      current=messages.find(message=>message.author?.id===client.user.id&&message.embeds?.some(embed=>embed.title==='🎱 ZGŁOSZENIE BINGO'));
      if(current)break;
      if(messages.length<100){fullyScanned=true;break;}
      const next=messages.at(-1)?.id;
      if(!next||next===before)break;
      before=next;
     }
     const payload=await ticketPayload(stillOpen.user_id,await completedFor(stillOpen.user_id));
     if(current)await current.edit({...payload,attachments:[]});
     else if(fullyScanned)await channel.send(payload);
     });
    }catch(error){console.error('Bingo plansza',ticket.channel_id,error.code||error.name);}
   }
  });
 }
 async function open(i){
  const member=await svc.member(i.user.id);
  if(!member.roles.cache.has(config.employee))throw new UserError('Zgłoszenie Bingo jest dostępne dla pracowników z rangą Firma DC.');
  return db.lock(`bingo:${i.user.id}`,async()=>{
   const existing=(await db.q("SELECT channel_id FROM bingo_tickets WHERE user_id=$1 AND status='open'",[i.user.id])).rows[0];
   if(existing){
    try{const channel=await client.channels.fetch(existing.channel_id);return {existing:true,channel};}
    catch(err){if(Number(err.code)!==10003)throw err;await db.q("UPDATE bingo_tickets SET status='closed',closed_at=now() WHERE user_id=$1 AND status='open'",[i.user.id]);}
   }
   const guild=await svc.guild();
   const topic=`Moore Club Bingo · zgłoszenie ${i.user.id}`;
   const acceptedTopics=new Set([topic,`BurgerShot Bingo · zgłoszenie ${i.user.id}`]);
   const orphan=[...(await guild.channels.fetch()).values()].find(channel=>channel?.parentId===config.bingoCategory&&acceptedTopics.has(channel.topic));
   if(orphan){
    await orphan.send(await ticketPayload(i.user.id,await completedFor(i.user.id)));
    await db.q("INSERT INTO bingo_tickets(user_id,channel_id,status) VALUES($1,$2,'open') ON CONFLICT(channel_id) DO NOTHING",[i.user.id,orphan.id]);
    return {existing:false,channel:orphan};
   }
   const channel=await guild.channels.create({name:ticketName(member.displayName),topic,type:ChannelType.GuildText,parent:config.bingoCategory,permissionOverwrites:[
    {id:guild.id,type:OverwriteType.Role,deny:[PermissionFlagsBits.ViewChannel]},
    {id:client.user.id,type:OverwriteType.Member,allow:access},
    {id:i.user.id,type:OverwriteType.Member,allow:access},
    {id:config.staff,type:OverwriteType.Role,allow:access}
   ]});
   await channel.send(await ticketPayload(i.user.id,await completedFor(i.user.id)));
   await db.q("INSERT INTO bingo_tickets(user_id,channel_id,status) VALUES($1,$2,'open')",[i.user.id,channel.id]);
   return {existing:false,channel};
  });
 }
 async function history(channel){
  const all=[];let before;
  for(let page=0;page<20;page++){
   const batch=await channel.messages.fetch({limit:100,...(before?{before}:{})});
   const messages=[...batch.values()];if(!messages.length)break;
   all.push(...messages);if(messages.length<100)break;
   before=messages.reduce((oldest,message)=>!oldest||message.createdTimestamp<oldest.createdTimestamp?message:oldest,null).id;
  }
  return all.sort((a,b)=>a.createdTimestamp-b.createdTimestamp);
 }
 async function close(i){
  await svc.authorize(i.user.id);
  await i.deferReply({flags:MessageFlags.Ephemeral});
  return db.lock(`bingo-ticket:${i.channelId}`,async()=>{
  const ticket=(await db.q("SELECT user_id FROM bingo_tickets WHERE channel_id=$1 AND status='open'",[i.channelId])).rows[0];
  if(!ticket)throw new UserError('Ten ticket jest już zamknięty albo nie należy do Bingo.');
  const member=await svc.member(ticket.user_id).catch(()=>null),messages=await history(i.channel);
  const file=new AttachmentBuilder(Buffer.from(transcriptHtml({user_name:member?.displayName||ticket.user_id,channel_name:i.channel.name},messages),'utf8'),{name:`bingo-${i.channel.name}-archiwum.html`});
  const archive=await client.channels.fetch(config.bingoArchiveChannel);
  const closedAt=formatDate(new Date());
  const description=`👤 **Otworzył(a):** <@${ticket.user_id}>\n👤 **Zamknął(a):** <@${i.user.id}>\n📅 **Data zamknięcia:** ${closedAt}\n💬 **Wiadomości:** ${messages.length}\n\nTrwałe archiwum rozmowy znajduje się w załączniku poniżej.`;
  const archiveMessage=await archive.send({embeds:[card({title:'🎱 ARCHIWUM TICKETU BINGO',description})],files:[file],allowedMentions:{parse:[]}});
  const fileUrl=archiveMessage.attachments.first()?.url;
  if(fileUrl)await archiveMessage.edit({embeds:[card({title:'🎱 ARCHIWUM TICKETU BINGO',description:`${description}\n🔗 [Otwórz wpis archiwum](${archiveMessage.url})\n📂 [Otwórz kopię wiadomości](${fileUrl})`})]});
  await db.q("UPDATE bingo_tickets SET status='closed',closed_at=now(),closed_by=$2,archive_channel_id=$3,archive_message_id=$4,archive_url=$5 WHERE channel_id=$1",[i.channelId,i.user.id,archive.id,archiveMessage.id,fileUrl||archiveMessage.url]);
  await i.editReply(`Ticket zamknięty i zarchiwizowany: ${archiveMessage.url}`);
  await i.channel.delete(`Ticket Bingo zamknięty przez ${i.user.id}`);
  });
 }
 async function reportFailure(i,err){
  const channel=await client.channels.fetch(config.logs);
  const code=String(err.code||err.name||'nieznany').slice(0,80),detail=String(err.message||'Brak dodatkowego opisu.').slice(0,1500);
  await channel.send({content:`<@${config.errorAdmin}>`,embeds:[card({title:'⚠️ BŁĄD TICKETU BINGO',description:`👤 **Osoba:** <@${i.user.id}>\n📍 **Kanał panelu:** <#${i.channelId}>\n🔢 **Kod:** ${code}\n💬 **Opis:** ${detail}`})],allowedMentions:{users:[config.errorAdmin],parse:[]}});
 }
 async function handle(i){
  if(!i.customId?.startsWith('bingo:'))return false;
  if(i.customId==='bingo:mark'){
   try{
    await i.deferUpdate();
    await svc.authorize(i.user.id);
    const task=Number(i.values?.[0]);
    if(!Number.isInteger(task)||task<1||task>15)throw new UserError('Wybierz prawidłowy numer zadania od 1 do 15.');
    await db.lock(`bingo-ticket:${i.channelId}`,async()=>{
     const ticket=(await db.q("SELECT user_id FROM bingo_tickets WHERE channel_id=$1 AND status='open'",[i.channelId])).rows[0];
     if(!ticket)throw new UserError('Ten ticket jest już zamknięty albo nie należy do Bingo.');
     const inserted=await db.q('INSERT INTO bingo_completed_tasks(event_key,user_id,task_number,approved_by) VALUES($1,$2,$3,$4) ON CONFLICT(event_key,user_id,task_number) DO NOTHING RETURNING task_number',[bingoEvent,ticket.user_id,task,i.user.id]);
     const completed=await completedFor(ticket.user_id);
     await i.message.edit({...await ticketPayload(ticket.user_id,completed),attachments:[]});
     await i.followUp({flags:MessageFlags.Ephemeral,content:inserted.rows.length?`Zadanie ${task} zostało zatwierdzone i skreślone na planszy.`:`Zadanie ${task} było już zatwierdzone. Plansza została odświeżona.`});
    });
   }catch(err){
    console.error('Bingo zatwierdzenie',err.code||err.name,err.message||'brak opisu');
    const message=err instanceof UserError?err.message:'Nie udało się odświeżyć planszy. Wybierz numer ponownie; zadanie nie zostanie naliczone drugi raz.';
    if(i.deferred||i.replied)await i.followUp({flags:MessageFlags.Ephemeral,content:message}).catch(()=>{});
    else await i.reply({flags:MessageFlags.Ephemeral,content:message}).catch(()=>{});
   }
   return true;
  }
  try{
   if(i.customId==='bingo:open'){
    await i.deferReply({flags:MessageFlags.Ephemeral});
    const result=await open(i);
    await i.editReply(result.existing?`Masz już otwarty ticket: <#${result.channel.id}>`:`Gotowe — Twój prywatny ticket: <#${result.channel.id}>`);
   }else if(i.customId==='bingo:close')await close(i);
   else throw new UserError('Nieznana akcja Bingo.');
  }catch(err){
   console.error('Bingo ticket',err.code||err.name,err.message||'brak opisu');
   await reportFailure(i,err).catch(logError=>console.error('Bingo log błędu',logError.code||logError.name));
   const message=err instanceof UserError?err.message:[50001,50013].includes(err.code)?'Bot nie może utworzyć kanału w kategorii Bingo. Nadaj mu tam: Wyświetlanie kanału oraz Zarządzanie kanałami.':err.code==='42P01'?'Baza danych bota nie została jeszcze zaktualizowana. Poczekaj na ponowne uruchomienie usługi.':`Nie udało się obsłużyć zgłoszenia Bingo (kod ${err.code||err.name||'nieznany'}).`;
   if(i.deferred)await i.editReply(message).catch(()=>{});else await i.reply({flags:MessageFlags.Ephemeral,content:message}).catch(()=>{});
  }
  return true;
 }
 return {panel,handle,ensureBoards};
}

export {ticketName};

