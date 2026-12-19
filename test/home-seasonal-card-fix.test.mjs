import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/home-seasonal-card-fix.css',import.meta.url),'utf8');
test('birthday visibility is an accessible switch, separate from legacy checkbox-label styling',()=>{
 const panel=app.slice(app.indexOf('function HomeBirthdays('),app.indexOf('function Home({'));
 assert.match(panel,/className="ec-birthday-switch" role="switch" aria-checked=/);
 assert.match(panel,/aria-describedby="ec-birthday-privacy-help"/);
 assert.match(panel,/changeVisibility\(birthdayData\?\.visible !== true\)/);
 assert.match(css,/grid-template-columns:42px minmax\(0,1fr\)!important/);
 assert.match(css,/writing-mode:horizontal-tb!important/);
 assert.doesNotMatch(panel,/<input type="checkbox"/);
});
test('Christmas heading has a scoped high-contrast color override',()=>{
 assert.match(css,/#ec-christmas-title\{[^}]*color:#fff4d8!important/);
 assert.match(css,/-webkit-text-fill-color:#fff4d8!important/);
});
