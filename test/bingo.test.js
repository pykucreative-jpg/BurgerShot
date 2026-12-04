import test from 'node:test';
import assert from 'node:assert/strict';
import {ticketName,transcriptHtml,bingo} from '../src/bingo.js';
import {OverwriteType} from 'discord.js';
import {config} from '../src/config.js';

test('nazwa ticketu Bingo używa imienia i nazwiska pracownika',()=>{
 assert.equal(ticketName('Markos Valentierra'),'bingo-markos-valentierra');
 assert.equal(ticketName('[P] Łukasz Żółć'),'bingo-lukasz-zolc');
});

test('archiwum Bingo zapisuje treść i odnośniki do załączników',()=>{
 const html=transcriptHtml({user_name:'Markos Valentierra',channel_name:'bingo-markos'},[{author:{displayName:'Markos'},createdTimestamp:Date.now(),content:'Zadanie <#4>',attachments:new Map([['x',{name:'dowod.mp4',url:'https://cdn.example/dowod.mp4'}]])}]);
 assert.match(html,/Zadanie &lt;#4&gt;/);assert.match(html,/dowod\.mp4/);assert.match(html,/https:\/\/cdn\.example\/dowod\.mp4/);
});

function openFixture({existing=null,fetchError=null,channels=new Map()}={}){
 const calls=[],writes=[];
 const db={lock:async(_key,fn)=>fn(),q:async(sql,params)=>{
  if(sql.startsWith('SELECT channel_id'))return {rows:existing?[{channel_id:existing}]:[]};
  writes.push({sql,params});return {rows:[]};
 }};
 const ticket={id:'ticket-new',send:async()=>{}};
 const guild={id:'guild',channels:{fetch:async()=>channels,create:async options=>{calls.push(options);return ticket;}}};
 const svc={member:async()=>({displayName:'Jan Kowalski',roles:{cache:new Map([[config.employee,{}]])}}),guild:async()=>guild};
 const client={user:{id:'bot'},channels:{fetch:async id=>{
  if(id===config.logs)return {send:async()=>{}};
  if(fetchError)throw fetchError;
  return {id};
 }}};
 const interaction={customId:'bingo:open',channelId:config.bingoPanelChannel,user:{id:'author'},deferred:false,deferReply:async function(){this.deferred=true;},editReply:async function(value){this.answer=value;}};
 return {manager:bingo(db,client,svc,input=>input),interaction,calls,writes};
}

test('otwiera ticket mimo nieobsługiwanego kanału i jawnie określa typy uprawnień',async()=>{
 const fixture=openFixture({channels:new Map([['unknown',null]])});
 await fixture.manager.handle(fixture.interaction);
 assert.match(fixture.interaction.answer,/ticket-new/);
 assert.equal(fixture.calls.length,1);
 assert.deepEqual(fixture.calls[0].permissionOverwrites.map(item=>[item.id,item.type]),[
  ['guild',OverwriteType.Role],['bot',OverwriteType.Member],['author',OverwriteType.Member],[config.staff,OverwriteType.Role]
 ]);
});

test('błąd dostępu lub połączenia nie zamyka istniejącego ticketu',async()=>{
 for(const code of [50001,50013,undefined]){
  const error=new Error('brak dostępu');if(code!==undefined)error.code=code;
  const fixture=openFixture({existing:'ticket-existing',fetchError:error});
  await fixture.manager.handle(fixture.interaction);
  assert.equal(fixture.calls.length,0);
  assert.equal(fixture.writes.some(write=>write.sql.startsWith('UPDATE bingo_tickets')),false);
 }
});

test('wyłącznie nieistniejący kanał zamyka stary rekord i pozwala utworzyć ticket',async()=>{
 const error=new Error('Unknown Channel');error.code=10003;
 const fixture=openFixture({existing:'ticket-gone',fetchError:error});
 await fixture.manager.handle(fixture.interaction);
 assert.equal(fixture.writes.some(write=>write.sql.startsWith('UPDATE bingo_tickets')),true);
 assert.equal(fixture.calls.length,1);
 assert.match(fixture.interaction.answer,/ticket-new/);
});

