export const CURRENT_APP_VERSION =
  typeof __KRONOS_APP_VERSION__ !== 'undefined' ? __KRONOS_APP_VERSION__ : '1.0.0';
export const CURRENT_BUILD_ID =
  typeof __KRONOS_BUILD_ID__ !== 'undefined' ? __KRONOS_BUILD_ID__ : 'dev';

export interface AppUpdateState {
  currentVersion: string;
  currentBuildId: string;
  updatingNow: boolean;
  hasPwaUpdate: boolean;
  remoteVersion: string | null;
  remoteBuildId: string | null;
  lastCheckedAt: number | null;
}

interface RemoteVersionPayload {
  version?: string;
  appVersion?: string;
  buildId?: string;
}

const listeners = new Set<(state: AppUpdateState) => void>();
let swRegistration: ServiceWorkerRegistration | null = null;
let swUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let engineStarted = false;
let checkInFlight: Promise<boolean> | null = null;

let currentState: AppUpdateState = {
  currentVersion: CURRENT_APP_VERSION,
  currentBuildId: CURRENT_BUILD_ID,
  updatingNow: false,
  hasPwaUpdate: false,
  remoteVersion: null,
  remoteBuildId: null,
  lastCheckedAt: null,
};

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener(currentState);
    } catch {
      // ignore subscriber errors
    }
  });
}

function updateState(patch: Partial<AppUpdateState>) {
  currentState = {...currentState, ...patch};
  notifyListeners();
}

export function getAppUpdateState(): AppUpdateState {
  return currentState;
}

export function subscribeAppUpdates(listener: (state: AppUpdateState) => void): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export function registerSwHandle(
  registration: ServiceWorkerRegistration | undefined,
  updateFn?: (reloadPage?: boolean) => Promise<void>
): void {
  if (registration) {
    swRegistration = registration;
  }
  if (updateFn) {
    swUpdateFn = updateFn;
  }
}

function isUserBusyTyping(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const activeTag = document.activeElement?.tagName;
  return activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
}

function canSafelyReloadForBuild(targetKey: string, manualTrigger = false): boolean {
  if (typeof window === 'undefined' || !navigator.onLine) return false;
  if (!manualTrigger && isUserBusyTyping()) return false;
  try {
    const lastBuild = sessionStorage.getItem('kronos_last_reloaded_build');
    const lastAt = Number(sessionStorage.getItem('kronos_last_reload_ts') || '0');
    if (!manualTrigger) {
      if (lastBuild === targetKey && Date.now() - lastAt < 30000) {
        return false;
      }
      if (Date.now() - lastAt < 10000) {
        return false;
      }
    }
    sessionStorage.setItem('kronos_last_reloaded_build', targetKey);
    sessionStorage.setItem('kronos_last_reload_ts', String(Date.now()));
    return true;
  } catch {
    return manualTrigger;
  }
}

export async function applyPendingPwaUpdate(
  remoteBuildKey?: string,
  options?: {manual?: boolean}
): Promise<void> {
  if (typeof window === 'undefined') return;
  const reloadKey = remoteBuildKey || `sw-${Date.now()}`;
  const isManual = Boolean(options?.manual);
  if (!canSafelyReloadForBuild(reloadKey, isManual)) {
    if (navigator.onLine) {
      updateState({hasPwaUpdate: true});
    }
    return;
  }

  updateState({updatingNow: true, hasPwaUpdate: false});
  try {
    if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({type: 'SKIP_WAITING'});
    }
    if (swUpdateFn) {
      await swUpdateFn(true);
      return;
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
    if ('caches' in window) {
      const keys = await caches.keys().catch(() => []);
      await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)));
    }
  } catch {
    // fallback to direct reload
  }
  window.location.reload();
}

function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  if (typeof AbortController !== 'undefined') {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    return fetch(url, {
      cache: 'no-store',
      headers: {'Cache-Control': 'no-cache'},
      signal: ctrl.signal,
    }).finally(() => clearTimeout(timer));
  }
  return fetch(url, {
    cache: 'no-store',
    headers: {'Cache-Control': 'no-cache'},
  });
}

async function fetchRemoteVersionInfo(): Promise<RemoteVersionPayload | null> {
  try {
    const res = await fetchWithTimeout(`/version.json?t=${Date.now()}`, 6000);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    const data = (await res.json()) as RemoteVersionPayload;
    if (data && (data.buildId || data.version || data.appVersion)) {
      return data;
    }
  } catch {
    // ignore fetch failures
  }
  return null;
}

export async function checkForAppUpdate(options?: {forceReloadIfNew?: boolean}): Promise<boolean> {
  if (typeof window === 'undefined' || !navigator.onLine) return false;
  if (checkInFlight) return checkInFlight;

  checkInFlight = (async () => {
    try {
      if ('serviceWorker' in navigator) {
        const reg =
          swRegistration || (await navigator.serviceWorker.getRegistration().catch(() => undefined));
        if (reg) {
          swRegistration = reg;
          await reg.update().catch(() => {});
          if (reg.waiting) {
            reg.waiting.postMessage({type: 'SKIP_WAITING'});
            if (options?.forceReloadIfNew !== false) {
              await applyPendingPwaUpdate(`sw-waiting-${Date.now()}`);
              return true;
            }
          }
        }
      }

      const remote = await fetchRemoteVersionInfo();
      if (!remote) {
        updateState({lastCheckedAt: Date.now()});
        return false;
      }

      const remoteVersion = String(remote.version || remote.appVersion || '').trim() || null;
      const remoteBuildId = String(remote.buildId || '').trim() || null;

      const isDifferentBuild =
        Boolean(remoteBuildId) &&
        CURRENT_BUILD_ID !== 'dev' &&
        remoteBuildId !== CURRENT_BUILD_ID;

      updateState({
        remoteVersion,
        remoteBuildId,
        lastCheckedAt: Date.now(),
      });

      if (isDifferentBuild && options?.forceReloadIfNew !== false) {
        await applyPendingPwaUpdate(remoteBuildId || undefined);
        return true;
      }
      return isDifferentBuild;
    } finally {
      checkInFlight = null;
    }
  })();

  return checkInFlight;
}

export function startAutoUpdateEngine(): void {
  if (typeof window === 'undefined' || engineStarted) return;
  engineStarted = true;

  if ('serviceWorker' in navigator) {
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (canSafelyReloadForBuild(`sw-ctrl-${CURRENT_BUILD_ID}`)) {
        updateState({updatingNow: true});
        window.location.reload();
      }
    });
  }

  const triggerCheck = () => {
    void checkForAppUpdate({forceReloadIfNew: true});
  };

  window.setTimeout(triggerCheck, 3500);
  window.addEventListener('online', triggerCheck);
  window.addEventListener('focus', triggerCheck);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      triggerCheck();
    }
  });
  window.setInterval(triggerCheck, 10 * 60 * 1000);
}
