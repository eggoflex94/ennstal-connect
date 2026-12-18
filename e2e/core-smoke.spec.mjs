import { test, expect } from "@playwright/test";

const SUPABASE_ORIGIN = "https://ennstal-connect-smoke.invalid";
const PRODUCTION_SUPABASE_ORIGIN = "https://eqfvhgiyrofjscvimvrc.supabase.co";

test.beforeEach(async ({ context }) => {
  // Even legacy hard-coded clients/assets must not reach the live backend.
  await context.route(url => url.origin === PRODUCTION_SUPABASE_ORIGIN, route => route.abort());
});
const REGION_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";

const nowIso = () => new Date().toISOString();

function profileFor(role) {
  const databaseRole = role === "REGIONAL_ADMIN" ? "SUPPORTER" : role;
  return {
    id: MEMBER_ID,
    nickname: role === "HEAD_ADMIN" ? "Smoke Hauptadmin" : role === "ADMIN" ? "Smoke Admin" : role === "REGIONAL_ADMIN" ? "Smoke Regionaladmin" : "Smoke Mitglied",
    first_name: "Smoke",
    last_name: "Test",
    role: databaseRole,
    is_primary_head_admin: role === "HEAD_ADMIN",
    account_status: "ACTIVE",
    account_badge: null,
    home_region_id: REGION_ID,
    home_region_slug: "ennstal",
    avatar_url: null,
    is_online: true,
    last_active_at: nowIso(),
    presence_device: "DESKTOP",
    hide_online_status: false,
    is_test_account: false,
    rules_accepted_at: nowIso(),
    district_code: "liezen",
    show_district: true,
    is_verified: true,
    privacy_settings: {}
  };
}

function otherMember() {
  return {
    id: OTHER_ID,
    nickname: "Zweites Mitglied",
    first_name: "Zweites",
    last_name: "Mitglied",
    role: "MEMBER",
    account_status: "ACTIVE",
    account_badge: null,
    home_region_id: REGION_ID,
    home_region_slug: "ennstal",
    avatar_url: null,
    is_online: false,
    last_active_at: nowIso(),
    hide_online_status: false,
    is_test_account: false,
    district_code: "liezen",
    show_district: true,
    privacy_settings: {}
  };
}

function jwt(userId, email) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({
      aud: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
      sub: userId,
      email,
      role: "authenticated"
    }),
    "smoke-signature"
  ].join(".");
}

