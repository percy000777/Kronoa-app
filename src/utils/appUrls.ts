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
  modo: 'empresa' | 'chofer'
): string {
  const clean = (baseUrl || '').trim();
  if (!clean) return `/?modo=${modo}`;
  try {
    const parsed = new URL(clean);
    parsed.searchParams.set('modo', modo);
    return parsed.toString();
  } catch {
    const sep = clean.includes('?') ? '&' : '?';
    return `${clean}${sep}modo=${modo}`;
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
