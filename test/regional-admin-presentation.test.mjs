import test from 'node:test';
import assert from 'node:assert/strict';
import { directoryCardMember, profileRoleIdentity } from '../src/memberCardPresentation.js';
import { directoryRegionalRole } from '../src/directoryRegionalRole.js';
import { roleIdentity } from '../src/roleIdentity.js';
const member={id:'a',role:'MEMBER'};
const regions=[{id:'s',name:'Salzkammergut'},{id:'e',name:'Ennstal'}];
const regionalAssignments=[{user_id:'a',region_id:'s',active:true}];
const context={regions,regionalAssignments};
test('profile always retains assigned regional admin star and name',()=>{
  for(const activeRegion of [regions[0],regions[1],null,{isGlobal:true}]){
    const identity=profileRoleIdentity(member,{...context,activeRegion});
    assert.equal(identity.label,'Regional Admin · Salzkammergut');
    assert.equal(identity.icon,'/role-star-admin.svg');
  }
});
test('card follows selected region while retaining the assignment hint',()=>{
  for(const activeRegion of [regions[0],regions[1],null,{isGlobal:true}]){
    const card=directoryCardMember(member,{...context,activeRegion});
    assert.equal(card.directory_regional_admin_label,'Regional Admin · Salzkammergut');
    assert.equal(roleIdentity(card).icon,activeRegion===regions[0]?'/role-star-admin.svg':'/supporter-star.svg');
  }
  assert.equal(member.role,'MEMBER');
});
test('global is not an admin region and the admin star is orange',()=>{
  assert.equal(directoryRegionalRole(['s'],null).here,false);
  assert.equal(directoryRegionalRole(['s'],'s').star,'/role-star-admin.svg');
});
test('inactive assignments, multiple regions and global roles remain distinct',()=>{
  const more={regions,regionalAssignments:[...regionalAssignments,{user_id:'a',region_id:'e',active:true}]};
  assert.equal(profileRoleIdentity(member,more).label,'Regional Admin · Salzkammergut · Ennstal');
  assert.equal(profileRoleIdentity(member,{regions,regionalAssignments:[{...regionalAssignments[0],active:false}]}).label,'Mitglied');
  assert.equal(profileRoleIdentity({...member,role:'HEAD_ADMIN'},context).label,'Admin');
  assert.equal(profileRoleIdentity({...member,is_primary_head_admin:true},context).label,'Betreiber');
});