async function installSupabaseMock(page, role, options = {}) {
  const profile = profileFor(role);
  const secondaryMember = {...otherMember(),is_online:options.onlineFriend === true,...(options.visitorRole?{role:options.visitorRole}:{}),...(options.operatorVisitor?{role:'HEAD_ADMIN',is_primary_head_admin:true,nickname:'egga'}:{})};
  const members = [profile, secondaryMember];
  const rpcCalls = [];
  const visitedAt = nowIso();
  const designRows = new Map();
  let sideboardOwned = false, sideboardPrefs = null, sideboardStored = false;
  const email = role === "HEAD_ADMIN" ? "head-admin@example.test" : role === "ADMIN" ? "admin@example.test" : "member@example.test";
  const user = {
    id: MEMBER_ID,
    aud: "authenticated",
    role: "authenticated",
    email,
    email_confirmed_at: nowIso(),
    created_at: nowIso(),
    updated_at: nowIso(),
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {}
  };
  const accessToken = jwt(MEMBER_ID, email);

  await page.context().route(url => url.origin === SUPABASE_ORIGIN, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname;
    const requestHeaders = request.headers();
    const accept = requestHeaders["accept"] || "";
    // Safari does not treat the wildcard as covering Authorization during CORS preflight.
    const corsHeaders = {
      "access-control-allow-origin": requestHeaders.origin || "http://127.0.0.1:4173",
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS",
      "access-control-allow-headers": requestHeaders["access-control-request-headers"] || "authorization,apikey,content-type,x-client-info,x-supabase-api-version,prefer,range,range-unit,accept-profile,content-profile",
      "access-control-expose-headers": "content-range,range-unit"
    };

    if (method === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: corsHeaders,
        body: ""
      });
    }

    const json = async (body, status = 200, headers = {}) => {
      await route.fulfill({
        status,
        contentType: "application/json",
        headers: {
          ...corsHeaders,
          ...headers
        },
        body: method === "HEAD" ? "" : JSON.stringify(body)
      });
    };

    if (path === "/auth/v1/token" && method === "POST") {
      return json({
        access_token: accessToken,
        refresh_token: "smoke-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user
      });
    }

    if (path === "/auth/v1/user") return json(user);
    if (path === "/auth/v1/logout") return route.fulfill({ status: 204, headers: corsHeaders, body: "" });

    if (path.startsWith("/rest/v1/rpc/")) {
      const fn = decodeURIComponent(path.split("/").pop());
      let body = null;
      try { body = request.postDataJSON(); } catch {}
      rpcCalls.push({ fn, body });
      if (["community_member_directory", "admin_full_member_directory", "admin_member_directory"].includes(fn)) {
        return json(members);
      }
      if(fn === "community_moderation_contacts") return json([{...profileFor("HEAD_ADMIN"),user_id:MEMBER_ID,responsibilities:["Gesamtverantwortung","Sicherheit"]}]);
      if(fn === "community_member_profile") return json(members.find(m=>m.id===body?.p_user)||null);
      if (fn === "community_activity_progress") {
        return json({
          score: 0,
          level: "Neu",
          next_score: 10,
          prestige: null,
          prestige_next_score: 300,
          red_unlocked: false,
          blue_unlocked: false,
          components: { online: 0 }
        });
      }
      if (fn === "member_notification_settings") {
        return json([{
          notify_message_popup: true,
          notify_friend_request_popup: true,
          notify_forum_reply_popup: true
        }]);
      }
      if (fn === "member_onboarding_status") {
        return json([{ completed: true }]);
      }
      if (fn === "ec_sideboard_background_free_admin") return json(["HEAD_ADMIN","ADMIN","REGIONAL_ADMIN"].includes(role));
      if (fn === "kaufpunkte_my_marketplace" && options.sideboardShop) return json({balance:sideboardOwned?100:600,normal_points:10,catalog:[{sku:"sideboard-background",title:"Eigener Sideboard-Hintergrund",description:"Privates Hintergrundbild",kind:"DECORATION",price:500,active:true}],owned:sideboardOwned?["sideboard-background"]:[],wishlist:[],purchase_history:[]});
      if (fn === "kaufpunkte_buy" && options.sideboardShop && body?.p_sku==="sideboard-background") { if(sideboardOwned)return json({message:"Bereits gekauft"},400);sideboardOwned=true;return json({sku:body.p_sku,balance:100}); }
      if (fn === "record_online_time") return json({ rewards: 0 });
      if (fn === "my_admin_permissions") return json(role === "ADMIN" || role === "HEAD_ADMIN" ? { manage_members: true, manage_reports: true, manage_news: true, manage_community: true } : {});
      if (fn === "admin_get_permissions") return json({});
      if (fn === "prepare_privileged_action") return json({});
      if (fn === "admin_set_role") return json(null);
      return json([]);
    }

    if(path === "/rest/v1/personal_sideboard_backgrounds") {
      if(method==="POST"||method==="PATCH"){
        if (!sideboardOwned && !["HEAD_ADMIN","ADMIN","REGIONAL_ADMIN"].includes(role)) return json({message:"Kauf erforderlich"},403);
        sideboardPrefs=request.postDataJSON();
        return json([]);
      }
      return json((sideboardOwned||["HEAD_ADMIN","ADMIN","REGIONAL_ADMIN"].includes(role))&&sideboardPrefs?[sideboardPrefs]:[]);
    }
    if(path.startsWith("/storage/v1/")&&path.includes("/personal-sideboard-backgrounds/")){
      if(!sideboardOwned&&!["HEAD_ADMIN","ADMIN","REGIONAL_ADMIN"].includes(role))return json({message:"Kauf erforderlich"},403);
      if(method==="POST"||method==="PUT"){sideboardStored=true;return json({Key:MEMBER_ID+"/background.jpg"});}
      if(method==="GET"&&sideboardStored)return route.fulfill({status:200,contentType:"image/jpeg",headers:corsHeaders,body:Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDmqKKKyPOP/9k=","base64")});
      return json({message:"Nicht gefunden"},404);
    }
    if(path === "/rest/v1/operator_page_blocks") {
      const scope=(url.searchParams.get("page_key")||"").replace(/^eq\./,"");
      const region=(url.searchParams.get("region_key")||"").replace(/^eq\./,"");
      const key=(url.searchParams.get("block_key")||"").replace(/^eq\./,"");
      if(method==="POST"||method==="PATCH"){
        const input=request.postDataJSON();
        const row={...(designRows.get(`${scope}:${region}:${key}`)||{}),...input,page_key:input.page_key||scope,region_key:input.region_key||region,block_key:input.block_key||key,updated_at:nowIso(),updated_by:MEMBER_ID,editor_profile:profile};
        designRows.set(`${row.page_key}:${row.region_key}:${row.block_key}`,row);
        return json(accept.includes("application/vnd.pgrst.object+json")?row:[row]);
      }
      return json([...designRows.values()].filter(r=>(!scope||r.page_key===scope)&&(!region||r.region_key===region)));
    }
    if (path === "/rest/v1/profiles") {
      const idFilter = url.searchParams.get("id") || "";
      const selected = idFilter.includes(OTHER_ID) ? secondaryMember : profile;
      return json(accept.includes("application/vnd.pgrst.object+json") ? selected : idFilter ? [selected] : members);
    }

    if(path === "/rest/v1/profile_visits" && options.includeVisits) return json([{id:'visit-one',profile_id:MEMBER_ID,visitor_id:OTHER_ID,visited_at:visitedAt}]);
    if(path === "/rest/v1/friendships" && options.includeFriend) return json([{requester_id:MEMBER_ID,receiver_id:OTHER_ID,status:"ACCEPTED"}]);
    if (path === "/rest/v1/user_permissions") {
      return json(accept.includes("application/vnd.pgrst.object+json") ? {} : []);
    }

    if (path === "/rest/v1/community_rule_acceptances") {
      const accepted = { rules_version: "2026-10-10", accepted_at: nowIso() };
      return json(accept.includes("application/vnd.pgrst.object+json") ? accepted : [accepted]);
    }

    if (path === "/rest/v1/regions") {
      return json([{ id: REGION_ID, slug: "ennstal", name: "Ennstal", active: true, is_active: true }]);
    }

    if (path === "/rest/v1/regional_admin_assignments") {
      return json(role === "REGIONAL_ADMIN" ? [{ user_id: MEMBER_ID, region_id: REGION_ID, active: true }] : []);
    }

    if (path === "/rest/v1/regional_moderation_assignments") {
      return json([]);
    }

    if (path === "/rest/v1/notifications" && method === "HEAD") {
      return json([], 200, { "content-range": "*/0" });
    }

    if (path.startsWith("/rest/v1/")) {
      return json([], 200, { "content-range": "*/0" });
    }

    return json({});
  });
  return { rpcCalls };
}

