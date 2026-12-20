import { IMAGE_CACHE_NAME, startPublicImageCache } from './imageDelivery.js';
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

import "./styles.css";

import "./profile-customization.js";
import "./support-contacts-modern.css";
import "./support-contacts-modern.js";
import "./admin-online-status.js";
import "./last-name-privacy.js";
import "./last-active-privacy.js";
import "./online-status-sync.js";
import "./profile-live-presence.js";
import "./online-reward-tracker.js";
import "./sidebar-reward-progress.css";
import "./sidebar-reward-progress.js";
import "./featured-group-admin.js";
import "./mobile-zoom.js";
import "./phone-view-switch.css";
import "./phone-view-switch.js";
import "./ad-form-fix.js";
import "./ad-management.js";
// Canonical ad display and management, shared between desktop and mobile.
// Advertising loads after React startup; its failure must never block the community.
import "./sidebar-ads-modern.css";
import "./member-extras.js";
import "./legal-evidence-admin.js";
import "./privacy-center.js";
import "./account-deletion-admin.js";
import "./fake-account-admin.css";
import "./fake-account-admin.js";
import "./help-center.js";
import "./notification-center.css";
import "./notification-center.js";
import "./error-monitor.js";
import "./admin-error-center.js";
import "./member-onboarding.js";
import "./alpenraum-preferences-editor.js";
import "./admin-workspace.css";
import "./admin-workspace.js";
import "./sidebar-news-popup.js";
import "./municipality-module.css";
import "./municipality-module.js";
import "./municipality-nav.css";
import "./municipality-nav.js";
import "./municipality-admin-manager.css";
import "./municipality-admin-manager.js";

import "./regional-shell.css";
import "./regional-shell.js";
import "./deferred-admin-enhancements.js";
// Deferred admin wiring remains explicit for regression visibility:
// ./admin-dashboard-modern.js ./admin-compact-enhancements.js
import "./profile-visits-realtime.js";
import "./points-rewards-runtime.js";
import "./navigation-stability.js";
import "./admin-forum-cross-region.js";
import "./community-engagement-upgrade.js";
import "./forum-helpful.css";
import "./forum-helpful.js";
import "./event-editor-enhancement.js";
import "./today-updates-popup.css";
import "./today-updates-popup.js";
import "./sidebar-friends-newsfeed.js";
import "./clean-profile-runtime.js";
import "./clean-layout.css";
import "./clean-components.css";

import "./role-region-polish.css";
// Disabled for React DOM ownership stability: ./role-region-polish.js
import "./sidebar-compact-polish.css";
// Disabled for React DOM ownership stability: ./sidebar-compact-polish.js
import "./admin-access-placement-final.js";
import "./global-role-identity-polish.css";
// Disabled for React DOM ownership stability: ./global-role-identity-polish.js
import "./profile-footer-polish.css";

import "./sidebar-layout-stabilizer.css";
import "./sidebar-layout-stabilizer.js";
import "./sidebar-final-stability.css";
import "./sidebar-final-stability.js";

import "./admin-rights-region-polish.css";
import "./admin-rights-region-polish.js";
import "./admin-role-manager.css";
import "./admin-role-manager.js";
import "./member-profile-guard.css";
import "./member-profile-region-polish.js";
import "./sidebar-role-pin.js";

import "./dashboard-top-polish.css";
import "./dashboard-points-wallet.css";
import "./dashboard-top-polish.js";
import "./admin-hours-statistics.css";
import "./admin-hours-statistics.js";
import "./profile-final-stability.css";
import "./profile-community-modules.css";
import "./profile-social-tabs.css";
import "./profile-community-modules.js";
import "./sidebar-interaction-fix.css";
import "./sidebar-interaction-fix.js";
// Disabled for React DOM ownership stability: ./community-contact-cleanup.js

import "./auth-community-intro.js";
import "./community-stability-final.css";
import "./mobile-authority.css";
import "./people-links-polish.css";
// Disabled for React DOM ownership stability: ./people-links-polish.js
import "./mobile-interaction-authority.css";

import "./global-community-news-popup.css";
import "./global-community-news-popup.js";
import "./admin-community-popup-manager.css";
import "./personal-dashboard-final-fix.css";
import "./personal-dashboard-final-fix.js";

import "./home-dashboard-modern-buttons.css";
import "./home-dashboard-modern-buttons.js";
import "./community-native-final.css";
import "./home-next-event-region-final.css";

