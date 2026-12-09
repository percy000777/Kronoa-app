import {FieldValue, type Firestore} from 'firebase-admin/firestore';

export type ApisPeruAlertLevel = 'ok' | '70' | '80' | '90' | '100';

export function normalizeMonthKeyAaaamm(monthKeyYyyyMm: string): string {
  const digits = String(monthKeyYyyyMm || '').replace(/\D/g, '');
  if (/^\d{6}$/.test(digits)) return digits;
  const nowLima = new Date(Date.now() - 5 * 60 * 60 * 1000);
  return nowLima.toISOString().slice(0, 7).replace(/-/g, '');
}

export function buildUsageDocId(companyId: string, monthKeyYyyyMm: string): string {
  const cleanCompanyId = String(companyId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const aaaamm = normalizeMonthKeyAaaamm(monthKeyYyyyMm);
  if (!cleanCompanyId) {
    throw new Error('companyId inválido para documento de uso APISPERU.');
  }
  return `${cleanCompanyId}_${aaaamm}`;
}

export function computeApisPeruAlert(
  used: number,
  limit: number
): {
  percentUsed: number;
  warning80: boolean;
  alertLevel: ApisPeruAlertLevel;
} {
  const safeUsed = Math.max(0, Number.isFinite(used) ? used : 0);
  const safeLimit = Math.max(0, Number.isFinite(limit) ? limit : 0);
  if (safeLimit <= 0) {
    return {percentUsed: 0, warning80: false, alertLevel: 'ok'};
  }
  const percentUsed = Math.min(100, Math.round((safeUsed / safeLimit) * 1000) / 10);
  let alertLevel: ApisPeruAlertLevel = 'ok';
  if (percentUsed >= 100) alertLevel = '100';
  else if (percentUsed >= 90) alertLevel = '90';
  else if (percentUsed >= 80) alertLevel = '80';
  else if (percentUsed >= 70) alertLevel = '70';

  return {
    percentUsed,
    warning80: percentUsed >= 80,
    alertLevel,
  };
}

export async function readGlobalMonthlyLimitFromFirestore(
  db: Firestore | null | undefined,
  fallbackLimit: number
): Promise<number> {
  if (!db) return fallbackLimit;
  try {
    const snap = await db.collection('platform_settings').doc('global').get();
    if (!snap.exists) return fallbackLimit;
    const raw = Number(snap.data()?.apisPeruMonthlyLimit);
    if (Number.isFinite(raw) && raw >= 100 && raw <= 1_000_000) {
      return Math.floor(raw);
    }
  } catch {
    // Non-fatal fallback to local telemetry limit
  }
  return fallbackLimit;
}

export async function saveGlobalMonthlyLimitToFirestore(
  db: Firestore | null | undefined,
  monthLimit: number,
  actorEmail: string
): Promise<void> {
  if (!db) return;
  try {
    await db
      .collection('platform_settings')
      .doc('global')
      .set(
        {
          apisPeruMonthlyLimit: Math.floor(monthLimit),
          updatedByEmail: actorEmail,
          updatedAtMs: Date.now(),
        },
        {merge: true}
      );
  } catch {
    // Non-fatal; local telemetry persists state
  }
}

export async function recordCompanyMonthUsageInFirestore(
  db: Firestore | null | undefined,
  params: {
    companyId?: string;
    monthKey: string;
    dateYmd: string;
    queryType: 'DNI' | 'RUC';
  }
): Promise<void> {
  const companyId = String(params.companyId || '').trim();
  if (!db || !companyId) return;
  try {
    const aaaamm = normalizeMonthKeyAaaamm(params.monthKey);
    const docId = buildUsageDocId(companyId, aaaamm);
    await db
      .collection('usage')
      .doc(docId)
      .set(
        {
          companyId,
          monthKey: aaaamm,
          queriesCount: FieldValue.increment(1),
          dniCount: FieldValue.increment(params.queryType === 'DNI' ? 1 : 0),
          rucCount: FieldValue.increment(params.queryType === 'RUC' ? 1 : 0),
          lastDateYmd: params.dateYmd,
          updatedAtMs: Date.now(),
        },
        {merge: true}
      );
  } catch {
    // Telemetry write failure must not abort a valid lookup
  }
}
