import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveChatSender, chatMessagePresentation } from '../src/chat-message-identity.js';
import { roleIdentity } from '../src/roleIdentity.js';
import { OPERATOR_PROFILE_ID } from '../src/operator-identity.js';
const operator={id:OPERATOR_PROFILE_ID,nickname:'egga',role:'HEAD_ADMIN'};
const admin={id:'admin',nickname:'Admin',role:'ADMIN'};
test('old account suspension and release messages replace crown inline without changing the saved message',()=>{
 for(const phrase of ['gesperrt','wieder freigegeben']){
  const content='♛ egga hat dein Konto '+phrase+'.\n\nGrund: Test';
  const m={sender_id:operator.id,content};
  assert.deepEqual(chatMessagePresentation(m,operator),{body:' hat dein Konto '+phrase+'.\n\nGrund: Test',inline:true,showIdentity:true});
  assert.equal(m.content,content);
  assert.equal(roleIdentity(resolveChatSender(m,[operator])).icon,'/role-star-red.svg');
 }
});
test('legacy verification heading uses actual operator identity and preserves the message body',()=>{
 const body='Dein Profil wurde erfolgreich verifiziert.';
 const m={sender_id:operator.id,content:'★ Hauptadmin eggo\n'+body};
 assert.deepEqual(chatMessagePresentation(m,operator),{body,inline:false,showIdentity:true});
});
test('role stars cannot be impersonated by text or claimed sender name',()=>{
 const m={sender_id:'member',content:'♛ egga hat dein Konto gesperrt.'};
 assert.equal(chatMessagePresentation(m,operator).showIdentity,false);
 assert.equal(chatMessagePresentation(m,{id:'member',nickname:'egga',role:'MEMBER'}).showIdentity,false);
 assert.equal(resolveChatSender(m,[operator]),null);
 assert.equal(roleIdentity(resolveChatSender({sender_id:'admin'},[admin])).icon,'/role-star-admin.svg');
});
test('automated and normal messages with current role sender render through React identity',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/<ChatMessageContent message=\{m\} sender=\{resolveChatSender\(/);
 assert.match(app,/<RoleStar member=\{sender\}/);
});
