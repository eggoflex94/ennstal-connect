import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const source=p=>read(new URL('../'+p,import.meta.url),'utf8');

function render(rights){
  const js=source('src/admin-central-hub.js');
  const section={dataset:{},querySelectorAll:()=>[]};
  const menu={parentElement:{querySelector:()=>null},insertAdjacentElement:()=>{}};
  const render=vm.runInNewContext(js.slice(js.indexOf('function renderQuickAccess('),js.indexOf('function tile('))+'\nrenderQuickAccess',{
    document:{createElement:()=>section},escapeHtml:s=>s
  });
  render(menu,{rights,regionName:'Leoben / Eisenerz / Bruck',activeRegionId:'leoben'});
  return section.innerHTML;
}
test('admin shortcuts have independently styled labels and arrows, not anonymous text in compact buttons',()=>{
  const html=render({members:true,regionalManagement:true,accountApprovals:true,reports:true,forum:true,head:true});
  assert.match(html,/class="ec-admin-quick-list"/);
  for(const label of ['Admin-Zentrale','Regionales Dashboard','Mitglieder','Account-Freigaben','Meldungen','Admin-Forum','Fehlerzentrale','Admin-Protokoll']){
    assert.ok(html.includes('<span class="ec-admin-quick-label">'+label+'</span><span class="ec-admin-quick-arrow" aria-hidden="true">›</span>'),label);
  }
  const regional=render({members:true});
  assert.match(regional,/Mitglieder/);
  assert.doesNotMatch(regional,/Fehlerzentrale|Admin-Protokoll|Account-Freigaben/);
});
test('admin sidebar forces full-width rows with auto height and a separate arrow column',()=>{
  const css=source('src/community-experience-polish.css');
  const button=css.match(/button\.ec-admin-quick-button\[data-quick-action\] \{([^}]+)\}/)[1];
  assert.match(button,/grid-template-columns:minmax\(0,1fr\) 18px!important/);
  assert.match(button,/width:100%!important/);
  assert.match(button,/height:auto!important/);
  assert.match(button,/max-height:none!important/);
  const section=css.match(/\.ec-right-dock > \.ec-admin-quick-access \{([^}]+)\}/)[1];
  assert.match(section,/flex:0 0 auto!important/);
  assert.match(section,/height:auto!important/);
  assert.match(section,/grid-auto-rows:auto!important/);
  assert.match(css,/word-break:normal!important/);
});