async function login(page, role = "MEMBER", options = {}) {
  const mock = await installSupabaseMock(page, role, options);
  // Ordinary navigation checks model a returning member who has acknowledged
  // the existing release dialog. A dedicated test exercises the first visit.
  if (!options.showReleasePopup) {
    await page.addInitScript(({ memberId, releaseVersion }) => {
      localStorage.setItem(`ec-release-seen:${memberId}:${releaseVersion}`, "1");
    }, { memberId: MEMBER_ID, releaseVersion: "2026-09-10-community-update-v2" });
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await page.locator('input[name="email"]').fill(role === "HEAD_ADMIN" ? "head-admin@example.test" : role === "ADMIN" ? "admin@example.test" : "member@example.test");
  await page.locator('input[name="password"]').fill("smoke-password");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.locator(".app")).toBeVisible();
  await expect(page.locator("button:visible").filter({ hasText: /Startseite/i }).first()).toBeVisible();
  await expect(page.locator(".app-recovery")).toHaveCount(0);
  return mock;
}

async function visibleButton(page, label) {
  return page.locator("button:visible").filter({ hasText: new RegExp(label, "i") }).first();
}

async function openPersonalDock(page) {
  const dock = page.locator(".ec-right-dock");
  if (await dock.isVisible()) return;
  const toggle = page.getByRole("button", { name: "Menü öffnen" });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(dock).toBeVisible();
}

async function assertTopNavigationWorks(page, label) {
  const pageByLabel = {
    "Startseite": "home",
    "Mitglieder": "members",
    "Gruppen": "groups",
    "Events": "events",
    "Fotos": "photos",
    "Neuigkeiten": "news",
    "Community": "community",
    "Marktplatz": "marketplace",
    "Immobilien": "properties"
  };
  const target = pageByLabel[label];
  const button = target
    ? page.locator(`.ec-top-nav [data-ec-page="${target}"]`).first()
    : page.getByRole("button", { name: new RegExp(label, "i") }).first();
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  // Wait for the real browser click target after any asynchronous scroll/layout shifts.
  // A trial click does not dispatch the action; it verifies visibility, stability and hit targeting.
  await button.click({ trial: true });
  // Playwright's real click validates the visible in-viewport hit target, including horizontal scrolling.
  await button.click();
  await expect(page.locator(".content-root")).toBeVisible();
  await expect(page.locator(".app-recovery")).toHaveCount(0);
}
async function assertDockNavigationWorks(page, label) {
  await openPersonalDock(page);
  const button = await visibleButton(page, label);
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.locator(".content-root")).toBeVisible();
  await expect(page.locator(".app-recovery")).toHaveCount(0);
}

test("member core functions remain visible and navigable", async ({ page }) => {
  await login(page, "MEMBER");

  for (const label of [
    "Startseite",
    "Mitglieder",
    "Gruppen",
    "Events",
    "Community"
  ]) {
    await assertTopNavigationWorks(page, label);
  }

  await assertTopNavigationWorks(page, "Community");
  const communityLinks = page.locator(".community-section-links");
  await expect(communityLinks).toBeVisible();
  for (const label of ["Neuigkeiten", "Fotos", "Gemeinde & Service"]) {
    const button = communityLinks.getByRole("button", { name: new RegExp(label, "i") });
    await expect(button, label + " must stay reachable from Community").toBeVisible();
    await expect(button).toBeEnabled();
  }

  for (const label of ["Mein Profil", "Nachrichten", "Freunde", "Anfragen", "Blockiert"]) {
    await assertDockNavigationWorks(page, label);
  }

  await assertTopNavigationWorks(page, "Community");
  await expect(page.locator(".community-hub-grid")).toBeVisible();
});


