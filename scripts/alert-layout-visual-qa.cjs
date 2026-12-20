const {chromium}=require('playwright');
const fs=require('fs');const path=require('path');const assert=require('node:assert/strict');
const root=process.cwd();const dir=path.join(root,'alert-visual-artifacts');fs.mkdirSync(dir,{recursive:true});
const main=fs.readFileSync(path.join(root,'src/main.jsx'),'utf8');
const css=[...main.matchAll(/import\s+["'](\.\/[^"']+\.css)["']/g)].map(m=>fs.readFileSync(path.resolve(root,'src',m[1]),'utf8')).join('\n');
const code=fs.readFileSync(path.join(root,'src/mandatory-alerts.js'),'utf8').replace(/^import .*$/m,'const supabase = window.__mockSupabase;');
const all=['standard','red','blue','alpine','teal','violet','copper','aurora','neon-pink','neon'];
const menu=[['notifications','Benachrichtigungen','♧'],['profile','Mein Profil','♙'],['messages','Nachrichten','✉'],['friends','Freunde','♡'],['requests','Anfragen','♢'],['blocked','Blockiert','⊘'],['settings','Einstellungen','⚙'],['help','Hilfe','?'],['info','Info','ⓘ']].map(([p,l,i])=>'<button class="ec-compact-menu-item" data-ec-page="'+p+'" data-ec-compact-label="'+l+'" aria-label="'+l+'"><span class="ec-compact-menu-icon">'+i+'</span><span class="ec-compact-menu-label">'+l+'</span></button>').join('');
const nav=['Startseite','Mitglieder','Gruppen','Events','Community','Marktplatz','Immobilien','Gemeinden'].map(l=>'<button data-ec-page="'+l+'"><b>◆</b><span>'+l+'</span></button>').join('');
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body class="ec-regional-ui"><div id="root"><div class="app layout-standard"><div class="dashboard-layout"><main class="modern-main"><div class="content-root"><div class="home-page ec-home-simple" data-ec-magazine><div class="ec-home-magazine ec-hm-modern"><section class="ec-magazine-hero"><div class="ec-magazine-hero-stage"><div class="ec-magazine-hero-copy"><span class="ec-magazine-kicker">Ennstal · Heute</span><span class="ec-hm-greeting">Servus!</span><h2>Menschen. Region. Gemeinschaft.</h2><p>Willkommen in der Community.</p><div class="ec-magazine-hero-actions"><button class="primary-button">Mitglieder entdecken</button></div></div></div></section><div class="ec-hm-shortcut-grid"><button><strong>Mitglieder</strong></button><button><strong>Events</strong></button></div><section class="ec-hm-card"><h2>Neuigkeiten</h2><p>Willkommen in Ennstal Connect.</p></section><section class="ec-hm-card"><h2>Heute Geburtstag</h2><p>Heute sind keine freigegebenen Geburtstage vorhanden.</p></section><section class="panel" style="min-height:1000px"><h2>Community</h2><p>Weitere Beiträge</p></section></div></div></div></main></div><footer class="site-footer">Ennstal Connect</footer><div class="ec-mobile-quicknav"><nav class="ec-mobile-quicknav-bar"><button>Start</button><button>Mitglieder</button><button data-ec-alert-target="messages"><span>Chat</span></button><button>Community</button><button>Mehr</button></nav></div></div></div><div class="ec-regional-shell"><header class="ec-brand-masthead"><div class="ec-brand-logo">★ Ennstal Connect</div><div class="ec-brand-claim">Unsere Region.<br><b>Unsere Menschen.</b></div></header><nav class="ec-top-nav">'+nav+'<button class="ec-dock-toggle">☰</button></nav><aside class="ec-right-dock ec-compact-personal-dock"><div class="ec-dock-head"><span>MEIN BEREICH</span><strong>Testmitglied</strong><small class="ec-dock-role-line">MITGLIED</small></div><div class="ec-dock-identity"></div><button class="ec-dock-close">×</button><div class="ec-top-points-wallet"><span class="ec-wallet-points"><strong>200</strong></span><span class="ec-wallet-buy">100 [k]</span></div><div class="ec-dock-quick-label">SCHNELLAKTIONEN</div><div class="ec-compact-menu-grid">'+menu+'</div><div class="ec-online-friends-panel">Freunde online</div><div class="ec-dock-section-label">COMMUNITY</div><button data-ec-detail="visits">Profilbesucher</button><div data-panel="visits" class="ec-dock-detail is-open"><span class="ec-profile-visitor-copy"><strong>Mitglied</strong></span></div><div class="ec-sidebar-ads"><div class="ec-sidebar-ads-head"><strong>WERBUNG</strong></div></div><button class="ec-logout">Abmelden</button></aside></div></body>';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined,headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 let errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://fixture.test/**',async route=>{
  const basename=new URL(route.request().url()).pathname.slice(1);
  if(['hero.jpg','sideboard-mountain-sketch.webp'].includes(basename))await route.fulfill({path:path.join(root,'public',basename),contentType:basename.endsWith('webp')?'image/webp':'image/png'});
  else if(!basename)await route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  else await route.fulfill({status:404,body:''});
 });
 await page.goto('http://fixture.test/');
 await page.addStyleTag({content:css});
 await page.evaluate(()=>{
  let messages=[],notifications=[],callbacks={},account='fixture-user';
  function query(table){
   let q={select:()=>q,eq:()=>q,or:()=>q,is:()=>q,order:()=>q,limit:()=>q,then:(resolve,reject)=>Promise.resolve({data:table==='messages'?messages:notifications,count:table==='messages'?messages.length:notifications.length,error:null}).then(resolve,reject)};return q;
  }
  window.__events=[];
  window.addEventListener('ec:navigate',event=>window.__events.push(event.detail.page));
  window.addEventListener('ec:open-notifications',()=>window.__events.push('notifications'));
  window.__mockSupabase={from:query,auth:{getSession:async()=>({data:{session:{user:{id:account}}}}),onAuthStateChange:()=>{}},channel:()=>{const c={on:(_,filter,callback)=>{callbacks[filter.table]=callback;return c;},subscribe:cb=>{cb();return c;}};return c;},removeChannel:()=>{}};
  window.__setRows=(ms,ns)=>{messages=ms;notifications=ns;callbacks.messages?.();callbacks.notifications?.();};
  window.__setOnlyMessages=ms=>{messages=ms;callbacks.messages?.();};
 });
 await page.addScriptTag({content:code});
 await page.waitForFunction(()=>!!window.__setRows);
 const results=[];
 let seq=0;
 for(const [width,height] of [[1440,900],[1024,768],[390,844],[320,640],[768,1024]]){
  await page.setViewportSize({width,height});
  for(const theme of all){
   const id=++seq;
   await page.evaluate(({theme,width})=>{document.documentElement.dataset.ecTheme=theme;document.querySelector('.app').className='app '+(theme==='standard'?'layout-standard':'layout-theme-'+theme);document.body.classList.toggle('ec-dock-open',width<901);window.scrollTo(0,0);},{theme,width});
   if(width<901)await page.waitForTimeout(280);
   await page.evaluate(id=>window.__setRows([{id:'msg-'+id}],[{id:'notification-'+id,type:'PHOTO_LIKE'},{id:'mirror-'+id,type:'MESSAGE'}]),id);
   const modal=page.locator('.ec-mandatory-alert');
   await modal.waitFor({state:'visible',timeout:3000});
   const before=await page.evaluate(()=>{
    let d=document.querySelector('.ec-mandatory-alert'),b=document.querySelector('.ec-right-dock [data-ec-page="messages"]'),s=getComputedStyle(b),r=d.getBoundingClientRect(), br=b.getBoundingClientRect(),copy=d.querySelector('p').textContent;
    return {popup:[r.x,r.y,r.width,r.height],popupFits:r.x>=-1&&r.y>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,copy,buttonBg:s.backgroundImage,buttonAnimation:s.animationName,buttonOpacity:s.opacity,label:getComputedStyle(b.querySelector('.ec-compact-menu-label')).color,bounds:[br.x,br.y,br.width,br.height],overflow:document.documentElement.scrollWidth>innerWidth,scrollWidth:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('body *')].filter(e=>{let b=e.getBoundingClientRect();return b.width>0&&b.right>innerWidth+2&&getComputedStyle(e).position!=='fixed';}).map(e=>({tag:e.tagName,cls:typeof e.className==='string'?e.className:'',right:Math.round(e.getBoundingClientRect().right)})).slice(0,12)};
   });
   assert(before.popupFits,`${width} ${theme} popup overflow ${JSON.stringify(before.popup)}`);
   assert.match(before.copy,/1 ungelesene Nachricht und 1 neue Benachrichtigung/);
   assert.match(before.buttonBg,/rgb\(255, 220, 117\)/,`${width} ${theme} background changed by theme`);
   assert.equal(before.buttonAnimation,'ec-unread-orange-glow');
   assert.equal(before.buttonOpacity,'1');
   await page.keyboard.press('Escape');
   assert(await modal.isVisible(),'Escape dismissed modal');
   await page.mouse.click(1,1);
   assert(await modal.isVisible(),'backdrop dismissed modal');
   if(theme==='standard'&&width===390)await page.screenshot({path:path.join(dir,'mobile-popup.png')});
   await modal.getByRole('button',{name:'✓ Bestätigen'}).click();
   await modal.waitFor({state:'hidden',timeout:3000});
   assert.equal(await page.locator('.ec-right-dock [data-ec-page="messages"]').getAttribute('data-ec-unread'),'1');
   if(theme==='standard'&&width===1440)await page.screenshot({path:path.join(dir,'desktop-standard.png')});
   if(theme==='neon-pink'&&width===390)await page.screenshot({path:path.join(dir,'mobile-neon-pink.png')});
   if(width<901){
    await page.evaluate(()=>document.body.classList.remove('ec-dock-open'));
    await page.waitForTimeout(280);
    // No resize or polling needed after a drawer class change.
    const floating=page.locator('.ec-unread-message-float');
    await floating.waitFor({state:'visible',timeout:3000});
    const details=await floating.evaluate(el=>{let r=el.getBoundingClientRect(),s=getComputedStyle(el);return{fits:r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el,bg:s.backgroundImage,opacity:s.opacity}});
    assert(details.fits&&details.hit,`${width} ${theme} float not clickable: ${JSON.stringify(details)}`);
    assert.match(details.bg,/rgb\(255, 220, 117\)/);
    if(theme==='standard'&&width===390)await page.screenshot({path:path.join(dir,'mobile-standard.png')});
    await floating.click({timeout:3000});assert.equal(await page.evaluate(()=>window.__events.at(-1)),'messages');
   }
   await page.evaluate(()=>window.__setOnlyMessages([]));
   await page.waitForFunction(()=>!document.querySelector('.ec-right-dock [data-ec-page="messages"]').hasAttribute('data-ec-unread'));
   await page.evaluate(()=>window.__setRows([],[]));
   assert.equal(before.overflow,false,`Page overflow at ${width}px ${theme}`); results.push({width,theme,overflow:before.overflow,label:before.label});
   console.log('PASS',width,theme,'overflow',before.overflow,'label',before.label); if(before.overflow&&theme==='standard')console.log('OVERFLOW DETAILS',JSON.stringify(before));
  }
 }
 await page.setViewportSize({width:390,height:844});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.evaluate(()=>window.__setRows([],[{id:'notification-only',type:'EVENT_REMINDER'}]));
 const dialog=page.locator('.ec-mandatory-alert');
 await dialog.waitFor({state:'visible'});
 assert.equal(await dialog.locator('h2').textContent(),'Neue Benachrichtigung');
 await dialog.getByRole('button',{name:'Benachrichtigungen öffnen'}).click();
 assert.equal(await page.evaluate(()=>window.__events.at(-1)),'notifications');
 await page.evaluate(()=>window.__setRows([{id:'message-only'}],[]));
 await dialog.waitFor({state:'visible'});
 assert.equal(await dialog.locator('h2').textContent(),'Neue Nachricht');
 assert.equal(await page.locator('.ec-right-dock [data-ec-page="messages"]').evaluate(e=>getComputedStyle(e).animationName),'none');
 await dialog.getByRole('button',{name:'Nachrichten öffnen'}).click();
 assert.equal(await page.evaluate(()=>window.__events.at(-1)),'messages');
 console.log('RESULTS',JSON.stringify({cases:results.length,errors,overflow:results.filter(x=>x.overflow),singleNotifications:true,singleMessages:true,reducedMotion:true}));
 await browser.close();if(errors.length)process.exit(1);
})().catch(e=>{console.error(e);process.exit(1)});
