import {ingestWebhookLog,ingestDismissalLog,trackActivityLog,processWebhookLogs,matchBestEmployee} from './webhook-logs.js';
import {ingestCourseLog,processCourseLogs} from './course-wheel.js';
import {previewRewards,rewardReport,payReward} from './rewards.js';
import {badges} from './badges.js';
import {bulkDismiss} from './bulk-dismiss.js';
import {bingo} from './bingo.js';
import {medicSets} from './medic-sets.js';
import {mechanicDeliveries} from './mechanic-deliveries.js';
import {Client,GatewayIntentBits,Events,SlashCommandBuilder,EmbedBuilder,MessageFlags,escapeMarkdown,ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder} from 'discord.js';
import {config,labels} from './config.js';
import {UserError,parseLeaveDate,formatDate,text} from './domain.js';
import {DateTime} from 'luxon';
import {fileURLToPath} from 'node:url';
export const makeClient=()=>new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent],allowedMentions:{parse:[]}});
const brandAvatar='https://raw.githubusercontent.com/pykucreative-jpg/BurgerShot/main/public/moore-club-logo.jpg';
const companyRulesGraphicPath=fileURLToPath(new URL('../public/regulamin-firmy.jpg',import.meta.url));
const mechanicCommand=()=>new SlashCommandBuilder().setName('mechanik').setDescription('🔧 Zapisz dostawę mechanika').setDMPermission(false)
 .addUserOption(option=>option.setName('dostarczyl').setDescription('Osoba dostarczająca').setRequired(true))
 .addIntegerOption(option=>option.setName('ile').setDescription('Liczba dostarczonych części').setMinValue(1).setMaxValue(10000).setRequired(true))
 .addUserOption(option=>option.setName('pomogl').setDescription('Osoba pomagająca'))
 .addUserOption(option=>option.setName('pomocnik_2').setDescription('Druga osoba pomagająca'))
 .addUserOption(option=>option.setName('pomocnik_3').setDescription('Trzecia osoba pomagająca'))
 .addStringOption(option=>option.setName('odebral').setDescription('Imię i nazwisko odbiorcy').setMaxLength(100))
 .addAttachmentOption(option=>option.setName('dowod').setDescription('Opcjonalnie: zdjęcie dowodu osobistego'));
const pdCommand=()=>new SlashCommandBuilder().setName('pd').setDescription('🚓 Zapisz dostawę dla PD').setDMPermission(false)
 .addUserOption(option=>option.setName('dostarczyl').setDescription('Osoba dostarczająca').setRequired(true))
 .addStringOption(option=>option.setName('odebral').setDescription('Imię i nazwisko odbiorcy').setMaxLength(100).setRequired(true))
 .addUserOption(option=>option.setName('pomogl').setDescription('Osoba pomagająca'))
 .addUserOption(option=>option.setName('pomocnik_2').setDescription('Druga osoba pomagająca'))
 .addUserOption(option=>option.setName('pomocnik_3').setDescription('Trzecia osoba pomagająca'))
 .addAttachmentOption(option=>option.setName('dowod').setDescription('Opcjonalnie: zdjęcie dowodu osobistego'));
const taxiCommand=()=>new SlashCommandBuilder().setName('taxi').setDescription('🚕 Zapisz dostawę dla Taxi').setDMPermission(false)
 .addUserOption(option=>option.setName('kto').setDescription('Osoba dostarczająca').setRequired(true))
 .addStringOption(option=>option.setName('lodowka').setDescription('Miejsce dostawy').setRequired(true).addChoices({name:'🧊 Lodówka',value:'Lodówka'}))
 .addUserOption(option=>option.setName('pomagal').setDescription('Osoba pomagająca'));
