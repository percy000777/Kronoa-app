import type {
  ApisPeruAdminTelemetry,
  ApisPeruQuotaInfo,
  CachedDniRecord,
  CachedRucRecord,
  RosterMember,
} from '../types';
import {apiUrl, remoteFallbackApiUrl} from '../utils/appUrls';
import {auth} from './googleAuth';
import {
  getCachedDniLocal,
  getCachedRucLocal,
  putCachedDniLocal,
  putCachedRucLocal,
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

  if (/^\d{8}$/.test(cleaned)) {
    return {dni: cleaned, highConfidence: true};
  }

  const labeledMatch = cleaned.match(
    /(?:["']?(?:dni|nro_?doc|num_?doc|documento)["']?\s*[:=]\s*["']?)(\d{8})(?:["'\s,&}]|$)/i
  );
  if (labeledMatch && labeledMatch[1]) {
    return {dni: labeledMatch[1], highConfidence: true};
  }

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

/**
 * Extrae apellidos y nombres si el código de barras/QR del DNIe trae MRZ o campos delimitados.
 * Los DNI azules tradicionales solo traen el número de 8 dígitos (en ese caso devuelve null).
 */
export function extractNameFromRawScan(raw: string): string | null {
  const cleaned = String(raw || '').trim();
  if (!cleaned || /^\d{8}$/.test(cleaned)) return null;

  // 1) MRZ estándar ICAO TD1 de DNI electrónico peruano (3 líneas, última línea APELLIDO1<APELLIDO2<<NOM1<NOM2)
  if (cleaned.includes('<<') && (cleaned.includes('IDPER') || /[\r\n]/.test(cleaned))) {
    const lines = cleaned
      .split(/[\r\n]+/)
      .map((l) => l.trim())
      .filter(Boolean);
    const nameLine = [...lines]
      .reverse()
      .find((l) => l.includes('<<') && !l.startsWith('IDPER') && /^[A-ZÁÉÍÓÚÑ<]+$/i.test(l));
    if (nameLine) {
      const [surnamesRaw, givenRaw] = nameLine.split('<<');
      const surnames = (surnamesRaw || '').replace(/<+/g, ' ').replace(/\s+/g, ' ').trim();
      const given = (givenRaw || '').replace(/<+/g, ' ').replace(/\s+/g, ' ').trim();
      const combined = [surnames, given].filter(Boolean).join(' ').trim().toUpperCase();
      if (combined.length >= 5 && !/\d/.test(combined)) {
        return combined;
      }
    }
  }

  // 2) Formato delimitado tipo DNI|AP_PATERNO|AP_MATERNO|NOMBRES
  if (/[|^;]/.test(cleaned)) {
    const tokens = cleaned
      .split(/[|^;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const nameTokens = tokens.filter(
      (t) => t.length >= 2 && /^[A-ZÁÉÍÓÚÑ\s]+$/i.test(t) && !/^(DNI|PER|M|F|MAS|FEM)$/i.test(t)
    );
    if (nameTokens.length >= 2) {
      const combined = nameTokens.slice(0, 4).join(' ').replace(/\s+/g, ' ').trim().toUpperCase();
      if (combined.length >= 5) return combined;
    }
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

  const result = await fetchAuthedJson<{
    success?: boolean;
    source?: string;
    dni?: string;
    nombres?: string;
    apellidoPaterno?: string;
    apellidoMaterno?: string;
    fullName?: string;
    codVerifica?: string;
    cachedAt?: string;
    quota?: ApisPeruQuotaInfo;
    needsToken?: boolean;
    code?: string;
    message?: string;
    error?: string;
  }>(`/api/dni/${dni}`, {}, 5500);

  if (result.ok && result.data?.success && result.data.fullName) {
    const rec: CachedDniRecord = {
      dni,
      nombres: result.data.nombres || '',
      apellidoPaterno: result.data.apellidoPaterno || '',
      apellidoMaterno: result.data.apellidoMaterno || '',
      fullName: result.data.fullName,
      codVerifica: result.data.codVerifica,
      source: 'apisperu',
      cachedAt: result.data.cachedAt || new Date().toISOString().slice(0, 10),
    };
    await putCachedDniLocal(rec);
    const isCacheHit = result.data.source === 'shared_cache';
    return {
      found: true,
      dni,
      fullName: rec.fullName,
      nombres: rec.nombres,
      apellidoPaterno: rec.apellidoPaterno,
      apellidoMaterno: rec.apellidoMaterno,
      source: isCacheHit ? 'server_cache' : 'apisperu',
      tokenSpent: !isCacheHit,
      quota: result.data.quota,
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
    needsToken: Boolean(
      result.data?.needsToken ||
        result.status === 503 ||
        result.data?.code === 'APISPERU_TOKEN_ERROR' ||
        result.data?.code === 'APISPERU_NOT_CONFIGURED'
    ),
    limitReached: result.status === 429,
    code: result.data?.code,
    quota: result.data?.quota,
    error:
      result.data?.message ||
      result.data?.error ||
      (result.status === 401
        ? 'Tu sesión expiró. Vuelve a iniciar sesión para consultar nombres en RENIEC.'
        : 'No se pudo obtener datos del DNI.'),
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

  const result = await fetchAuthedJson<{
    success?: boolean;
    source?: string;
    ruc?: string;
    razonSocial?: string;
    nombreComercial?: string;
    estado?: string;
    condicion?: string;
    direccion?: string;
    departamento?: string;
    provincia?: string;
    distrito?: string;
    cachedAt?: string;
    quota?: ApisPeruQuotaInfo;
    message?: string;
  }>(`/api/apisperu/ruc/${ruc}`);

  if (result.ok && result.data?.success && result.data.razonSocial) {
    const rec: CachedRucRecord = {
      ruc,
      razonSocial: result.data.razonSocial,
      nombreComercial: result.data.nombreComercial,
      estado: result.data.estado,
      condicion: result.data.condicion,
      direccion: result.data.direccion,
      departamento: result.data.departamento,
      provincia: result.data.provincia,
      distrito: result.data.distrito,
      source: 'apisperu',
      cachedAt: result.data.cachedAt || new Date().toISOString().slice(0, 10),
    };
    await putCachedRucLocal(rec);
    const isCacheHit = result.data.source === 'shared_cache';
    return {
      found: true,
      ruc,
      razonSocial: rec.razonSocial,
      nombreComercial: rec.nombreComercial,
      estado: rec.estado,
      condicion: rec.condicion,
      direccion: rec.direccion,
      source: isCacheHit ? 'server_cache' : 'apisperu',
      tokenSpent: !isCacheHit,
      quota: result.data.quota,
    };
  }

  return {
    found: false,
    ruc,
    razonSocial: '',
    source: 'not_found',
    tokenSpent: false,
    limitReached: result.status === 429,
    quota: result.data?.quota,
    error: result.data?.message || 'No se encontró razón social para ese RUC.',
  };
}

export async function saveDniEverywhere(record: CachedDniRecord, isOnline: boolean) {
  await putCachedDniLocal(record);
  if (!isOnline) return;
  await fetchAuthedJson(
    '/api/cache/dni',
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(record),
    },
    6000
  ).catch(() => {});
}

export async function saveRucEverywhere(record: CachedRucRecord, isOnline: boolean) {
  await putCachedRucLocal(record);
}

export async function fetchMyApisPeruQuota(): Promise<ApisPeruQuotaInfo | null> {
  const res = await fetchAuthedJson<ApisPeruQuotaInfo>('/api/apisperu/quota', {}, 8000);
  return res.ok ? res.data : null;
}

export async function fetchApisPeruAdminTelemetry(): Promise<ApisPeruAdminTelemetry | null> {
  const res = await fetchAuthedJson<ApisPeruAdminTelemetry>(
    '/api/apisperu/admin/telemetry',
    {},
    10000
  );
  return res.ok ? res.data : null;
}

export async function updateApisPeruAdminSettings(payload: {
  monthLimit?: number;
  resetMonthCounter?: boolean;
}): Promise<{ok: boolean; error?: string}> {
  const res = await fetchAuthedJson<{ok?: boolean; error?: string}>(
    '/api/apisperu/admin/update-settings',
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    },
    12000
  );
  return {
    ok: Boolean(res.ok && res.data?.ok),
    error: res.data?.error || (!res.ok ? 'No se pudo actualizar APISPERU.' : undefined),
  };
}

export async function postDeviceSyncHeartbeat(payload?: {
  deviceId?: string;
  plate?: string;
  displayName?: string;
  pendingSyncCount?: number;
  pendingLookupCount?: number;
  isOnline?: boolean;
}): Promise<void> {
  await fetchAuthedJson(
    '/api/sync/heartbeat',
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload || {}),
    },
    6000
  ).catch(() => {});
}