async function assertNoGhostDockCells(page) {
  const grid = page.locator(".ec-right-dock .ec-compact-menu-grid");
  const notification = grid.locator('[data-ec-page="notifications"]');
  await expect(notification).toBeVisible();
  await expect.poll(async () => grid.evaluate(element => {
    const visible = [...element.children].filter(child => {
      const style = getComputedStyle(child);
      return style.display !== "none" && style.visibility !== "hidden" &&
        child.getBoundingClientRect().width > 0 && child.getBoundingClientRect().height > 0;
    });
    const first = visible.sort((a,b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    const unnamed = visible.filter(child => !child.textContent.trim() && !child.getAttribute("aria-label") && !child.getAttribute("title"));
    return { first: first?.getAttribute("data-ec-page"), unnamed: unnamed.map(child => child.outerHTML.slice(0,200)) };
  })).toEqual({ first: "notifications", unnamed: [] });
  // Reproduce legacy placeholders and force a styled box on each one.
  await grid.evaluate(element => {
    for (const [id, attr] of [["ec-test-empty-cell", null], ["ec-test-hidden-cell", "hidden"], ["ec-test-aria-cell", "aria-hidden"]]) {
      const ghost = document.createElement("button");
      ghost.id = id;
      ghost.className = "ec-compact-menu-item";
      if (attr) { ghost.setAttribute(attr, attr === "hidden" ? "" : "true"); ghost.textContent = "Ausgeblendet"; }
      element.prepend(ghost);
    }
  });
  for (const id of ["ec-test-empty-cell", "ec-test-hidden-cell", "ec-test-aria-cell"]) {
    await expect(grid.locator("#" + id)).toHaveCSS("display", "none");
  }
  await grid.evaluate(element => element.querySelectorAll('[id^="ec-test-"]').forEach(child => child.remove()));
  await expect(notification).toBeVisible();
}

test("head admin keeps all admin entry points visible and usable", async ({ page }) => {
  await login(page, "HEAD_ADMIN");

  await openPersonalDock(page);
  await assertNoGhostDockCells(page);
  const adminEntry = page.locator('.ec-right-dock [data-ec-admin-central-hub="1"]');
  await expect(adminEntry).toHaveCount(1);
  await expect(adminEntry).toBeVisible();
  await adminEntry.click();

  const hub = page.getByRole("dialog", { name: "Admin-Zentrale" });
  await expect(hub).toBeVisible();
  await expect(hub.locator('[data-admin-hub-action="admin-log"]')).toBeVisible();
  await expect(hub.locator('[data-admin-hub-action="admin"]')).toBeVisible();
  await hub.locator('[data-admin-hub-action="admin"]').click();

  await expect(page.locator(".admin-page")).toBeVisible();
  await expect(page.locator(".app-recovery")).toHaveCount(0);

  const shortcuts = page.locator(".admin-dashboard-shortcuts");
  await expect(shortcuts).toBeVisible();
  for (const label of ["Mitglieder", "Meldungen", "Admin-Forum", "Community", "Neuigkeiten", "Kontoschutz"]) {
    const shortcut = shortcuts.locator(".admin-dashboard-action:visible").filter({ hasText: new RegExp(label, "i") }).first();
    await expect(shortcut).toBeVisible();
    await expect(shortcut).toBeEnabled();
  }

  const memberCard = page.locator(".admin-member-card").filter({ hasText: "Zweites Mitglied" }).first();
  await expect(memberCard).toBeVisible();
  await memberCard.locator(".admin-member-person-button").click();
  await expect(page.locator(".member-profile-page")).toBeVisible();

  const adminTools = page.getByRole("button", { name: /Admin Tools/i }).first();
  await expect(adminTools).toBeVisible();
});

test("public login and registration entry points stay visible", async ({ page }) => {
  await installSupabaseMock(page, "MEMBER");
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  await expect(page.locator('input[name="email"]')).toBeVisible();
  await expect(page.locator('input[name="password"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Anmelden" })).toBeVisible();

  await page.getByRole("button", { name: /Noch kein Konto/ }).click();
  await expect(page.getByRole("heading", { name: "Registrieren" })).toBeVisible();
  await expect(page.locator('input[name="nickname"]')).toBeVisible();
  await expect(page.locator('input[name="home_region_slug"]')).toHaveValue("ennstal");
  await expect(page.getByRole("button", { name: "Konto erstellen" })).toBeVisible();
});


const ROLE_VISIBILITY_MATRIX = {
  MEMBER: {
    top: ["Startseite", "Mitglieder", "Gruppen", "Events", "Community"],
    dock: ["Mein Profil", "Nachrichten", "Freunde", "Anfragen", "Blockiert"],
    adminVisible: false
  },
  ADMIN: {
    top: ["Startseite", "Mitglieder", "Gruppen", "Events", "Community"],
    dock: ["Mein Profil", "Nachrichten", "Freunde", "Anfragen", "Blockiert", "Admin-Zentrale"],
    adminVisible: true
  },
  REGIONAL_ADMIN: {
    top: ["Startseite", "Mitglieder", "Gruppen", "Events", "Community"],
    dock: ["Mein Profil", "Nachrichten", "Freunde", "Anfragen", "Blockiert", "Admin-Zentrale"],
    adminVisible: true
  },
  HEAD_ADMIN: {
    top: ["Startseite", "Mitglieder", "Gruppen", "Events", "Community"],
    dock: ["Mein Profil", "Nachrichten", "Freunde", "Anfragen", "Blockiert", "Admin-Zentrale"],
    adminVisible: true
  }
};

for (const [role, expected] of Object.entries(ROLE_VISIBILITY_MATRIX)) {
  test(`${role} keeps its complete visible function matrix`, async ({ page }) => {
    await login(page, role);

    for (const label of expected.top) {
      const pageByLabel = { "Startseite":"home", "Mitglieder":"members", "Gruppen":"groups", "Events":"events", "Fotos":"photos", "Neuigkeiten":"news", "Community":"community" };
      const button = page.locator(`.ec-top-nav [data-ec-page="${pageByLabel[label]}"]`).first();
      await expect(button, `${role}: ${label} must stay visible in top navigation`).toBeVisible();
      await expect(button).toBeEnabled();
    }

    await openPersonalDock(page);
    for (const label of expected.dock) {
      const button = page.locator(".ec-right-dock button:visible").filter({ hasText: new RegExp(label, "i") }).first();
      await expect(button, `${role}: ${label} must stay visible in personal dock`).toBeVisible();
      await expect(button).toBeEnabled();
    }

    const adminEntry = page.locator('.ec-right-dock [data-ec-admin-central-hub="1"]');
    if (expected.adminVisible) {
      await expect(adminEntry).toHaveCount(1);
      await expect(adminEntry).toBeVisible();
      await expect(adminEntry).toHaveAttribute("aria-label", "Admin-Zentrale");
    } else {
      await expect(adminEntry).toHaveCount(0);
    }

    await expect(page.locator(".app-recovery")).toHaveCount(0);
  });
}

test("community admin sees one central hub and no head-admin-only areas", async ({ page }) => {
  await login(page, "ADMIN");
  await openPersonalDock(page);

  const adminEntry = page.locator('.ec-right-dock [data-ec-admin-central-hub="1"]');
  await expect(adminEntry).toHaveCount(1);
  await adminEntry.click();

  const hub = page.getByRole("dialog", { name: "Admin-Zentrale" });
  await expect(hub).toBeVisible();
  await expect(hub.locator('[data-admin-hub-action="admin"]')).toBeVisible();
  await expect(hub.locator('[data-admin-hub-action="admin-log"]')).toHaveCount(0);

  await hub.locator('[data-admin-hub-action="admin"]').click();
  await expect(page.locator(".admin-page")).toBeVisible();
  await expect(page.locator(".admin-member-card")).toHaveCount(2);

  const other = page.locator(".admin-member-card").filter({ hasText: "Zweites Mitglied" }).first();
  await expect(other).toBeVisible();
  // Community admins retain explicitly granted member-management actions.
  // Only head-admin-exclusive controls must be absent.
  await expect(other.locator(".admin-member-card-actions .head-admin")).toHaveCount(0);
  await expect(other.locator(".admin-member-card-actions .business-account-button")).toHaveCount(0);
  await expect(page.locator(".app-recovery")).toHaveCount(0);
});

test("regional admin sees only regional admin-center areas", async ({ page }) => {
  await login(page, "REGIONAL_ADMIN");
  await openPersonalDock(page);

  const adminEntry = page.locator('.ec-right-dock [data-ec-admin-central-hub="1"]');
  await expect(adminEntry).toHaveCount(1);
  await expect(adminEntry).toBeVisible();
  await adminEntry.click();

  const hub = page.getByRole("dialog", { name: "Admin-Zentrale" });
  await expect(hub).toBeVisible();
  for (const label of ["Admin-Forum", "Mitglieder", "Gruppen", "Neuigkeiten", "Community"]) {
    await expect(hub.getByRole("button", { name: new RegExp(label, "i") })).toBeVisible();
  }
  await expect(hub.locator('[data-admin-hub-action="admin"]')).toHaveCount(0);
  await expect(hub.locator('[data-admin-hub-action="admin-log"]')).toHaveCount(0);
});


test("member cannot accidentally see admin navigation", async ({ page }) => {
  await login(page, "MEMBER");
  await openPersonalDock(page);
  await expect(page.locator(".ec-right-dock button:visible").filter({ hasText: /Admin-Zentrale/i })).toHaveCount(0);
  await expect(page.locator(".admin-page")).toHaveCount(0);
});

test("legal and rules pages remain visible from the footer", async ({ page }) => {
  await login(page, "MEMBER");

  for (const label of ["Impressum", "Datenschutz", "Community-Regeln"]) {
    const button = page.locator(".site-footer").getByRole("button", { name: label });
    await expect(button).toBeVisible();
    await button.click();
    await expect(page.locator(".content-root")).toBeVisible();
    if (label !== "Community-Regeln") {
      await expect(page.getByText("Obere Dorfstraße 35", { exact: false }).first()).toBeVisible();
      await expect(page.getByText("8713 St. Stefan ob Leoben", { exact: false }).first()).toBeVisible();
    }
    await expect(page.locator(".app-recovery")).toHaveCount(0);
  }
});


test("head admin can open the automated error center from admin tools", async ({ page }) => {
  await login(page, "HEAD_ADMIN");

  await page.evaluate(() => window.dispatchEvent(new CustomEvent("ec:open-admin-tools")));
  await expect(page.getByRole("heading", { name: "Admin Tools" })).toBeVisible();

  const errorCenter = page.getByRole("button", { name: /Fehlerzentrale/i }).first();
  await expect(errorCenter).toBeVisible();
  await expect(errorCenter).toBeEnabled();
  await errorCenter.click();

  await expect(page.getByRole("heading", { name: "Fehlerzentrale" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Head Admin Fehlerzentrale" })).toBeVisible();
  await expect(page.locator(".app-recovery")).toHaveCount(0);
});


test("directory filters stay compact and legal links remain outside the desktop dock", async ({ page }) => {
  await login(page, "MEMBER");
  await assertTopNavigationWorks(page, "Mitglieder");
  const filters = page.locator('.native-member-search');
  await expect(filters).toBeVisible();
  for (const label of ['Nur online', 'Neu seit 30 Tagen']) {
    const checkbox = filters.getByRole('checkbox', { name: label });
    const box = await checkbox.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(24);
    expect(box?.height).toBeLessThanOrEqual(24);
    await checkbox.check();
    await expect(checkbox).toBeChecked();
    await checkbox.uncheck();
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if(overflow) console.log('OVERFLOW_DIAGNOSTIC',JSON.stringify(await page.evaluate(()=>[...document.querySelectorAll('body *')].map(n=>({tag:n.tagName,cls:n.className,rect:n.getBoundingClientRect().toJSON()})).filter(n=>n.rect.right>innerWidth+1||n.rect.left< -1).slice(-35))));
  expect(overflow).toBe(false);
  const footer = page.locator('.site-footer');
  await footer.scrollIntoViewIfNeeded();
  if (page.viewportSize().width > 900) {
    const footerBox = await footer.boundingBox();
    const dockBox = await page.locator('.ec-right-dock').boundingBox();
    if (dockBox) expect(footerBox.x + footerBox.width).toBeLessThanOrEqual(dockBox.x);
  }
  await expect(footer.getByRole('button', { name: 'Impressum', exact: true })).toBeVisible();
});

test("cover typography changes are reflected immediately in the live preview", async ({ page }) => {
  await login(page, "HEAD_ADMIN");
  await page.locator('.homepage-editor-toggle > summary').click();
  await page.locator('.ec-home-layout-admin > summary').click();
  const editor = page.locator('.ec-magazine-editor');
  await expect(editor).toBeVisible();
  await editor.getByLabel('Überschrift', { exact: true }).fill('Live Cover Test');
  const preview = editor.locator('.ec-cover-live-preview');
  await expect(preview.getByRole('heading', { name: 'Live Cover Test' })).toBeVisible();
  const fontSize = editor.locator('.ec-cover-controls label').filter({ hasText: /^Schriftgröße/ }).locator('input');
  await fontSize.press('Home');
  await expect(fontSize).toHaveValue('24');
  const vertical = editor.locator('.ec-cover-controls label').filter({ hasText: /^Schrift oben \/ unten/ }).locator('input');
  await vertical.press('Home');
  await expect(vertical).toHaveValue('0');
  const headingSize = await preview.locator('h2').evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  expect(headingSize).toBe(24);
  await expect(page.locator('.app-recovery')).toHaveCount(0);
});


test("operator can save a styled page block and see it after reload",async({page})=>{
 await login(page,"HEAD_ADMIN");
 await page.getByRole('button',{name:'✎ Seite gestalten',exact:true}).click();
 await page.getByRole('button',{name:'＋ Grauen Inhaltsrahmen hinzufügen',exact:true}).click();
 const inspector=page.locator('.ec-design-inspector');
 await inspector.getByLabel('Überschrift',{exact:true}).fill('Gespeicherter Testbereich');
 await inspector.getByLabel('Inhalt / Ergänzung',{exact:true}).fill('Dieser Text bleibt nach dem Neuladen erhalten.');
 await inspector.getByRole('button',{name:'Speichern & veröffentlichen',exact:true}).click();
 await expect(inspector.getByRole('status')).toContainText('Gespeichert und veröffentlicht.');
 await page.reload();
 await expect(page.locator('.ec-page-custom-block h2')).toHaveText('Gespeicherter Testbereich');
 await expect(page.locator('.ec-page-custom-block')).toContainText('Dieser Text bleibt nach dem Neuladen erhalten.');
 await expect(page.locator('.ec-page-custom-block .ec-content-edit-stamp')).toContainText('Smoke Hauptadmin');
});

test("support nickname opens and dismisses the member-card hover preview",async({page},testInfo)=>{
 test.skip(testInfo.project.name.includes('mobile'),'Hover requires a mouse');
 await login(page,"HEAD_ADMIN");
 await assertTopNavigationWorks(page,"Community");
 const name=page.locator('.ec-team-name').first();
 await expect(name).toBeVisible();await name.hover();
 await expect(page.locator('#ec-member-hover-preview .member-card')).toBeVisible();
 await page.mouse.move(1,1);
 await expect(page.locator('#ec-member-hover-preview')).toHaveCount(0);
});

test("ordinary member cannot see the operator page or contact editor",async({page})=>{
 await login(page,"MEMBER");
 await expect(page.locator('.ec-design-launch')).toHaveCount(0);
 await assertTopNavigationWorks(page,"Community");
 await expect(page.locator('.ec-team-edit')).toHaveCount(0);
});


test("online-friend nickname shows the card instead of the native tooltip",async({page},testInfo)=>{
 test.skip(testInfo.project.name.includes('mobile'),'Hover requires a mouse');
 await login(page,"MEMBER",{includeFriend:true,onlineFriend:true});
 await openPersonalDock(page);
 const nickname=page.locator('.ec-online-nickname').filter({hasText:'Zweites Mitglied'});
 await expect(nickname).toBeVisible({timeout:15000});
 await nickname.hover();
 await expect(page.locator('#ec-member-hover-preview .member-card')).toBeVisible();
 const rect=await nickname.boundingBox();
 await page.mouse.move(rect.x+rect.width-2,rect.y+rect.height/2);
 await expect(page.locator('#ec-member-hover-preview .member-name')).toContainText('Zweites Mitglied');
 await expect(page.locator('.ec-online-friend').first()).not.toHaveAttribute('title');
 await page.mouse.move(1,1);await expect(page.locator('#ec-member-hover-preview')).toHaveCount(0);
});
test("offline friend with a recent timestamp is excluded from friends online",async({page})=>{
 await login(page,"MEMBER",{includeFriend:true,onlineFriend:false});await openPersonalDock(page);
 await expect(page.locator('.ec-online-friends-panel')).toBeVisible();
 await expect(page.locator('.ec-online-friend')).toHaveCount(0);
});


test("profile-visitor nickname opens a stable matching member-card preview",async({page},testInfo)=>{
 test.skip(testInfo.project.name.includes('mobile'),'Hover requires a mouse');
 const mock=await login(page,"ADMIN",{includeVisits:true});
 await openPersonalDock(page);
 const name=page.locator('[data-panel="visits"] .ec-profile-visitor-name, [data-panel="visits"] .ec-profile-visit-name strong').filter({hasText:'Zweites Mitglied'}).first();
 await expect(name).toBeVisible({timeout:15000});
 // The asynchronous admin controls can still move the visitor list after login.
 // Start the hover once the nickname has stayed in place for 700 ms.
 let lastRect='',stableSince=Date.now();
 await expect.poll(async()=>{
  const rect=JSON.stringify(await name.boundingBox());
  if(rect!==lastRect){lastRect=rect;stableSince=Date.now();}
  return Date.now()-stableSince;
 },{timeout:10000}).toBeGreaterThanOrEqual(700);
 await name.hover();
 await expect(page.locator('#ec-member-hover-preview .member-nickname')).toHaveText('Zweites Mitglied');
 const original=await name.elementHandle();
 await page.evaluate(()=>{const node=document.createElement('div');node.id='unrelated-preview-update';document.querySelector('.modern-main').append(node);});
 await expect(page.locator('#ec-member-hover-preview .member-nickname')).toHaveText('Zweites Mitglied');
 await page.waitForTimeout(500); // More than two observer debounce cycles.
 expect(await original.evaluate(n=>n.isConnected)).toBe(true); 
 const before=await name.boundingBox();
 for(let i=0;i<3;i++){
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ec:profile-visits-changed')));
  await page.waitForTimeout(200);
  expect(await original.evaluate(n=>n.isConnected)).toBe(true);
  expect(await name.boundingBox()).toEqual(before);
  await expect(name).toContainText('Zweites Mitglied');
 }

 await expect(page.locator('#ec-member-hover-preview .member-nickname')).toHaveText('Zweites Mitglied');
 await page.mouse.move(1,1);
 await expect(page.locator('#ec-member-hover-preview')).toHaveCount(0);
 expect(mock.rpcCalls.some(call=>/record.*profile.*visit/.test(call.fn||call.name||''))).toBe(false);
 await name.click();
 await expect(page.locator('.member-profile-page')).toBeVisible();
});


function cardAppearance(node){
 const keys=['width','height','fontSize','fontWeight','fontFamily','lineHeight','color','backgroundImage','backgroundColor','borderColor','borderWidth','borderRadius','padding','opacity','textShadow'];
 const snapshot=n=>{const s=getComputedStyle(n);return {text:n.innerText,src:n.tagName==='IMG'?new URL(n.src).pathname:null,style:Object.fromEntries(keys.map(k=>[k,s[k]]))};};
 return {card:snapshot(node),parts:[...node.querySelectorAll('.member-nickname,.ec-member-realname,.ec-member-responsibility,.ec-member-age,.member-avatar,.ec-card-badge-role-img,.ec-card-badge-photographer,.ec-card-badge-friend,.member-status,.ec-member-presence-label')].map(snapshot)};
}

for(const kind of ['operator','admin','member'])test(`profile-visitor nickname preserves the complete ${kind} member card`,async({page},testInfo)=>{
 test.skip(testInfo.project.name.includes('mobile'),'Hover requires a mouse');
 await login(page,"ADMIN",{includeVisits:true,includeFriend:true,operatorVisitor:kind==='operator',visitorRole:kind==='admin'?'ADMIN':'MEMBER'});
 await assertTopNavigationWorks(page,"Mitglieder");
 const regular=page.locator(`.native-members-directory .member-card[data-member-id="${OTHER_ID}"]`);
 await expect(regular).toBeVisible();
 if(kind==="admin")await expect(regular.locator(".ec-member-responsibility")).toHaveText("Global Admin");
 if(kind==="member")await expect(regular.locator(".ec-card-badge-role-img")).toHaveCount(0);
 const appearance=await regular.evaluate(cardAppearance);
 const name=page.locator('[data-panel="visits"] .ec-profile-visitor-name, [data-panel="visits"] .ec-profile-visit-name strong').filter({hasText:kind==='operator'?'egga':'Zweites Mitglied'}).first();
 await expect(name).toBeVisible({timeout:15000});
 let lastRect='',stableSince=Date.now();
 await expect.poll(async()=>{const rect=JSON.stringify(await name.boundingBox());if(rect!==lastRect){lastRect=rect;stableSince=Date.now();}return Date.now()-stableSince;},{timeout:10000}).toBeGreaterThanOrEqual(700);
 await name.hover();
 const preview=page.locator('#ec-member-hover-preview .member-card');
 await expect(preview).toBeVisible();
 if(kind==='operator')await expect(preview.locator('.ec-card-badge-role-img')).toHaveAttribute('src',/role-star-red\.svg/);
 await expect(preview).toHaveCSS('opacity','1');
 await expect(preview).not.toHaveAttribute('aria-disabled');
 await expect.poll(()=>preview.evaluate(cardAppearance)).toEqual(appearance);
 await page.waitForTimeout(500);
 if(kind==='operator')await expect(preview.locator('.ec-card-badge-role-img')).toHaveAttribute('src',/role-star-red\.svg/);
 await page.mouse.move(1,1);await expect(preview).toHaveCount(0);
});

test("public forum and weekly question are replaced with a usable Ennstal board", async ({page})=>{await login(page,"MEMBER");await expect(page.locator("#ec-ennstal-board")).toBeVisible();await expect(page.locator(".weekly-poll")).toHaveCount(0);await expect(page.locator(".ec-top-nav [data-ec-page=forum]")).toHaveCount(0);await page.locator("#ec-ennstal-board").getByRole("button",{name:"＋ Beitrag erstellen"}).click();await expect(page.locator("#ec-ennstal-board").getByLabel("Kategorie")).toBeVisible();await expect(page.locator("#ec-ennstal-board").getByLabel("Titel")).toBeVisible();});

test("normal profile visitors have no gray role star",async({page})=>{
 await login(page,"MEMBER",{includeVisits:true});
 await assertDockNavigationWorks(page,"Mein Profil");
 const visit=page.locator(".profile-timeline .profile-activity-link").filter({hasText:"Zweites Mitglied"}).first();
 await expect(visit).toBeAttached();
 await expect(visit.locator("img.ec-inline-role-star")).toHaveCount(0);
 const dockVisit=page.locator(`[data-panel="visits"] [data-profile-id="${OTHER_ID}"]`).first();
 await expect(dockVisit).toBeAttached();
 await expect(dockVisit.locator("img.ec-inline-role-star")).toHaveCount(0);
});


test("single community home hides redundant region picker and future voting",async({page})=>{
 await login(page,"MEMBER");
 await expect(page.locator("#ec-ennstal-board")).toBeVisible();
 await expect(page.locator(".ec-region-picker")).toBeHidden();
 await expect(page.locator(".home-page > .ec-growth-hub")).toHaveCount(0);
 await page.locator(".ec-home-more > summary").click();
 await expect(page.locator("#ec-home-growth-extra")).toBeVisible();
 await expect(page.getByText("Zukunft von Ennstal Connect – eure Entscheidung zählt!",{exact:true})).toHaveCount(0);
});

test("Alpine Standard keeps the real navigation in one readable row and existing dock actions reachable", async ({ page }, testInfo) => {
  await login(page, "MEMBER");
  await expect(page.locator("html")).toHaveAttribute("data-ec-theme", "standard");
  const nav = page.locator(".ec-regional-shell .ec-top-nav");
  await expect(nav).toBeVisible();
  expect(await nav.evaluate(element => getComputedStyle(element).flexWrap)).toBe("nowrap");
  const membersLabel = nav.locator('button[data-ec-page="members"] > span');
  await expect(membersLabel).toBeVisible();
  expect(await membersLabel.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(12);
  await expect(page.locator(".ec-region-picker")).toBeHidden();
  const logo = page.locator(".ec-regional-shell .ec-brand-family-lockup");
  await expect(logo).toBeVisible();
  await expect(logo).toContainText("Connect");
  await expect(logo.locator(".ec-brand-family-region")).toHaveCSS("color", "rgb(24, 62, 54)");
  await expect(logo.locator(".ec-brand-family-connect")).toHaveCSS("color", "rgb(71, 116, 91)");
  await expect(page.locator(".ec-right-dock .ec-dock-head > strong")).toHaveText("Smoke Mitglied");
  await nav.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("alpine-home.png"), animations: "disabled" });
  await page.screenshot({ path: testInfo.outputPath("alpine-home-full.png"), fullPage: true, animations: "disabled" });
  await openPersonalDock(page);
  await assertNoGhostDockCells(page);
  await expect(page.locator(".ec-right-dock > .ec-dock-head")).toHaveCSS("background-image", /sideboard-mountain-sketch\.webp/);
  await page.screenshot({ path: testInfo.outputPath("alpine-dock.png"), animations: "disabled" });
  const dockAction = page.locator('.ec-right-dock [data-ec-page="profile"] .ec-compact-menu-label').first();
  await expect(dockAction).toBeVisible();
  const dockActionButton = dockAction.locator("..");
  const actionRect = await dockActionButton.boundingBox();
  expect(actionRect.height).toBeGreaterThanOrEqual(44);
  expect(actionRect.height).toBeLessThanOrEqual(60);
  const iconRect = await dockActionButton.locator(".ec-compact-menu-icon").boundingBox();
  const labelRect = await dockAction.boundingBox();
  expect(labelRect.x).toBeGreaterThan(iconRect.x);
  if (page.viewportSize().width > 900) {
    const dockRect = await page.locator(".ec-right-dock").boundingBox();
    const contentRect = await page.locator(".modern-main > .content-root").boundingBox();
    expect(dockRect.width).toBeLessThanOrEqual(280);
    expect(contentRect.x + contentRect.width).toBeLessThanOrEqual(dockRect.x);
  }
  expect(await dockAction.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(12);
  await assertDockNavigationWorks(page, "Mein Profil");
  for (const label of ["Marktplatz", "Immobilien", "Startseite"]) {
    await assertTopNavigationWorks(page, label);
  }
  const municipalities = nav.locator(".ec-municipality-nav-trigger");
  await expect(municipalities).toBeVisible();
  await municipalities.click();
  await expect(nav.locator(".ec-municipality-nav-menu")).toBeVisible();
  await municipalities.click();
  await expect(page.locator(".app-recovery")).toHaveCount(0);
});


test("existing release announcement opens as a fixed dialog and remains dismissible", async ({ page }) => {
  await login(page, "MEMBER", { showReleasePopup: true });
  const dialog = page.getByRole("dialog", { name: "Neu bei Ennstal Connect" });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(element => getComputedStyle(element).position)).toBe("fixed");
  await expect(dialog.getByText("Globale Suche", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Alles klar" }).click();
  await expect(dialog).toHaveCount(0);
  await assertTopNavigationWorks(page, "Mitglieder");
  expect(await page.evaluate(({ memberId, releaseVersion }) => localStorage.getItem(`ec-release-seen:${memberId}:${releaseVersion}`), { memberId: MEMBER_ID, releaseVersion: "2026-09-10-community-update-v2" })).toBe("1");
});

test("purchased sideboard background can be uploaded, adjusted, saved and reset without buying again", async ({page}) => {
  test.setTimeout(60_000);
  const mock=await login(page,"MEMBER",{sideboardShop:true});
  await assertTopNavigationWorks(page,"Marktplatz");
  const card=page.locator(".ec-shop-card").filter({hasText:"Eigener Sideboard-Hintergrund"});
  await expect(card).toBeVisible();
  await expect(card.getByText("500 [k]",{exact:true})).toBeVisible();
  await expect(card.locator(".ec-sideboard-editor")).toHaveCount(0);
  page.once("dialog", dialog=>dialog.accept());
  await card.getByRole("button",{name:"Jetzt kaufen"}).click();
  const editor=card.locator(".ec-sideboard-editor");
  await expect(editor).toBeVisible();
  await expect(card.getByRole("button",{name:"Bereits erworben"})).toBeDisabled();
  const upload=editor.locator('input[type="file"]');
  await expect(upload).toBeEnabled();
  await upload.setInputFiles({name:"preview.jpg",mimeType:"image/jpeg",buffer:Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDmqKKKyPOP/9k=","base64")});
  await expect(editor.getByRole("checkbox")).toBeChecked();
  const strength=editor.locator("input[type=range]").last();
  await strength.focus();
  await strength.press("End");
  await strength.press("ArrowLeft");
  await strength.press("ArrowLeft");
  await expect(strength).toHaveValue("22");
  await editor.getByRole("button",{name:"Sideboard speichern"}).click();
  await expect(editor.getByText("Sideboard gespeichert.")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-ec-sideboard-custom","1");
  await expect(page.locator("html")).toHaveCSS("--ec-sideboard-custom-tint","0.78");
  await assertTopNavigationWorks(page,"Startseite");
  await assertTopNavigationWorks(page,"Marktplatz");
  await expect(editor.getByRole("checkbox")).toBeChecked();
  await expect(editor.locator("input[type=range]").last()).toHaveValue("22");
  await editor.getByRole("button",{name:"Bergskizze wiederherstellen"}).click();
  await expect(editor.getByText("Bergskizze wieder aktiviert.")).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-ec-sideboard-custom","1");
  expect(mock.rpcCalls.filter(call=>call.fn==="kaufpunkte_buy")).toHaveLength(1);
});

test("active admin can customize their sideboard immediately without a points purchase", async ({page}) => {
  const mock=await login(page,"HEAD_ADMIN",{sideboardShop:true});
  await assertTopNavigationWorks(page,"Marktplatz");
  const card=page.locator(".ec-shop-card").filter({hasText:"Eigener Sideboard-Hintergrund"});
  await expect(card.getByRole("button",{name:"Kostenlos freigeschaltet"})).toBeDisabled();
  await expect(card.getByText("Für Admins kostenlos",{exact:true})).toBeVisible();
  await expect(card.locator(".ec-sideboard-editor input[type=file]")).toBeEnabled();
  expect(mock.rpcCalls.filter(call=>call.fn==="kaufpunkte_buy")).toHaveLength(0);
});
