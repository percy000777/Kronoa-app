import type {CachedDniRecord, RosterMember} from '../types';
import {apiUrl, remoteFallbackApiUrl} from '../utils/appUrls';
import {auth} from './googleAuth';
import {getCachedDniLocal, putCachedDniLocal} from './offlineDb';

export function extractDniFromRawScan(raw: string): string | null {
  const cleaned = raw.trim();
  if (/^\d{8}$/.test(cleaned)) {
    return cleaned;
  }
  // Soporta códigos de barras PDF417 / QR del DNI peruano que contienen el número de 8 dígitos
  const match = cleaned.match(/(?:^|\D)(\d{8})(?:\D|$)/);
  if (match && match[1]) {
    return match[1];
  }
  return null;
}

export interface DniLookupResult {
  found: boolean;
  dni: string;
  fullName: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  source: 'local_cache' | 'roster' | 'server_cache' | 'apisperu' | 'not_found';
  tokenSpent: boolean;
  needsToken?: boolean;
  error?: string;
}

async function fetchDniJsonFromUrl(url: string): Promise<{
  ok: boolean;
  status: number;
  data: {
    found?: boolean;
    cached?: boolean;
    tokenSpent?: boolean;
    needsToken?: boolean;
    error?: string;
    record?: CachedDniRecord;
  } | null;
}> {
  const doFetch = async (forceRefreshToken: boolean) => {
    const idToken = await auth.currentUser?.getIdToken(forceRefreshToken).catch(() => '');
    const headers: Record<string, string> = {};
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    return fetch(url, {
      headers,
      signal:
        typeof AbortSignal !== 'undefined' && AbortSignal.timeout
          ? AbortSignal.timeout(20000)
          : undefined,
    });
  };

  let res = await doFetch(false);
  if (res.status === 401 && auth.currentUser) {
    res = await doFetch(true);
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return {ok: false, status: res.status, data: null};
  }
  const data = (await res.json().catch(() => null)) as {
    found?: boolean;
    cached?: boolean;
    tokenSpent?: boolean;
    needsToken?: boolean;
    error?: string;
    record?: CachedDniRecord;
  } | null;
  return {ok: res.ok, status: res.status, data};
}

export async function resolveDniZeroToken(
  dni: string,
  roster: RosterMember[],
  isOnline: boolean
): Promise<DniLookupResult> {
  // 1. Verificar Padrón Local (0 tokens, instantáneo)
  const inRoster = roster.find((m) => m.dni === dni);
  if (inRoster && inRoster.fullName) {
    return {
      found: true,
      dni,
      fullName: inRoster.fullName,
      nombres: inRoster.nombres || '',
      apellidoPaterno: inRoster.apellidoPaterno || '',
      apellidoMaterno: inRoster.apellidoMaterno || '',
      source: 'roster',
      tokenSpent: false,
    };
  }

  // 2. Verificar Caché IndexedDB del dispositivo (0 tokens, funciona Offline)
  const localCached = await getCachedDniLocal(dni);
  if (localCached && localCached.fullName) {
    return {
      found: true,
      dni,
      fullName: localCached.fullName,
      nombres: localCached.nombres,
      apellidoPaterno: localCached.apellidoPaterno,
      apellidoMaterno: localCached.apellidoMaterno,
      source: 'local_cache',
      tokenSpent: false,
    };
  }

  // 3. Si no hay conexión, no se puede consultar servidor; permitir ingreso manual en caché local
  if (!isOnline) {
    return {
      found: false,
      dni,
      fullName: '',
      nombres: '',
      apellidoPaterno: '',
      apellidoMaterno: '',
      source: 'not_found',
      tokenSpent: false,
      error: 'Sin conexión a internet y DNI no está en caché offline. Ingréselo manualmente una vez.',
    };
  }

  // 4. Consultar servidor (/api/dni/:dni): verifica caché compartida primero y SOLO si es nuevo llama a ApisPeru
  const path = `/api/dni/${dni}`;
  const primaryUrl = apiUrl(path);
  const fallbackUrl = remoteFallbackApiUrl(path);
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
  const hasDistinctFallback =
    Boolean(fallbackUrl) &&
    fallbackUrl !== primaryUrl &&
    (!primaryUrl.startsWith('/') || `${currentOrigin}${primaryUrl}` !== fallbackUrl);

  let lastResult: Awaited<ReturnType<typeof fetchDniJsonFromUrl>> | null = null;
  try {
    lastResult = await fetchDniJsonFromUrl(primaryUrl);
  } catch {
    lastResult = null;
  }

  const shouldTryFallback =
    hasDistinctFallback &&
    (!lastResult ||
      !lastResult.data ||
      lastResult.data.needsToken ||
      (!lastResult.ok && !lastResult.data.found));

  if (shouldTryFallback) {
    try {
      const fb = await fetchDniJsonFromUrl(fallbackUrl);
      if (fb.data && (fb.ok || fb.data.found || !lastResult?.data)) {
        lastResult = fb;
      }
    } catch {
      // mantener resultado anterior si falla respaldo
    }
  }

  if (lastResult?.ok && lastResult.data?.found && lastResult.data.record) {
    const rec = lastResult.data.record;
    await putCachedDniLocal(rec);
    return {
      found: true,
      dni,
      fullName: rec.fullName,
      nombres: rec.nombres,
      apellidoPaterno: rec.apellidoPaterno,
      apellidoMaterno: rec.apellidoMaterno,
      source: lastResult.data.cached ? 'server_cache' : 'apisperu',
      tokenSpent: Boolean(lastResult.data.tokenSpent),
    };
  }

  if (lastResult?.data) {
    return {
      found: false,
      dni,
      fullName: '',
      nombres: '',
      apellidoPaterno: '',
      apellidoMaterno: '',
      source: 'not_found',
      tokenSpent: Boolean(lastResult.data.tokenSpent),
      needsToken: Boolean(lastResult.data.needsToken),
      error: lastResult.data.error || 'No se pudo obtener datos del DNI.',
    };
  }

  return {
    found: false,
    dni,
    fullName: '',
    nombres: '',
    apellidoPaterno: '',
    apellidoMaterno: '',
    source: 'not_found',
    tokenSpent: false,
    error: 'Sin respuesta rápida de red. Regístralo manualmente una sola vez para guardarlo offline.',
  };
}

export async function saveDniEverywhere(record: CachedDniRecord, isOnline: boolean) {
  await putCachedDniLocal(record);
  if (!isOnline) return;

  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  const headers: Record<string, string> = {'Content-Type': 'application/json'};
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const body = JSON.stringify({record});
  const primaryUrl = apiUrl('/api/cache/dni');
  const fallbackUrl = remoteFallbackApiUrl('/api/cache/dni');
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
  const hasDistinctFallback =
    Boolean(fallbackUrl) &&
    fallbackUrl !== primaryUrl &&
    (!primaryUrl.startsWith('/') || `${currentOrigin}${primaryUrl}` !== fallbackUrl);

  fetch(primaryUrl, {
    method: 'POST',
    headers,
    body,
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(5500) : undefined,
  })
    .then((res) => {
      if (!res.ok && hasDistinctFallback) {
        return fetch(fallbackUrl, {method: 'POST', headers, body});
      }
      return undefined;
    })
    .catch(() => {
      if (hasDistinctFallback) {
        fetch(fallbackUrl, {method: 'POST', headers, body}).catch(() => {});
      }
    });
}
