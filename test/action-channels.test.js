import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Events} from 'discord.js';
import {bot} from '../src/bot.js';

test('komendy kadrowe wysyłają powiadomienie na odpowiedni nowy kanał',async()=>{
 const expected={plus:'1576875208743329892',minus:'1576875366117544077',awans:'1576875714525794354',degrad:'1576875745593266207',zwolnij:'1576875808050380941'};
 const client=new EventEmitter();
 const delivered=[],actions=[];
 client.channels={fetch:async id=>({send:async message=>delivered.push({id,message})})};
 const svc={authorize:async()=>{},run:async args=>{actions.push(args);return {title:'Zapisano'};}};
 bot({},client,svc,{guildId:'guild'});
 const handle=client.listeners(Events.InteractionCreate)[0];
 for(const [commandName,channelId] of Object.entries(expected)){
  const interaction={commandName,guildId:'guild',channelId:'miejsce-komendy',id:'request-'+commandName,user:{id:'111111111111111111'},isAutocomplete:()=>false,isChatInputCommand:()=>true,inGuild:()=>true,
   options:{getUser:()=>({id:'222222222222222222'}),getString:name=>name==='osoby'?'222222222222222222':name==='powod'?'test':null},
   deferReply:async function(){this.deferred=true;},deleteReply:async()=>{},editReply:async function(payload){this.error=payload;},reply:async function(payload){this.error=payload;}};
  await handle(interaction);
  assert.equal(interaction.error,undefined,`Błąd dla /${commandName}`);
  assert.equal(delivered.at(-1).id,channelId,`Niewłaściwy kanał dla /${commandName}`);
 }
 assert.equal(delivered.length,5);
 assert.equal(actions.length,5);
});

