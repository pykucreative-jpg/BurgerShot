import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const logoUrl=new URL('../public/moore-club-logo.jpg',import.meta.url);
export const mooreBotUsername='Moore Club';
export const mooreBotNickname='💜 Moore Club | POMOCNIK';

// Each field is independent: lack of permission to change the server nickname
// must not prevent updating the bot's application identity.
export async function updateBotIdentity(db,client,svc,{avatarBuffer}={}){
 return db.lock('moore-club-bot-identity',async()=>{
  const user=client.user;
  if(!user?.id)throw new Error('Bot nie jest zalogowany.');
  const result={username:false,nickname:false,avatar:false,errors:[]};
  const attempt=async(name,work)=>{
   try{result[name]=await work();}
   catch(error){result.errors.push({field:name,code:String(error.code||error.name||'Error')});}
  };
  await attempt('username',async()=>{
   if(user.username===mooreBotUsername)return false;
   await user.setUsername(mooreBotUsername);
   return true;
  });
  await attempt('avatar',async()=>{
   const bytes=avatarBuffer??await readFile(logoUrl);
   const digest=createHash('sha256').update(bytes).digest('hex');
   const marker=`moore-club-avatar:${user.id}:${digest}`;
   if((await db.q('SELECT 1 FROM bot_settings WHERE key=$1',[marker])).rows.length)return false;
   await user.setAvatar(bytes);
   await db.q("INSERT INTO bot_settings(key,value) VALUES($1,'done') ON CONFLICT(key) DO NOTHING",[marker]);
   return true;
  });
  await attempt('nickname',async()=>{
   const guild=await svc.guild();
   const member=guild.members.me||await guild.members.fetch(user.id);
   if(member.nickname===mooreBotNickname)return false;
   await member.setNickname(mooreBotNickname,'Zmiana nazwy firmy na Moore Club');
   return true;
  });
  return result;
 });
}

