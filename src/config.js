export const config={
 automatedLogActions:false,
 legacyBusinessFeatures:true,
 automatedDismissalLogs:false,dismissalLogChannel:'1519475366144770050',
 automatedActivityLogs:false,activityLogChannel:'1561815392383410196',
 tabletChannel:'1502336969605251102',courseChannel:'1502336289339478138',dailyDeliveryRosterChannel:'1574443214318997646',coursePanelChannel:'1555666755886784523',bingoPanelChannel:'1558700010462388254',bingoCategory:'1558704387487170640',bingoArchiveChannel:'1529899693973307606',medicSetsChannel:'1558936138972930150',medicListChannel:'1522278726119850154',deliveriesChannel:'1576874703694467122',mechanicDeliveriesChannel:'1576875019651252375',pdDeliveriesChannel:'1576874851480637590',taxiDeliveriesChannel:'1574095813129539584',leaveNoticeChannel:'1502336468016828567', actionChannels:{plus:'1576875208743329892',minus:'1576875366117544077',awans:'1576875714525794354',degrad:'1576875745593266207',zwolnij:'1576875808050380941'},
 onboardingNoticeChannel:'1577037102665703484',
 staff:'1295044894825381950',employee:'1465037223350243390',medicListManagers:['550689776458792963'],
 errorAdmin:'795755381744861184',
 courseAccounts:{'ashe moore':'920043294711504976'},
 ranks:[{id:'1524197367325134878',name:'Rekrut'},{id:'1292911416264622202',name:'Klubowicz'},{id:'1519069368602988817',name:'Kelner'},{id:'1292911416285728789',name:'Starszy kelner'},{id:'1292911416285728790',name:'Barman'},{id:'1519067835769294858',name:'Starszy barman'},{id:'1292911416285728792',name:'Kierownik klubu'},{id:'1292911416306569307',name:'Kierownik'},{id:'1391129116199358545',name:'Menadżer'},{id:'1292911416323342398',name:'Zastępca szefa'},{id:'1292911416323342399',name:'Szefowa'}],
 plus:['1292911416264622197','1292911416264622196','1392281365072056350','1392281626813272187','1392281792148406353'],
 deliveryProgress:['1429912106664202351','1429912235832246393','1429912321656098938','1429912387133112500','1429912453487005696'],
 minus:['1292911416264622199','1292911416264622198'],leave:'1361046239994450090',logs:'1554530259481665656'
};
export const labels={zatrudnij:'🍔 Zatrudnienie',plus:'⭐ Plus',minus:'⚠️ Minus',awans:'📈 Awans',degrad:'📉 Degradacja',zwolnij:'📋 Zwolnienie',urlop:'🌴 Urlop',zdejmijurlop:'☀️ Zakończenie urlopu',kolo:'🎡 Koło nagród',info:'📚 Kursy w tym tygodniu',kurs:'📚 Kurs #4',reset:'↺ Reset kursów'};
export function environment(env=process.env){
 for(const key of ['DISCORD_TOKEN','DISCORD_CLIENT_ID','DISCORD_GUILD_ID','DATABASE_URL'])if(!env[key])throw new Error('Uzupełnij zmienną '+key);
 for(const key of ['DISCORD_CLIENT_ID','DISCORD_GUILD_ID'])if(!/^\d{17,20}$/.test(env[key]))throw new Error('Nieprawidłowe '+key);
 if(env.DISCORD_GUILD_ID!=='1292911416248111247')throw new Error('To konfiguracja serwera Moore Club. Sprawdź DISCORD_GUILD_ID.');
 const production=env.NODE_ENV==='production'||Boolean(env.RAILWAY_ENVIRONMENT_ID);
 const publicUrl=env.PUBLIC_URL?.replace(/\/$/,'')||(env.RAILWAY_PUBLIC_DOMAIN?'https://'+env.RAILWAY_PUBLIC_DOMAIN:'');
 if(publicUrl){const u=new URL(publicUrl);if(u.origin!==publicUrl||(production&&u.protocol!=='https:'))throw new Error('PUBLIC_URL musi być samym adresem HTTPS bez ścieżki.');}
 return {production,publicUrl,clientSecret:env.DISCORD_CLIENT_SECRET,port:Number(env.PORT||3000),token:env.DISCORD_TOKEN,clientId:env.DISCORD_CLIENT_ID,guildId:env.DISCORD_GUILD_ID,databaseUrl:env.DATABASE_URL};
}

