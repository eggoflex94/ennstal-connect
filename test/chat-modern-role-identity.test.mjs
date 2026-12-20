import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {roleIdentity,roleStarDisplaySrc} from '../src/roleIdentity.js';
import {isOperatorProfile,operatorStarSrc,OPERATOR_PROFILE_ID} from '../src/operator-identity.js';
import {resolveChatSender,chatMessagePresentation} from '../src/chat-message-identity.js';
import {nickColorAttr} from '../src/market-nickname-color.js';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');

test('actual modern chat renders current role identities for historical ordinary and gift messages',async()=>{
 const source=await read('src/chat-modern-final.js');
 const profiles=[
  {id:OPERATOR_PROFILE_ID,nickname:'egga',role:'HEAD_ADMIN'},
  {id:'admin',nickname:'Admin',role:'ADMIN'},
  {id:'plus',nickname:'Plus',role:'SUPPORTER'},
  {id:'town',nickname:'Gemeinde',role:'MUNICIPALITY'},
  {id:'business',nickname:'Firma',role:'MEMBER',account_badge:'BUSINESS'},
  {id:'member',nickname:'Normal',role:'MEMBER'}
 ];
 const script=source.slice(source.indexOf('const AUTOMATED_MESSAGE_TYPES'),source.indexOf('let mountedSection'))+
 source.slice(source.indexOf('const esc ='),source.indexOf('function clearThreadUrls'))+
 source.slice(source.indexOf('function automatedHeader'),source.indexOf('function linkifyGroupInvite'))+
 '\n({messageRoleHeader,messageSender,messageContent,identityHtml})';
 const api=runInNewContext(script,{profiles,currentUser:profiles[0],roleIdentity,roleStarDisplaySrc,isOperatorProfile,operatorStarSrc,resolveChatSender,chatMessagePresentation,nickColorAttr});
 for(const profile of profiles.slice(0,5)){
  for(const type of ['PRIVATE','IMAGE','GIFT_RECEIVED','UNRECOGNIZED_LEGACY']){
   const message={sender_id:profile.id,message_type:type,content:'Eine Nachricht'};
   const sender=api.messageSender(message);
   assert.ok(api.messageRoleHeader(message,sender).includes(roleStarDisplaySrc(roleIdentity(profile).icon)),profile.nickname+' '+type);
  }
 }
 const gift={sender_id:OPERATOR_PROFILE_ID,message_type:'GIFT_RECEIVED',content:'🎁 Überraschung! egga hat dir 200 Kaufpunkte [k] geschenkt.'};
 assert.match(api.messageContent(gift,api.messageSender(gift)),/role-star-red\.svg/);
 const impostor={sender_id:'member',message_type:'GIFT_RECEIVED',content:'egga hat dir ein Geschenk geschenkt.'};
 assert.doesNotMatch(api.messageRoleHeader(impostor,api.messageSender(impostor)),/role-star/);
 assert.doesNotMatch(api.messageContent(impostor,api.messageSender(impostor)),/role-star/);
 assert.equal(api.messageRoleHeader({sender_id:'member',message_type:'PRIVATE'},profiles[5]),'');
 assert.match(api.identityHtml(profiles[3]),/role-star-green\.svg/);
});
test('gift thanks and role identities are accessible in actual modern chat and notification panel',async()=>{
 const chat=await read('src/chat-modern-final.js'),notice=await read('src/notification-center.js'),runtime=await read('src/gift-thanks-runtime.js');
 assert.match(chat,/messageRoleHeader\(message,sender\)/);
 assert.match(chat,/message\.message_type==="GIFT_RECEIVED"&&!mine/);
 assert.match(chat,/renderGiftThanks\(actions,\{refId:message\.id,kind:"message"/);
 assert.match(notice,/renderGiftThanks\(thanks,\{refId:g\.id,kind:"notification"/);
 assert.match(runtime,/supabase\.rpc\("ec_gift_thank"/);
 assert.match(runtime,/makeRoleIcon\(gift\.sender/);
});