export const isImportantLog=log=>log.status==='failed'&&!['urlop','zdejmijurlop'].includes(log.category);
export function card(result){const e=new EmbedBuilder().setColor(result.color||0xD622BD).setAuthor({name:'MOORE CLUB • STAFF OFFICE'}).setTitle(result.title||'Moore Club').setThumbnail(brandAvatar).setFooter({text:'Moore Club'});if(result.description)e.setDescription(result.description.slice(0,4000));if(result.fields)e.addFields(Object.entries(result.fields).map(([name,value])=>({name,value:String(value||'—').slice(0,1024),inline:false})));return e;}
const imageAttachment=attachment=>attachment&&(/\.(?:avif|gif|jpe?g|png|webp)$/i.test(attachment.name||'')||String(attachment.contentType||'').startsWith('image/'));
const proofFile=proof=>{
 const extension=(String(proof?.name||'').match(/\.(?:avif|gif|jpe?g|png|webp)$/i)||['.png'])[0].toLowerCase();
 return {attachment:proof.url,name:`dowod-osobisty${extension}`};
};
const deliveryMessage=({title,description,proof})=>{
 const embed=card({title,description});
 const file=proof&&imageAttachment(proof)?proofFile(proof):null;
 // Obraz należący do embedu Discord pokazuje pod treścią, zamiast nad kartą.
 if(file)embed.setImage(`attachment://${file.name}`);
 return {embeds:[embed],files:file?[file]:[]};
};
export const mechanicMessage=({description,proof})=>deliveryMessage({title:'🔧 DOSTAWA MECHANIKA',description,proof});
export const leaveTemplate='🌴 WZÓR URLOPU\n\nKto: imię i nazwisko\nOd kiedy: data i miesiąc\nDo kiedy: data i miesiąc\nPowód:';
export const shouldSendLeaveTemplate=message=>String(message.channelId)===config.leaveNoticeChannel&&!message.author?.bot&&!message.webhookId;
export const onboardingTemplate='💜 **START W MOORE CLUB**\nWyślij: **`.`** • ustaw nick na **imię i nazwisko IC**.\nDołącz do firmowego **OneSide**: [kliknij tutaj](https://discord.gg/rGTUEfSuTE).\n\nPo zatrudnieniu zapoznaj się z kanałami:\n<#1292911416516415589>\n<#1567885754305093672>\n<#1292911416516415592>\n\nDołącz na radio: <#1567476486078730390> 📻';
export const shouldSendOnboardingTemplate=message=>String(message.channelId)===config.onboardingNoticeChannel&&!message.author?.bot&&!message.webhookId;
export const onboardingMessage=()=>({content:onboardingTemplate,flags:MessageFlags.SuppressEmbeds,allowedMentions:{parse:[]}});
export const deliveryReminderTemplates={
 [config.deliveriesChannel]:'🚚 **PRZYPOMNIENIE DOSTAW**\nUżyj: `/dostawy` • dziennie: **100 zestawów**.',
 '1558936138972930150':'🍟 **PRZYPOMNIENIE ZESTAWÓW**\nUżyj: `/zestawy` • maksymalnie: **5 zestawów dziennie na osobę z listy medyków**.\nKażdy medyk musi okazać dowód osobisty.',
 [config.mechanicDeliveriesChannel]:'🔧 **PRZYPOMNIENIE DOSTAW MECHANIKA**\nUżyj: `/mechanik` • dziennie: **30 zestawów**.',
 [config.pdDeliveriesChannel]:'🚓 **PRZYPOMNIENIE DOSTAW PD**\nUżyj: `/pd` • dziennie: **100 zestawów**.'
};
export const deliveryReminderFor=message=>!message.author?.bot&&!message.webhookId?deliveryReminderTemplates[String(message.channelId)]||null:null;
const deliveryReminderChannels={zestawy:config.medicSetsChannel,dostawy:config.deliveriesChannel,mechanik:config.mechanicDeliveriesChannel,pd:config.pdDeliveriesChannel};
export const deliveryReminderAfterCommand=({commandName,channelId})=>deliveryReminderChannels[commandName]===String(channelId)?deliveryReminderTemplates[String(channelId)]||null:null;
export const isCurrentDeliveryReminder=(message,content,botId)=>message?.author?.id===botId&&message.content===content;
export const legacyBusinessCommands=new Set(['lista','zestawy','dostawy','mechanik','pd','taxi','kolo','info','ranking','reset','nagrody','wyplac']);
export const isCourseReminderTitle=title=>['🍔 EKIPA BURGERSHOT — CZAS NA KURSY!','💜 EKIPA MOORE CLUB — CZAS NA KURSY!'].includes(title);
export const currentNotificationTitle=title=>String(title||'').replace(/burger\s*shot/gi,'Moore Club');
export const companyPartnershipAnnouncement='Dzięki współpracy z EMS, LSC i PD rozwijamy Moore Club oraz zapewniamy ekipie dodatkowe korzyści. 🍔\n\n━━━━━━━━━━━━━━━━━━━━\n\n__**🚑 EMS × Moore Club**__\n\n• Dostarczamy **100 zestawów dziennie**.\n• Darmowe leczenie u Basi.\n• U pozostałych medyków płacimy tylko **5% kosztów leczenia**.\n• Tańsze apteczki dla firmy.\n\n━━━━━━━━━━━━━━━━━━━━\n\n__**🚗 LSC × Moore Club**__\n\n• Dostarczamy **210 zestawów tygodniowo**\n*(30 zestawów dziennie).*\n• Otrzymujemy zniżki na FT.\n• Dostęp do dodatków i udogodnień dla pojazdów.\n\n━━━━━━━━━━━━━━━━━━━━\n\n__**🚓 PD × Moore Club**__\n\n• Dostarczamy **100 zestawów dziennie**.\n• PD opłaca zamówienia.\n• Środki przeznaczamy na konkursy i nagrody dla pracowników.\n\n━━━━━━━━━━━━━━━━━━━━\n\n__**Dzięki tym współpracom możemy dalej rozwijać firmę i organizować więcej nagród dla całej ekipy.**__ ❤️\n\n**Dziękujemy za zaangażowanie!**';
export const companyPartnershipMessage=()=>({embeds:[card({title:'📢 WSPÓŁPRACE FIRMOWE',description:companyPartnershipAnnouncement})],allowedMentions:{parse:[]}});
export const companyRulesFields=[
 ['📌 ZARZĄD I ODPOWIEDZIALNOŚĆ • 1–4','**1. Odpowiedzialność zarządu**\nZarząd reaguje na niewłaściwe zachowanie pracowników. Pracownicy są wizytówką firmy, dlatego zarząd odpowiada za swój personel, jego dobór oraz bieżące monitorowanie pracy.\n\n**2. Składki firmowe**\nWłaściciel terminowo opłaca cotygodniowe składki wymagane przez Opiekuna Firm. Brak wpłaty w wyznaczonym terminie może skutkować zamknięciem firmy.\n\n**3. Reakcja na naruszenia**\nOpiekunowie Firm mogą nakładać kary finansowe za łamanie regulaminu oraz odebrać firmę przy braku odpowiedniej reakcji zarządu. Firma może zostać odebrana także wtedy, gdy działa nieaktywnie lub nie prowadzi działalności.\n\n**4. Aktywny zarząd**\nKażda firma musi posiadać aktywny zarząd odpowiedzialny za prawidłowe funkcjonowanie, porządek i dyscyplinę wśród pracowników.'],
 ['📌 ZARZĄD I ODPOWIEDZIALNOŚĆ • 5–6','**5. Działalność przestępcza**\nWłaściciel i zarząd uczestniczący w działalności przestępczej — m.in. flarach, handlu narkotykami czy przejmowaniu stref — robią to na własną odpowiedzialność. Interwencja LSPD może skutkować działaniami wobec firmy, również jej zamknięciem.\n\n**6. Środki firmowe**\nWypłacanie środków z konta firmowego na rzecz organizacji odbywa się na ryzyko właściciela i zarządu. Dochodzenie LSPD w tej sprawie może doprowadzić do zamknięcia firmy.'],
 ['📌 ZARZĄD I ODPOWIEDZIALNOŚĆ • 7–8','**7. Bezpieczeństwo firmy**\nFirma może zostać zamknięta, jeśli LSPD uzna ją za miejsce spotkań osób związanych z działalnością przestępczą albo jeśli regularnie dochodzi tam do incydentów z użyciem broni przez pracowników.\n\n**8. Zmiany w zarządzie**\nPrzez pierwsze 30 dni od otwarcia firmy zarząd można zmieniać według uznania. Po tym czasie każda nowa osoba w zarządzie musi zostać ustalona z Opiekunem Firm lub Sparkyim oraz posiadać najwyższy stopień przed rangą zarządową. W nagłych sytuacjach, np. przy rezygnacji całego zarządu, możliwy jest awans mimo braku wymaganej rangi.'],
 ['📋 KADRA I ORGANIZACJA • 9–13','**9. Black lista**\nZakazane jest nadawanie black list bez powodu. Każda black lista musi być przemyślana i potwierdzona klipem.\n\n**10. Warunki awansu**\nNie wolno awansować pracownika, który nie wykonał wymaganej liczby kursów.\n\n**11. Tempo awansów**\nPracownika można awansować maksymalnie o jeden stopień tygodniowo. Wyjątkiem jest Pracownik Tygodnia.\n\n**12. Limit zatrudnienia**\nMaksymalna liczba pracowników firmy wynosi **100 osób**.\n\n**13. Uczciwa konkurencja**\nZabrania się promowania firmy na terenie innych firm oraz nakłaniania pracowników konkurencji do zmiany pracy przez łapówki, korzyści materialne lub inne formy zachęty. Aktywność firmy należy budować dobrą organizacją i prowadzeniem działalności.'],
 ['🛡️ KULTURA I BEZPIECZEŃSTWO • 14–18','**14. Wygląd pracownika**\nZakazane są mocne tatuaże na twarzy. Dopuszczalne są wyłącznie drobne, pojedyncze tatuaże.\n\n**15. Kultura osobista**\nKażdy pracownik na terenie firmy ma obowiązek zachować kulturę.\n\n**16. Przedmioty zabronione**\nNa teren lokalu nie wolno wnosić ani posiadać broni, narkotyków, kajdanek ani innych przedmiotów mogących służyć działalności przestępczej. Wyjątkiem są osoby z ważną licencją na broń, które noszą ją na własną odpowiedzialność. Właściciel i zarząd mogą przeprowadzić kontrolę pracownika, odebrać zabronione przedmioty oraz przekazać je LSPD.\n\n**17. Sprawy crime**\nNa terenie firmy obowiązuje całkowity zakaz omawiania spraw związanych z crime.\n\n**18. Spotkania grup przestępczych**\nZabrania się organizowania spotkań grup przestępczych na terenie firmy.']
];
export const companyRulesMessage=()=>({files:[{attachment:companyRulesGraphicPath,name:'regulamin-burgershot.jpg'}],allowedMentions:{parse:[]}});
export const commandPreviews=()=>[
 ['zatrudnij','💜 Witamy w Moore Club!','@Pracownik dołącza do naszego zespołu. Miło Cię widzieć! 🍟'],['plus','🌟 Dobra robota!','@Pracownik, dziękujemy za zaangażowanie! 🤍'],['minus','⚠️ Ostrzeżenie pracownicze','@Pracownik otrzymuje minus. Drugi minus oznacza zwolnienie i usunięcie z serwera.'],['awans','✨ Pora na kolejny krok!','@Pracownik awansuje. Gratulujemy! 🍔'],['degrad','📋 Zmiana stanowiska','@Pracownik przechodzi na niższe stanowisko.'],['zwolnij','📋 Zakończenie współpracy','Jan Kowalski został(a) zwolniony/a. Odebrano rangi i usunięto osobę z serwera.'],['urlop','🌴 Czas na odpoczynek!','@Pracownik, Twój urlop został zatwierdzony. Odpocznij i wracaj z nową energią! ☀️'],['zdejmijurlop','🌸 Witamy z powrotem!','@Pracownik, Twój urlop został zakończony ręcznie. Zapraszamy do pracy! 🍟'],['urlopy','🌴 Urlopy aktualnie','Osoby na urlopie — 2\n\n1. @Pracownik — do 15.11.2026, 14:00\n2. @Pracownik — bezterminowo'],['kolo','🎡 Losowanie nagrody za kursy','@Pracownik zakręca kołem…\n🎁 Wylosowano: Aparat'],['info','📚 Kursy w tym tygodniu','Łącznie — 55\n\nPoniedziałek — 55\nWtorek — 0\nŚroda — 0'],['ranking','🏆 Ranking kursów','1. @Pracownik — 21 kursów\n2. @Pracownik — 10 kursów'],['wyplac','💰 Wypłata nagród','Wybrano nagrodę do wypłaty dla pracownika.'],['reset','↺ Kursy wyzerowane','Wyzerowano kursy. Dostępne losowania i historia nagród pozostały bez zmian.'],['nagrody','💰 Nagrody Moore Club','Lista nagród oczekujących na wypłatę.'],['lista','🍔 Lista medyków','🟢 01. Alejandro Restrepo · 0 / 5'],['zestawy','🍟 Wydano zestawy','Medyk: Alejandro Restrepo\nWydano: 1 zestaw\nDzisiaj: 1 / 5'],['dostawy','🍔 Dostawa medyczna','Kto dostarczył: @Zarząd\nKto pomógł: @Pracownik\nKto odebrał: Alejandro Restrepo\nData: 13.10.2026, 18:42'],['taxi','🚕 Dostawa Taxi','Kto dostarczył: @Pracownik\nKto pomógł: @Pracownik\nDostarczono do: Lodówka\nData: 13.10.2026, 18:42'],['mechanik','🔧 Dostawa mechanika','Kto dostarczył: @Pracownik\nDostarczono: 12\nPozostało: 198 / 210']
].filter(([command])=>command!=='taxi').map(([command,title,description])=>card({title:`/${command} • ${title}`,description:`**Podgląd powiadomienia z komendy /${command}**\n\n${description}`,art:['plus','minus','urlop','zwolnij'].includes(command)?command:undefined}));
function builtInCommands(hidden=false){
 const base=(name)=>new SlashCommandBuilder().setName(name).setDescription(labels[name]).setDMPermission(false).addUserOption(o=>o.setName('osoba').setDescription('Pracownik').setRequired(true));
 return [new SlashCommandBuilder().setName('komenda').setDescription('Widoczność komend kadrowych — U/P').setDMPermission(false).addStringOption(o=>o.setName('tryb').setDescription('U — ukryj, P — pokaż').setRequired(true).addChoices({name:'U — ukryj',value:'U'},{name:'P — pokaż',value:'P'})),new SlashCommandBuilder().setName('kolo').setDescription('🎡 Losowanie nagrody za kursy').setDMPermission(false),new SlashCommandBuilder().setName('info').setDescription('📚 Kursy z bieżącego tygodnia').setDMPermission(false),new SlashCommandBuilder().setName('ranking').setDescription('🏆 Ranking aktualnych kursów').setDMPermission(false),new SlashCommandBuilder().setName('urlopy').setDescription('🌴 Sprawdź osoby na urlopie').setDMPermission(false),new SlashCommandBuilder().setName('wyplac').setDescription('💰 Rozlicz pojedynczą nagrodę').setDMPermission(false).addIntegerOption(o=>o.setName('strona').setDescription('Strona listy wypłat').setMinValue(1)),new SlashCommandBuilder().setName('reset').setDescription('↺ Wyzeruj kursy wszystkich pracowników').setDMPermission(false),new SlashCommandBuilder().setName('nagrody').setDescription('💰 Podgląd nagród przed niedzielnym zestawieniem').setDMPermission(false).addIntegerOption(o=>o.setName('strona').setDescription('Strona listy nagród').setMinValue(1)),new SlashCommandBuilder().setName('lista').setDescription('🍔 Zarządzaj listą medyków').setDMPermission(false).addStringOption(o=>o.setName('akcja').setDescription('Co chcesz zrobić').setRequired(true).addChoices({name:'Dodaj osobę',value:'dodaj'},{name:'Edytuj osobę',value:'edytuj'},{name:'Usuń osobę',value:'usun'},{name:'Pokaż listę',value:'pokaz'})).addStringOption(o=>o.setName('osoba').setDescription('Imię i nazwisko medyka').setAutocomplete(true)).addStringOption(o=>o.setName('nowa_nazwa').setDescription('Nowe imię i nazwisko przy edycji')),new SlashCommandBuilder().setName('zestawy').setDescription('🍟 Wydaj zestawy medykowi').setDMPermission(false).addStringOption(o=>o.setName('osoba').setDescription('Wybierz medyka z listy').setAutocomplete(true).setRequired(true)).addIntegerOption(o=>o.setName('ilosc').setDescription('Liczba zestawów').setMinValue(1).setMaxValue(5).setRequired(true)),new SlashCommandBuilder().setName('dostawy').setDescription('🚚 Zapisz dostawę medyczną').setDMPermission(false).addUserOption(o=>o.setName('dostarczyl').setDescription('Osoba z Zarządu').setRequired(true)).addUserOption(o=>o.setName('pomogl').setDescription('Pracownik Firma DC').setRequired(true)).addStringOption(o=>o.setName('odebral').setDescription('Medyk odbierający dostawę').setAutocomplete(true).setRequired(true)).addUserOption(o=>o.setName('pomocnik_2').setDescription('Dodatkowy pracownik Firma DC')).addUserOption(o=>o.setName('pomocnik_3').setDescription('Dodatkowy pracownik Firma DC')).addUserOption(o=>o.setName('pomocnik_4').setDescription('Dodatkowy pracownik Firma DC')),mechanicCommand(),pdCommand(),taxiCommand(),new SlashCommandBuilder().setName('wiadomosc').setDescription('💬 Wyślij zwykłą wiadomość bota').setDMPermission(false).addStringOption(o=>o.setName('tresc').setDescription('Treść wiadomości').setMinLength(1).setMaxLength(2000).setRequired(true)),new SlashCommandBuilder().setName('kontrolne').setDescription('🔒 Prywatny podgląd komunikatów bota').setDMPermission(false),new SlashCommandBuilder().setName('zwolnij').setDescription('📋 Zwolnij jedną lub wiele osób').setDMPermission(false).addStringOption(o=>o.setName('osoby').setDescription('Oznaczenia @osób lub ID oddzielone spacją — maks. 20').setMaxLength(1000).setRequired(true)).addStringOption(o=>o.setName('powod').setDescription('Wspólny powód zwolnienia').setMaxLength(1000).setRequired(true)),base('zatrudnij').addStringOption(o=>o.setName('imie_i_nazwisko_ic').setDescription('Opcjonalnie — bez podania zachowamy pseudonim').setMaxLength(32)),...['plus','minus','awans','degrad','zdejmijurlop'].map(name=>base(name).addStringOption(o=>o.setName('powod').setDescription('Powód').setMaxLength(1000).setRequired(true))),base('urlop').addStringOption(o=>o.setName('do_kiedy').setDescription('DD.MM — bieżący rok, do końca dnia').setRequired(true))].map(c=>c.toJSON()).filter(c=>!hidden||!['awans','degrad','urlop','zdejmijurlop','zwolnij'].includes(c.name));
}
export function commands(hidden=false){
 const result=builtInCommands(hidden);
 const option=result.find(command=>command.name==='urlop')?.options?.find(item=>item.name==='do_kiedy');
 if(option){option.required=false;option.description='Opcjonalnie — DD.MM, bieżący rok';}
 return result.filter(command=>command.name!=='taxi'&&(config.legacyBusinessFeatures||!legacyBusinessCommands.has(command.name)));
}
export function bot(db,client,svc,env){
 let processingIncoming=false,incomingAgain=false;
 const processIncoming=async({dismissalsOnly=false}={})=>{
  if(!config.automatedLogActions&&!config.automatedDismissalLogs&&!config.automatedActivityLogs)return;
  if(processingIncoming){incomingAgain=true;return;}
  processingIncoming=true;
  try{do{
   incomingAgain=false;
   await processWebhookLogs(db,svc,{dismissalsOnly});
   if(config.automatedLogActions){await processCourseLogs(db,svc);await svc.refreshCoursePresence();}
   await deliveries();
  }while(incomingAgain);}finally{processingIncoming=false;}
 };
 const ingestIncoming=async message=>{
  if(config.automatedLogActions){const [personnel,course]=await Promise.all([ingestWebhookLog(db,message,env.guildId),ingestCourseLog(db,message,env.guildId)]);if(personnel||course)await processIncoming();return;}
  const [dismissal,activity]=await Promise.all([config.automatedDismissalLogs?ingestDismissalLog(db,message,env.guildId):false,config.automatedActivityLogs?trackActivityLog(message,env.guildId,svc):false]);
  if(dismissal)await processIncoming({dismissalsOnly:true});
  if(activity)await svc.refreshCoursePresence();
 };
 client.on(Events.MessageCreate,m=>{
  ingestIncoming(m).catch(err=>console.error('Obsługa nowego logu',err.code||err.name));
  if(shouldSendLeaveTemplate(m))m.channel.send({content:leaveTemplate,allowedMentions:{parse:[]}}).catch(err=>console.error('Nie wysłano wzoru urlopu',err.code||err.name));
  if(config.legacyBusinessFeatures&&shouldSendOnboardingTemplate(m))m.channel.send(onboardingMessage()).catch(err=>console.error('Nie wysłano instrukcji startowej',err.code||err.name));
  const deliveryReminder=config.legacyBusinessFeatures?deliveryReminderFor(m):null;
  if(deliveryReminder)m.channel.send({content:deliveryReminder,allowedMentions:{parse:[]}}).catch(err=>console.error('Nie wysłano przypomnienia dostawy',err.code||err.name));
 });
 const sendDeliveryReminderAfterCommand=async interaction=>{
  if(!config.legacyBusinessFeatures)return;
  const reminder=deliveryReminderAfterCommand(interaction);
  if(!reminder||!interaction.channel?.isTextBased?.())return;
  try{await interaction.channel.send({content:reminder,allowedMentions:{parse:[]}});}catch(err){console.error('Nie wysłano przypomnienia po komendzie dostawy',err.code||err.name);}
 };
 client.on(Events.MessageUpdate,(_,m)=>{if(!m.partial)ingestIncoming(m).catch(err=>console.error('Obsługa aktualizacji logu',err.code||err.name));});
 const destination=(kind,fallback,required=false)=>{const id=config.actionChannels[kind];if(!id&&required)throw new UserError('Kanał dla tego działania nie jest jeszcze skonfigurowany.');return id||fallback;};
 const publish=async(kind,payload,fallback,required=false)=>{const channel=await client.channels.fetch(destination(kind,fallback,required));const {art,...message}=payload;await channel.send({...message,allowedMentions:{parse:[]}});};
 const badgeGenerator=badges(db,client,svc,card);
 const bingoTickets=bingo(db,client,svc,card);
 const medicSetManager=medicSets(db,client,svc,card);
 const mechanicDelivery=mechanicDeliveries(db,svc);
 const postDailyDeliveryRoster=async roster=>{
  const channel=await client.channels.fetch(config.dailyDeliveryRosterChannel);
  if(!channel?.isTextBased?.())throw new Error('Kanał pracowników nie obsługuje wiadomości.');
  const guild=await svc.guild();
  let members=guild.members.cache;
  try{members=await guild.members.fetch();}catch{}
  const employees=(await db.q("SELECT user_id,ic_name FROM employees WHERE status='active'")).rows;
  const resolve=name=>{
   try{const id=matchBestEmployee(name,members,employees);return id?{id,label:`<@${id}>`}:{id:null,label:`**${escapeMarkdown(name)}**`};}
   catch{return {id:null,label:`**${escapeMarkdown(name)}**`};}
  };
  const people=[resolve(roster.fridge),resolve(roster.deliveries)];
  const users=people.map(person=>person.id).filter(Boolean);
  const date=String(roster.day).split('-').reverse().join('.');
  await channel.send({content:users.map(id=>`<@${id}>`).join(' ')||undefined,embeds:[card({title:'🎲 DZISIEJSZY PRZYDZIAŁ • LODÓWKA I DOSTAWY',description:`👥 **Wyznaczone osoby:** ${people.map(person=>person.label).join(', ')}\n\n🧊 **Zadanie:** wspólnie uzupełniacie lodówkę i realizujecie dostawy.\n📅 **Data:** ${date}`})],allowedMentions:{users,parse:[]}});
 };
 const suppressOnboardingInviteEmbeds=async()=>{
  const channel=await client.channels.fetch(config.onboardingNoticeChannel);
  if(!channel?.isTextBased?.()||!channel.messages?.fetch)return;
  const messages=await channel.messages.fetch({limit:50});
  for(const message of messages.values()){
   if(message.author?.id!==client.user?.id||!['🍔 **START W BURGERSHOT**','💜 **START W MOORE CLUB**'].some(prefix=>message.content?.startsWith(prefix))||!message.embeds.length)continue;
   await message.suppressEmbeds(true);
  }
 };
 const sendOneOffChatMessage=async()=>{
  const marker='one_off_chat_message_2026_11_08';
  if((await db.q('SELECT 1 FROM bot_settings WHERE key=$1',[marker])).rows.length)return false;
  const channel=await client.channels.fetch('1502336289339478138');
  await channel.send({content:'😔 Przestańcie mnie obrażać zaprogramował mnie mój właściciel ja też mam uczucia jebać was w imię zasad skur... 🍔🤖💔',allowedMentions:{parse:[]}});
  await db.q("INSERT INTO bot_settings(key,value) VALUES($1,'done') ON CONFLICT(key) DO NOTHING",[marker]);
  return true;
 };
 const sendCompanyPartnershipAnnouncement=async()=>{
  const marker='company_partnership_announcement_2026_11_14';
  if((await db.q('SELECT 1 FROM bot_settings WHERE key=$1',[marker])).rows.length)return false;
  const channel=await client.channels.fetch('1567885754305093672');
  await channel.send(companyPartnershipMessage());
  await db.q("INSERT INTO bot_settings(key,value) VALUES($1,'done') ON CONFLICT(key) DO NOTHING",[marker]);
  return true;
 };
 const ensureDeliveryReminders=async()=>{
  let sent=0;
  for(const [channelId,content] of Object.entries(deliveryReminderTemplates)){
   const marker=`delivery-reminder-seed-moore-club-2026-11-30:${channelId}`;
   if((await db.q('SELECT 1 FROM bot_settings WHERE key=$1',[marker])).rows.length)continue;
   try{
    const channel=await client.channels.fetch(channelId);
    if(!channel?.isTextBased?.()||!channel.messages?.fetch)throw new Error('Kanał nie obsługuje wiadomości.');
    const latest=(await channel.messages.fetch({limit:1})).first();
    if(!isCurrentDeliveryReminder(latest,content,client.user?.id)){await channel.send({content,allowedMentions:{parse:[]}});sent++;}
    await db.q("INSERT INTO bot_settings(key,value) VALUES($1,'done') ON CONFLICT(key) DO NOTHING",[marker]);
   }catch(err){console.error('Nie wysłano początkowego przypomnienia dostawy',channelId,err.code||err.name);}
  }
  return sent;
 };
 const sendCompanyRules=async()=>{
  const marker='company_rules_single_card_2026_11_14';
  if((await db.q('SELECT 1 FROM bot_settings WHERE key=$1',[marker])).rows.length)return false;
  const channel=await client.channels.fetch('1292911416516415589');
  await channel.send(companyRulesMessage());
  await db.q("INSERT INTO bot_settings(key,value) VALUES($1,'done') ON CONFLICT(key) DO NOTHING",[marker]);
  return true;
 };
 const consolidateCompanyRulesMessage=async()=>{
  const marker='company_rules_single_card_2026_11_14';
  if((await db.q('SELECT 1 FROM bot_settings WHERE key=$1',[marker])).rows.length)return false;
  const channel=await client.channels.fetch('1292911416516415589');
  if(!channel?.isTextBased?.()||!channel.messages?.fetch)return false;
  let before,legacyMessage,currentMessage;
  do{
   const messages=await channel.messages.fetch({limit:100,...(before?{before}:{})});
   for(const message of messages.values()){
    if(message.author?.id!==client.user?.id)continue;
    if(message.embeds.some(embed=>embed.title==='📌 REGULAMIN FIRMY • 1/3')){legacyMessage=message;break;}
    if(message.embeds.some(embed=>embed.title==='📌 REGULAMIN FIRMY'))currentMessage??=message;
   }
   if(legacyMessage||messages.size<100)break;
   before=messages.last()?.id;
  }while(before);
  if(legacyMessage)await legacyMessage.edit(companyRulesMessage());
  if(!legacyMessage&&!currentMessage)return false;
  await db.q("INSERT INTO bot_settings(key,value) VALUES($1,'done') ON CONFLICT(key) DO NOTHING",[marker]);
  return Boolean(legacyMessage);
 };
 const repairCompanyRulesGraphic=async()=>{
  const marker='company_rules_graphic_2026_11_14';
  if((await db.q('SELECT 1 FROM bot_settings WHERE key=$1',[marker])).rows.length)return false;
  const channel=await client.channels.fetch('1292911416516415589');
  if(!channel?.isTextBased?.()||!channel.messages?.fetch)return false;
  let before,sourceMessage,graphicMessage;
  for(let page=0;page<5;page++){
   const messages=await channel.messages.fetch({limit:100,...(before?{before}:{})});
   for(const message of messages.values()){
    if(message.author?.id!==client.user?.id)continue;
    if(message.attachments.some(attachment=>attachment.name==='regulamin-burgershot.jpg')){graphicMessage=message;break;}
    if(message.embeds.some(embed=>embed.title?.startsWith('📌 REGULAMIN FIRMY')))sourceMessage??=message;
   }
   if(graphicMessage||sourceMessage||messages.size<100)break;
   before=messages.last()?.id;
   if(!before)break;
  }
  if(sourceMessage)await sourceMessage.edit({content:'',embeds:[],...companyRulesMessage()});
  else if(!graphicMessage)await channel.send(companyRulesMessage());
  await db.q("INSERT INTO bot_settings(key,value) VALUES($1,'done') ON CONFLICT(key) DO NOTHING",[marker]);
  return Boolean(sourceMessage||!graphicMessage);
 };
 const repairMechanicProofLayouts=async()=>{
  const guild=await svc.guild();
  const allChannels=await guild.channels.fetch();
  const ids=[...allChannels.values()].filter(channel=>channel?.isTextBased?.()&&channel.messages?.fetch).map(channel=>channel.id);
  for(const id of [...new Set(ids)]){
   let channel;
   try{channel=await client.channels.fetch(id);}catch{continue;}
   if(!channel?.isTextBased?.()||!channel.messages?.fetch)continue;
   let messages;
   try{messages=await channel.messages.fetch({limit:100});}catch{continue;}
   for(const message of messages.values()){
    const embed=message.embeds.find(item=>item.title?.includes('DOSTAWA MECHANIKA')),proof=[...message.attachments.values()].find(imageAttachment);
    if(message.author?.id!==client.user?.id||!embed)continue;
    const description=(embed.description||'').replace(/\n?📊 \*\*Pozostało do limitu:\*\*[^\n]*/g,'').replace(/\n?⚠️ \*\*Dostarczono ponad stan:\*\*[^\n]*/g,'').replace(/\n?🕓 \*\*Reset limitu:\*\*[^\n]*/g,'');
    const imageFiles=[...message.attachments.values()].filter(imageAttachment);
    const needsReplacement=(!embed.image&&proof)||(embed.image&&imageFiles.length>1);
    if(needsReplacement){
     const source={url:embed.image?.url||proof.url,name:proof?.name,contentType:proof?.contentType},file=proofFile(source),updated=EmbedBuilder.from(embed).setDescription(description).setImage(`attachment://${file.name}`);
     try{await channel.send({embeds:[updated],files:[file],allowedMentions:{users:[...message.mentions.users.keys()],parse:[]}});await message.delete();}catch{continue;}
     continue;
    }
    if(description===embed.description)continue;
    try{await message.edit({embeds:[EmbedBuilder.from(embed).setDescription(description)],allowedMentions:{parse:[]}});}catch{continue;}
   }
  }
 };
 const rewardMessage=async(cutoff,page,title)=>{
   const report=await rewardReport(db,cutoff,page);
   const components=report.entries.length?[new ActionRowBuilder().addComponents(
     new StringSelectMenuBuilder()
       .setCustomId(`rewards:pay:${new Date(cutoff).getTime()}:${report.page}`)
       .setPlaceholder('Wybierz nagrodę po wypłacie')
       .addOptions(report.entries.map(item=>({
         label:`${String(item.name||item.target_id)} — ${item.kind==='wheel'?'Koło':'5/5'}`.slice(0,100),
         description:(item.kind==='wheel'?String(item.prize||'Nagroda z koła'):'Nagroda za komplet 5/5').slice(0,100),
         value:String(item.id)
       })))
   )]:[];
   return {embeds:[card({title,description:report.description})],components,allowedMentions:{parse:[]}};
 };
 async function setVisibility(hidden){
  await db.lock('command-visibility',async()=>{
   await (await svc.guild()).commands.set(commands(hidden));
   await db.q("INSERT INTO bot_settings(key,value) VALUES('commands_hidden',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",[hidden?'true':'false']);
  });
 }
 async function deliveries(){
  return db.lock('discord-deliveries',async()=>{
    const logs=(await db.q("SELECT * FROM logs WHERE delivered=false AND status!='pending' ORDER BY id LIMIT 25")).rows;
    for(const l of logs) {
      try {
        if(!isImportantLog(l)){await db.q('UPDATE logs SET delivered=true WHERE id=$1',[l.id]);continue;}
        const ch=await client.channels.fetch(config.logs);
        const result=l.details;
         const subject=l.target_id?`👤 <@${l.target_id}> · ${escapeMarkdown(l.target_name||'')}`:'👥 Wszyscy pracownicy';
         const detail=result.fields?.['🍟 Stanowisko']||result.fields?.['✨ Plusy']||result.fields?.['📋 Minusy']||result.description||result.steps?.join(' · ')||'';
         const outcome=l.status==='success'?'✅ Wykonano':l.status==='noop'?'ℹ️ Bez zmian':`⚠️ ${result.error||'Nie ukończono'}`;
         const actor=l.actor_name?.startsWith('Automatycznie')?'🤖 Automatycznie':`👤 <@${l.actor_id}>`;
         const description=[subject,l.reason&&`💬 ${escapeMarkdown(l.reason)}`,detail&&`↳ ${escapeMarkdown(detail)}`,`${outcome} · ${actor} · ${formatDate(l.created_at)}`].filter(Boolean).join('\n');
         await ch.send({content:`<@${config.errorAdmin}>`,embeds:[card({title:labels[l.category]||'📋 Historia',description,art:result.art})],allowedMentions:{users:[config.errorAdmin],parse:[]}});
        await db.q('UPDATE logs SET delivered=true WHERE id=$1',[l.id]);
      } catch(err) { console.error('Nie wysłano logu',l.id,err.code||err.name); break; }
    }
    const pending=(await db.q(`SELECT * FROM notifications WHERE delivered=false
      AND NOT (channel_id=$2 AND title='🍔 EKIPA BURGERSHOT — CZAS NA KURSY!')
      AND channel_id<>$4
      AND ($1::boolean OR (reward_cutoff IS NULL AND NOT (channel_id=$2 AND title='🍔 EKIPA BURGERSHOT — CZAS NA KURSY!') AND NOT (channel_id=ANY($3::text[]))))
      ORDER BY id LIMIT 25`,[Boolean(config.legacyBusinessFeatures),config.courseChannel,[config.medicSetsChannel,config.medicListChannel,config.deliveriesChannel,config.taxiDeliveriesChannel,config.mechanicDeliveriesChannel,config.pdDeliveriesChannel],config.taxiDeliveriesChannel])).rows;
    for(const n of pending) {
      try {
        const channel=await client.channels.fetch(n.channel_id);
        const title=currentNotificationTitle(n.title);
        const payload=n.reward_cutoff?await rewardMessage(n.reward_cutoff,n.reward_page,title):{embeds:[card({title,description:currentNotificationTitle(n.body),art:n.art})],components:[]};
        const isErrorChannel=n.channel_id===config.logs&&/błąd|nie wykonano|nie zapisano/i.test(n.title||'');
        const isCourseReminder=n.channel_id===config.courseChannel&&isCourseReminderTitle(n.title);
        const mentions=[...new Set([n.role_id&&!isCourseReminder?`<@&${n.role_id}>`:null,n.user_id?`<@${n.user_id}>`:null,isErrorChannel?`<@${config.errorAdmin}>`:null].filter(Boolean))];
        const users=[...new Set([...(n.user_id?[n.user_id]:[]),...(isErrorChannel?[config.errorAdmin]:[])])];
        await channel.send({...payload,content:mentions.join(' ')||undefined,allowedMentions:{roles:n.role_id&&!isCourseReminder?[n.role_id]:[],users,parse:[]}});
        await db.q('UPDATE notifications SET delivered=true WHERE id=$1',[n.id]);
      } catch(err) {console.error('Nie wysłano powiadomienia',n.id,err.code||err.name);if([50001,10003].includes(Number(err.code)))await db.q('UPDATE notifications SET delivered=true WHERE id=$1',[n.id]);}
    }
  });
  }

 async function coursePanel(){
  const channel=await client.channels.fetch(config.coursePanelChannel);
  const payload={embeds:[card({title:'🎡 MOORE CLUB • KURSY I NAGRODY',description:'━━━━━━━━━━━━━━━━━━━━\n\n🎟️ Co **20 kursów** otrzymujesz jedno losowanie.\n👔 Każda osoba korzysta z własnych, zdobytych losowań.\n💰 Nagrody wypłaca Zarząd **w niedzielę**.\n\nKliknij przycisk — każdą odpowiedź zobaczysz **wyłącznie Ty**.\n\n━━━━━━━━━━━━━━━━━━━━'})],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('course:profile').setLabel('👤 Mój profil').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('course:status').setLabel('📚 Mój postęp').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('course:spin').setLabel('🎡 Zakręć kołem').setStyle(ButtonStyle.Primary))]};
  await db.lock('course-panel',async()=>{
   const saved=(await db.q("SELECT message_id,channel_id FROM bot_panels WHERE name='course-wheel'")).rows[0];
   if(saved&&saved.channel_id===channel.id){try{const message=await channel.messages.fetch(saved.message_id);await message.edit(payload);return;}catch(err){if(err.code!==10008)throw err;}}
   const message=await channel.send(payload);
   await db.q("INSERT INTO bot_panels(name,channel_id,message_id) VALUES('course-wheel',$1,$2) ON CONFLICT(name) DO UPDATE SET channel_id=$1,message_id=$2",[channel.id,message.id]);
  });
 }
 client.on(Events.InteractionCreate,async i=>{
  if(i.inGuild?.()&&i.guildId===env.guildId&&i.isChatInputCommand?.()&&i.commandName==='taxi'){await i.reply({flags:MessageFlags.Ephemeral,content:'Dostawy Taxi zostały wyłączone.'}).catch(()=>{});return;}
  if(!config.legacyBusinessFeatures&&i.inGuild?.()&&i.guildId===env.guildId&&i.isAutocomplete?.()&&legacyBusinessCommands.has(i.commandName)){await i.respond([]).catch(()=>{});return;}
  if(!config.legacyBusinessFeatures&&i.inGuild?.()&&i.guildId===env.guildId&&((i.isChatInputCommand?.()&&legacyBusinessCommands.has(i.commandName))||i.customId?.startsWith('course:')||i.customId?.startsWith('rewards:'))){await i.reply({flags:MessageFlags.Ephemeral,content:'Ta funkcja jest tymczasowo niedostępna podczas zmiany firmy.'}).catch(()=>{});return;}
  if(i.customId?.startsWith('rewards:pay:')){
   if(!i.inGuild()||i.guildId!==env.guildId)return;
   try{
    await svc.authorize(i.user.id);await i.deferUpdate();
    const [, , timestamp,page]=i.customId.split(':');
    const cutoff=new Date(Number(timestamp)).toISOString(),result=await payReward(db,{cutoff,logId:i.values[0],actorId:i.user.id});
    if(!result.paid){await i.followUp({flags:MessageFlags.Ephemeral,content:'Ta nagroda została już rozliczona.'});}
    const title=currentNotificationTitle(i.message.embeds[0]?.title||'💰 Moore Club • Nagrody');
    await i.editReply(await rewardMessage(cutoff,Number(page),title));
   }catch(err){if(!i.deferred)await i.reply({flags:MessageFlags.Ephemeral,content:err instanceof UserError?err.message:'Nie udało się rozliczyć nagrody.'}).catch(()=>{});else console.error('Rozliczenie nagrody',err.code||err.name);}
   return;
  }
  if(i.customId?.startsWith('rewards:settle:')){
   await i.reply({flags:MessageFlags.Ephemeral,content:'To stare zestawienie. Nowe listy rozlicza się pojedynczo, wybierając konkretną nagrodę.'}).catch(()=>{});
   return;
  }
  if(i.customId==='badges:generate'){if(!i.inGuild()||i.guildId!==env.guildId)return;await badgeGenerator.handle(i);return;}
  if(i.customId?.startsWith('bingo:')){if(!i.inGuild()||i.guildId!==env.guildId)return;await bingoTickets.handle(i);return;}
  if(i.customId?.startsWith('course:')){
   if(!i.inGuild()||i.guildId!==env.guildId)return;
   try{
    if(i.customId==='course:profile'){
     const result=await svc.personalProfile(i.user.id),e=result.employee,c=result.courses;
     const leave=result.leave?(result.leave.ends_at?`🌴 Do ${formatDate(result.leave.ends_at)}`:'🌴 Urlop bezterminowy'):'✅ Na zmianie';
     await i.reply({flags:MessageFlags.Ephemeral,embeds:[card({title:'👤 MÓJ PROFIL • MOORE CLUB',description:'Ten podgląd widzisz tylko Ty.',fields:{'🍟 Stanowisko':e.rank||'Nie ustawiono','⭐ Plusy / ⚠️ Minusy':`${e.plus_count}/5 • ${e.minus_count}/2`,'📚 Kursy #4':String(c.courses_completed),'🎡 Dostępne losowania':String(c.spins_available),'🌴 Status':leave,'👤 Zatrudnił(a)':e.hired_by_name||'Brak danych'}})]});
    }else if(i.customId==='course:status'){
     const result=await svc.courseStatus(i.user.id);
      await i.reply({flags:MessageFlags.Ephemeral,embeds:[card({title:'📚 MÓJ POSTĘP KURSÓW',description:'Ten podgląd widzisz tylko Ty.',fields:{'🚗 Zaliczone Kursy #4':String(result.courses),'🎡 Dostępne losowania':String(result.spins),'📈 Do kolejnego losowania':`${result.remaining} kursów`}})]});
    }else if(i.customId==='course:spin'){
     const result=await svc.spinWheel(i.user.id);
     await i.reply({flags:MessageFlags.Ephemeral,embeds:[card({title:'🎡 TWOJE KOŁO NAGRÓD',description:`Zakręcono kołem…\n\n🎁 **${result.prize}**\n\nNagrody wypłaca Zarząd w niedzielę. Ten wynik widzisz tylko Ty.`,fields:{'📚 Zaliczone Kursy #4':String(result.courses),'🎟️ Pozostałe losowania':String(result.spins)}})]});
    }
   }catch(err){await i.reply({flags:MessageFlags.Ephemeral,embeds:[card({title:'🎡 Panel kursów',description:err instanceof UserError?err.message:'Nie udało się sprawdzić konta. Spróbuj ponownie.'})]}).catch(()=>{});}
   return;
  }
  if(i.customId?.startsWith('tablet:')){if(!i.inGuild()||i.guildId!==env.guildId)return;await i.reply({flags:MessageFlags.Ephemeral,content:'Tablet zarządu nie jest już używany.'}).catch(()=>{});return;}
  if(i.isAutocomplete()){
   if(!i.inGuild()||i.guildId!==env.guildId||!['lista','zestawy','dostawy'].includes(i.commandName))return;
   try{await medicSetManager.autocomplete(i);}catch{await i.respond([]).catch(()=>{});}return;
  }
  if(!i.isChatInputCommand())return;
  try{
   if(!i.inGuild()||i.guildId!==env.guildId)throw new UserError('Użyj komendy na serwerze Moore Club.');
   if(i.commandName==='kolo'){
    const result=await svc.spinWheel(i.user.id);
     await i.reply({flags:MessageFlags.Ephemeral,embeds:[card({title:'🎡 TWOJE KOŁO NAGRÓD',description:`Zakręcono kołem…\n\n🎁 **${result.prize}**\n\nNagrody wypłaca Zarząd w niedzielę. Ten wynik widzisz tylko Ty.`,fields:{'📚 Ukończone kursy':String(result.courses),'🎟️ Pozostałe losowania':String(result.spins),'🍔 Status':result.staff?'Zarząd':'Firma DC'}})]});return;
   }
   if(i.commandName==='wiadomosc'){
    await i.deferReply({flags:MessageFlags.Ephemeral});
    await svc.authorize(i.user.id);
    const content=text(i.options.getString('tresc',true),2000),channel=await client.channels.fetch(i.channelId);
    await channel.send({content,allowedMentions:{parse:[]}});
    await i.deleteReply().catch(()=>{});
    return;
   }
   if(i.commandName==='info'){
    await svc.authorize(i.user.id);const result=await svc.weeklyCourseInfo(),days=['Poniedziałek','Wtorek','Środa','Czwartek','Piątek','Sobota','Niedziela'];
    await i.reply({embeds:[card({title:'📚 KURSY • TEN TYDZIEŃ',description:`**Łącznie — ${result.total}**\n\n${days.map((day,index)=>`${day} — ${result.days[index]}`).join('\n')}`})]});return;
   }
   if(i.commandName==='ranking'){
    await svc.authorize(i.user.id);const rows=await svc.courseRanking();
    await i.reply({embeds:[card({title:'🏆 RANKING KURSÓW • TEN TYDZIEŃ',description:rows.length?rows.map((row,index)=>`**${index+1}.** <@${row.user_id}> — **${row.courses_completed}** kursów`).join('\n'):'Brak osób z kursami w tym tygodniu.'})],allowedMentions:{parse:[]}});return;
   }
   if(i.commandName==='urlopy'){
    const rows=await svc.activeLeaves(i.user.id);
    const description=rows.length?`**Na urlopie — ${rows.length}**\n\n${rows.map((row,index)=>`**${index+1}.** <@${row.user_id}> — ${row.ends_at?`do ${formatDate(row.ends_at)}`:'bezterminowo'}`).join('\n')}`:'Nikt nie jest obecnie na urlopie.';
    await i.reply({embeds:[card({title:'🌴 URLOPY • AKTUALNIE',description})],allowedMentions:{parse:[]}});return;
   }
   if(i.commandName==='wyplac'){
    await svc.authorize(i.user.id);
    const report=(await db.q("SELECT cutoff FROM reward_reports r WHERE settled_at IS NULL AND EXISTS (SELECT 1 FROM reported_rewards p WHERE p.cutoff=r.cutoff AND p.paid_at IS NULL) ORDER BY cutoff DESC LIMIT 1")).rows[0];
    if(!report)throw new UserError('Brak nagród oczekujących na wypłatę.');
    await i.reply({flags:MessageFlags.Ephemeral,...await rewardMessage(report.cutoff,(i.options.getInteger('strona')||1)-1,'💰 WYPŁATA NAGRÓD')});return;
   }
   if(i.commandName==='kontrolne'){
    if(i.user.id!==config.errorAdmin)throw new UserError('Ta komenda jest dostępna wyłącznie dla właściciela panelu.');
    if(i.channelId!==config.logs)throw new UserError('Komendy /kontrolne używaj wyłącznie na kanale logów bota.');
    const previews=commandPreviews();
    await i.reply({flags:MessageFlags.Ephemeral,content:'🔒 Prywatny podgląd komunikatów • część 1/2',embeds:previews.slice(0,10)});
    await i.followUp({flags:MessageFlags.Ephemeral,content:'🔒 Prywatny podgląd komunikatów • część 2/2',embeds:previews.slice(10)});return;
   }
   if(i.commandName==='lista'){
    await i.deferReply({flags:MessageFlags.Ephemeral});
    const action=i.options.getString('akcja',true),name=i.options.getString('osoba'),newName=i.options.getString('nowa_nazwa');
    if(['dodaj','usun','edytuj'].includes(action)&&!name)throw new UserError('Podaj imię i nazwisko medyka.');
    if(action==='edytuj'&&!newName)throw new UserError('Podaj nowe imię i nazwisko medyka.');
    const result=await medicSetManager.manage(i.user.id,action,name,newName);
    await i.editReply({embeds:[card({title:'🍔 LISTA MEDYKÓW',description:result.message})]});return;
   }
   if(i.commandName==='zestawy'){
    if(i.channelId!==config.medicSetsChannel)throw new UserError('Komendy /zestawy używaj wyłącznie na wyznaczonym kanale zestawów.');
    const result=await medicSetManager.issue(i.user.id,i.options.getString('osoba',true),i.options.getInteger('ilosc',true));
    await i.reply({embeds:[card({title:'🍟 MOORE CLUB • WYDANO ZESTAWY',description:`👤 **Medyk:** ${result.medic.full_name}\n🍟 **Wydano:** ${result.amount} zestawy\n📊 **Dzisiaj:** ${result.total} / 5\n👤 **Wydał(a):** ${result.issuer}`})]});await sendDeliveryReminderAfterCommand(i);return;
   }
   if(i.commandName==='mechanik'){
    const proof=i.options.getAttachment('dowod'),recipient=i.options.getString('odebral');
    const delivererIds=['dostarczyl','pomogl','pomocnik_2','pomocnik_3'].map(option=>i.options.getUser(option)?.id);
    const result=await mechanicDelivery.record({actorId:i.user.id,delivererIds,quantity:i.options.getInteger('ile',true),recipient,proofUrl:proof?.url,requestId:i.id});
    const bonuses=[];
    for(const progress of result.progress.filter(entry=>entry.bonus&&!entry.duplicate)){
      bonuses.push({targetId:progress.userId,result:await svc.run({kind:'plus',actorId:config.errorAdmin,targetId:progress.userId,reason:'Automatyczny plus za 5 dostaw mechanika.',channelId:i.channelId,requestId:`mechanik-plus:${i.id}:${progress.userId}`})});
    }
    const [driver,...helpers]=result.deliverers;
    const description=[`👥 **Kto dostarczył:** <@${driver.id}>`,helpers.length?`🤝 **Kto pomógł:** ${helpers.map(member=>`<@${member.id}>`).join(', ')}`:null,`📦 **Dostarczono:** ${result.amount}`,recipient?`👤 **Kto odebrał:** ${escapeMarkdown(recipient)}`:null,proof?'🪪 **Dowód osobisty:** załączony':null,`🎯 **Ten tydzień:** ${result.delivered} / 210`].filter(Boolean).join('\n');
    await i.reply({...mechanicMessage({description,proof}),allowedMentions:{users:result.deliverers.map(member=>member.id),parse:[]}});
    await sendDeliveryReminderAfterCommand(i);
    for(const bonus of bonuses)await publish('plus',{art:'plus',embeds:[card({...bonus.result,title:'🔧 Plus za 5 dostaw mechanika!',description:`<@${bonus.targetId}> otrzymuje automatycznego plusa za ukończenie **5/5 dostaw mechanika**. 🍔`})]},i.channelId).catch(err=>console.error('Nie wysłano plusa za dostawy mechanika',err.code||err.name));
    return;
   }
   if(i.commandName==='pd'){
    const proof=i.options.getAttachment('dowod');
    const helperIds=['pomogl','pomocnik_2','pomocnik_3'].map(option=>i.options.getUser(option)?.id);
    const recipient=text(i.options.getString('odebral',true),100).replace(/\s+/g,' ');
    const result=await medicSetManager.companyDelivery(i.user.id,i.options.getUser('dostarczyl',true).id,helperIds,i.id);
    const bonuses=[];
    for(const progress of result.progress.filter(entry=>entry.bonus&&!entry.duplicate)){
      bonuses.push({targetId:progress.userId,result:await svc.run({kind:'plus',actorId:result.bonusActorId,targetId:progress.userId,reason:'Automatyczny plus za 5 dostaw PD.',channelId:i.channelId,requestId:`pd-plus:${i.id}:${progress.userId}`})});
    }
    const date=DateTime.now().setZone('Europe/Warsaw').toFormat('dd.MM.yyyy, HH:mm');
    const description=[`👥 **Kto dostarczył:** <@${result.driver.id}>`,result.helpers.length?`🤝 **Kto pomógł:** ${result.helpers.map(helper=>`<@${helper.id}>`).join(', ')}`:null,`👤 **Kto odebrał:** ${escapeMarkdown(recipient)}`,proof?'🪪 **Dowód osobisty:** załączony':null,`📅 **Data:** ${date}`].filter(Boolean).join('\n');
    await i.reply({...deliveryMessage({title:'🚓 DOSTAWA PD',description,proof}),allowedMentions:{users:[result.driver.id,...result.helpers.map(helper=>helper.id)],parse:[]}});
    await sendDeliveryReminderAfterCommand(i);
    for(const bonus of bonuses)await publish('plus',{art:'plus',embeds:[card({...bonus.result,title:'🚓 Plus za 5 dostaw PD!',description:`<@${bonus.targetId}> otrzymuje automatycznego plusa za ukończenie **5/5 dostaw PD**. 🍔`})]},i.channelId).catch(err=>console.error('Nie wysłano plusa za dostawy PD',err.code||err.name));
    return;
   }
   if(i.commandName==='taxi'){
    if(i.channelId!==config.taxiDeliveriesChannel)throw new UserError('Komendy /taxi używaj wyłącznie na kanale dostaw Taxi.');
    const helperIds=[i.options.getUser('pomagal')?.id];
    const result=await medicSetManager.delivery(i.user.id,i.options.getUser('kto',true).id,helperIds,i.options.getString('lodowka',true),i.id);
    const bonuses=[];
    for(const progress of result.progress.filter(entry=>entry.bonus&&!entry.duplicate)){
      bonuses.push({targetId:progress.userId,result:await svc.run({kind:'plus',actorId:result.bonusActorId,targetId:progress.userId,reason:'Automatyczny plus za 5 dostaw Taxi.',channelId:config.taxiDeliveriesChannel,requestId:`taxi-plus:${i.id}:${progress.userId}`})});
    }
    const date=DateTime.now().setZone('Europe/Warsaw').toFormat('dd.MM.yyyy, HH:mm');
    const description=[`👥 **Kto dostarczył:** <@${result.driver.id}>`,result.helpers.length?`🤝 **Kto pomógł:** ${result.helpers.map(helper=>`<@${helper.id}>`).join(', ')}`:null,`🧊 **Dostarczono do:** ${result.medic.full_name}`,`📅 **Data:** ${date}`].filter(Boolean).join('\n');
    await i.reply({embeds:[card({title:'🚕 DOSTAWA TAXI',description})],allowedMentions:{users:[result.driver.id,...result.helpers.map(helper=>helper.id)],parse:[]}});
    await sendDeliveryReminderAfterCommand(i);
    for(const bonus of bonuses)await publish('plus',{art:'plus',embeds:[card({...bonus.result,title:'🚕 Plus za 5 dostaw Taxi!',description:`<@${bonus.targetId}> otrzymuje automatycznego plusa za ukończenie **5/5 dostaw Taxi**. 🍔`})]},config.taxiDeliveriesChannel).catch(err=>console.error('Nie wysłano plusa za dostawy Taxi',err.code||err.name));
    return;
   }
   if(i.commandName==='dostawy'){
    if(i.channelId!==config.deliveriesChannel)throw new UserError('Komendy /dostawy używaj wyłącznie na kanale dostaw medycznych.');
    const helperIds=['pomogl','pomocnik_2','pomocnik_3','pomocnik_4'].map(option=>i.options.getUser(option)?.id);
    const result=await medicSetManager.delivery(i.user.id,i.options.getUser('dostarczyl',true).id,helperIds,i.options.getString('odebral',true),i.id);
    const bonuses=[];
    for(const progress of result.progress.filter(entry=>entry.bonus&&!entry.duplicate)){
      bonuses.push({targetId:progress.userId,result:await svc.run({kind:'plus',actorId:result.bonusActorId,targetId:progress.userId,reason:'Automatyczny plus za 5 dostaw.',channelId:config.deliveriesChannel,requestId:`delivery-plus:${i.id}:${progress.userId}`})});
    }
    const date=DateTime.now().setZone('Europe/Warsaw').toFormat('dd.MM.yyyy, HH:mm');
    await i.reply({embeds:[card({title:'🍔 DOSTAWA MEDYCZNA',description:`Kto dostarczył: <@${result.driver.id}>\nKto pomógł: ${result.helpers.map(helper=>`<@${helper.id}>`).join(', ')}\nKto odebrał: **${result.medic.full_name}**\nData: ${date}`})],allowedMentions:{users:[result.driver.id,...result.helpers.map(helper=>helper.id)]}});
    await sendDeliveryReminderAfterCommand(i);
    for(const bonus of bonuses)await publish('plus',{art:'plus',embeds:[card({...bonus.result,title:'🚚 Plus za 5 dostaw!',description:`<@${bonus.targetId}> otrzymuje automatycznego plusa za ukończenie **5/5 dostaw**. 🍔`})]},config.deliveriesChannel).catch(err=>console.error('Nie wysłano plusa za dostawy',err.code||err.name));
    return;
   }
   if(i.commandName==='reset'){
    const result=await svc.resetCourses(i.user.id);
    await i.reply({flags:MessageFlags.Ephemeral,embeds:[card({title:'↺ Kursy wyzerowane',description:`Wyzerowano kursy dla **${result.count}** osób. Dostępne losowania i historia nagród pozostały bez zmian.`})]});return;
   }
   await i.deferReply({flags:MessageFlags.Ephemeral});await svc.authorize(i.user.id);
   if(i.commandName==='komenda'){
    const mode=i.options.getString('tryb',true);
    if(!['U','P'].includes(mode))throw new UserError('Wybierz U albo P.');
    await setVisibility(mode==='U');
    await i.editReply({embeds:[card({title:mode==='U'?'🙈 Komendy ukryte':'👀 Komendy widoczne',description:'/awans, /degrad, /urlop, /zdejmijurlop i /zwolnij. Zmiana dotyczy listy komend na całym serwerze. Discord może potrzebować chwili na odświeżenie.'})]});return;
   }
   if(i.commandName==='nagrody'){await i.editReply({embeds:[card(await previewRewards(db,i.options.getInteger('strona')||1))],allowedMentions:{parse:[]}});return;}
   if(!Object.hasOwn(labels,i.commandName))throw new UserError('Nieznana komenda.');
   if(i.commandName==='zwolnij'){
    const reason=i.options.getString('powod',true);
    const results=await bulkDismiss(svc,{people:i.options.getString('osoby',true),reason,actorId:i.user.id,channelId:destination(i.commandName,i.channelId),requestId:i.id});
    const lines=results.map(r=>r.ok?'✅ <@'+r.id+'> — zwolniono':'❌ <@'+r.id+'> — '+escapeMarkdown(r.error.slice(0,100)));
    const payload={art:'zwolnij',embeds:[card({art:'zwolnij',title:'📋 Podsumowanie zwolnień',description:lines.join('\n'),fields:{'💬 Powód':reason,'👤 Wykonał(a)':'<@'+i.user.id+'>','📊 Wynik':results.filter(r=>r.ok).length+' / '+results.length+' zwolnionych'}})],allowedMentions:{parse:[]}};
    try{await publish(i.commandName,payload,i.channelId);await i.deleteReply().catch(err=>console.error('Usunięcie potwierdzenia',err.code||err.name));}catch{const {art,...reply}=payload;await i.editReply(reply);}return;
   }
   const target=i.options.getUser('osoba',true);
   const leaveEnd=i.options.getString('do_kiedy');
   const result=await svc.run({kind:i.commandName,actorId:i.user.id,targetId:target.id,reason:i.options.getString('powod')||'',channelId:i.channelId,requestId:i.id,icName:i.options.getString('imie_i_nazwisko_ic'),endsAt:i.commandName==='urlop'&&leaveEnd?parseLeaveDate(leaveEnd,{end:true}):undefined});
   try{await publish(i.commandName,{art:result.art,embeds:[card(result)]},i.channelId);await i.deleteReply().catch(err=>console.error('Usunięcie potwierdzenia',err.code||err.name));}catch(err){console.error('Nie wysłano powiadomienia kadrowego',i.commandName,destination(i.commandName,i.channelId),err.code||err.name);await i.editReply({embeds:[card(result)],content:'Działanie zapisano, ale nie udało się wysłać wiadomości na kanał.'});}
  }catch(err){console.error('Obsługa komendy',err.code||err.name);const payload={embeds:[card({title:'🍔 Nie udało się wykonać działania',description:err instanceof UserError?err.message:'Sprawdź uprawnienia bota. Działanie może być częściowo wykonane — sprawdź logi.'})]};try{if(i.deferred||i.replied)await i.editReply(payload);else await i.reply({...payload,flags:MessageFlags.Ephemeral});}catch{}}
 });
 const optionalPanel=async(name,work)=>{try{await work();}catch(err){console.error(`Panel ${name}`,err.code||err.name);}};
 return {commands,setVisibility,repairMechanicProofLayouts,sendOneOffChatMessage,sendCompanyPartnershipAnnouncement,ensureDeliveryReminders,sendCompanyRules,consolidateCompanyRulesMessage,repairCompanyRulesGraphic,postDailyDeliveryRoster,syncCommands:async()=>{const hidden=(await db.q("SELECT value FROM bot_settings WHERE key='commands_hidden'")).rows[0]?.value==='true';await (await svc.guild()).commands.set(commands(hidden));},deliveries,panel:async()=>{
  await optionalPanel('plakietek',()=>badgeGenerator.panel());
  if(config.legacyBusinessFeatures)await optionalPanel('kursów i nagród',()=>coursePanel());
  await optionalPanel('Bingo',()=>bingoTickets.panel());
  await optionalPanel('plansze Bingo',()=>bingoTickets.ensureBoards());
  if(config.legacyBusinessFeatures)await optionalPanel('lista medyków',()=>medicSetManager.panel());
  await optionalPanel('instrukcji startowej',()=>suppressOnboardingInviteEmbeds());
 }};
}

