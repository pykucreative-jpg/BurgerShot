import test from 'node:test';
import assert from 'node:assert/strict';
import {ticketName,transcriptHtml,bingo} from '../src/bingo.js';
import {OverwriteType,PermissionFlagsBits} from 'discord.js';
import {config} from '../src/config.js';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';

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
 const ticket={id:'ticket-new',send:async payload=>{calls.push({message:payload});}};
 const guild={id:'guild',channels:{fetch:async()=>channels,create:async options=>{calls.push(options);return ticket;}}};
 const svc={member:async()=>({displayName:'Jan Kowalski',roles:{cache:new Map([[config.employee,{}]])}}),guild:async()=>guild};
 const client={user:{id:'bot'},channels:{fetch:async id=>{
  if(id===config.logs)return {send:async()=>{}};
  if(fetchError)throw fetchError;
  return {id};
 }}};
 const interaction={customId:'bingo:open',channelId:config.bingoPanelChannel,user:{id:'author'},deferred:false,deferReply:async function(){this.deferred=true;},editReply:async function(value){this.answer=value;}};
 return {manager:bingo(db,client,svc,input=>input,{renderBoard:async()=>Buffer.from('plansza')}),interaction,calls,writes};
}

test('otwiera ticket mimo nieobsługiwanego kanału i jawnie określa typy uprawnień',async()=>{
 const fixture=openFixture({channels:new Map([['unknown',null]])});
 await fixture.manager.handle(fixture.interaction);
 assert.match(fixture.interaction.answer,/ticket-new/);
 assert.equal(fixture.calls.length,2);
 assert.deepEqual(fixture.calls[0].permissionOverwrites.map(item=>[item.id,item.type]),[
  ['guild',OverwriteType.Role],['bot',OverwriteType.Member],['author',OverwriteType.Member],[config.staff,OverwriteType.Role]
 ]);
 assert.deepEqual(fixture.calls[0].permissionOverwrites[0].deny,[PermissionFlagsBits.ViewChannel]);
 const sent=fixture.calls[1].message;
 assert.equal(sent.files[0].name,'bingo-swiateczne.jpg');
 assert.equal(sent.embeds[1].toJSON().image.url,'attachment://bingo-swiateczne.jpg');
 assert.deepEqual(sent.allowedMentions,{parse:[]});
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
 assert.equal(fixture.calls.length,2);
 assert.match(fixture.interaction.answer,/ticket-new/);
});

test('zarząd zatwierdza zadania raz na osobę, a plansza przetrwa restart',async t=>{
 const pg=new PGlite();t.after(()=>pg.close());
 await pg.exec(await readFile(new URL('../src/schema.sql',import.meta.url),'utf8'));
 await pg.query("INSERT INTO bingo_tickets(user_id,channel_id,status) VALUES('employee','ticket-a','open'),('other','ticket-b','open')");
 const db={q:(sql,params)=>pg.query(sql,params),lock:async(_key,fn)=>fn()};
 let allowed=true;const svc={authorize:async()=>{if(!allowed)throw new Error('brak uprawnień');}};
 const client={user:{id:'bot'}};const rendered=[];
 const manager=()=>bingo(db,client,svc,input=>input,{renderBoard:async numbers=>{rendered.push([...numbers]);return Buffer.from('plansza');}});
 const makeInteraction=(channelId,task)=>({customId:'bingo:mark',channelId,user:{id:'staff'},values:[String(task)],deferred:false,
  deferUpdate:async function(){this.deferred=true;},followUp:async function(payload){this.answer=payload;},
  message:{edit:async function(payload){this.payload=payload;}}});
 const first=makeInteraction('ticket-a',5);await manager().handle(first);
 assert.deepEqual(rendered.at(-1),[5]);
 assert.equal(first.message.payload.files[0].name,'bingo-swiateczne.jpg');
 assert.deepEqual(first.message.payload.attachments,[]);
 assert.match(first.answer.content,/zatwierdzone/);
 const duplicate=makeInteraction('ticket-a',5);await manager().handle(duplicate);
 assert.match(duplicate.answer.content,/już zatwierdzone/);
 assert.equal(Number((await pg.query("SELECT count(*) AS total FROM bingo_completed_tasks WHERE user_id='employee'")).rows[0].total),1);
 const second=makeInteraction('ticket-b',6);await manager().handle(second);
 assert.deepEqual(rendered.at(-1),[6]);
 const denied=makeInteraction('ticket-a',7);allowed=false;await manager().handle(denied);
 assert.equal(denied.message.payload,undefined);
 assert.equal(Number((await pg.query("SELECT count(*) AS total FROM bingo_completed_tasks WHERE user_id='employee'")).rows[0].total),1);
 assert.equal(denied.answer.flags,64);
});

test('otwarty ticket odnajduje istniejącą wiadomość również w starszej historii',async()=>{
 const db={lock:async(_key,fn)=>fn(),q:async sql=>{
  if(sql.startsWith('SELECT channel_id,user_id'))return {rows:[{channel_id:'ticket',user_id:'employee'}]};
  if(sql.startsWith('SELECT user_id'))return {rows:[{user_id:'employee'}]};
  return {rows:[]};
 }};
 let edits=0,sends=0,fetches=0;
 const older={id:'board',author:{id:'bot'},embeds:[{title:'🎱 ZGŁOSZENIE BINGO'}],edit:async payload=>{edits++;assert.equal(payload.files[0].name,'bingo-swiateczne.jpg');}};
 const newer=Array.from({length:100},(_,index)=>({id:`msg-${index}`,author:{id:'someone'},embeds:[]}));
 const channel={send:async()=>{sends++;},messages:{fetch:async options=>{fetches++;return new Map((options.before?[older]:newer).map(message=>[message.id,message]));}}};
 const client={user:{id:'bot'},channels:{fetch:async()=>channel}};
 const manager=bingo(db,client,{},input=>input,{renderBoard:async()=>Buffer.from('plansza')});
 await manager.ensureBoards();
 assert.equal(fetches,2);assert.equal(edits,1);assert.equal(sends,0);
});

