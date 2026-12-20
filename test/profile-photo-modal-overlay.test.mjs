import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const editor=readFileSync(new URL('../src/ProfilePhotoEditor.jsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/ProfilePhotoEditor.css',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
test('photo modal renders above the sidebars and restores the underlying app when closed',()=>{
 assert.match(editor,/createPortal\(<div/);
 assert.match(editor,/<\/div>, document\.body\)/);
 assert.match(editor,/root\?\.setAttribute\("inert", ""\)/);
 assert.match(editor,/root\.removeAttribute\("inert"\)/);
 assert.match(editor,/document\.body\.classList\.remove\("ec-profile-photo-editing"\)/);
 assert.match(css,/body\.ec-profile-photo-editing[^}]*\.ec-stacked-ads[^}]*display:none!important/);
 assert.match(css,/body>\.ec-photo-editor-backdrop\{[^}]*z-index:2147483645!important/);
});
test('photo editor scrolls workspace, not save controls; touch layout keeps primary button visible',()=>{
 assert.match(css,/body>\.ec-photo-editor-backdrop \.ec-photo-editor-workspace\{[^}]*overflow:auto!important/);
 assert.match(css,/body>\.ec-photo-editor-backdrop>\.ec-photo-editor>footer\{[^}]*flex:0 0 auto!important/);
 assert.match(css,/\(pointer:coarse\)/);
 assert.match(css,/\.primary-button\{grid-column:1\/-1!important/);
 assert.match(app,/if \(!uploaded\) throw new Error\("Profilbild konnte nicht gespeichert werden/);
});