import "./profile-action-final-authority.css";
import "./friendship-badge-profile.css";
import "./friendship-badge-profile.js";
import "./friendship-badge-visibility.css";
import "./profile-image-upload-fix.js";
import "./profile-photo-upload-fix.js";
import "./profile-bio-image-remove.js";
import "./community-event-region-fix.js";
import "./regional-events-authority.css";
import "./regional-events-authority.js";

import "./community-runtime-stability.css";
import "./community-runtime-stability.js";
import "./profile-design-preview-role.css";
import "./admin-central-modern.css";
import "./layout-overlap-authority.css";
import "./admin-central-final.css";
import "./admin-log-modern.css";
import "./layout-runtime-sync.js";
import "./role-responsibility-final.css";
import "./layout-integrity-final.css";
import "./community-mobile-final.css";
import "./mobile-forum-news-admin-final.css";
import "./mobile-visibility-final.css";
import "./mobile-nav-runtime.js";
import "./mobile-presence-sync.js";

import "./community-event-card-polish.css";
import "./community-hub-final.css";
import "./dashboard-mobile-profile-final.css";
import "./standard-theme-variants.css";
import "./standard-theme-rich.css";
import "./neon-green-theme.css";
import "./standard-theme-runtime.js";
import "./mobile-native-final.css";
import "./dashboard-header-unified.css";
import "./community-support-verification.css";
import "./community-support-verification.js";
import "./automated-message-modern.css";
import "./automated-message-modern.js";
import "./profile-visits-layout.css";
import "./head-admin-menu.js";
import "./head-admin-regional-removal.js";
import "./head-admin-inactive-members.js";
import "./head-admin-activity-folders.css";
import "./profile-admin-tools-unified.css";
import "./profile-admin-tools-unified.js";
import "./admin-head-access-reliability.js";
import "./ui-requested-fixes.js";
import "./home-modern-final.css";
// Disabled: runtime reorders React-owned home nodes and can break React DOM reconciliation.

import "./message-emoji-picker.css";
import "./message-emoji-picker.js";

/* Shared admin hub and colored icon-only dock. */
import "./admin-central-hub.css";
import "./admin-central-hub.js";
import "./admin-reload-watch.css";
import "./admin-system-watch.css";
import "./dock-icon-color-authority.js";

/* Native upload authority. */
import "./file-upload-authority.css";
import "./friendship-icon-fit.css";

/* Absolute final navigation authority: loaded after every older desktop/mobile layer. */
import "./navigation-cleanup-final.css";
import "./topbar-theme-final.css";
import "./navigation-cleanup-final.js";
import "./literal-newline-cleanup.js";

/* Absolute final chat styling: legacy message CSS must not override this. */
import "./chat-final-authority.css";

/* Touch devices keep the desktop layout, with larger reliable tap targets. */
import "./touch-desktop-stability.css";
import "./mobile-desktop-parity-2026.css";
import "./MobileQuickNav.css";

/* Absolute final member-card authority: approved visual mockup. */
import "./member-card-mockup-final.css";
import "./member-card-exact-authority.css";
import "./single-community.css";
import "./member-hover-preview.css";
import "./page-design-studio.css";
import "./founding-member-highlight.css";
import "./municipality-role.css";

/* Final profile geometry authority for desktop and mobile. */
import "./profile-responsive-authority.css";
import "./profile-layout-organizer.css";
// Disabled: runtime reparents React-owned profile form nodes and can trigger insertBefore NotFoundError.

/* Final click/touch reliability authority. */
import "./interaction-reliability-final.css";

/* Community Photographer badge and event-photo gallery. */
import "./community-photographer.css";

/* Absolute final personal-dock authority. */
import "./personal-dock-final-authority.css";
import "./home-magazine.css";
import "./home-simple.css";
import "./neon-pink-theme.css";
import "./header-scroll-authority.css";
/* Ads remain stacked and images uncropped on every screen. */
import "./advertising-stacked-parity.css";
import "./community-shell-width-fix.css";
import "./brand-region-header.css";

