import type {CachedDniRecord, RosterMember} from '../types';
import {apiUrl} from '../utils/appUrls';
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

  // 4. Consultar servidor (/api/dni/:dni): verifica caché compartida del servidor primero y SOLO si es nuevo llama a ApisPeru
  try {
    const fetchWithToken = async (forceRefreshToken: boolean) => {
      const idToken = await auth.currentUser?.getIdToken(forceRefreshToken).catch(() => '');
      const headers: Record<string, string> = {};
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      return fetch(apiUrl(`/api/dni/${dni}`), {
        headers,
        signal:
          typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(20000)
            : undefined,
      });
    };

    let res = await fetchWithToken(false);
    if (res.status === 401 && auth.currentUser) {
      res = await fetchWithToken(true);
    }

    const data = (await res.json()) as {
      found?: boolean;
      cached?: boolean;
      tokenSpent?: boolean;
      needsToken?: boolean;
      error?: string;
      record?: CachedDniRecord;
    };

    if (res.ok && data.found && data.record) {
      // Guardar en IndexedDB del teléfono para no volver a consultar nunca
      await putCachedDniLocal(data.record);
      return {
        found: true,
        dni,
        fullName: data.record.fullName,
        nombres: data.record.nombres,
        apellidoPaterno: data.record.apellidoPaterno,
        apellidoMaterno: data.record.apellidoMaterno,
        source: data.cached ? 'server_cache' : 'apisperu',
        tokenSpent: Boolean(data.tokenSpent),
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
      tokenSpent: Boolean(data.tokenSpent),
      needsToken: Boolean(data.needsToken),
      error: data.error || 'No se pudo obtener datos del DNI.',
    };
  } catch {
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
}

export async function saveDniEverywhere(record: CachedDniRecord, isOnline: boolean) {
  await putCachedDniLocal(record);
  if (isOnline) {
    const idToken = await auth.currentUser?.getIdToken().catch(() => '');
    const headers: Record<string, string> = {'Content-Type': 'application/json'};
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    fetch(apiUrl('/api/cache/dni'), {
      method: 'POST',
      headers,
      body: JSON.stringify({record}),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(5500) : undefined,
    }).catch(() => {});
  }
}
