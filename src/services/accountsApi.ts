import {apiUrl, remoteFallbackApiUrl} from '../utils/appUrls';
import {auth} from './googleAuth';

export interface BackendHealthStatus {
  ok: boolean;
  adminConfigured: boolean;
  adminError?: string | null;
  setupCompleted: boolean;
  apisperuConfigured: boolean;
  choferEmailDomain: string;
  sharedAppUrl?: string | null;
  customPublicUrl?: string | null;
  timeLima?: string;
}

export interface CreateEmpresaResult {
  ok: boolean;
  companyId: string;
  ownerUid: string;
  ownerEmail: string;
  tempPassword: string;
  fechaVencimiento: string;
  tarifaMensualPen: number;
  whatsappPhone: string;
  whatsappMessage: string;
}

export interface ResetEmpresaPasswordResult {
  ok: boolean;
  companyId: string;
  ownerEmail: string;
  tempPassword: string;
  whatsappPhone: string;
  whatsappMessage: string;
}

export interface CreateChoferResult {
  ok: boolean;
  uid: string;
  username: string;
  email: string;
  tempPassword: string;
  busId: string;
  plate: string;
}

export interface ResetChoferPasswordResult {
  ok: boolean;
  choferUid: string;
  username: string;
  tempPassword: string;
}

async function callAccountApi<T>(
  path: string,
  init: RequestInit = {}
): Promise<{ok: boolean; status: number; data: T & {error?: string; code?: string}}> {
  const primary = apiUrl(path);
  const fallback = remoteFallbackApiUrl(path);
  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
  const hasDistinctFallback =
    Boolean(fallback) &&
    fallback !== primary &&
    (!primary.startsWith('/') || `${currentOrigin}${primary}` !== fallback);

  const runFetch = async (url: string, forceRefresh: boolean) => {
    const token = await auth.currentUser?.getIdToken(forceRefresh).catch(() => '');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((init.headers as Record<string, string>) || {}),
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, {
      ...init,
      headers,
      signal:
        typeof AbortSignal !== 'undefined' && AbortSignal.timeout
          ? AbortSignal.timeout(18000)
          : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as T & {error?: string; code?: string};
    return {ok: res.ok, status: res.status, data};
  };

  try {
    let result = await runFetch(primary, false);
    if (result.status === 401 && auth.currentUser) {
      result = await runFetch(primary, true);
    }
    if (hasDistinctFallback && result.status >= 500) {
      try {
        const fb = await runFetch(fallback, false);
        if (fb.ok || fb.status < 500) return fb;
      } catch {
        // fallback ignored
      }
    }
    return result;
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      data: {
        error: err instanceof Error ? err.message : 'Error de red al conectar con el servidor.',
      } as T & {error?: string; code?: string},
    };
  }
}

export async function fetchBackendHealth(): Promise<BackendHealthStatus | null> {
  const res = await callAccountApi<BackendHealthStatus>('/api/health', {method: 'GET'});
  return res.ok ? res.data : null;
}

export async function claimCreatorSetup(): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  code?: string;
}> {
  const res = await callAccountApi<{ok: boolean}>('/api/setup', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return {
    ok: res.ok,
    status: res.status,
    error: res.data?.error,
    code: res.data?.code,
  };
}

export async function createEmpresaAccount(payload: {
  companyName: string;
  ruc?: string;
  ownerWhatsapp: string;
  ownerEmail: string;
  ownerName?: string;
  tarifaMensualPen: number;
  fechaVencimiento: string;
}): Promise<CreateEmpresaResult> {
  const res = await callAccountApi<CreateEmpresaResult>('/api/empresas/crear', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo crear la cuenta de la empresa.');
  }
  return res.data;
}

export async function resetEmpresaOwnerPassword(
  companyId: string
): Promise<ResetEmpresaPasswordResult> {
  const res = await callAccountApi<ResetEmpresaPasswordResult>('/api/empresas/reset-password', {
    method: 'POST',
    body: JSON.stringify({companyId}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo restablecer la contraseña del dueño.');
  }
  return res.data;
}

export async function suspendEmpresaAccount(companyId: string, reason: string): Promise<void> {
  const res = await callAccountApi<{ok: boolean}>('/api/empresas/suspender', {
    method: 'POST',
    body: JSON.stringify({companyId, reason}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo suspender la empresa.');
  }
}

export async function reactivateEmpresaAccount(companyId: string): Promise<void> {
  const res = await callAccountApi<{ok: boolean}>('/api/empresas/reactivar', {
    method: 'POST',
    body: JSON.stringify({companyId}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo reactivar la empresa.');
  }
}

export async function completeForcedPasswordChange(): Promise<void> {
  const res = await callAccountApi<{ok: boolean}>('/api/empresas/completar-cambio-clave', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo confirmar el cambio de contraseña.');
  }
}

export async function recordCreatorViewAudit(
  companyId: string,
  moduleName = 'Panel solo lectura'
): Promise<void> {
  await callAccountApi<{ok: boolean}>('/api/auditoria/vista-creador', {
    method: 'POST',
    body: JSON.stringify({companyId, moduleName}),
  }).catch(() => {});
}

export async function createChoferAccount(payload: {
  busId: string;
  nombre: string;
  customPassword?: string;
}): Promise<CreateChoferResult> {
  const res = await callAccountApi<CreateChoferResult>('/api/choferes/crear', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo crear la cuenta del chofer.');
  }
  return res.data;
}

export async function resetChoferPassword(choferUid: string): Promise<ResetChoferPasswordResult> {
  const res = await callAccountApi<ResetChoferPasswordResult>('/api/choferes/reset-password', {
    method: 'POST',
    body: JSON.stringify({choferUid}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo restablecer la contraseña del chofer.');
  }
  return res.data;
}

export async function changeChoferPassword(
  choferUid: string,
  newPassword: string
): Promise<void> {
  const res = await callAccountApi<{ok: boolean}>('/api/choferes/cambiar-password', {
    method: 'POST',
    body: JSON.stringify({choferUid, newPassword}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo cambiar la contraseña del chofer.');
  }
}

export async function disableChoferAccount(choferUid: string): Promise<void> {
  const res = await callAccountApi<{ok: boolean}>('/api/choferes/desactivar', {
    method: 'POST',
    body: JSON.stringify({choferUid}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo desactivar la cuenta del chofer.');
  }
}

export async function reactivateChoferAccount(choferUid: string): Promise<void> {
  const res = await callAccountApi<{ok: boolean}>('/api/choferes/reactivar', {
    method: 'POST',
    body: JSON.stringify({choferUid}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo reactivar la cuenta del chofer.');
  }
}

export async function decommissionChoferAccount(choferUid: string): Promise<void> {
  const res = await callAccountApi<{ok: boolean}>('/api/choferes/dar-de-baja', {
    method: 'POST',
    body: JSON.stringify({choferUid}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo dar de baja al chofer.');
  }
}

export async function reassignChoferBus(choferUid: string, newBusId: string): Promise<void> {
  const res = await callAccountApi<{ok: boolean}>('/api/choferes/reasignar-bus', {
    method: 'POST',
    body: JSON.stringify({choferUid, newBusId}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo reasignar el bus del chofer.');
  }
}

export async function deleteChoferAccount(choferUid: string): Promise<void> {
  const res = await callAccountApi<{ok: boolean}>('/api/choferes/eliminar', {
    method: 'POST',
    body: JSON.stringify({choferUid}),
  });
  if (!res.ok) {
    throw new Error(res.data?.error || 'No se pudo eliminar al chofer.');
  }
}
