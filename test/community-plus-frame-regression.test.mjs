import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {roleStarDisplaySrc} from '../src/roleIdentity.js';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('directory and hover previews use role palette for outer border',()=>{
 const clean=read('src/clean-components.css');
 const palette=read('src/role-palette-final.css');
 assert.ok(clean.includes('border-color:var(--ec-card-border,#c8b3f2)!important'));
 assert.ok(clean.includes('border-color:var(--ec-card-border,#e1ac79)!important'));
 assert.match(palette,/data-role-theme="supporter"\]\{\s*--ec-card-border:#c8b3f2/);
 assert.match(palette,/data-role-theme="business"\]\{\s*--ec-card-border:#e1ac79/);
});
test('profile frames use the role colors without affecting operator red',()=>{
 const css=read('src/member-profile-final.css');
 for (const [theme,color] of [['admin','#ff3155'],['supporter','#c8b3f2'],['business','#e1ac79'],['municipality','#20a866']]) assert.ok(css.includes('data-role-theme="'+theme+'"]{--ec-profile-role-color:'+color));
 assert.ok(css.includes('data-role-theme="admin"][data-operator="false"]{--ec-profile-role-color:#ff7918'));
});
test('full profile and preview use fresh Community Plus artwork',()=>{
 assert.equal(roleStarDisplaySrc('/supporter-star.svg'),'/supporter-star.svg?v=20261219-violet');
 assert.equal(roleStarDisplaySrc('/role-star-red.svg'),'/role-star-red.svg');
 for(const path of ['src/member-profile-final.js','src/profile-preview-parity.js','src/profile-regional-role-context.js']) assert.match(read(path),/roleStarDisplaySrc\(/);
});

test('ordinary admin uses luminous yellow-orange and gets cache-busted artwork',()=>{
 const palette=read('src/role-palette-final.css');
 const svg=read('public/role-star-admin.svg');
 assert.match(palette,/data-role-theme="admin"\]\[data-operator="false"\]\{\s*--ec-card-border:#ff7918!important;\s*--ec-card-bg:radial-gradient\(ellipse at 15% 5%,rgba\(255,230,54,\.9\),transparent 58%\),linear-gradient\(145deg,#ffb600/);
 assert.ok(svg.includes('#ff7918'));
 assert.equal(roleStarDisplaySrc('/role-star-admin.svg'),'/role-star-admin.svg?v=20261219-orange');
 assert.equal(roleStarDisplaySrc('/role-star-red.svg'),'/role-star-red.svg');
});

test('only the operator receives the luminous red-orange gradient and profile glow',()=>{
 const palette=read('src/role-palette-final.css');
 const profile=read('src/member-profile-final.css');
 assert.match(palette,/data-role-theme="admin"\]\[data-operator="true"\]\{\s*--ec-card-border:#ff513d!important;\s*--ec-card-bg:radial-gradient\(ellipse at 15% 5%,rgba\(255,157,49,\.92\),transparent 58%\),linear-gradient\(145deg,#ff621a/);
 assert.ok(profile.includes('data-role-theme="admin"][data-operator="true"]{--ec-profile-role-color:#ff513d'));
 assert.equal(roleStarDisplaySrc('/role-star-red.svg'),'/role-star-red.svg');
});

test('all remaining official roles use luminous distinct gradients and matching profile glows',()=>{
 const palette=read('src/role-palette-final.css');
 const profile=read('src/member-profile-final.css');
 assert.match(palette,/data-role-theme="supporter"\]\{\s*--ec-card-border:#c8b3f2!important;\s*--ec-card-bg:radial-gradient\(ellipse at 15% 5%,rgba\(173,209,255,\.82\)/);
 assert.match(palette,/data-role-theme="business"\]\{\s*--ec-card-border:#e1ac79!important;\s*--ec-card-bg:radial-gradient\(ellipse at 15% 5%,rgba\(255,230,204,\.88\)/);
 assert.match(palette,/data-role-theme="municipality"\]\{\s*--ec-card-border:color-mix\([^\n]+--ec-municipality-role-accent/);
 assert.ok(palette.includes('rgba(189,255,90,.85)'));
 for(const theme of ['supporter','business','municipality']) assert.ok(profile.includes('data-role-theme="'+theme+'"]>img{\n  box-shadow:0 0 17px'));
 assert.ok(!palette.includes('data-role-theme="member"'));
});
