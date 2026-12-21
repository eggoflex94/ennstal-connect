// Abort stalled requests quickly enough that the UI never looks frozen.
// Safe read requests get one bounded retry. Writes are never replayed because
// the server may already have committed them. Large resumable uploads retain a
// longer window, while ordinary image uploads fail fast with a useful error.
//
// Identical Supabase REST reads are also deduplicated while in flight and kept
// in a tiny short-lived cache. A small explicit whitelist extends this to RPCs
// that are guaranteed to be read-only. Mutating RPCs are never cached/retried.
// Any real write immediately clears the cache so read-after-write stays fresh.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isTransientNetworkError = (error) => /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|aborted/i.test(String(error?.message || error || ''));

function emitNetworkError(url, method, detail = {}) {
  if (/\/rpc\/record_client_error(?:[/?#]|$)/i.test(String(url || ""))) return;
  const backgroundTransient = globalThis.document?.visibilityState === "hidden"
    && (detail.kind === "network" || detail.kind === "timeout");
  const presenceTransient = /\/rpc\/record_presence(?:[/?#]|$)/i.test(String(url || ""))
    && (detail.kind === "network" || detail.kind === "timeout"
      || /abort|load failed|failed to fetch|network|timeout|antwortet nicht/i.test(String(detail.message || "")));
  // Presence is a best-effort heartbeat. A delayed heartbeat must not pollute
  // the Head-Admin error center or look like an application outage.
  if (backgroundTransient || presenceTransient) return;
  try {
    const parsed = new URL(String(url || ""), globalThis.location?.href || "http://localhost");
    globalThis.window?.dispatchEvent?.(new CustomEvent("ec:network-error", {
      detail: {
        endpoint: `${parsed.origin}${parsed.pathname}`.slice(0, 500),
        method,
        ...detail
      }
    }));
  } catch {}
}

const READ_ONLY_RPCS = new Set([
  'community_member_directory',
  'community_group_directory',
  'ec_region_group_directory',
  'weekly_poll_current',
  'ec_region_weekly_poll_current',
  'featured_community_group',
  'ec_region_featured_community_group',
  'my_welcome_badges',
  'admin_full_member_directory',
  'admin_member_directory',
  'get_admin_log',
  'admin_get_permissions',
  'admin_verification_review_queue',
  'community_group_owner_change_queue',
  'head_admin_error_summary',
  'head_admin_error_feed',
  'admin_attention_summary',
  'ec_activity_feed',
  // Verified read-only: score calculation and regional announcement retrieval.
  'ec_member_scores',
  'community_activity_progress',
  'ec_get_community_announcements',
  'ec_can_review_accounts',
  'ec_account_review_permissions',
  'ec_account_email_status',
  'ec_my_account_approval',
  'ec_account_approval_queue',
  'ec_list_manageable_community_announcements',
]);

function requestUrl(input) {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return String(input?.url || '');
}

function requestHeader(input, init, name) {
  const headers = new Headers(init?.headers || input?.headers || undefined);
  return headers.get(name) || '';
}

function rpcName(url) {
  const match = String(url).match(/\/rest\/v1\/rpc\/([^/?#]+)/i);
  return match ? decodeURIComponent(match[1]) : '';
}

function requestBodyKey(init) {
  if (typeof init?.body === 'string') return init.body;
  if (init?.body == null) return '';
  return '[body]';
}

function readCacheTtl(url, fallbackMs) {
  const value = String(url || '');
  // Regions are configuration data and change rarely. Profiles are more dynamic,
  // so keep their cache deliberately short. Every non-read request clears the
  // cache immediately, preserving read-after-write behavior in this client.
  if (/\/rest\/v1\/regions(?:[?#]|$)/i.test(value)) return Math.max(fallbackMs, 30_000);
  if (/\/rest\/v1\/profiles(?:[?#]|$)/i.test(value)) return Math.max(fallbackMs, 3_000);
  return fallbackMs;
}

export function createNetworkFetch(fetchImpl, timeoutMs = 12_000, readCacheMs = 900) {
  const inFlightReads = new Map();
  const recentReads = new Map();
  const transientFailures = new Map();

  return async (input, init = {}) => {
    const method = String(init.method || input?.method || 'GET').toUpperCase();
    const url = requestUrl(input);
    const rpc = rpcName(url);
    const safeRpcRead = method === 'POST' && READ_ONLY_RPCS.has(rpc);
    const safeRead = method === 'GET' || method === 'HEAD' || safeRpcRead;
    const attempts = safeRead ? 2 : 1;
    const isSupabaseRestRead = safeRead && /\/rest\/v1\//i.test(url);
    const isAuthUserRead = safeRead && /\/auth\/v1\/user(?:[/?#]|$)/i.test(url);
    const dedupeRead = isSupabaseRestRead || isAuthUserRead;
    const readKey = dedupeRead
      ? `${method}|${url}|${requestBodyKey(init)}|${requestHeader(input, init, 'authorization')}|${requestHeader(input, init, 'accept-profile')}`
      : '';

    if (!safeRead) { recentReads.clear(); transientFailures.clear(); }

    if (readKey) {
      const temporaryFailure = transientFailures.get(readKey);
      if (temporaryFailure && temporaryFailure.expiresAt > Date.now()) return temporaryFailure.response.clone();
      if (temporaryFailure) transientFailures.delete(readKey);
      const cached = recentReads.get(readKey);
      if (cached && cached.expiresAt > Date.now()) return cached.response.clone();
      if (cached) recentReads.delete(readKey);
      const pending = inFlightReads.get(readKey);
      if (pending) return (await pending).clone();
    }

    const isStorageWrite = !safeRead && /\/storage\/v1\/(?:object|upload\/resumable)/i.test(url);
    const isResumableStorageWrite = !safeRead && /\/storage\/v1\/upload\/resumable/i.test(url);
    const effectiveTimeoutMs = isResumableStorageWrite
      ? Math.max(timeoutMs, 180_000)
      : isStorageWrite
        ? Math.max(timeoutMs, 90_000)
        : timeoutMs;

    const execute = async () => {
      let lastError = null;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        const controller = new AbortController();
        const callerSignal = init.signal || input?.signal;
        const abort = () => controller.abort(callerSignal?.reason);
        if (callerSignal?.aborted) abort();
        else callerSignal?.addEventListener('abort', abort, { once: true });
        const timer = setTimeout(() => controller.abort(new DOMException(
          'Die Verbindung antwortet nicht.',
          'TimeoutError'
        )), effectiveTimeoutMs);

        try {
          const offlinePresence = rpc === 'record_presence' && typeof init.body === 'string' && /"p_online"\s*:\s*false/.test(init.body);
          const response = await fetchImpl(input, { ...init, ...(offlinePresence ? {keepalive:true} : {}), signal: controller.signal });
          // Retry only verified read-only requests, never writes or unknown RPCs.
          // Delay reduces the chance of repeating a brief PostgREST outage.
          if (safeRead && attempt < attempts - 1 && [502, 503, 504].includes(response.status) && !callerSignal?.aborted) {
            await wait(600 + attempt * 400);
            continue;
          }
          if (!response.ok && response.status >= 500) {
            emitNetworkError(url, method, {
              kind: "server",
              status: response.status,
              message: `Serveranfrage fehlgeschlagen (HTTP ${response.status}).`
            });
          }
          return response;
        } catch (caughtError) {
          // Browsers may reject fetch with AbortError even for our timeout.
          // Keep the timeout reason, and do not report intentional caller cancellation.
          const error = !callerSignal?.aborted && controller.signal.reason?.name === "TimeoutError"
            ? controller.signal.reason : caughtError;
          lastError = error;
          const finalAttempt = !safeRead || callerSignal?.aborted || !isTransientNetworkError(error) || attempt === attempts - 1;
          if (finalAttempt) {
            if (!callerSignal?.aborted) emitNetworkError(url, method, {
              kind: error?.name === "TimeoutError" || /timeout|antwortet nicht/i.test(String(error?.message || error || "")) ? "timeout" : "network",
              message: String(error?.message || error || "Netzwerkanfrage fehlgeschlagen.").slice(0, 1000)
            });
            throw error;
          }
          await wait(300);
        } finally {
          clearTimeout(timer);
          callerSignal?.removeEventListener('abort', abort);
        }
      }
      throw lastError || new Error('Netzwerkanfrage fehlgeschlagen.');
    };

    if (!readKey) return execute();

    const pending = execute()
      .then((response) => {
        if (response.status >= 502 && response.status <= 504 && rpc === 'ec_my_account_approval') {
          // Suppress request storms, but never retain an outage for long.
          transientFailures.set(readKey, { response: response.clone(), expiresAt: Date.now() + 3_000 });
          if (transientFailures.size > 30) transientFailures.delete(transientFailures.keys().next().value);
        }
        if (response.ok && readCacheMs > 0) {
          const ttl = isAuthUserRead
            ? Math.max(readCacheMs, 10_000)
            : readCacheTtl(url, readCacheMs);
          recentReads.set(readKey, { response: response.clone(), expiresAt: Date.now() + ttl });
        }
        return response;
      })
      .finally(() => inFlightReads.delete(readKey));
    inFlightReads.set(readKey, pending);
    return (await pending).clone();
  };
}