// Guard against stale DOM sibling references from legacy/runtime helpers.
// React and several compatibility runtimes can update the same container within
// one frame. A stale reference passed to insertBefore otherwise throws a
// NotFoundError and interrupts the whole UI. Preserve the requested insertion
// by appending to the still-valid parent instead.
function installSafeInsertBeforeGuard() {
  if (typeof Node === "undefined" || window.__ecSafeInsertBeforeInstalled) return;
  window.__ecSafeInsertBeforeInstalled = true;

  const nativeInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function safeInsertBefore(newNode, referenceNode) {
    if (referenceNode != null && referenceNode.parentNode !== this) {
      try {
        if (newNode?.parentNode && newNode.parentNode !== this) {
          newNode.parentNode.removeChild(newNode);
        }
        return this.appendChild(newNode);
      } catch (fallbackError) {
        console.warn("DOM-Einfügung konnte nicht automatisch stabilisiert werden.", fallbackError);
        return nativeInsertBefore.call(this, newNode, null);
      }
    }
    return nativeInsertBefore.call(this, newNode, referenceNode);
  };
}

installSafeInsertBeforeGuard();

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, detail: "" };
  }

  static getDerivedStateFromError(error) {
    return { failed: true, detail: String(error?.message || error || "Unbekannter Fehler") };
  }

  componentDidCatch(error, info) {
    console.error("Ennstal Connect konnte eine Ansicht nicht laden:", error, info);
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="app-recovery">
          <span>ENNSTAL CONNECT</span>
          <h1>Diese Ansicht konnte nicht geladen werden.</h1>
          <p>Bitte lade die Seite neu. Deine Anmeldung und Daten bleiben erhalten.</p>
          {this.state.detail && <p><small>Technischer Hinweis: {this.state.detail}</small></p>}
          <button onClick={() => window.location.reload()}>Seite neu laden</button>
        </main>
      );
    }
    return this.props.children;
  }
}

async function removeLegacyAppShellOnce() {
  // Vite fingerprints the production entry bundle. Using its own URL as the
  // cleanup version means every deployed build gets exactly one fresh-shell
  // pass without requiring users to hard-refresh manually.
  const buildId = new URL(import.meta.url).pathname;
  const cleanupKey = "ec-app-shell-build";
  const reloadParam = "ec_build_refresh";
  try {
    const previousBuild = localStorage.getItem(cleanupKey);
    const buildChanged = previousBuild !== buildId;
    const wasControlled = Boolean(navigator.serviceWorker?.controller);
    let removedRegistration = false;
    let removedCache = false;

    if (buildChanged && "serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      const legacy = registrations.filter(registration => !registration.active?.scriptURL.endsWith('/ec-public-image-cache.js'));
      removedRegistration = legacy.length > 0;
      await Promise.all(legacy.map((registration) => registration.unregister()));
    }

    if (buildChanged && "caches" in window) {
      const keys = await caches.keys();
      const legacyKeys = keys.filter(key => key !== IMAGE_CACHE_NAME);
      removedCache = legacyKeys.length > 0;
      await Promise.all(legacyKeys.map((key) => caches.delete(key)));
    }

    if (buildChanged) localStorage.setItem(cleanupKey, buildId);

    const url = new URL(window.location.href);
    const alreadyFresh = url.searchParams.get(reloadParam) === buildId;

    if (buildChanged && (wasControlled || removedRegistration || removedCache) && !alreadyFresh) {
      url.searchParams.set(reloadParam, buildId);
      window.location.replace(url.toString());
      return true;
    }

    if (url.searchParams.has(reloadParam)) {
      url.searchParams.delete(reloadParam);
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  } catch (error) {
    console.warn("Alter App-Cache konnte nicht vollständig entfernt werden:", error);
  }
  return false;
}

async function bootstrap() {
  const reloading = await removeLegacyAppShellOnce();
  if (reloading) return;
  void startPublicImageCache();
  const root = document.getElementById("root");
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>
  );
  window.setTimeout(() => {
    import("./sidebar-ads-modern.js").catch((error) => {
      console.warn("Werbung konnte nicht geladen werden; Community bleibt nutzbar.", error);
    });
  }, 1200);
}

void bootstrap();
import "./ennstal-board.css";

import "./member-role-visibility.css";

/* Group directory owns its responsive layout after all legacy styles. */
/* Final personal dock readability and admin disclosure. */
import "./personal-dock-modern.css";
/* Scoped seasonal cards: independent from member and group layout rules. */
import "./home-seasonal-card-fix.css";
/* Free Standard only: Alpine visual layer; group layout retains final authority. */
import "./role-palette-final.css";
import "./nickname-color-final.css";
/* Uniform authenticated shell geometry for every purchased color theme. */
import "./theme-layout-parity.css";
import "./mandatory-alerts.css";
import "./mandatory-alerts.js";
import "./alpine-standard.css";
import "./sideboard-background-runtime.js";
import "./groups-modern.css";


/* Absolute final business/operator authority. Keep this import last. */
import "./business-operator-final.css";
