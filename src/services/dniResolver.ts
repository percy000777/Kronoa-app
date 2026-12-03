import type {
  ApisPeruAdminTelemetry,
  ApisPeruQuotaInfo,
  CachedDniRecord,
  CachedRucRecord,
  DeviceSyncSummary,
  RosterMember,
} from '../types';
import {apiUrl, remoteFallbackApiUrl} from '../utils/appUrls';
import {auth} from './googleAuth';
import {
  bulkPutCachedDnisLocal,
  bulkPutCachedRucsLocal,
  getCachedDniLocal,
  getCachedRucLocal,
  getMeta,
  putCachedDniLocal,
  putCachedRucLocal,
  setMeta,
} from './offlineDb';

function looksLikeCalendarYyyymmdd(digits: string): boolean {
  return /^(19\d\d|20\d\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(digits);
}

export function extractDniWithConfidence(raw: string): {
  dni: string | null;
  highConfidence: boolean;
} {
  const cleaned = raw.trim();
  if (!cleaned) return {dni: null, highConfidence: false};

  // 1. Entrada exacta de 8 dígitos (teclado o lector USB/Bluetooth limpio)
  if (/^\d{8}$/.test(cleaned)) {
    return {dni: cleaned, highConfidence: true};
  }

  // 2. QR / JSON / URL con etiqueta explícita de DNI
  const labeledMatch = cleaned.match(
    /(?:["']?(?:dni|nro_?doc|num_?doc|documento)["']?\s*[:=]\s*["']?)(\d{8})(?:["'\s,&}]|$)/i
  );
  if (labeledMatch && labeledMatch[1]) {
    return {dni: labeledMatch[1], highConfidence: true};
  }

  // 3. MRZ de DNIe peruano (líneas con < e identificador IDPER)
  if (cleaned.includes('IDPER') || cleaned.includes('<<')) {
    const mrzLines = cleaned
      .split(/[\r\n]+/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of mrzLines) {
      const idPerMatch = line.match(/^IDPER(\d{8})/);
      if (idPerMatch && idPerMatch[1]) {
        return {dni: idPerMatch[1], highConfidence: true};
      }
      const tailDni = line.match(/PER(\d{8})</);
      if (tailDni && tailDni[1]) {
        return {dni: tailDni[1], highConfidence: true};
      }
    }
  }

  // 4. Código PDF417 / estructurado del DNI peruano (delimitado por |, saltos, tabs o ^)
  if (/[|\r\n\t^;]/.test(cleaned)) {
    const tokens = cleaned
      .split(/[|\r\n\t^;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const exactEightTokens: Array<{dni: string; index: number; isDateLike: boolean}> = [];
    let firstAlphaNameIdx = -1;

    tokens.forEach((tok, idx) => {
      if (firstAlphaNameIdx === -1 && /^[A-ZÁÉÍÓÚÑ\s]{3,}$/i.test(tok)) {
        firstAlphaNameIdx = idx;
      }
      if (/^\d{8}$/.test(tok)) {
        exactEightTokens.push({
          dni: tok,
          index: idx,
          isDateLike: looksLikeCalendarYyyymmdd(tok),
        });
      }
    });

    if (exactEightTokens.length > 0) {
      // En PDF417 RENIEC el DNI aparece antes de los nombres o no coincide con fechas YYYYMMDD posteriores
      const beforeNames =
        firstAlphaNameIdx > 0
          ? exactEightTokens.find((c) => c.index < firstAlphaNameIdx)
          : undefined;
      if (beforeNames) {
        return {dni: beforeNames.dni, highConfidence: true};
      }
      const nonDateToken = exactEightTokens.find((c) => !c.isDateLike);
      if (nonDateToken) {
        return {dni: nonDateToken.dni, highConfidence: true};
      }
      return {dni: exactEightTokens[0].dni, highConfidence: exactEightTokens.length === 1};
    }
  }

  // 5. Fallback general sobre lecturas sucias/parciales (requiere doble confirmación en cámara)
  const allMatches: string[] = [];
  const globalRe = /(?:^|\D)(\d{8})(?=\D|$)/g;
  let m: RegExpExecArray | null;
  while ((m = globalRe.exec(cleaned)) !== null) {
    if (m[1]) allMatches.push(m[1]);
  }
  if (allMatches.length > 0) {
    const nonDate = allMatches.find((d) => !looksLikeCalendarYyyymmdd(d));
    return {dni: nonDate || allMatches[0], highConfidence: false};
  }

  return {dni: null, highConfidence: false};
}

export function extractDniFromRawScan(raw: string): string | null {
  return extractDniWithConfidence(raw).dni;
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
  limitReached?: boolean;
  code?: string;
  quota?: ApisPeruQuotaInfo;
  error?: string;
}

export interface RucLookupResult {
  found: boolean;
  ruc: string;
  razonSocial: string;
  nombreComercial?: string;
  estado?: string;
  condicion?: string;
  direccion?: string;
  source: 'local_cache' | 'server_cache' | 'apisperu' | 'not_found';
  tokenSpent: boolean;
  limitReached?: boolean;
  quota?: ApisPeruQuotaInfo;
  error?: string;
}

async function fetchAuthedJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 18000
): Promise<{ok: boolean; status: number; data: T | null}> {
  const primaryUrl = apiUrl(path);
  const fallbackUrl = remoteFallbackApiUrl(path);
  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
  const hasDistinctFallback =
    Boolean(fallbackUrl) &&
    fallbackUrl !== primaryUrl &&
    (!primaryUrl.startsWith('/') || `${currentOrigin}${primaryUrl}` !== fallbackUrl);

  const callSingle = async (targetUrl: string) => {
    const doFetch = async (forceRefresh: boolean) => {
      const idToken = await auth.currentUser?.getIdToken(forceRefresh).catch(() => '');
      const headers: Record<string, string> = {
        ...((init.headers as Record<string, string>) || {}),
      };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      return fetch(targetUrl, {
        ...init,
        headers,
        signal:
          typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(timeoutMs)
            : undefined,
      });
    };

    let res = await doFetch(false);
    if (res.status === 401 && auth.currentUser) {
      res = await doFetch(true);
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return {ok: false, status: res.status, data: null as T | null};
    }
    const data = (await res.json().catch(() => null)) as T | null;
    return {ok: res.ok, status: res.status, data};
  };

  let res: {ok: boolean; status: number; data: T | null};
  try {
    res = await callSingle(primaryUrl);
  } catch {
    res = {ok: false, status: 0, data: null};
  }

  if (hasDistinctFallback && (!res.data || (!res.ok && res.status >= 500))) {
    try {
      const fb = await callSingle(fallbackUrl);
      if (fb.data && (fb.ok || !res.data)) {
        res = fb;
      }
    } catch {
      // keep primary result
    }
  }
  return res;
}

export async function resolveDniZeroToken(
  dni: string,
  roster: RosterMember[],
  isOnline: boolean
): Promise<DniLookupResult> {
  // 1. Verificar Padrón Local (0 tokens, instantáneo)
  const inRoster = roster.find((m) => m.dni === dni);
  if (inRoster && inRoster.fullName && !inRoster.fullName.startsWith('PENDIENTE')) {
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
  if (localCached && localCached.fullName && !localCached.fullName.startsWith('PENDIENTE')) {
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

  // 3. Si no hay conexión, no se puede consultar servidor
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
      error: 'Sin conexión a internet y DNI no está en caché offline.',
    };
  }

  // 4. Consultar servidor (/api/dni/:dni): cache_dni central primero -> APISPERU solo si es nuevo
  const result = await fetchAuthedJson<{
    found?: boolean;
    cached?: boolean;
    tokenSpent?: boolean;
    needsToken?: boolean;
    limitReached?: boolean;
    code?: string;
    quota?: ApisPeruQuotaInfo;
    error?: string;
    record?: CachedDniRecord;
  }>(`/api/dni/${dni}`);

  if (result.ok && result.data?.found && result.data.record) {
    const rec = result.data.record;
    await putCachedDniLocal(rec);
    return {
      found: true,
      dni,
      fullName: rec.fullName,
      nombres: rec.nombres,
      apellidoPaterno: rec.apellidoPaterno,
      apellidoMaterno: rec.apellidoMaterno,
      source: result.data.cached ? 'server_cache' : 'apisperu',
      tokenSpent: Boolean(result.data.tokenSpent),
      quota: result.data.quota,
    };
  }

  if (result.data) {
    return {
      found: false,
      dni,
      fullName: '',
      nombres: '',
      apellidoPaterno: '',
      apellidoMaterno: '',
      source: 'not_found',
      tokenSpent: Boolean(result.data.tokenSpent),
      needsToken: Boolean(result.data.needsToken),
      limitReached: Boolean(result.data.limitReached),
      code: result.data.code,
      quota: result.data.quota,
      error: result.data.error || 'No se pudo obtener datos del DNI.',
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
    error: 'Sin respuesta rápida de red. Regístralo manualmente o guarda en cola offline.',
  };
}

export async function resolveRucThreeTier(
  rawRuc: string,
  isOnline: boolean
): Promise<RucLookupResult> {
  const ruc = String(rawRuc || '').replace(/\D/g, '').trim();
  if (!/^\d{11}$/.test(ruc)) {
    return {
      found: false,
      ruc,
      razonSocial: '',
      source: 'not_found',
      tokenSpent: false,
      error: 'El RUC debe tener exactamente 11 dígitos.',
    };
  }

  // Nivel 1: IndexedDB local
  const local = await getCachedRucLocal(ruc);
  if (local && local.razonSocial) {
    return {
      found: true,
      ruc,
      razonSocial: local.razonSocial,
      nombreComercial: local.nombreComercial,
      estado: local.estado,
      condicion: local.condicion,
      direccion: local.direccion,
      source: 'local_cache',
      tokenSpent: false,
    };
  }

  if (!isOnline) {
    return {
      found: false,
      ruc,
      razonSocial: '',
      source: 'not_found',
      tokenSpent: false,
      error: 'Sin conexión a internet y el RUC no está en caché local.',
    };
  }

  // Nivel 2 y 3: Servidor (/api/ruc/:ruc -> cache_ruc central -> APISPERU)
  const result = await fetchAuthedJson<{
    found?: boolean;
    cached?: boolean;
    tokenSpent?: boolean;
    limitReached?: boolean;
    quota?: ApisPeruQuotaInfo;
    error?: string;
    record?: CachedRucRecord;
  }>(`/api/ruc/${ruc}`);

  if (result.ok && result.data?.found && result.data.record) {
    const rec = result.data.record;
    await putCachedRucLocal(rec);
    return {
      found: true,
      ruc,
      razonSocial: rec.razonSocial,
      nombreComercial: rec.nombreComercial,
      estado: rec.estado,
      condicion: rec.condicion,
      direccion: rec.direccion,
      source: result.data.cached ? 'server_cache' : 'apisperu',
      tokenSpent: Boolean(result.data.tokenSpent),
      quota: result.data.quota,
    };
  }

  return {
    found: false,
    ruc,
    razonSocial: '',
    source: 'not_found',
    tokenSpent: Boolean(result.data?.tokenSpent),
    limitReached: Boolean(result.data?.limitReached),
    quota: result.data?.quota,
    error: result.data?.error || 'No se encontró razón social para ese RUC.',
  };
}

export async function saveDniEverywhere(record: CachedDniRecord, isOnline: boolean) {
  await putCachedDniLocal(record);
  if (!isOnline) return;
  await fetchAuthedJson('/api/cache/dni', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({record}),
  }, 6000).catch(() => {});
}

export async function saveRucEverywhere(record: CachedRucRecord, isOnline: boolean) {
  await putCachedRucLocal(record);
  if (!isOnline) return;
  await fetchAuthedJson('/api/cache/ruc', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({record}),
  }, 6000).catch(() => {});
}

export async function syncCentralCacheIncremental(): Promise<{
  syncedDnis: number;
  syncedRucs: number;
}> {
  try {
    const lastSince = await getMeta<string>('last_cache_sync_iso', '');
    const qs = lastSince ? `?since=${encodeURIComponent(lastSince)}` : '';
    const res = await fetchAuthedJson<{
      ok?: boolean;
      serverTimestamp?: string;
      dnis?: CachedDniRecord[];
      rucs?: CachedRucRecord[];
    }>(`/api/cache/sync${qs}`, {}, 12000);
    if (!res.ok || !res.data?.ok) {
      return {syncedDnis: 0, syncedRucs: 0};
    }
    const dnis = Array.isArray(res.data.dnis) ? res.data.dnis : [];
    const rucs = Array.isArray(res.data.rucs) ? res.data.rucs : [];
    if (dnis.length > 0) await bulkPutCachedDnisLocal(dnis);
    if (rucs.length > 0) await bulkPutCachedRucsLocal(rucs);
    if (res.data.serverTimestamp) {
      await setMeta('last_cache_sync_iso', res.data.serverTimestamp);
    }
    return {syncedDnis: dnis.length, syncedRucs: rucs.length};
  } catch {
    return {syncedDnis: 0, syncedRucs: 0};
  }
}

export async function fetchMyApisPeruQuota(): Promise<ApisPeruQuotaInfo | null> {
  const res = await fetchAuthedJson<ApisPeruQuotaInfo>('/api/apisperu/quota', {}, 8000);
  return res.ok ? res.data : null;
}

export async function fetchApisPeruAdminTelemetry(): Promise<ApisPeruAdminTelemetry | null> {
  const res = await fetchAuthedJson<ApisPeruAdminTelemetry>('/api/apisperu/admin', {}, 10000);
  return res.ok ? res.data : null;
}

export async function postApisPeruAdminAction(payload: {
  action: 'update_token' | 'clear_token' | 'update_limits' | 'reset_counter';
  token?: string;
  monthlyLimit?: number;
  trialUserLimit?: number;
  paidUserLimit?: number;
  perMinuteUserLimit?: number;
}): Promise<{ok: boolean; telemetry?: ApisPeruAdminTelemetry; error?: string}> {
  const res = await fetchAuthedJson<{
    ok?: boolean;
    telemetry?: ApisPeruAdminTelemetry;
    error?: string;
  }>(
    '/api/apisperu/admin',
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    },
    12000
  );
  return {
    ok: Boolean(res.ok && res.data?.ok),
    telemetry: res.data?.telemetry,
    error: res.data?.error || (!res.ok ? 'No se pudo actualizar APISPERU.' : undefined),
  };
}

export async function postDeviceSyncHeartbeat(payload: {
  deviceId: string;
  displayName?: string;
  role?: string;
  plate?: string;
  pendingSyncCount: number;
  pendingLookupCount: number;
  isOnline: boolean;
}): Promise<{forceResyncRequestedAt: string | null}> {
  const res = await fetchAuthedJson<{ok?: boolean; forceResyncRequestedAt?: string | null}>(
    '/api/sync/devices',
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    },
    6000
  );
  return {forceResyncRequestedAt: res.data?.forceResyncRequestedAt || null};
}

export async function fetchDevicesSyncStatus(): Promise<DeviceSyncSummary[]> {
  const res = await fetchAuthedJson<{ok?: boolean; devices?: DeviceSyncSummary[]}>(
    '/api/sync/devices',
    {},
    9000
  );
  return res.ok && Array.isArray(res.data?.devices) ? res.data.devices : [];
}

export async function triggerForceDeviceResync(deviceId?: string): Promise<boolean> {
  const res = await fetchAuthedJson<{ok?: boolean}>(
    '/api/sync/force',
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(deviceId ? {deviceId} : {}),
    },
    9000
  );
  return Boolean(res.ok && res.data?.ok);
}
