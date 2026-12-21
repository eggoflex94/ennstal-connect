import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async path => readFile(new URL(`../${path}`, import.meta.url), "utf8");

const requiredMainModules = ["./notification-center.js","./privacy-center.js","./account-deletion-admin.js","./legal-evidence-admin.js","./admin-workspace.js","./regional-shell.js","./clean-profile-runtime.js","./clean-layout.css","./clean-components.css","./role-region-polish.css","./sidebar-compact-polish.css","./global-role-identity-polish.css","./people-links-polish.css"];

test("main entry keeps critical member/admin/regional modules wired without legacy layout stack", async () => {const main=await source("src/main.jsx");for(const module of requiredMainModules) assert.match(main,new RegExp(module.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));for(const legacy of ["mobile-admin-production.css","member-grid-final.css","role-theme-lock.css","profile-simple.css"])assert.doesNotMatch(main,new RegExp(legacy.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));assert.doesNotMatch(main,/live-notifications\.js/);});

test("native member card renders role theme, identity and separated age/presence", async()=>{const card=await source("src/MemberCardView.jsx");assert.match(card,/data-member-id=\{member\.id\}/);assert.match(card,/data-home-region-id=\{member\.home_region_id/);assert.match(card,/data-role-theme=\{presentation\.theme\}/);assert.match(card,/roleIdentity\(member\)/);assert.doesNotMatch(card,/role-star-member\.svg/);assert.match(card,/presentation\.star &&/);assert.match(card,/className="ec-member-realname"/);assert.match(card,/className="ec-member-age"/);assert.match(card,/ec-member-presence-line/);assert.doesNotMatch(card,/isAdminCard && member\.last_active_at/);assert.match(card,/loading="lazy"/);assert.match(card,/tabIndex=\{interactive \? 0 : undefined\}/);});

test("central role identity never gives normal members a role star", async()=>{const code=await source("src/roleIdentity.js");assert.match(code,/return \{ key:"member", label:"Mitglied", mark:"", icon:null/);assert.doesNotMatch(code,/role-star-member\.svg/);});

test("global identity layer is loaded last and uses role star plus nickname only",async()=>{const main=await source("src/main.jsx"),code=await source("src/global-role-identity-polish.js"),css=await source("src/global-role-identity-polish.css");const globalIndex=main.indexOf('./global-role-identity-polish.js');const sidebarIndex=main.indexOf('./sidebar-compact-polish.js');assert.ok(globalIndex>sidebarIndex);assert.match(code,/ec-global-role-identity/);assert.match(code,/starFor\(p(?:,[^)]*)?\)/);assert.match(code,/nick\(p\)/);assert.match(css,/\.ec-global-role-duplicate\{display:none!important\}/);});

test("member card and registration are native source without build-time layout rewriting",async()=>{const app=await source("src/App.jsx"),config=await source("vite.config.js");assert.match(app,/import MemberCardView from "\.\/MemberCardView\.jsx"/);assert.match(app,/function MemberCard\(props\).*MemberCardView/s);assert.match(app,/home_region_slug/);assert.doesNotMatch(config,/ennstal-native-member-card|transform\(code/);});

test("regional shell loads server regions and resolves regional admin labels by active region",async()=>{const code=await source("src/regional-shell.js");assert.match(code,/from\('regions'\)/);assert.match(code,/regional_admin_assignments/);assert.match(code,/HEAD_ADMIN/);assert.match(code,/ADMIN/);assert.match(code,/Regional Admin/);assert.match(code,/Community Plus/);assert.match(code,/regionalAdminHere/);assert.match(code,/activeRegion\?\.id/);assert.match(code,/ec:region-change/);assert.doesNotMatch(code,/location\.reload\(\)/);});

test("native directory owns all-region and active-region filtering",async()=>{const code=await source("src/regional-shell.js"),native=await source("src/NativeMembersDirectory.jsx");assert.match(code,/if\(card\.closest\('\.native-members-directory'\)\)card\.hidden=false/);assert.doesNotMatch(code,/card\.hidden=!searching&&p\.home_region_id!==activeRegion\.id/);assert.match(native,/regionId === "ALL"/);assert.match(native,/member\.home_region_id === regionId/);});

test("regional and global views keep homepage and community content scoped",async()=>{const app=await source("src/App.jsx");assert.match(app,/const activeRegionIsGlobal = activeRegion\?\.slug === "global"/);assert.match(app,/const activeRegionId = activeRegionIsGlobal \? null : \(activeRegion\?\.id \|\| profile\?\.home_region_id \|\| null\)/);assert.match(app,/const regionFilter = \(entries\) => activeRegionId \? entries\.filter\(\(entry\) => entry\.region_id === activeRegionId \|\| entry\.region_id == null\) : entries/);for(const table of ["homepage_sections","news","community_events","community_ads","forum_posts","community_requests"]){assert.match(app,new RegExp("from\\(\\\""+table+"\\\"\\)"));}assert.match(app,/ec_region_group_directory/);assert.match(app,/ec_region_featured_community_group/);assert.match(app,/homepageSections=\{regionFilter\(homepageSections\)\}/);assert.match(app,/groups=\{regionFilter\(groups\)\}/);assert.match(app,/events=\{regionFilter\(communityEvents\)\}/);assert.match(app,/ads=\{regionFilter\(communityAds\)\}/);assert.doesNotMatch(app,/page === "forum"/);assert.match(app,/slug === "global"/);});


test("news and event rights do not grant each other or group management",async()=>{const app=await source("src/App.jsx");assert.ok(app.includes('const canManageNews = hasAdminPermission("manage_news")'));assert.ok(app.includes('const canManageEvents = hasAdminPermission("manage_events")'));assert.ok(app.includes('canManage={canManageNews}'));assert.ok(app.includes('canCreateEvent={canManageEvents || canPhotographActiveRegion}'));assert.doesNotMatch(app,/const canManageActiveRegion/);});

test("profile visits use their real timestamp and open the visitor profile",async()=>{const code=await source("src/regional-shell.js");assert.match(code,/order\('visited_at'/);assert.match(code,/row\.visited_at\|\|row\.created_at/);assert.match(code,/ec:open-profile/);assert.match(code,/avatar_url/);});

test("clean layout has mobile dock and single-column member fallback",async()=>{const css=await source("src/clean-layout.css");assert.match(css,/@media\(max-width:900px\)/);assert.match(css,/\.ec-right-dock/);assert.match(css,/grid-template-columns:1fr!important/);assert.match(await source("src/clean-components.css"),/repeat\(auto-fill,minmax\(min\(100%,235px\),1fr\)\)/);});

test("clean components keep compact profile and dock surfaces",async()=>{const css=await source("src/clean-components.css");assert.match(css,/\.ec-clean-profile/);assert.match(css,/\.ec-dock-identity/);assert.match(css,/\.ec-dock-detail/);assert.match(css,/member-card/);});

test("notification center remains private and realtime",async()=>{const code=await source("src/notification-center.js");assert.match(code,/auth\.getSession\(\)/);assert.doesNotMatch(code,/auth\.getUser\(\)/);assert.match(code,/\.eq\("user_id",uid\)/);assert.match(code,/member_mark_notification_read/);assert.match(code,/removeChannel\(channel\)/);});

test("friend requests use the canonical friendships table",async()=>{const code=await source("src/Friends.jsx");assert.match(code,/from\("friendships"\)/);assert.match(code,/\.eq\("receiver_id", user\.id\)/);});

test("admin workspace checks signed-in active admin role",async()=>{const code=await source("src/admin-workspace.js");assert.match(code,/auth\.getUser\(\)/);assert.match(code,/allowed=p\?\.account_status==="ACTIVE"&&\(isHead\|\|isGlobalAdmin\|\|isRegionalAdmin\|\|canReviewAccounts\)/);assert.match(code,/a\.active&&a\.region_id===activeId/);assert.match(code,/head_admin_system_diagnostics/);});

test("legal evidence and deletion flows keep explicit confirmations",async()=>{const legal=await source("src/legal-evidence-admin.js"),deletion=await source("src/account-deletion-admin.js");assert.match(legal,/RECHTLICHE ANFRAGE BESTAETIGT/);assert.match(deletion,/LOESCHUNG ENDGUELTIG DURCHFUEHREN/);});

test("member privacy controls use server-side RPCs",async()=>{const center=await source("src/privacy-center.js"),lastName=await source("src/last-name-privacy.js");assert.match(center,/member_privacy_export/);assert.match(lastName,/set_last_name_privacy/);});

test("React profile keeps private fields restricted and legacy DOM replacement disabled",async()=>{const legacy=await source("src/clean-profile-runtime.js");assert.doesNotMatch(legacy,/innerHTML|replaceWith/);const code=await source("src/ProfileView.jsx");const body=code.match(/function privacyVisible\(member, field, mine, viewerIsAdmin\) \{([\s\S]*?)\n\}/)[1];const visible=new Function("member","field","mine","viewerIsAdmin",body);assert.equal(visible({privacy_settings:{city:"PRIVATE"}},"city",false,false),false);assert.equal(visible({privacy_settings:{city:"PRIVATE"}},"city",true,false),true);assert.equal(visible({privacy_settings:{city:"PRIVATE"}},"city",false,true),true);assert.equal(visible({privacy_settings:{city:"PUBLIC"}},"city",false,false),true);});

test("supporter role remains gold with black nickname in clean layout",async()=>{const css=await source("src/clean-layout.css");assert.match(css,/data-role-theme="supporter"/);assert.match(css,/#ffe532/);assert.match(css,/#050505/);});

test("linked people presentation keeps online friends text-only and responsibilities profile-linked",async()=>{const code=await source("src/people-links-polish.js"),css=await source("src/people-links-polish.css");assert.match(code,/ec-online-friend/);assert.match(code,/ec-region-responsibility-person/);assert.match(code,/ec:open-profile/);assert.match(css,/\.ec-dock-detail-row>img\{display:none!important\}/);assert.match(css,/\.ec-responsibility-avatar\{display:block!important/);});

test("service worker cleanup prevents stale application shells",async()=>{const main=await source("src/main.jsx");assert.match(main,/getRegistrations\(\)/);assert.match(main,/registration\.unregister\(\)/);assert.doesNotMatch(main,/serviceWorker\.register/);});


test("deferred admin modules stay reachable instead of disappearing from the UI", async()=>{
  const main=await source("src/main.jsx");
  const deferred=await source("src/deferred-admin-enhancements.js");
  assert.ok(main.includes('import "./deferred-admin-enhancements.js";'));
  assert.ok(main.includes('import "./admin-central-hub.js";'), "shared admin center must load eagerly");
  for(const module of [
    "./admin-dashboard-modern.js","./admin-community-popup-manager.js","./admin-central-permissions.js",
    "./business-account-admin-fix.js","./head-admin-activity-folders.js","./admin-reload-watch.js","./admin-system-watch.js",
    "./profile-admin-tools-unified.js","./profile-admin-role-actions.js"
  ]) assert.ok(deferred.includes(module), `missing deferred module: ${module}`);
  for(const page of ["admin","reports","admin-forum","admin-account-review","adminTools","legal","profile","profile-preview","member-profile","members"])
    assert.ok(deferred.includes(`\'${page}\'`) || deferred.includes(`"${page}"`), `missing deferred page route: ${page}`);
  assert.ok(deferred.includes(".member-profile-page[data-profile-id]"));
});

test("core visible community surfaces remain wired while performance code changes", async()=>{
  const app=await source("src/App.jsx");
  for(const label of ["Nachrichten","Forum","Mitglieder","Gruppen","Events"])
    assert.ok(app.includes(label), `missing visible community label: ${label}`);
  for(const table of ["messages","forum_posts","community_events","community_ads","member_photos"])
    assert.ok(app.includes(`from("${table}")`), `missing community data source: ${table}`);
});


test("Events navigation has a rendered page and Head Admin access stays visibly wired", async()=>{
  const app=await source("src/App.jsx");
  const main=await source("src/main.jsx");
  assert.ok(app.includes('page === "events"'), "Events navigation target must render content");
  assert.ok(main.includes('import "./admin-access-placement-final.js";'), "final admin access placement must load at startup");
});


test("head admin error center stays wired and system notifications open it", async()=>{
  const main=await source("src/main.jsx");
  const monitor=await source("src/error-monitor.js");
  const center=await source("src/admin-error-center.js");
  const notifications=await source("src/notification-center.js");
  const network=await source("src/networkFetch.js");
  const sql=await source("supabase/head_admin_error_center.sql");

  assert.match(main,/import "\.\/error-monitor\.js"/);
  assert.match(main,/import "\.\/admin-error-center\.js"/);
  assert.match(monitor,/window\.addEventListener\("error"/);
  assert.match(monitor,/unhandledrejection/);
  assert.match(monitor,/ec:network-error/);
  assert.match(monitor,/LAYOUT/);
  assert.match(network,/record_client_error/);
  assert.match(network,/response\.status >= 500/);
  assert.match(center,/head_admin_error_summary/);
  assert.match(center,/head_admin_error_feed/);
  assert.match(center,/head_admin_set_error_status/);
  assert.match(center,/ec:open-system-errors/);
  assert.match(notifications,/SYSTEM_ERROR/);
  assert.match(notifications,/ec:open-system-errors/);
  assert.match(sql,/private\.app_error_events/);
  assert.match(sql,/revoke all on table private\.app_error_events from public, anon, authenticated/);
  assert.match(sql,/not public\.ec_is_head_admin\(\)/);
  assert.match(sql,/grant execute on function public\.record_client_error[\s\S]*to authenticated/);
});


test("error center does not depend on auth user endpoint and stays visible on backend failure", async()=>{
  const center=await source("src/admin-error-center.js");
  const monitor=await source("src/error-monitor.js");
  const network=await source("src/networkFetch.js");

  assert.ok(!center.includes("supabase.auth.getUser()"), "error center must not call /auth/v1/user");
  assert.ok(!monitor.includes("supabase.auth.getUser()"), "error reporter must not call /auth/v1/user");
  assert.match(center,/Berechtigung und Verbindung werden geprüft/);
  assert.match(center,/Verbindung nicht verfügbar/);
  assert.match(center,/head_admin_error_summary/);
  assert.match(network,/head_admin_error_summary/);
  assert.match(network,/head_admin_error_feed/);
});


test("high-frequency UI modules do not hammer the auth user endpoint", async()=>{
  const paths=[
    "src/sidebar-reward-progress.js",
    "src/regional-shell.js",
    "src/sidebar-friends-newsfeed.js",
    "src/personal-dashboard-final-fix.js",
    "src/notification-center.js",
    "src/dashboard-top-polish.js",
    "src/role-region-polish.js",
    "src/sidebar-role-pin.js"
  ];
  for(const path of paths){
    const code=await source(path);
    assert.ok(!code.includes("auth.getUser()"), `${path} must use local session data for repeated UI identity reads`);
    assert.ok(code.includes("auth.getSession()"), `${path} must keep a local session identity source`);
  }
  const network=await source("src/networkFetch.js");
  assert.match(network,/isAuthUserRead/);
  assert.match(network,/10_000/);
});


test("modern admin dashboard always loads its own styles", async()=>{
  const dashboard=await source("src/admin-dashboard-modern.js");
  const css=await source("src/admin-dashboard-modern.css");
  assert.match(dashboard,/import "\.\/admin-dashboard-modern\.css";/);
  for(const selector of [".ec-admin-modern",".ec-admin-tabs",".ec-admin-stat-grid",".ec-admin-system-row",".ec-admin-notice-row"])
    assert.ok(css.includes(selector), `missing admin dashboard selector: ${selector}`);
});


test("admin dashboard actions navigate instead of silently failing on missing DOM targets", async()=>{
  const code=await source("src/admin-dashboard-modern.js");
  assert.match(code,/async function navigateAndFocus/);
  assert.match(code,/navigateAndFocus\("reports","\.report-list"\)/);
  assert.match(code,/navigateAndFocus\("admin","\.admin-member-cards"\)/);
  assert.match(code,/navigateAndFocus\("admin","\.admin-email-directory"\)/);
  assert.match(code,/async function openVerificationReview/);
  assert.match(code,/new CustomEvent\("ec:navigate"/);
  assert.doesNotMatch(code,/\["Meldungen",d\.reports,\(\)=>scrollTo\("\.report-list"\)\]/);
  assert.doesNotMatch(code,/\["✓ Verifizierungen",\(\)=>document\.querySelector\("\.admin-review-button"\)\?\.click\(\)\]/);
});


test("first-paint assets stay lightweight, cacheable and preloaded", async()=>{
  const app=await source("src/App.jsx");
  const memberCard=await source("src/MemberCardView.jsx");
  const regional=await source("src/regional-shell.js");
  const main=await source("src/main.jsx");
  const index=await source("index.html");
  const headers=await source("public/_headers");
  const avatar=await source("public/community-default-avatar-fast.svg");

  for(const code of [app,memberCard,regional])
    assert.ok(code.includes("/community-default-avatar-fast.svg"), "visible fallback avatar must use lightweight SVG");

  assert.ok(!app.includes('const DEFAULT_AVATAR = "/community-default-avatar.png"'));
  assert.match(index,/preconnect" href="https:\/\/eqfvhgiyrofjscvimvrc\.supabase\.co"/);
  assert.match(index,/preload" as="image" href="\/ennstal-connect-wordmark\.svg"/);
  assert.match(index,/preload" as="image" href="\/community-default-avatar-fast\.svg"/);
  assert.match(headers,/\/\*\.svg[\s\S]*stale-while-revalidate=86400/);
  assert.match(headers,/\/\*\.png[\s\S]*stale-while-revalidate=86400/);
  assert.match(main,/ec-app-shell-build/);
  assert.ok(avatar.length < 10000, "fallback avatar must remain lightweight");
});


test("first-paint assets stay cacheable and legacy service workers self-heal", async()=>{
  const headers=await source("public/_headers");
  const index=await source("index.html");
  const main=await source("src/main.jsx");
  const app=await source("src/App.jsx");
  const cards=await source("src/MemberCardView.jsx");
  const shell=await source("src/regional-shell.js");

  assert.match(headers,/\/\*\.svg[\s\S]*Cache-Control: public/);
  assert.match(headers,/\/\*\.png[\s\S]*Cache-Control: public/);
  assert.match(headers,/\/assets\/\*[\s\S]*immutable/);
  assert.match(index,/preconnect[^>]+supabase\.co/);
  assert.match(index,/community-default-avatar-fast\.svg/);
  assert.match(index,/ennstal-connect-wordmark\.svg/);
  assert.match(app,/community-default-avatar-fast\.svg/);
  assert.match(cards,/community-default-avatar-fast\.svg/);
  assert.match(shell,/community-default-avatar-fast\.svg/);
  assert.match(main,/ec-app-shell-build/);
  assert.match(main,/window\.location\.replace\(url\.toString\(\)\)/);
});


test("stable profile enhancement does not move React-owned nodes or insert against stale parents", async()=>{
  const code=await source("src/stable-app.js");
  assert.match(code,/if\(!root\.isConnected\|\|hero\.parentNode!==root\)return/);
  assert.match(code,/currentHero!==hero/);
  assert.match(code,/cloneNode\(true\)/);
  assert.match(code,/hero\.before\(layout\)/);
  assert.doesNotMatch(code,/root\.insertBefore\(layout,hero\)/);
  assert.doesNotMatch(code,/photo\.appendChild\(avatar\)/);
  assert.doesNotMatch(code,/actions\.appendChild\(button\)/);
});

test("stable dock enhancement is idempotent instead of remove-and-reinsert churn", async()=>{
  const code=await source("src/stable-app.js");
  assert.match(code,/let box=dock\.querySelector\(':scope > \.ec-stable-admin-dock'\)/);
  assert.match(code,/if\(!box\)/);
  assert.ok(!code.includes(".ec-production-logout,.ec-stable-admin-dock').forEach(el=>el.remove())"));
});


test("municipality partnership module stays wired and scoped", async()=>{
  const main=await source("src/main.jsx");
  const module=await source("src/municipality-module.js");
  const sql=await source("supabase/migrations/20260920213000_municipality_partnership_module.sql");
  assert.ok(main.includes('import "./municipality-module.js";'));
  assert.ok(main.includes('import "./municipality-module.css";'));
  assert.match(module,/ec_municipality_context/);
  assert.match(module,/ec_submit_citizen_request/);
  assert.match(module,/ec_municipality_staff_requests/);
  assert.match(module,/ec_municipality_update_request/);
  assert.match(module,/data-ec-page="municipality"/);
  assert.match(sql,/create table if not exists public\.municipality_profiles/);
  assert.match(sql,/create table if not exists public\.municipality_staff/);
  assert.match(sql,/create table if not exists public\.municipality_notices/);
  assert.match(sql,/create table if not exists public\.citizen_requests/);
  assert.match(sql,/enable row level security/);
  assert.match(sql,/ec_municipality_can_manage/);
  assert.match(sql,/reporter_id = auth\.uid\(\)/);
});


test("primary navigation stays focused and Community groups secondary areas", async()=>{
  const shell=await source("src/regional-shell.js");
  const app=await source("src/App.jsx");
  const municipality=await source("src/municipality-module.js");
  const {TOP_LINKS}=await import("../src/community-navigation.js");
  const topLinks=TOP_LINKS.map(link=>link[1]).join(",");
  for(const label of ["Startseite","Mitglieder","Gruppen","Events","Community"]) assert.ok(topLinks.includes(label), `missing primary nav item: ${label}`);
  for(const label of ["Fotos","Neuigkeiten","Forum"]) assert.ok(!topLinks.includes(label), `secondary item leaked into primary nav: ${label}`);
  assert.match(app,/className="community-section-links"/);
  assert.match(app,/page:"news"/);
  assert.match(app,/page:"photos"/);
  assert.match(app,/page:"municipality"/);
  assert.match(app,/Gemeinde & Service/);
  assert.ok(!municipality.includes("nav.appendChild(button)"));
});


test("mobile navigation never reparents React-owned top-nav buttons", async()=>{
  const code=await source("src/mobile-nav-runtime.js");
  assert.doesNotMatch(code,/appendChild\(button\)/);
  assert.doesNotMatch(code,/insertBefore\(button/);
  assert.doesNotMatch(code,/nav\.prepend\(rail\)/);
  assert.match(code,/classList\.toggle\('ec-mobile-nav-ready'/);
});


test("runtime DOM insertion guards avoid stale insertBefore references", async()=>{
  const paths=[
    "src/admin-online-status.js",
    "src/last-name-privacy.js",
    "src/community-event-region-fix.js",
    "src/sidebar-reward-progress.js",
    "src/standard-theme-runtime.js",
    "src/community-support-verification.js",
    "src/member-extras.js",
    "src/sidebar-compact-polish.js",
    "src/mobile-nav-runtime.js",
    "src/stable-app.js"
  ];
  for(const path of paths){
    const code=await source(path);
    assert.doesNotMatch(code,/\.insertBefore\(/, `${path} must not insert against a potentially stale reference node`);
  }
});

test("async DOM enhancers revalidate their live surfaces before mutation", async()=>{
  const adminOnline=await source("src/admin-online-status.js");
  const lastName=await source("src/last-name-privacy.js");
  const eventRegion=await source("src/community-event-region-fix.js");
  const stable=await source("src/stable-app.js");
  assert.match(adminOnline,/!form\.isConnected/);
  assert.match(lastName,/!section\.isConnected/);
  assert.match(eventRegion,/!form\.isConnected \|\| form !== eventForm\(\)/);
  assert.match(stable,/!root\.isConnected\|\|hero\.parentNode!==root/);
});


test("legacy DOM reparenting layers stay disabled on React-owned surfaces", async()=>{
  const main=await source("src/main.jsx");
  const deferred=await source("src/deferred-admin-enhancements.js");
  assert.doesNotMatch(main,/^import "\.\/home-modern-final\.js";/m);
  assert.doesNotMatch(main,/^import "\.\/profile-layout-organizer\.js";/m);
  assert.doesNotMatch(deferred,/import\('\.\/admin-compact-enhancements\.js'\)/);
});

test("point suspension migration keeps status fields consistent at minus ten", async()=>{
  const sql=await source("supabase/migrations/20260920224000_point_suspension_consistency.sql");
  assert.match(sql,/coalesce\(new\.points,\s*0\) <= -10/);
  assert.match(sql,/account_status = 'SUSPENDED'/);
  assert.match(sql,/is_suspended = true/);
  assert.match(sql,/ec_is_protected_admin_target/);
});


test("legacy polish scripts that mutate React-owned DOM stay disabled", async()=>{
  const main=await source("src/main.jsx");
  for(const script of [
    "role-region-polish.js",
    "sidebar-compact-polish.js",
    "global-role-identity-polish.js",
    "people-links-polish.js",
    "community-contact-cleanup.js",
    "home-modern-final.js",
    "profile-layout-organizer.js"
  ]){
    assert.doesNotMatch(main,new RegExp('^import "\\.\\/'+script.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+'";','m'));
  }
});


test("member profile exposes groups forum posts and friends as dedicated tabs", async()=>{
  const app=await source("src/App.jsx");
  const tabs=await source("src/ProfileSocialTabs.jsx");
  const css=await source("src/profile-social-tabs.css");
  const sql=await source("supabase/migrations/20260920235000_profile_social_overview.sql");
  assert.match(app,/ProfileSocialTabs/);
  assert.match(tabs,/label:"Gruppen"/);
  assert.match(tabs,/label:"Forum-Beiträge"/);
  assert.match(tabs,/label:"Freunde"/);
  assert.match(tabs,/MemberCardView/);
  assert.match(tabs,/ec_profile_social_overview/);
  assert.match(css,/profile-social-member-grid/);
  assert.match(sql,/friend_count/);
  assert.match(sql,/group_count/);
  assert.match(sql,/forum_post_count/);
});

test("legacy duplicate friend and group blocks are removed from member profile", async()=>{
  const app=await source("src/App.jsx");
  const start=app.indexOf("function MemberProfile(");
  const end=app.indexOf("function PublicProfileUpdatesPreview",start);
  const block=app.slice(start,end);
  assert.doesNotMatch(block,/className="public-friends"/);
  assert.doesNotMatch(block,/<MemberGroups member={member}/);
});


test("personal dashboard keeps React DOM ownership stable on narrow screens", async()=>{
  const code=await source("src/personal-dashboard-final-fix.js");
  const css=await source("src/layout-overlap-authority.css");
  assert.match(code,/max-width:1050px/);
  assert.match(code,/classList\.toggle\('ec-document-flow-dock',!compact\)/);
  assert.doesNotMatch(code,/document\.body\.appendChild\(dock\)/);
  assert.doesNotMatch(code,/main\.appendChild\(dock\)/);
  assert.match(code,/addEventListener\('resize',schedule/);
  assert.doesNotMatch(css,/ec-stable-personal-dock\.ec-document-flow-dock\{grid-column:1/);
});

test("member profile uses the current central role identity without regional admins", async()=>{
  const code=await source("src/member-profile-final.js");
  assert.match(code,/const identity=roleIdentity\(target\)/);
  assert.match(code,/label:identity.label,star:identity.icon/);
  assert.doesNotMatch(code,/regional_admin_assignments|Regional Admin/);
});


test("regional dashboard renders its compact icon grid natively", async()=>{
  const shell=await source("src/regional-shell.js");
  assert.match(shell,/ec-right-dock ec-compact-personal-dock/);
  assert.match(shell,/class="ec-compact-menu-grid"/);
  for(const label of ["Benachrichtigungen","Mein Profil","Nachrichten","Freunde","Anfragen","Blockiert","Einstellungen","Hilfe","Heimatregion ändern"]){
    assert.ok(shell.includes(label), "missing dashboard item: "+label);
  }
  assert.match(shell,/ec-compact-menu-icon/);
  assert.match(shell,/DOCK_ICONS/);
});


test("Admin Central is only in the regional quick-access list, not the compact dashboard grid", async()=>{
  const hub=await source("src/admin-central-hub.js");
  const placement=await source("src/admin-access-placement-final.js");
  assert.match(hub,/querySelector\(':scope > \.ec-compact-menu-grid'\)/);
  assert.match(hub,/menu\.querySelectorAll\('\[data-ec-admin-central-hub="1"\], \.ec-admin-central-entry'\)\.forEach\(node => node\.remove\(\)\)/);
  assert.match(hub,/\['Admin-Zentrale','hub',true\]/);
  assert.doesNotMatch(hub,/menu\.appendChild\(button\)/);
  assert.match(placement,/:not\(\[data-ec-admin-central-hub="1"\]\)/);
});

test("network monitor coalesces transient timeout bursts and uses a safer read timeout", async()=>{
  const monitor=await source("src/error-monitor.js");
  const network=await source("src/networkFetch.js");
  assert.match(monitor,/NETWORK_BURST_COOLDOWN_MS = 60_000/);
  assert.match(monitor,/Serververbindung verzögert/);
  assert.match(monitor,/severity: Number\(d\.status\) >= 500 \? "ERROR" : "WARN"/);
  assert.match(network,/timeoutMs = 12_000/);
  assert.match(network,/visibilityState === "hidden"/);
  assert.match(network,/record_presence/);
});


test("session bootstrap recovers without requiring a manual Ctrl+R", async()=>{
  const app=await source("src/App.jsx");
  const main=await source("src/main.jsx");
  assert.match(app,/bootstrapRetry = useRef/);
  assert.match(app,/const attempt = \+\+bootstrapRetry\.current\.count/);
  assert.match(app,/window\.setTimeout\(\(\) => \{/);
  assert.match(app,/void loadAllRef\.current\?\.\(\)/);
  assert.match(app,/addEventListener\("pageshow", handlePageShow\)/);
  assert.match(app,/visibilitychange/);
  assert.match(app,/15000/);
  assert.match(main,/ec-app-shell-build/);
  assert.match(main,/getRegistrations\(\)/);
  assert.match(main,/url\.searchParams\.get\(reloadParam\) === buildId/);
});


test("Community hub keeps readable desktop and mobile layout", async()=>{
  const main=await source("src/main.jsx");
  const css=await source("src/community-hub-final.css");
  assert.ok(main.includes('import "./community-hub-final.css";'));
  assert.match(css,/\.community-section-links\{/);
  assert.match(css,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/\.community-hub-layout\{/);
  assert.match(css,/minmax\(320px,\.95fr\)/);
  assert.match(css,/\.hub-row:not\(:has\(>img\)\)>div/);
  assert.match(css,/justify-self:start/);
  assert.match(css,/@media\(max-width:760px\)/);
});


test("secondary tools stay inside Community instead of crowding primary navigation", async()=>{
  const app=await source("src/App.jsx");
  const support=await source("src/community-support-verification.js");
  const rules=await source("src/community-rules-runtime.js");
  const reels=await source("src/community-reels.js");
  for(const label of ["Reels","Regeln","Support"]) assert.ok(app.includes(`<b>${label}</b>`));
  assert.match(app,/ec:open-rules/);
  assert.match(app,/ec:open-support/);
  assert.match(app,/page:"reels"/);
  assert.doesNotMatch(support,/ensureSupportNav/);
  assert.doesNotMatch(rules,/insertBefore\(button/);
  assert.doesNotMatch(reels,/insertBefore\(button/);
});

test("dashboard utility shortcuts remain icon-only", async()=>{
  const css=await source("src/admin-central-hub.css");
  assert.match(css,/ec-dashboard-utility-button>\.ec-compact-menu-label[\s\S]*display:none!important/);
});


test("native regional-shell handlers remain authoritative for navigation", async()=>{
  const ui=await source("src/ui-requested-fixes.js");
  const shell=await source("src/regional-shell.js");
  const deferred=await source("src/deferred-admin-enhancements.js");
  assert.doesNotMatch(ui,/react-navigation-bridge\.js/);
  assert.match(shell,/document\.querySelector\(\`\[data-ec-detail=/);
  assert.doesNotMatch(deferred,/regional-admin-tools-bridge\.js/);
});

test("app waits for stale service-worker cleanup before React bootstrap", async()=>{
  const main=await source("src/main.jsx");
  assert.match(main,/async function bootstrap\(\)/);
  assert.match(main,/await removeLegacyAppShellOnce\(\)/);
  assert.match(main,/if \(reloading\) return/);
  assert.match(main,/ec-app-shell-build/);
  assert.match(main,/return true/);
});


test("touch and narrow layouts no longer force a clipped desktop canvas", async()=>{
  const touch=await source("src/touch-desktop-stability.css");
  const nav=await source("src/navigation-cleanup-final.css");
  const dashboard=await source("src/personal-dashboard-final-fix.js");
  assert.doesNotMatch(touch,/min-width:\s*1180px/);
  assert.match(nav,/@media\(max-width:1050px\)/);
  assert.match(nav,/transform:translateX\(105%\)!important/);
  assert.match(nav,/\.ec-dock-open \.ec-right-dock/);
  assert.match(dashboard,/max-width:1050px/);
});


test("Admin Forum opens the host rendered by Admin Central", async()=>{
  const hub=await source("src/admin-central-hub.js");
  assert.match(hub,/class="ec-admin-hub-forum-host"/);
  assert.match(hub,/querySelector\?\.\('\.ec-admin-hub-forum-host'\)/);
  assert.doesNotMatch(hub,/querySelector\('\.ec-admin-forum-host'\)/);
});


test("Admin Forum visibility toggles never write to a missing node", async()=>{
  const hub=await source("src/admin-central-hub.js");
  assert.match(hub,/if \(!host \|\| !gridEl\) return/);
});

test("capture-phase lightweight dashboard navigation is not loaded", async()=>{
  const html=await source("index.html");
  assert.doesNotMatch(html,/lightweight-dashboard-nav\.js/);
  assert.match(html,/width=device-width/);
  assert.doesNotMatch(html,/content="width=1180"/);
});


test("municipality accounts have a dedicated protected role and regional management rights", async()=>{
  const sql=await source("supabase/migrations/20260922123000_municipality_account_role.sql");
  const protection=await source("supabase/migrations/20260922124500_municipality_role_protection.sql");
  assert.match(sql,/alter type public\.user_role add value if not exists 'MUNICIPALITY'/);
  assert.match(sql,/new_role not in \('MEMBER','SUPPORTER','ADMIN','MUNICIPALITY'\)/);
  assert.match(sql,/upper\(p\.role::text\) = 'MUNICIPALITY'/);
  assert.match(sql,/p\.home_region_id = p_region_id/);
  assert.match(protection,/HEAD_ADMIN','ADMIN','MUNICIPALITY/);
});

test("municipality accounts render green identity and immediate login benefits", async()=>{
  const app=await source("src/App.jsx");
  const card=await source("src/MemberCardView.jsx");
  const identity=await source("src/roleIdentity.js");
  const css=await source("src/municipality-role.css");
  const main=await source("src/main.jsx");
  assert.match(card,/roleIdentity\(member\)/);
  assert.match(identity,/role === "MUNICIPALITY"/);
  assert.match(identity,/role-star-green\.svg/);
  assert.match(identity,/label:"Gemeinde"/);
  assert.match(app,/function MunicipalityWelcome/);
  assert.match(app,/Offizielle Hinweise veröffentlichen/);
  assert.match(app,/Bürgeranliegen bearbeiten/);
  assert.match(app,/Gemeindebereich öffnen/);
  assert.match(css,/role-theme-municipality/);
  assert.match(css,/--ec-municipality-green/);
  assert.ok(main.indexOf('import "./municipality-role.css";') > main.indexOf('import "./member-card-exact-authority.css";'));
});

test("municipality area includes navigation, introduction and official management cockpit", async()=>{
  const app=await source("src/App.jsx");
  const module=await source("src/municipality-module.js");
  const css=await source("src/municipality-module.css");
  assert.match(app,/municipality: "municipality"/);
  assert.match(app,/page === "municipality"/);
  assert.match(module,/GEMEINDE & SERVICE · EINFÜHRUNG/);
  assert.match(module,/Offizielle Informationen und Bürgeranliegen/);
  assert.match(module,/Willkommen im offiziellen Gemeindebereich/);
  assert.match(module,/requestAnimationFrame\(\(\)=>void render\(\)\)/);
  assert.match(module,/GEMEINDE-COCKPIT/);
  assert.match(module,/ec_municipality_save_profile/);
  assert.match(module,/Gemeindeprofil & Kontaktdaten bearbeiten/);
  assert.match(module,/ec-municipality-profile-form/);
  assert.match(css,/ec-municipality-intro/);
  assert.match(css,/ec-municipality-cockpit/);
  assert.match(css,/ec-municipality-profile-settings/);
});

test("Head Admin can assign and filter municipality accounts", async()=>{
  const manager=await source("src/admin-role-manager.js");
  assert.match(manager,/MUNICIPALITY_STAR/);
  assert.match(manager,/<option value="MUNICIPALITY">Gemeinde<\/option>/);
  assert.match(manager,/\['municipality','Gemeinden'\]/);
  assert.match(manager,/new_role:'MUNICIPALITY'|MUNICIPALITY/);
});


test("regional shell base layout CSS is loaded before final navigation authority", async()=>{
  const main=await source("src/main.jsx");
  assert.match(main,/import "\.\/regional-shell\.css";\s*import "\.\/regional-shell\.js";/);
  assert.ok(main.indexOf('import "./regional-shell.css";') < main.indexOf('import "./navigation-cleanup-final.css";'));
});


test("layout integrity must not reset regional shell positioning", async()=>{
  const css=await source("src/layout-integrity-final.css");
  assert.doesNotMatch(css,/\.ec-brand-masthead,\.ec-top-nav,\.ec-region-picker,\.ec-dock-toggle\{position:relative/);
  assert.match(css,/\.ec-brand-masthead,\.ec-top-nav,\.ec-region-picker,\.ec-dock-toggle\{z-index:300\}/);
});


test("app shell cleanup is versioned by the deployed bundle", async()=>{
  const main=await source("src/main.jsx");
  assert.match(main,/const buildId = new URL\(import\.meta\.url\)\.pathname/);
  assert.match(main,/const cleanupKey = "ec-app-shell-build"/);
  assert.match(main,/navigator\.serviceWorker\?\.controller/);
  assert.match(main,/window\.location\.replace\(url\.toString\(\)\)/);
  assert.doesNotMatch(main,/ec-legacy-cache-cleanup-v9/);
  assert.doesNotMatch(main,/ec-legacy-sw-reload-v9/);
});


test("personal area role pin supports municipality", async()=>{
  const code=await source("src/sidebar-role-pin.js");
  const identity=await source('src/roleIdentity.js');
  assert.match(code,/themeFor=\(p\)=>roleIdentity\(p\)\.key/);
  assert.match(code,/roleStarDisplaySrc\(roleIdentity\(profile\)\.icon\)/);
  assert.match(identity,/role-star-green\.svg/);
});


test("municipality page stays below the fixed regional shell", async()=>{
  const css=await source("src/municipality-module.css");
  assert.match(css,/body\.ec-municipality-open \.modern-main\{\s*padding-top:var\(--ec-page-top,154px\)!important;/);
  assert.match(css,/body\.ec-municipality-open \.ec-municipality-page[\s\S]*margin-top:0!important;/);
  assert.match(css,/@media\(max-width:1050px\)[\s\S]*body\.ec-municipality-open \.modern-main\{padding-top:128px!important\}/);
});


test("final regional header geometry keeps brand and picker inside viewport", async()=>{
  const css=await source("src/navigation-cleanup-final.css");
  assert.match(css,/\.ec-brand-masthead\{[\s\S]*height:72px!important/);
  assert.match(css,/\.ec-brand-masthead \.ec-brand-logo\{[\s\S]*min-width:380px!important/);
  assert.match(css,/\.ec-top-nav\{[\s\S]*top:72px!important[\s\S]*height:56px!important/);
  assert.match(css,/\.ec-top-nav \.ec-region-picker\{[\s\S]*max-width:250px!important[\s\S]*margin-left:auto!important/);
});


test("native member directory owns region filtering without shell hiding cards", async()=>{
  const shell=await source("src/regional-shell.js");
  assert.match(shell,/if\(card\.closest\('\.native-members-directory'\)\)card\.hidden=false/);
  assert.doesNotMatch(shell,/card\.hidden=!searching&&p\.home_region_id!==activeRegion\.id/);
});

test("online friends use municipality role star", async()=>{
  const dash=await source("src/dashboard-top-polish.js");
  assert.match(dash,/const MUNICIPALITY_STAR='\/role-star-green\.svg'/);
  assert.match(dash,/if\(role\(p\)==='MUNICIPALITY'\)return MUNICIPALITY_STAR/);
});


test("community event image field is React-owned and avoids imperative DOM mutation", async()=>{
  const app=await source("src/App.jsx");
  assert.match(app,/<label className="content-image-upload">Bild \(optional\)<input name="image" type="file" accept="image\/\*"\/><\/label>/);
  assert.doesNotMatch(app,/eventForm\.appendChild\(label\)/);
  assert.doesNotMatch(app,/eventForm\.insertBefore\(/);
});


test("dock admin shortcuts stay icon-only", async()=>{
  const css=await source("src/navigation-cleanup-final.css");
  assert.match(css,/FINAL ADMIN SHORTCUT ICON-ONLY/);
  assert.match(css,/\.ec-admin-primary-shortcut \.ec-compact-menu-label[\s\S]*display:none!important/);
  assert.match(css,/\[data-ec-admin-central-hub="1"\] \.ec-compact-menu-label[\s\S]*display:none!important/);
});


test("today-in-region dashboard exposes six live regional signals", async()=>{
  const base=await source("src/home-multi-region-clarity-base.js");
  const live=await source("src/home-today-live.js");
  const loader=await source("src/home-multi-region-clarity.js");
  const css=await source("src/home-multi-region-clarity.css");

  for(const kind of ["municipality","events","requests","members","forum","business"]){
    assert.match(base,new RegExp('data-ec-today-kind="'+kind+'"'));
  }
  assert.match(loader,/home-today-live\.js/);
  assert.match(live,/municipality_notices/);
  assert.match(live,/community_events/);
  assert.match(live,/community_requests/);
  assert.match(live,/forum_posts/);
  assert.match(live,/business_listings/);
  assert.match(live,/profiles/);
  assert.match(css,/\.ec-today-count/);
  assert.match(css,/grid-template-columns: repeat\(3,minmax\(0,1fr\)\)/);
});


test("weekly regional recap summarizes live signals", async()=>{
  const base=await source("src/home-multi-region-clarity-base.js");
  const live=await source("src/home-today-live.js");
  const css=await source("src/home-multi-region-clarity.css");
  assert.match(base,/ec-weekly-region-recap/);
  assert.match(base,/DIESE WOCHE/);
  assert.match(live,/function renderWeeklyRecap/);
  assert.match(live,/renderWeeklyRecap\(region,\{municipality,events,requests,members,forum,business\}\)/);
  assert.match(css,/\.ec-weekly-region-recap/);
});


test("seven-day new member journey tracks four starter tasks", async()=>{
  const journey=await source("src/home-new-member-journey.js");
  const loader=await source("src/home-multi-region-clarity.js");
  const css=await source("src/home-multi-region-clarity.css");
  assert.match(loader,/home-new-member-journey\.js/);
  assert.match(journey,/SEVEN_DAYS = 7 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(journey,/Profil persönlich machen/);
  assert.match(journey,/Erste Gruppe finden/);
  assert.match(journey,/Ein erstes Servus schreiben/);
  assert.match(journey,/Ersten Kontakt knüpfen/);
  assert.match(journey,/community_group_members/);
  assert.match(journey,/forum_posts/);
  assert.match(journey,/friendships/);
  assert.match(css,/\.ec-starter-task/);
  assert.match(css,/ec-starter-progress/);
});


test("weekly community goals use existing activity data", async()=>{
  const goals=await source("src/home-weekly-goals.js");
  const loader=await source("src/home-multi-region-clarity.js");
  const css=await source("src/home-multi-region-clarity.css");
  assert.match(loader,/home-weekly-goals\.js/);
  assert.match(goals,/forum_posts/);
  assert.match(goals,/forum_replies/);
  assert.match(goals,/friendships/);
  assert.match(goals,/community_event_rsvps/);
  assert.match(goals,/DIESE WOCHE AKTIV WERDEN/);
  assert.match(css,/\.ec-weekly-goals/);
  assert.match(css,/\.ec-weekly-goal-progress/);
});


test("daily member suggestions show role stars and newcomer labels", async()=>{
  const code=await source("src/home-member-suggestions.js");
  const css=await source("src/home-member-suggestions.css");
  const identity=await source('src/roleIdentity.js');
  assert.match(code,/roleStar = member => roleStarDisplaySrc\(roleIdentity\(member\)\.icon\)/);
  assert.match(identity,/role-star-green\.svg/);
  assert.match(code,/stableDailyValue/);
  assert.match(code,/Neu in deiner Region/);
  assert.match(css,/\.ec-member-suggestion-role-star/);
  assert.match(css,/\.ec-member-suggestion-new/);
});


test("local opportunities prefer listings and fall back to regional business accounts", async()=>{
  const code=await source("src/home-local-opportunities.js");
  const loader=await source("src/home-multi-region-clarity.js");
  const css=await source("src/home-multi-region-clarity.css");
  assert.match(loader,/home-local-opportunities\.js/);
  assert.match(code,/business_listings/);
  assert.match(code,/community_member_directory/);
  assert.match(code,/account_badge/);
  assert.match(code,/LOKALE CHANCEN/);
  assert.match(css,/\.ec-local-opportunities/);
  assert.match(css,/\.ec-local-opportunity-card/);
});


test("regional help-now section shows open requests or a useful empty state", async()=>{
  const code=await source("src/home-help-now.js");
  const loader=await source("src/home-multi-region-clarity.js");
  const css=await source("src/home-multi-region-clarity.css");
  assert.match(loader,/home-help-now\.js/);
  assert.match(code,/community_requests/);
  assert.match(code,/\.neq\('status','CLOSED'\)/);
  assert.match(code,/JETZT HELFEN/);
  assert.match(code,/Gerade keine offenen Gesuche/);
  assert.match(css,/\.ec-help-now/);
  assert.match(css,/\.ec-help-now-card/);
});


test("forum replies support helpful community marks", async()=>{
  const app=await source("src/App.jsx");
  const runtime=await source("src/forum-helpful.js");
  const css=await source("src/forum-helpful.css");
  const migration=await source("supabase/migrations/20260925164500_forum_reply_helpful.sql");
  assert.match(app,/className=\{mineHelpful \? "forum-helpful-button is-active" : "forum-helpful-button"\}/);
  assert.match(app,/onClick=\{\(\) => toggleHelpful\(reply\)\}/);
  assert.match(runtime,/forum_reply_helpful/);
  assert.match(runtime,/Hilfreich/);
  assert.match(runtime,/Eigene Antworten können nicht als hilfreich markiert werden/);
  assert.match(css,/\.ec-forum-helpful-button/);
  assert.match(migration,/enable row level security/);
  assert.match(migration,/primary key \(reply_id, user_id\)/);
});


test("the public Ennstal board replaces the weekly question", async()=>{
 const app=await source("src/App.jsx");const css=await source("src/ennstal-board.css");
 assert.match(app,/Ennstal-Schwarzes Brett/);
 assert.match(app,/Veranstaltungstipp teilen/);
 assert.match(app,/function CommunityBoard/);
 assert.doesNotMatch(app,/className="panel weekly-poll/);
 assert.match(app,/onDeleteRequest/);
 assert.match(css,/\.ec-ennstal-board/);
});


test("personal dock compact grid is strictly icon-only", async()=>{
  const css=await source("src/navigation-cleanup-final.css");
  assert.match(css,/FINAL COMPACT GRID ICON-ONLY AUTHORITY/);
  assert.match(css,/font-size:0!important/);
  assert.match(css,/\.ec-compact-menu-label\{/);
  assert.match(css,/display:none!important/);
  assert.match(css,/\.ec-right-dock \.ec-compact-menu-grid > button \.ec-compact-menu-label,[\s\S]*display:none!important/);
});


test("error-center regressions: cover save, DOM insertion and verification lock order", async()=>{
  const app=await source("src/App.jsx");
  const migration=await source("supabase/migrations/20260925213500_fix_profile_verification_deadlock.sql");

  assert.match(app,/async function saveEditedProfileCover/);
  assert.match(app,/return backgroundUrl;/);
  assert.doesNotMatch(app,/return publicUrl;\s*\n\s*}\s*\n\s*async function removeProfileCover/);

  assert.ok(app.includes('<label className="content-image-upload">Bild (optional)<input name="image" type="file" accept="image/*"/></label>'));
  assert.doesNotMatch(app,/eventForm\.appendChild\(label\)/);
  assert.doesNotMatch(app,/eventForm\.insertBefore\(/);


  const actorLock=migration.indexOf("where id = auth.uid()\n  for update");
  const targetLock=migration.indexOf("where id = p_user_id\n  for update");
  assert.ok(actorLock >= 0 && targetLock > actorLock);
});


test("admin personal data requires explicit Head Admin permission", async()=>{
  const app=await source("src/App.jsx");
  const dashboard=await source("src/admin-dashboard-modern.js");
  const migration=await source("supabase/migrations/20260925233500_restrict_admin_personal_data_access.sql");

  assert.match(app,/\["view_personal_data", "Persönliche Daten einsehen"\]/);
  assert.match(app,/supabase\.rpc\("ec_can_view_personal_data"\)/);
  assert.match(app,/if \(personalDataAllowed\)/);
  assert.match(app,/canViewPersonalData && <section className="admin-email-directory panel"/);
  assert.match(app,/personalDataAllowed \? \(\{ \.\.\.\(membersRef\.current\.find/);
  assert.match(dashboard,/canViewPersonalData&&\["✉ Registrierte E-Mails"/);

  assert.match(migration,/add column if not exists view_personal_data boolean not null default false/);
  assert.match(migration,/create or replace function public\.ec_can_view_personal_data/);
  assert.match(migration,/if not public\.ec_can_view_personal_data\(\) then/);
  assert.match(migration,/p_view_personal_data boolean default false/);
});


test("profile photo crop drag never changes zoom automatically", async()=>{
  const editor=await source("src/ProfilePhotoEditor.jsx");
  assert.doesNotMatch(editor,/minimumZoomForPan/);
  assert.match(editor,/const applyPan = \(nextX, nextY\) => \{\s*setX\(clampPanX\(nextX\)\);\s*setY\(clampPanY\(nextY\)\);\s*\};/s);
  assert.match(editor,/min="0"[\s\S]*max="100"/);
  assert.match(editor,/zoomFromSlider/);
  assert.match(editor,/onInput=\{e => setZoom\(zoomFromSlider\(e\.currentTarget\.value\)\)\}/);
  assert.match(editor,/const minZoom = Math\.max\(0\.1, circleFillZoom\)/);
  assert.match(editor,/const scale = containScale \* 0\.78/);
  assert.match(editor,/const offsetY = .*\* freeY/);
});


test("only the operator assigns admins and their explicit permissions", async()=>{
  const app=await source("src/App.jsx");
  const selfControls=await source("src/HeadAdminSelfControls.jsx");
  const migration=await source("supabase/migrations/20260926113000_delegated_head_admin_permissions.sql");

  assert.doesNotMatch(app,/updateMemberRole\(m, m\.role === "HEAD_ADMIN" \? "MEMBER" : "HEAD_ADMIN"\)/);
  assert.match(app,/profile\?\.is_primary_head_admin/);
  const unified=await source("supabase/migrations/20261220164916_operator_unified_admin_permission_editor.sql");
  assert.match(app,/ec_save_complete_admin_permissions/);
  assert.match(app,/manage_community_photographers/);
  assert.match(app,/view_personal_data/);
  assert.match(unified,/p_manage_community_photographers =>/);
  assert.match(unified,/p_view_personal_data =>/);
  assert.match(unified,/ec_is_head_admin_user\(auth\.uid\(\)\)/);
  assert.match(unified,/p_manage_roles => false/);
  assert.match(unified,/p_manage_admins => false/);
  assert.match(app,/if \(normalizedRole === "ADMIN"\) await loadPermissions\(m\.id\)/);

  assert.match(selfControls,/permissions\?\.manage_points/);
  assert.match(selfControls,/permissions\?\.manage_community_photographers/);

  assert.match(migration,/is_primary_head_admin boolean not null default false/);
  assert.match(migration,/profiles_one_primary_head_admin/);
  assert.match(migration,/new_role='HEAD_ADMIN' and not v_primary/);
  assert.match(migration,/Alle Verwaltungsrechte sind zunächst deaktiviert/);
  assert.match(migration,/ec_has_admin_permission\('manage_roles'\)/);
  assert.match(migration,/ec_has_admin_permission\('manage_members'\)/);
  const current=await source("supabase/migrations/20261218230824_operator_only_admin_assignment_and_explicit_permissions.sql");
  assert.match(current,/new_role not in \('MEMBER','SUPPORTER','ADMIN','MUNICIPALITY'\)/);
  assert.match(current,/insert into public\.user_permissions\(user_id\) values\(new\.id\)/);
  assert.match(current,/regional_admin_abolished check \(active is false\)/);
});


test("new profile photo uploads open the editor before storage upload", async()=>{
  const app=await source("src/App.jsx");
  assert.match(app,/uploadProfileImage=\{selectProfilePhotoForEdit\}/);
  assert.match(app,/setProfilePhotoEditFile\(file\)/);
});


test("signed-in member card keeps age visible when directory payload omits birth date", async()=>{
  const card=await source("src/MemberCardView.jsx");
  assert.match(card,/member\.birth_date \|\| \(member\.id === profile\?\.id \? profile\?\.birth_date : null\)/);
  assert.match(card,/const age = getAge\(birthDate\)/);
});


test("member card leaves enough room for responsibility and age", async()=>{
  const css=await source("src/member-card-exact-authority.css");
  const card=await source("src/MemberCardView.jsx");
  assert.match(css,/height:68px!important/);
  assert.match(css,/\.ec-member-responsibility\{[\s\S]*text-overflow:ellipsis!important/);
  assert.match(css,/\.ec-member-age\{[\s\S]*display:block!important[\s\S]*min-height:12px!important/);
  assert.match(card,/compactResponsibilityLabel/);
});


test("personal dock separates only authorized admin shortcuts below normal quick actions", async()=>{
  const icons=await source("src/dock-icon-color-authority.js");
  const css=await source("src/personal-dock-final-authority.css");
  assert.match(icons,/const ADMIN_TOOL_LABELS = new Set/);
  for(const label of ["Admin-Zentrale","Team-Aktivitäten","Fake-Erkennung","Werbung","Beweissicherung","News-Popups"]){
    assert.ok(icons.includes(`'${label}'`));
  }
  assert.match(icons,/button\.dataset\.ecAdminTool = isAdminTool \? '1' : '0'/);
  assert.match(icons,/grid\.classList\.toggle\('ec-has-admin-tools', hasAdminTools\)/);
  assert.match(css,/content:"ADMIN TOOLS"/);
  assert.match(css,/\[data-ec-admin-tool="1"\]/);
});


test("native member directory never removes React-owned DOM nodes", async()=>{
  const directory=await source("src/NativeMembersDirectory.jsx");
  assert.doesNotMatch(directory,/textNode\.remove\(\)/);
  assert.doesNotMatch(directory,/querySelectorAll\("\\.ec-region-context"\).*\.remove\(\)/s);
  assert.doesNotMatch(directory,/new MutationObserver\(removeLiteralNewlineArtifacts\)/);
  assert.match(directory,/data-region-mode=\{regionMode\}/);
});


test("literal newline cleanup blanks artifacts without removing React-owned nodes", async()=>{
  const cleanup=await source("src/literal-newline-cleanup.js");
  const main=await source("src/main.jsx");
  assert.match(main,/import "\.\/literal-newline-cleanup\.js"/);
  assert.match(cleanup,/trim\(\) === "\\\\n"/);
  assert.match(cleanup,/node\.nodeValue = ""/);
  assert.doesNotMatch(cleanup,/node\.remove\(\)/);
  assert.match(cleanup,/new MutationObserver\(scheduleLiteralNewlineCleanup\)/);
});


test("profile visits have one realtime owner and refresh both dock and React state", async()=>{
  const realtime=await source("src/profile-visits-realtime.js");
  const shell=await source("src/regional-shell.js");
  const app=await source("src/App.jsx");
  assert.match(realtime,/ec:profile-visits-changed/);
  assert.doesNotMatch(realtime,/panel\.innerHTML/);
  assert.match(shell,/ec:dashboard-visits-refresh/);
  assert.match(await source('src/dashboard-community-realtime.js'),/dataset.visitsOwner = 'dashboard'/);
  assert.match(app,/window\.addEventListener\("ec:profile-visits-changed", handleVisitsChanged\)/);
  assert.match(app,/setProfileVisits\(data \|\| \[\]\)/);
});


test("every member-profile navigation records a profile visit centrally", async()=>{
  const app=await source("src/App.jsx");
  assert.match(app,/page !== "member-profile"/);
  assert.match(app,/lastRecordedProfileVisit/);
  assert.match(app,/supabase\.rpc\("record_profile_visit", \{ target_user: viewingMember\.id \}\)/);
  assert.match(app,/ec:profile-visits-changed/);
});


test("neon pink layout is selectable, server-gated, and fully themed", async()=>{
  const app=await source("src/App.jsx");
  const runtime=await source("src/standard-theme-runtime.js");
  const main=await source("src/main.jsx");
  const css=await source("src/neon-pink-theme.css");
  assert.match(app,/theme-neon-pink/);
  assert.match(app,/Neon Pink – Ultra Pink & Nacht/);
  assert.match(app,/database enforces both earned online-time rewards and purchased layouts/);
  assert.match(runtime,/layout-theme-neon-pink/);
  assert.match(runtime,/Neon Pink – ab 1000 Aktivitätspunkten/);
  assert.match(main,/import "\.\/neon-pink-theme\.css"/);
  assert.match(css,/data-ec-theme="neon-pink"/);
  assert.match(css,/#ff149f/i);
});


test("cloudflare deploy targets the production domains", async()=>{
  const config=JSON.parse(await source("wrangler.json"));
  const routes=config.routes || [];
  assert.ok(routes.some((route)=>route.pattern==="ennstal-connect.com" && route.custom_domain===true));
  assert.ok(routes.some((route)=>route.pattern==="www.ennstal-connect.com" && route.custom_domain===true));
});


test("admin log separates successful and denied actions", async()=>{
  const app=await source("src/App.jsx");
  const component=await source("src/AdminLogPage.jsx");
  const helper=await source("src/admin-log-presentation.js");
  const client=await source("src/supabaseClient.js");
  const css=await source("src/admin-logbook-v2.css");
  assert.match(app,/import AdminLogPage from/);
  assert.match(component,/Abgelehnt/);
  assert.match(component,/Ausgeführt/);
  assert.match(helper,/ADMIN_DENIED/);
  assert.match(component,/Grund der Ablehnung/);
  assert.match(client,/logDeniedAdminAction/);
  assert.match(client,/log_admin_denied_action/);
  assert.match(component,/import "\.\/admin-logbook-v2\.css"/);
  assert.match(css,/ec-audit-stat-grid/);
  assert.match(css,/ec-audit-status-bad/);
});

test("admin log shows successful and denied actions with filters", async()=>{
  const component=await source("src/AdminLogPage.jsx");
  const helper=await source("src/admin-log-presentation.js");
  const css=await source("src/admin-logbook-v2.css");
  const client=await source("src/supabaseClient.js");
  assert.match(helper,/ADMIN_DENIED/);
  assert.match(component,/Abgelehnt/);
  assert.match(component,/Ausgeführt/);
  assert.match(component,/Grund der Ablehnung/);
  assert.match(component,/filter==="DENIED"&&i\.view\.denied/);
  assert.match(component,/filter==="ALL"/);
  assert.match(client,/logDeniedAdminAction/);
  assert.match(css,/ec-audit-stat-grid/);
  assert.match(css,/ec-audit-status-bad/);
});

test("online friend nickname sits directly beside role star", async()=>{
  const css=await source("src/dashboard-top-polish.css");
  assert.match(css,/grid-template-columns:9px auto minmax\(0,1fr\)/);
  assert.match(css,/\.ec-online-friend-name\{[\s\S]*justify-self:start/);
});


test("final personal dock keeps online friend nickname beside the star", async()=>{
  const css=await source("src/personal-dock-final-authority.css");
  assert.match(css,/body \.ec-right-dock \.ec-online-friend\{[\s\S]*display:flex!important/);
  assert.match(css,/justify-content:flex-start!important/);
  assert.match(css,/\.ec-online-friend-name\{[\s\S]*width:auto!important/);
});


test("neon pink theme uses bright readable surfaces", async()=>{
  const css=await source("src/neon-pink-theme.css");
  assert.match(css,/#ffeaf6/i);
  assert.match(css,/background:#fff!important/);
  assert.match(css,/color:#48102f!important/);
  assert.doesNotMatch(css,/linear-gradient\(145deg,#1b0012/);
});


test("neon pink profile editor has explicit dark text on light panels", async()=>{
  const css=await source("src/neon-pink-theme.css");
  assert.match(css,/\.profile-form\.profile-editor\{[\s\S]*background:#fff9fc!important/);
  assert.match(css,/\.profile-form\.profile-editor h2[\s\S]*color:#351126!important/);
  assert.match(css,/\.profile-form\.profile-editor \.privacy-settings[\s\S]*background:linear-gradient/);
  assert.match(css,/body\.ec-regional-ui \.modern-main/);
});


test("admin tool buttons normalize legacy glyphs to one icon and label", async()=>{
  const js=await source("src/dock-icon-color-authority.js");
  const css=await source("src/personal-dock-final-authority.css");
  assert.match(js,/if \(isAdminTool\)/);
  assert.match(js,/child\.remove\(\)/);
  assert.match(js,/labelNode\.textContent = label/);
  assert.match(css,/\[data-ec-admin-tool="1"\][\s\S]*grid-template-rows:24px auto!important/);
  assert.match(css,/\.ec-compact-menu-icon svg\{[\s\S]*width:22px!important/);
});


test("neon pink members page keeps heading, checkboxes and member cards readable", async()=>{
  const css=await source("src/neon-pink-theme.css");
  assert.match(css,/\.native-members-heading\{[\s\S]*position:relative!important/);
  assert.match(css,/input\[type="checkbox"\][\s\S]*width:18px!important/);
  assert.match(css,/article\.member-card\[data-role-theme="member"\][\s\S]*#ffe8f5/);
  assert.match(css,/data-role-theme="member"[\s\S]*color:#40102d!important/);
  assert.doesNotMatch(css,/html\[data-ec-theme="neon-pink"\] \.ec-brand-image\{[\s\S]*animation:ec-neon-pink-pulse/);
});


test("desktop logo and navigation do not stay fixed while page scrolls", async()=>{
  const main=await source("src/main.jsx");
  const css=await source("src/header-scroll-authority.css");
  assert.match(main,/import "\.\/header-scroll-authority\.css"/);
  assert.match(css,/\.ec-brand-masthead[\s\S]*position:absolute!important/);
  assert.match(css,/\.ec-top-nav[\s\S]*position:absolute!important/);
  assert.match(css,/@media \(min-width:901px\)/);
});


test("database layout unlock trigger allows Neon Pink at 1000 points", async()=>{
  const migration=await source("supabase/migrations/20261003203000_allow_neon_pink_profile_layout.sql");
  assert.match(migration,/'theme-neon-pink'/);
  assert.match(migration,/when 'theme-neon-pink' then 1000/);
});


test("profile layout database constraint allows Neon Pink", async()=>{
  const migration=await source("supabase/migrations/20261003203400_allow_neon_pink_layout_constraint.sql");
  assert.match(migration,/profiles_layout_allowed/);
  assert.match(migration,/'theme-neon-pink'/);
});

test("Head Admin responsibility is a native modern profile-editor section", async()=>{
  const app=await source("src/App.jsx");
  const css=await source("src/profile-layout-organizer.css");
  assert.match(app,/profile-editor-responsibility/);
  assert.match(app,/Wofür du zuständig bist/);
  assert.match(app,/admin-responsibilities-card/);
  assert.doesNotMatch(app,/head-admin-responsibilities-field/);
  assert.match(css,/\.profile-editor-responsibility/);
});


test("profile bio no longer renders or uploads a second portrait image", async()=>{
  const app=await source("src/App.jsx");
  assert.doesNotMatch(app,/profile-bio-image/);
  assert.doesNotMatch(app,/Bild zu „Über mich“/);
  assert.doesNotMatch(app,/\["bio_image_url", "Über-mich-Bild"\]/);
});


test("Neon Pink About Me section keeps bio text readable", async()=>{
  const css=await source("src/neon-pink-theme.css");
  assert.match(css,/\.panel:has\(\.member-profile-bio\)/);
  assert.match(css,/\.member-profile-bio\{[\s\S]*color:#351126!important/);
  assert.match(css,/background:linear-gradient\(145deg,#fff,#fff0f8\)!important/);
});


test("admin member cards share responsibility presentation with previews", async()=>{
 const {directoryCardMember}=await import('../src/memberCardPresentation.js');
 const context={regions:[{id:'home',name:'Ennstal'}],activeRegion:{id:'home'},regionalAssignments:[{user_id:'regional',region_id:'home',active:true}]};
 assert.equal(directoryCardMember({id:'admin',role:'ADMIN',home_region_id:'home'},context).directory_responsibility_label,'Admin');
 assert.equal(directoryCardMember({id:'regional',role:'MEMBER',home_region_id:'home'},context).directory_responsibility_label,'Regional Admin');
 for(const file of ['src/NativeMembersDirectory.jsx','src/MemberHoverPreview.jsx'])assert.match(await source(file),/directoryCardMember\(/);
});


test("member profile admin actions remain React-owned", async()=>{
  const app=await source("src/App.jsx");
  const unified=await source("src/profile-admin-tools-unified.js");
  const runtime=await source("src/profile-admin-tools-runtime.js");
  assert.match(app,/ec-profile-admin-open/);
  assert.match(app,/ec-profile-point-history-open/);
  assert.doesNotMatch(unified,/actions\.prepend\(/);
  assert.doesNotMatch(unified,/document\.createElement\('button'\)[\s\S]*ec-profile-admin-open/);
  assert.match(runtime,/ecOpenUnifiedProfilePointHistory/);
});


test("profile visits authenticate realtime before subscribing", async()=>{
  const realtime=await source("src/profile-visits-realtime.js");
  const dashboard=await source("src/dashboard-community-realtime.js");
  assert.match(realtime,/getSession\(\)/);
  assert.match(realtime,/supabase\.realtime\.setAuth\(token\)/);
  assert.match(realtime,/event: 'INSERT'[\s\S]*table: 'profile_visits'/);
  assert.match(realtime,/event: 'UPDATE'[\s\S]*table: 'profile_visits'/);
  assert.match(realtime,/handleVisitChange\('INSERT'\)/);
  assert.match(realtime,/handleVisitChange\('UPDATE'\)/);
  assert.match(dashboard,/supabase\.realtime\.setAuth\(session\.access_token\)/);
  assert.doesNotMatch(dashboard,/table:'profile_visits'/);
  assert.match(dashboard,/ec:profile-visits-changed/);
});


test("primary Head Admin card omits its responsibility label",async()=>{
 const {directoryCardMember}=await import('../src/memberCardPresentation.js');
 assert.equal(directoryCardMember({id:'owner',role:'HEAD_ADMIN',is_primary_head_admin:true}).directory_responsibility_label,'Betreiber');
});

test("legacy delegated head admin is displayed as an ordinary admin",async()=>{
 const {directoryCardMember}=await import('../src/memberCardPresentation.js');
 assert.equal(directoryCardMember({id:'delegated',role:'HEAD_ADMIN'}).directory_responsibility_label,'Admin');
});


test("profile visit realtime channel setup is serialized", async()=>{
  const realtime=await source("src/profile-visits-realtime.js");
  assert.match(realtime,/if \(startPromise\) return startPromise/);
  assert.match(realtime,/const nextChannel = supabase\.channel\(topic\);[\s\S]*nextChannel[\s\S]*\.on\([\s\S]*nextChannel\.subscribe/);
  assert.match(realtime,/Register INSERT and UPDATE explicitly before subscribe/);
  assert.doesNotMatch(realtime,/start\(\{ force: true \}\)/);
});


test("operator card omits the redundant responsibility line", async()=>{
  const directory=await source("src/NativeMembersDirectory.jsx");
  assert.doesNotMatch(directory,/Hauptverantwortlicher · Community/);
});


test("ordinary admin assignment uses operator-protected RPC", async()=>{
  const runtime=await source("src/profile-admin-tools-runtime.js");
  const app=await source("src/App.jsx");
  const migration=await source("supabase/migrations/20261004003500_head_admin_set_role.sql");
  assert.match(runtime,/head_admin_set_role/);
  assert.match(app,/supabase\.rpc\("admin_set_role", \{ target_user: m\.id, new_role: normalizedRole \}\)/);
  assert.match(migration,/if not public\.ec_is_head_admin\(\)/);
  assert.match(migration,/perform public\.admin_set_role\(target_user, new_role\)/);
});


test("role click interceptor accepts only non-operator roles", async()=>{
  const source=await readFile(new URL("../src/profile-admin-role-actions.js", import.meta.url), "utf8");
  assert.match(source,/\['MEMBER', 'SUPPORTER', 'ADMIN', 'MUNICIPALITY'\]/);
  assert.match(source,/nextRole === 'HEAD_ADMIN' \? 'head_admin_set_role' : 'admin_set_role'/);
  assert.match(source,/is_primary_head_admin/);
  assert.doesNotMatch(source,/Rollenänderung konnte nicht vorbereitet werden/);
});


test("delegated Head Admin never gets legal evidence or primary system head access", async()=>{
  const legal=await source("src/legal-evidence-admin.js");
  const workspace=await source("src/admin-workspace.js");
  const hub=await source("src/admin-central-hub.js");
  assert.match(legal,/is_primary_head_admin/);
  assert.match(legal,/Beweissicherung ist ausschließlich dem primären Head Admin vorbehalten/);
  assert.match(workspace,/role==="HEAD_ADMIN"[\s\S]*is_primary_head_admin===true/);
  assert.match(hub,/role === 'HEAD_ADMIN' && profile\?\.is_primary_head_admin === true/);
});


test("protected admin member directory only loads after server access confirmation", async()=>{const app=await source("src/App.jsx");assert.match(app,/const canLoadAdminDirectory = p\.is_primary_head_admin \|\| \(\["ADMIN", "HEAD_ADMIN"\]\.includes\(p\.role\) && await readOptional\(supabase\.rpc\("ec_has_admin_central_access"\), false,/);assert.match(app,/if \(canLoadAdminDirectory\) \{\s*tasks\.push\(\s*\{ name: "Admin-Mitglieder", load: (?:async \(\) => \{const rows=await |\(\) => )read\(supabase\.rpc\("admin_full_member_directory"\)\)/);});


test("both operator permission editors use unified rights including forum and account review",async()=>{for(const path of ["src/App.jsx","src/profile-admin-tools-runtime.js"]){const code=await source(path);assert.match(code,/ec_get_complete_admin_permissions/);assert.match(code,/ec_save_complete_admin_permissions/);assert.match(code,/forum_moderator/);assert.match(code,/account_review/);}const approvals=await source("src/AccountApprovals.jsx");assert.match(approvals,/Account-Freigaberecht für Admins/);});


test("admin standard permissions are limited and editable independently",async()=>{const sql=await source("supabase/migrations/20261220165713_operator_admin_default_points_reports_verification_and_market_permissions.sql");const app=await source("src/App.jsx"),tools=await source("src/profile-admin-tools-runtime.js"),market=await source("src/KaufpunkteMarket.jsx"),hub=await source("src/admin-central-hub.js");for(const key of ["award_points","deduct_points","manage_reports","manage_verifications","free_marketplace"]){assert.ok(app.includes(key));assert.ok(tools.includes(key));assert.ok(sql.includes(key));}assert.match(sql,/insert into public\.user_permissions\(user_id,award_points,deduct_points,manage_reports,manage_verifications,free_marketplace\) values\(new\.id,new\.role::text='ADMIN'/);assert.match(sql,/case when point_delta>0 then 'award_points' else 'deduct_points' end/);assert.match(sql,/ec_can_profile_admin_action\(p_user_id,'manage_verifications',null,false\)/);assert.match(sql,/ec_is_head_admin_user\(auth\.uid\(\)\)/);assert.match(sql,/p_manage_roles => false/);assert.match(sql,/p_manage_admins => false/);assert.match(market,/market\.market_free===true/);assert.match(market,/effectivePrice/);assert.match(hub,/r\.verifications && tile\('Profil-Verifizierungen'/);});


test("every reward theme inherits the compact Alpine shell geometry without changing Standard", async () => {
  const [main, runtime, standard, parity] = await Promise.all(["src/main.jsx","src/standard-theme-runtime.js","src/alpine-standard.css","src/theme-layout-parity.css"].map(source));
  const themes = [...runtime.matchAll(/'layout-theme-([^']+)'\s*:/g)].map(match => match[1]);
  assert.equal(themes.length, 10);
  assert.ok(themes.includes("graphite"), "purchased Graphit layout");
  for (const theme of themes) {
    assert.ok(parity.includes('html[data-ec-theme="' + theme + '"]'), theme + " palette");
    assert.ok(parity.includes(".layout-theme-" + theme), theme + " geometry");
  }
  assert.ok(parity.includes('html[data-ec-theme]:not([data-ec-theme="standard"])'));
  assert.ok(main.lastIndexOf('import "./theme-layout-parity.css"') > main.lastIndexOf('import "./home-seasonal-card-fix.css"'));
  assert.ok(main.lastIndexOf('import "./theme-layout-parity.css"') < main.lastIndexOf('import "./alpine-standard.css"'));
  assert.ok(main.trimEnd().endsWith('import "./groups-modern.css";'));
  for (const declaration of ["width: 264px !important","width: 280px !important","padding-right: 300px !important","padding-right: 316px !important","grid-template-columns: 38px minmax(0,1fr) !important","grid-template-columns: 18px minmax(0,1fr) !important","min-height: 44px !important","border-radius: 20px !important","@media (min-width: 1181px)"]) {
    assert.ok(standard.includes(declaration), "standard reference: " + declaration);
    assert.ok(parity.includes(declaration), "reward theme parity: " + declaration);
  }
  for (const component of [".ec-top-nav",".ec-magazine-hero",".ec-hm-shortcut-grid",".ec-top-points-wallet",".ec-online-friends-panel",".ec-profile-visitor-link",".ec-sidebar-ads",".site-footer"]) assert.ok(parity.includes(component));
});


test("profile visitor links have native URL fallback and hover cards are click-through",async()=>{const [dashboard,hover,app]=await Promise.all(["src/dashboard-community-realtime.js","src/member-hover-preview.css","src/App.jsx"].map(source));assert.ok(dashboard.includes("node=document.createElement('a')"));assert.ok(dashboard.includes("node.href='/?profile='+encodeURIComponent(row.visitor_id)"));assert.ok(dashboard.includes("window.__ecOpenProfile(profileId)"));assert.ok(dashboard.includes("cancelable:true"));assert.ok(hover.includes(".ec-member-hover-preview *::after { pointer-events: none !important; }"));assert.ok(app.includes('window.__ecOpenProfile = openProfileDirect'));});

test("operator can independently grant ten new profile moderation permissions",async()=>{const [app,tools,sql,hub]=await Promise.all(["src/App.jsx","src/profile-admin-tools-runtime.js","supabase/migrations/20261220171129_operator_individual_profile_moderation_permissions.sql","src/admin-central-hub.js"].map(source));for(const key of ["warn_members","suspend_accounts","restore_accounts","edit_member_identity","request_verification","request_profile_photo","lock_forum","lock_messages","lock_friend_requests","view_point_history"]){assert.ok(app.includes(key));assert.ok(tools.includes(key));assert.ok(hub.includes(key));assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS '+key+' boolean NOT NULL DEFAULT false'));assert.ok(sql.includes("when '"+key+"' then coalesce(up."+key+",false)"));}assert.ok(sql.includes("case when new_status='SUSPENDED' then 'suspend_accounts' else 'restore_accounts' end"));assert.ok(sql.includes("when 'FORUM_POSTING' then 'lock_forum' when 'MESSAGING' then 'lock_messages' else 'lock_friend_requests' end"));assert.ok(sql.includes("p_manage_roles => false"));assert.ok(sql.includes("p_manage_admins => false"));assert.ok(sql.includes("Nur der Betreiber darf Rechte vergeben."));});

test("mandatory activity acknowledgement is account-scoped and never marks messages read", async () => {
  const alerts=await source("src/mandatory-alerts.js");
  const center=await source("src/notification-center.js");
  const app=await source("src/App.jsx");
  assert.match(alerts,/ec-confirmed-alerts-v1:/);
  assert.match(alerts,/\.eq\('receiver_id',account\)/);
  assert.match(alerts,/\.eq\('user_id',account\)/);
  assert.match(alerts,/dialog\.showModal\(\)/);
  assert.match(alerts,/cancel', event => event\.preventDefault/);
  assert.match(alerts,/ok\.onclick=acknowledge/);
  assert.doesNotMatch(alerts,/mark_messages_read|member_mark_notification_read/);
  assert.match(alerts,/setInterval\(.*15000/);
  assert.match(alerts,/targets\.some\(visible\)/);
  assert.doesNotMatch(center,/void popup\(payload\.new\)/);
  assert.doesNotMatch(app,/incoming-message-popup/);
});
test("panorama is confined to Standard while orange alerts support every layout", async () => {
  const design=await source("src/alpine-standard.css");
  const alert=await source("src/mandatory-alerts.css");
  const main=await source("src/main.jsx");
  assert.match(design,/html\[data-ec-theme="standard"\]/);
  assert.match(design,/not\(\[data-ec-sideboard-custom="1"\]\)/);
  assert.match(design,/url\('\/hero\.jpg'\)/);
  assert.match(alert,/ec-unread-orange-glow/);
  assert.match(alert,/prefers-reduced-motion/);
  assert.match(alert,/opacity: 1 !important/);
  assert.match(main,/mandatory-alerts\.js/);
});

test("unread shortcut survives collapsed, clipped and obscured navigation", async () => {
  const script=await source("src/mandatory-alerts.js");
  const css=await source("src/mandatory-alerts.css");
  assert.match(script,/document\.elementFromPoint\(x, y\)/);
  assert.match(script,/style\.pointerEvents === 'none'/);
  assert.match(script,/observe\(document\.body,\{attributes:true,attributeFilter:\['class'\]\}\)/);
  assert.match(script,/transitionend/);
  assert.match(css,/z-index: 19010 !important/);
  assert.match(css,/@media \(min-width:901px\) and \(max-width:1180px\)/);
  assert.match(css,/html:not\(\.ec-phone-desktop-view\) body\.ec-regional-ui/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?data-ec-unread\]\[data-ec-unread\][\s\S]*?animation: none !important/);
});

