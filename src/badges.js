import {ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags,escapeMarkdown} from 'discord.js';
import {config} from './config.js';
import {UserError} from './domain.js';
const channelId='1292911416516415592';
const badgeMeta={
 '1524197367325134878':['R','~HC_18~','REKRUT'],
 '1292911416264622202':['KL','~HC_169~','KLUBOWICZ'],
 '1519069368602988817':['K','~HC_153~','KELNER'],
 '1292911416285728789':['S.K','~HC_124~','STARSZY KELNER'],
 '1292911416285728790':['B','~HC_115~','BARMAN'],
 '1519067835769294858':['S.B','~HC_21~','STARSZY BARMAN'],
 '1292911416285728792':['K.C','~HC_48~','KIEROWNIK CLUBU'],
 '1292911416306569307':['KIER','~HC_31~','KIEROWNIK'],
 '1391129116199358545':['M','~HC_6~','MENADŻER'],
 '1292911416323342398':[null,null,null],
 '1292911416323342399':['SZEF','~HC_149~','SZEFOWA']
};
export const badgeRanks=config.ranks.map(rank=>({id:rank.id,name:rank.name,code:badgeMeta[rank.id][0],color:badgeMeta[rank.id][1],label:badgeMeta[rank.id][2]}));
export function badgeFor(member){
 if(!member.roles.cache.has(config.employee))throw new UserError('Generator jest dostępny dla pracowników z rangą Firma Dc.');
 const rank=[...badgeRanks].reverse().find(r=>member.roles.cache.has(r.id));
 if(!rank)throw new UserError('Nie znaleziono skonfigurowanego stanowiska. Skontaktuj się z zarządem.');
 if(!rank.color||!rank.label)throw new UserError('Wzór plakietki dla tego stanowiska nie został jeszcze podany.');
 const clean=member.displayName.replace(/\[[^\]]*\]/g,' ').trim();
 const [first]=clean.split(/\s+/).filter(Boolean);
 if(!first||! /^[\p{L}][\p{L}\p{M}'’-]*$/u.test(first))throw new UserError('Ustaw pseudonim z imieniem na początku, np. Sonic Savage.');
 const name=first,prefix='~p~ 👅 ~HC_56~ Moore Club ~HC_24~👅 ~n~ ~s~';
 return {weekly:null,name,rank:rank.name,description:`/opis ${prefix} [${name}] ~n~ ${rank.color} [${rank.label}]`,nickname:`/zmiennick [${rank.code}] ${first}`};
}
export function badges(db,client,svc,card){
 async function handle(i){
  await i.deferReply({flags:MessageFlags.Ephemeral});
  try{
   const result=badgeFor(await svc.member(i.user.id));
   await i.editReply({embeds:[card({title:'🪪 Twoja plakietka • Moore Club',description:`👤 **Imię:** ${escapeMarkdown(result.name)}\n💼 **Stanowisko:** ${result.rank}`,fields:{'📋 Opis plakietki — skopiuj do gry':'```text\n'+result.description+'\n```','✏️ Zmiana nicku — skopiuj do gry':'```text\n'+result.nickname+'\n```'}})],allowedMentions:{parse:[]}});
  }catch(err){await i.editReply({embeds:[card({title:'🪪 Generator plakietek',description:err instanceof UserError?err.message:'Nie udało się pobrać stanowiska. Spróbuj ponownie.'})]});}
 }
 async function panel(){
  const channel=await client.channels.fetch(channelId);
  const payload={embeds:[card({title:'🪪 MOORE CLUB • GENERATOR PLAKIETEK',description:'🪪 **Twoja plakietka w jednym kliknięciu**\n\nBot sprawdzi Twoje stanowisko i pobierze pierwsze imię z pseudonimu. Otrzymasz **opis plakietki** oraz **komendę zmiany nicku** do skopiowania do gry.\n\n🔒 Dla pracowników z rangą **Firma Dc**. Wynik zobaczysz tylko Ty.'})],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('badges:generate').setLabel('🪪 Wygeneruj moją plakietkę').setStyle(ButtonStyle.Primary))]};
  await db.lock('badges-panel',async()=>{
   const saved=(await db.q("SELECT message_id,channel_id FROM bot_panels WHERE name='badges'")).rows[0];
   if(saved?.channel_id===channel.id){try{await (await channel.messages.fetch(saved.message_id)).edit(payload);return;}catch(err){if(err.code!==10008)throw err;}}
   const m=await channel.send(payload);
   await db.q("INSERT INTO bot_panels(name,channel_id,message_id) VALUES('badges',$1,$2) ON CONFLICT(name) DO UPDATE SET channel_id=$1,message_id=$2",[channel.id,m.id]);
  });
 }
 return {handle,panel};
}

