import test from 'node:test';
import assert from 'node:assert/strict';
import {mooreBotNickname,mooreBotUsername,updateBotIdentity} from '../src/bot-identity.js';

function fixture(){
 const markers=new Set(),calls=[];
 const db={lock:async(_key,work)=>work(),q:async(sql,params)=>{
  if(sql.startsWith('SELECT'))return {rows:markers.has(params[0])?[{}]:[]};
  markers.add(params[0]);return {rows:[]};
 }};
 const user={id:'bot',username:'BurgerShot',setUsername:async value=>{calls.push(['username',value]);user.username=value;},setAvatar:async value=>{calls.push(['avatar',value.toString()]);}};
 const member={nickname:'BurgerShot',setNickname:async value=>{calls.push(['nickname',value]);member.nickname=value;}};
 const client={user},svc={guild:async()=>({members:{me:member}})};
 return {db,client,svc,user,member,calls};
}

test('ustawia nazwę, nick i logo raz, także po ponownym uruchomieniu',async()=>{
 const f=fixture(),options={avatarBuffer:Buffer.from('logo')};
 assert.deepEqual(await updateBotIdentity(f.db,f.client,f.svc,options),{username:true,nickname:true,avatar:true,errors:[]});
 assert.deepEqual(await updateBotIdentity(f.db,f.client,f.svc,options),{username:false,nickname:false,avatar:false,errors:[]});
 assert.deepEqual(f.calls,[['username',mooreBotUsername],['avatar','logo'],['nickname',mooreBotNickname]]);
});

test('brak uprawnień do nicku nie blokuje zmiany nazwy ani logo',async()=>{
 const f=fixture();f.member.setNickname=async()=>{const error=new Error('denied');error.code=50013;throw error;};
 const result=await updateBotIdentity(f.db,f.client,f.svc,{avatarBuffer:Buffer.from('logo')});
 assert.equal(result.username,true);assert.equal(result.avatar,true);assert.equal(result.nickname,false);
 assert.deepEqual(result.errors,[{field:'nickname',code:'50013'}]);
 const retry=await updateBotIdentity(f.db,f.client,f.svc,{avatarBuffer:Buffer.from('logo')});
 assert.equal(retry.avatar,false);assert.equal(f.calls.filter(([field])=>field==='avatar').length,1);
});

test('zmienione logo jest aktualizowane kolejny raz',async()=>{
 const f=fixture();
 await updateBotIdentity(f.db,f.client,f.svc,{avatarBuffer:Buffer.from('logo 1')});
 await updateBotIdentity(f.db,f.client,f.svc,{avatarBuffer:Buffer.from('logo 2')});
 assert.equal(f.calls.filter(([field])=>field==='avatar').length,2);
});

