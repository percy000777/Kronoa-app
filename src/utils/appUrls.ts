export function normalizeDomainUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.hostname.startsWith('ais-dev-')) {
      parsed.hostname = parsed.hostname.replace(/^ais-dev-/, 'ais-pre-');
    }
    return `${parsed.origin}/`;
  } catch {
    return trimmed.replace('://ais-dev-', '://ais-pre-');
  }
}

export function toPublicShareUrl(rawUrl: string): string {
  return normalizeDomainUrl(rawUrl);
}

export function isAiStudioUrl(url: string): boolean {
  const trimmed = (url || '').trim().toLowerCase();
  if (!trimmed) return false;
  return trimmed.includes('ais-dev-') || trimmed.includes('ais-pre-') || trimmed.includes('aistudio.google.com');
}

export function isRenderUrl(url: string): boolean {
  const trimmed = (url || '').trim().toLowerCase();
  return trimmed.includes('.onrender.com');
}

export function getPublicShareUrl(serverSharedUrl?: string, customPublicUrl?: string): string {
  const custom = (customPublicUrl || '').trim();
  if (custom) {
    return normalizeDomainUrl(custom);
  }
  if (serverSharedUrl && serverSharedUrl.trim()) {
    return normalizeDomainUrl(serverSharedUrl);
  }
  if (typeof window !== 'undefined') {
    return normalizeDomainUrl(window.location.origin);
  }
  return '';
}

export function getRoleShareUrl(
  baseUrl: string,
  modo: 'empresa' | 'chofer',
  inviteCode?: string
): string {
  const clean = (baseUrl || '').trim();
  const cleanInvite = (inviteCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!clean) {
    return cleanInvite ? `/?modo=${modo}&invite=${encodeURIComponent(cleanInvite)}` : `/?modo=${modo}`;
  }
  try {
    const parsed = new URL(clean);
    parsed.searchParams.set('modo', modo);
    if (cleanInvite) {
      parsed.searchParams.set('invite', cleanInvite);
    }
    return parsed.toString();
  } catch {
    const sep = clean.includes('?') ? '&' : '?';
    const invitePart = cleanInvite ? `&invite=${encodeURIComponent(cleanInvite)}` : '';
    return `${clean}${sep}modo=${modo}${invitePart}`;
  }
}

export function isPrivateDevPreview(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.startsWith('ais-dev-');
}

export function isEmbeddedInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /WhatsApp|FBAN|FBAV|Instagram|Line\/|wv\)/i.test(ua);
}

export const DEFAULT_APK_BACKEND_URL = 'https://kronoa-app.onrender.com';
const SERVER_URL_STORAGE_KEY = 'kronos_server_url';
const REMOTE_FALLBACK_URL_KEY = 'kronos_remote_api_fallback';

export function isNativeCapacitorApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor;
  if (typeof cap?.isNativePlatform === 'function') {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      // ignore
    }
  }
  if (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:') {
    return true;
  }
  if (
    window.location.hostname === 'localhost' &&
    !window.location.port &&
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
  ) {
    return true;
  }
  return false;
}

export function setBackendBaseUrl(rawUrl: string): void {
  if (typeof localStorage === 'undefined') return;
  const cleaned = (rawUrl || '').trim().replace(/\/+$/, '');
  try {
    if (cleaned && /^https?:\/\//i.test(cleaned)) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, cleaned);
    }
  } catch {
    // ignore storage errors
  }
}

export function setRemoteApiFallbackUrl(rawUrl: string): void {
  if (typeof localStorage === 'undefined') return;
  const cleaned = (rawUrl || '').trim().replace(/\/+$/, '');
  try {
    if (cleaned && /^https?:\/\//i.test(cleaned)) {
      localStorage.setItem(REMOTE_FALLBACK_URL_KEY, cleaned);
    }
  } catch {
    // ignore storage errors
  }
}

export function getRemoteApiFallbackUrl(): string {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(REMOTE_FALLBACK_URL_KEY)?.trim() : '';
    if (saved && /^https?:\/\//i.test(saved)) {
      return saved.replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  const envBase = (import.meta.env?.VITE_KRONOS_API_BASE_URL || '').trim();
  if (envBase && /^https?:\/\//i.test(envBase)) {
    return envBase.replace(/\/+$/, '');
  }
  return DEFAULT_APK_BACKEND_URL;
}

export function getBackendBaseUrl(): string {
  if (!isNativeCapacitorApp()) return '';
  try {
    const saved = localStorage.getItem(SERVER_URL_STORAGE_KEY)?.trim();
    if (saved && /^https?:\/\//i.test(saved)) {
      return saved.replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  const envBase = (import.meta.env?.VITE_KRONOS_API_BASE_URL || '').trim();
  if (envBase && /^https?:\/\//i.test(envBase)) {
    return envBase.replace(/\/+$/, '');
  }
  return DEFAULT_APK_BACKEND_URL;
}

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getBackendBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function remoteFallbackApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getRemoteApiFallbackUrl();
  return `${base}${cleanPath}`;
}

export function buildWhatsappUrl(phone: string, text?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  const normalized =
    digits.length === 9 && digits.startsWith('9') ? `51${digits}` : digits;
  const query = text && text.trim() ? `?text=${encodeURIComponent(text.trim())}` : '';
  return normalized ? `https://wa.me/${normalized}${query}` : `https://wa.me/${query}`;
}
