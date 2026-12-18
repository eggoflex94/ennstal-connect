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
 assert.ok(css.includes('data-role-theme="admin"][data-operator="false"]{--ec-profile-role-color:#65a7ed'));
});
test('full profile and preview use fresh Community Plus artwork',()=>{
 assert.equal(roleStarDisplaySrc('/supporter-star.svg'),'/supporter-star.svg?v=20261219-violet');
 assert.equal(roleStarDisplaySrc('/role-star-red.svg'),'/role-star-red.svg');
 for(const path of ['src/member-profile-final.js','src/profile-preview-parity.js','src/profile-regional-role-context.js']) assert.match(read(path),/roleStarDisplaySrc\(/);
});
