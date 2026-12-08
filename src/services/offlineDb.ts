import type {
  BusUnit,
  CachedDniRecord,
  CachedPlanSnapshot,
  CachedRucRecord,
  DailyRecord,
  GaritaSignatures,
  RosterMember,
  ScanAuditEvent,
  SheetConfig,
  SyncConflictRecord,
  TripConfig,
} from '../types';

const DB_NAME = 'kronos_db';
const LEGACY_DB_NAME = 'servis_gaby_db';
const DB_VERSION = 7;

const STORE_DNI_CACHE = 'dni_cache';
const STORE_RUC_CACHE = 'ruc_cache';
const STORE_ROSTER = 'roster';
const STORE_DAILY = 'daily_records';
const STORE_META = 'app_meta';
const STORE_BUSES = 'bus_units';
const STORE_SIGNATURES = 'garita_signatures';
const STORE_BILLING = 'billing_rates';
const STORE_SYNC_CONFLICTS = 'sync_conflicts';
const STORE_SCAN_AUDIT = 'scan_audit_events';

const ALL_STORES = [
  STORE_DNI_CACHE,
  STORE_RUC_CACHE,
  STORE_ROSTER,
  STORE_DAILY,
  STORE_META,
  STORE_BUSES,
  STORE_SIGNATURES,
  STORE_BILLING,
  STORE_SYNC_CONFLICTS,
  STORE_SCAN_AUDIT,
];

function ensureStores(db: IDBDatabase) {
  if (!db.objectStoreNames.contains(STORE_DNI_CACHE)) {
    db.createObjectStore(STORE_DNI_CACHE, {keyPath: 'dni'});
  }
  if (!db.objectStoreNames.contains(STORE_RUC_CACHE)) {
    db.createObjectStore(STORE_RUC_CACHE, {keyPath: 'ruc'});
  }
  if (!db.objectStoreNames.contains(STORE_ROSTER)) {
    db.createObjectStore(STORE_ROSTER, {keyPath: 'dni'});
  }
  if (!db.objectStoreNames.contains(STORE_DAILY)) {
    const daily = db.createObjectStore(STORE_DAILY, {keyPath: 'id'});
    daily.createIndex('by_date', 'date', {unique: false});
  }
  if (!db.objectStoreNames.contains(STORE_META)) {
    db.createObjectStore(STORE_META, {keyPath: 'key'});
  }
  if (!db.objectStoreNames.contains(STORE_BUSES)) {
    db.createObjectStore(STORE_BUSES, {keyPath: 'id'});
  }
  if (!db.objectStoreNames.contains(STORE_SIGNATURES)) {
    db.createObjectStore(STORE_SIGNATURES, {keyPath: 'key'});
  }
  if (!db.objectStoreNames.contains(STORE_BILLING)) {
    db.createObjectStore(STORE_BILLING, {keyPath: 'id'});
  }
  if (!db.objectStoreNames.contains(STORE_SYNC_CONFLICTS)) {
    db.createObjectStore(STORE_SYNC_CONFLICTS, {keyPath: 'id'});
  }
  if (!db.objectStoreNames.contains(STORE_SCAN_AUDIT)) {
    const auditStore = db.createObjectStore(STORE_SCAN_AUDIT, {keyPath: 'id'});
    auditStore.createIndex('by_recordId', 'recordId', {unique: false});
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

async function migrateLegacyDbIfNeeded(targetDb: IDBDatabase): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('kronos_idb_migrated') === '1') {
      return;
    }
    if (typeof indexedDB.databases === 'function') {
      const list = await indexedDB.databases();
      if (!list.some((info) => info.name === LEGACY_DB_NAME)) {
        localStorage.setItem('kronos_idb_migrated', '1');
        return;
      }
    }
    const legacyDb = await new Promise<IDBDatabase | null>((resolve) => {
      const req = indexedDB.open(LEGACY_DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        ensureStores(req.result);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    if (!legacyDb) return;

    for (const storeName of ALL_STORES) {
      if (
        !legacyDb.objectStoreNames.contains(storeName) ||
        !targetDb.objectStoreNames.contains(storeName)
      ) {
        continue;
      }
      const items = await new Promise<unknown[]>((resolve) => {
        const tx = legacyDb.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      });
      if (items.length > 0) {
        await new Promise<void>((resolve) => {
          const tx = targetDb.transaction(storeName, 'readwrite');
          const store = tx.objectStore(storeName);
          for (const item of items) {
            if (item && typeof item === 'object') {
              store.put(item);
            }
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    }
    legacyDb.close();
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('kronos_idb_migrated', '1');
    }
  } catch {
    // non-fatal migration safeguard
  }
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      ensureStores(request.result);
    };
    request.onsuccess = async () => {
      const db = request.result;
      await migrateLegacyDbIfNeeded(db);
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = operation(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

// --- DNI CACHE (Anti-gasto de tokens ApisPeru + Offline) ---
export async function getCachedDniLocal(dni: string): Promise<CachedDniRecord | undefined> {
  return txPromise<CachedDniRecord | undefined>(STORE_DNI_CACHE, 'readonly', (s) => s.get(dni));
}

export async function putCachedDniLocal(record: CachedDniRecord): Promise<void> {
  await txPromise(STORE_DNI_CACHE, 'readwrite', (s) => s.put(record));
}

export async function getAllCachedDnisLocal(): Promise<CachedDniRecord[]> {
  return txPromise<CachedDniRecord[]>(STORE_DNI_CACHE, 'readonly', (s) => s.getAll());
}

export async function bulkPutCachedDnisLocal(records: CachedDniRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DNI_CACHE, 'readwrite');
    const store = tx.objectStore(STORE_DNI_CACHE);
    for (const r of records) {
      if (r && r.dni) store.put(r);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- RUC CACHE (3 niveles + Offline) ---
export async function getCachedRucLocal(ruc: string): Promise<CachedRucRecord | undefined> {
  return txPromise<CachedRucRecord | undefined>(STORE_RUC_CACHE, 'readonly', (s) => s.get(ruc));
}

export async function putCachedRucLocal(record: CachedRucRecord): Promise<void> {
  await txPromise(STORE_RUC_CACHE, 'readwrite', (s) => s.put(record));
}

export async function getAllCachedRucsLocal(): Promise<CachedRucRecord[]> {
  return txPromise<CachedRucRecord[]>(STORE_RUC_CACHE, 'readonly', (s) => s.getAll());
}

export async function bulkPutCachedRucsLocal(records: CachedRucRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_RUC_CACHE, 'readwrite');
    const store = tx.objectStore(STORE_RUC_CACHE);
    for (const r of records) {
      if (r && r.ruc) store.put(r);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- BUS UNITS (Flota multi-bus independiente por empresa cliente) ---
export async function getAllBusesLocal(): Promise<BusUnit[]> {
  const list = await txPromise<BusUnit[]>(STORE_BUSES, 'readonly', (s) => s.getAll());
  return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function putBusLocal(bus: BusUnit): Promise<void> {
  await txPromise(STORE_BUSES, 'readwrite', (s) => s.put(bus));
}

export async function deleteBusLocal(id: string): Promise<void> {
  await txPromise(STORE_BUSES, 'readwrite', (s) => s.delete(id));
}

export async function deleteBusDataLocal(busId: string, plate?: string): Promise<void> {
  const db = await openDb();
  const normalizedPlate = (plate || '').trim().toUpperCase();

  await deleteBusLocal(busId).catch(() => {});

  const deleteMatching = async <T extends {busId?: string; plate?: string}>(
    storeName: string,
    keyProp: keyof T
  ) => {
    const items = await new Promise<T[]>((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });
    const toDelete = items.filter(
      (item) =>
        item.busId === busId ||
        (!item.busId && normalizedPlate && String(item.plate || '').trim().toUpperCase() === normalizedPlate)
    );
    if (toDelete.length === 0) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const item of toDelete) {
        const key = item[keyProp];
        if (typeof key === 'string' && key) store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  };

  await Promise.all([
    deleteMatching<DailyRecord>(STORE_DAILY, 'id'),
    deleteMatching<GaritaSignatures>(STORE_SIGNATURES, 'key' as keyof GaritaSignatures),
    deleteMatching<ScanAuditEvent>(STORE_SCAN_AUDIT, 'id'),
  ]);
}

// --- MASTER ROSTER (Padrón de Personal KRONOS) ---
export async function getAllRosterLocal(): Promise<RosterMember[]> {
  return txPromise<RosterMember[]>(STORE_ROSTER, 'readonly', (s) => s.getAll());
}

export async function putRosterMemberLocal(member: RosterMember): Promise<void> {
  await txPromise(STORE_ROSTER, 'readwrite', (s) => s.put(member));
}

export async function replaceRosterLocal(members: RosterMember[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_ROSTER, 'readwrite');
    const store = tx.objectStore(STORE_ROSTER);
    store.clear();
    for (const m of members) {
      if (m && m.dni) store.put(m);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteRosterMemberLocal(dni: string): Promise<void> {
  await txPromise(STORE_ROSTER, 'readwrite', (s) => s.delete(dni));
}

// --- DAILY RECORDS ---
export async function getAllDailyRecordsLocal(): Promise<DailyRecord[]> {
  const all = await txPromise<DailyRecord[]>(STORE_DAILY, 'readonly', (s) => s.getAll());
  return all.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
}

export async function putDailyRecordLocal(record: DailyRecord): Promise<void> {
  await txPromise(STORE_DAILY, 'readwrite', (s) => s.put(record));
}

export async function bulkPutDailyRecordsLocal(records: DailyRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_DAILY, 'readwrite');
    const store = tx.objectStore(STORE_DAILY);
    for (const r of records) {
      store.put(r);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteDailyRecordLocal(id: string): Promise<void> {
  await txPromise(STORE_DAILY, 'readwrite', (s) => s.delete(id));
}

// --- SCAN AUDIT EVENTS (Inmutables en IndexedDB + Firestore) ---
export async function putScanAuditEventLocal(event: ScanAuditEvent): Promise<void> {
  await txPromise(STORE_SCAN_AUDIT, 'readwrite', (s) => s.put(event));
}

export async function bulkPutScanAuditEventsLocal(events: ScanAuditEvent[]): Promise<void> {
  if (events.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SCAN_AUDIT, 'readwrite');
    const store = tx.objectStore(STORE_SCAN_AUDIT);
    for (const ev of events) {
      if (ev && ev.id) store.put(ev);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllScanAuditEventsLocal(): Promise<ScanAuditEvent[]> {
  const list = await txPromise<ScanAuditEvent[]>(STORE_SCAN_AUDIT, 'readonly', (s) => s.getAll());
  return list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export async function getScanAuditEventsByRecordIdLocal(recordId: string): Promise<ScanAuditEvent[]> {
  const db = await openDb();
  const list = await new Promise<ScanAuditEvent[]>((resolve, reject) => {
    const tx = db.transaction(STORE_SCAN_AUDIT, 'readonly');
    const store = tx.objectStore(STORE_SCAN_AUDIT);
    const index = store.index('by_recordId');
    const req = index.getAll(recordId);
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error);
  });
  return list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export async function markScanAuditSyncedForRecordLocal(recordId: string): Promise<void> {
  const existing = await getScanAuditEventsByRecordIdLocal(recordId);
  const pending = existing.filter((ev) => !ev.syncedToCloud).map((ev) => ({...ev, syncedToCloud: true}));
  if (pending.length > 0) {
    await bulkPutScanAuditEventsLocal(pending);
  }
}

// --- GARITA DIGITAL SIGNATURES (Offline-ready) ---
export function signatureStoreKey(busId: string, date: string, tripNumber = 1): string {
  const trip = Math.max(1, Math.round(Number(tripNumber) || 1));
  return trip > 1 ? `${busId}__${date}__v${trip}` : `${busId}__${date}`;
}

export async function getGaritaSignaturesLocal(
  busId: string,
  date: string,
  tripNumber = 1
): Promise<GaritaSignatures | undefined> {
  const key = signatureStoreKey(busId, date, tripNumber);
  return txPromise<GaritaSignatures | undefined>(STORE_SIGNATURES, 'readonly', (s) => s.get(key));
}

export async function putGaritaSignaturesLocal(sig: GaritaSignatures): Promise<void> {
  const key = sig.key || signatureStoreKey(sig.busId, sig.date, sig.tripNumber || 1);
  await txPromise(STORE_SIGNATURES, 'readwrite', (s) => s.put({...sig, key}));
}

// --- META / CONFIG ---
export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const item = await txPromise<{key: string; value: T} | undefined>(STORE_META, 'readonly', (s) =>
    s.get(key)
  );
  return item ? item.value : fallback;
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  await txPromise(STORE_META, 'readwrite', (s) => s.put({key, value}));
}

export async function clearTenantDataLocal(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const stores = [
      STORE_BUSES,
      STORE_DAILY,
      STORE_ROSTER,
      STORE_SIGNATURES,
      STORE_SYNC_CONFLICTS,
      STORE_SCAN_AUDIT,
    ];
    const tx = db.transaction(stores, 'readwrite');
    for (const name of stores) {
      if (db.objectStoreNames.contains(name)) {
        tx.objectStore(name).clear();
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  await setMeta('active_bus_id', 'bus_principal');
  await setMeta('sheet_config', DEFAULT_SHEET_CONFIG);
}

export async function clearSensitiveDataOnLogout(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const stores = [
        STORE_DNI_CACHE,
        STORE_RUC_CACHE,
        STORE_ROSTER,
        STORE_DAILY,
        STORE_BUSES,
        STORE_SIGNATURES,
        STORE_BILLING,
        STORE_SYNC_CONFLICTS,
        STORE_SCAN_AUDIT,
      ];
      const tx = db.transaction(stores, 'readwrite');
      for (const name of stores) {
        if (db.objectStoreNames.contains(name)) {
          tx.objectStore(name).clear();
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await setMeta('active_bus_id', 'bus_principal');
    await setMeta('sheet_config', DEFAULT_SHEET_CONFIG);
    await setMeta<CachedPlanSnapshot | null>('cached_plan_snapshot', null);
    await setMeta<string>('last_auth_email', '');
    await setMeta<string>('last_cache_sync_iso', '');
  } catch {
    // non-fatal logout cleanup
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith('kronos_garita_ref__') ||
            k.startsWith('kronos_last_') ||
            k.startsWith('kronos_user_'))
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore storage errors
    }
  }
}

export function getOrCreateDeviceIdSync(): string {
  const fallbackId = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  if (typeof localStorage !== 'undefined') {
    try {
      const existingLs = localStorage.getItem('kronos_device_id') || '';
      if (existingLs.length >= 8) return existingLs;
      const generated = fallbackId();
      localStorage.setItem('kronos_device_id', generated);
      return generated;
    } catch {
      return fallbackId();
    }
  }
  return fallbackId();
}

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await getMeta<string>('kronos_device_id', '');
  if (existing && existing.length >= 8) {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('kronos_device_id', existing);
      } catch {
        // ignore
      }
    }
    return existing;
  }
  const generated = getOrCreateDeviceIdSync();
  await setMeta('kronos_device_id', generated);
  return generated;
}

export async function getCachedPlanSnapshotLocal(): Promise<CachedPlanSnapshot | null> {
  return getMeta<CachedPlanSnapshot | null>('cached_plan_snapshot', null);
}

export async function setCachedPlanSnapshotLocal(snapshot: CachedPlanSnapshot | null): Promise<void> {
  await setMeta<CachedPlanSnapshot | null>('cached_plan_snapshot', snapshot);
}

export async function logSyncConflictLocal(conflict: SyncConflictRecord): Promise<void> {
  await txPromise(STORE_SYNC_CONFLICTS, 'readwrite', (s) => s.put(conflict));
}

export async function getAllSyncConflictsLocal(): Promise<SyncConflictRecord[]> {
  const list = await txPromise<SyncConflictRecord[]>(STORE_SYNC_CONFLICTS, 'readonly', (s) =>
    s.getAll()
  );
  return list.sort((a, b) => b.resolvedAt.localeCompare(a.resolvedAt));
}

export const DEFAULT_TRIP_CONFIG: TripConfig = {
  driverName: 'Conductor Principal',
  plate: 'BUS-01',
  route: 'Ruta Principal',
  company: 'Empresa Cliente 01',
  garitaManualDepartureTime: '',
  shift: 'MAÑANA',
};

export const DEFAULT_SHEET_CONFIG: SheetConfig = {
  spreadsheetId: '',
  spreadsheetTitle: '',
  autoSyncOnScan: true,
  whatsappOwnerPhone: '',
  whatsappAdminPhone: '',
  whatsappGaritaPhone: '',
};

export function createDefaultBusUnit(trip?: TripConfig, sheet?: SheetConfig): BusUnit {
  const t = trip || DEFAULT_TRIP_CONFIG;
  return {
    id: 'bus_principal',
    plate: t.plate || 'BUS-01',
    driverName: t.driverName || 'Conductor Principal',
    route: t.route || 'Ruta Principal',
    clientCompany: t.company || 'Empresa Cliente 01',
    garitaManualDepartureTime: t.garitaManualDepartureTime || '',
    shift: t.shift || 'MAÑANA',
    spreadsheetId: sheet?.spreadsheetId || '',
    spreadsheetTitle: sheet?.spreadsheetTitle || '',
    createdAt: new Date().toISOString(),
  };
}

export async function getAllGaritaSignaturesLocal(): Promise<GaritaSignatures[]> {
  return txPromise<GaritaSignatures[]>(STORE_SIGNATURES, 'readonly', (s) => s.getAll());
}

export interface OfflineSoftwareSnapshot {
  app: 'KRONOS' | 'KRONO' | 'GABY.T';
  version: number;
  exportedAt: string;
  activeBusId: string;
  sheetConfig: SheetConfig;
  buses: BusUnit[];
  roster: RosterMember[];
  dailyRecords: DailyRecord[];
  cachedDnis: CachedDniRecord[];
  signatures: GaritaSignatures[];
}

export async function exportOfflineSnapshot(): Promise<OfflineSoftwareSnapshot> {
  const [
    activeBusId,
    sheetConfig,
    buses,
    roster,
    dailyRecords,
    cachedDnis,
    signatures,
  ] = await Promise.all([
    getMeta<string>('active_bus_id', 'bus_principal'),
    getMeta<SheetConfig>('sheet_config', DEFAULT_SHEET_CONFIG),
    getAllBusesLocal(),
    getAllRosterLocal(),
    getAllDailyRecordsLocal(),
    getAllCachedDnisLocal(),
    getAllGaritaSignaturesLocal(),
  ]);

  return {
    app: 'KRONOS',
    version: 1,
    exportedAt: new Date().toISOString(),
    activeBusId,
    sheetConfig,
    buses,
    roster,
    dailyRecords,
    cachedDnis,
    signatures,
  };
}

export async function importOfflineSnapshot(rawText: string): Promise<{
  buses: BusUnit[];
  roster: RosterMember[];
  dailyRecords: DailyRecord[];
  cachedDniCount: number;
  sheetConfig: SheetConfig;
  activeBusId: string;
}> {
  const parsed = JSON.parse(rawText) as Partial<OfflineSoftwareSnapshot>;
  if (
    !parsed ||
    (parsed.app !== 'KRONOS' && parsed.app !== 'KRONO' && parsed.app !== 'GABY.T') ||
    !Array.isArray(parsed.buses)
  ) {
    throw new Error('El archivo no es un respaldo válido de KRONOS.');
  }

  for (const bus of parsed.buses) {
    if (bus && bus.id && bus.plate) {
      await putBusLocal(bus);
    }
  }
  if (Array.isArray(parsed.roster) && parsed.roster.length > 0) {
    for (const member of parsed.roster) {
      if (member && member.dni) await putRosterMemberLocal(member);
    }
  }
  if (Array.isArray(parsed.dailyRecords) && parsed.dailyRecords.length > 0) {
    const sanitized = parsed.dailyRecords.map((rec) => {
      const clone = {...rec} as DailyRecord & {rawPayload?: unknown; rawBarcode?: unknown};
      delete clone.rawPayload;
      delete clone.rawBarcode;
      return clone;
    });
    await bulkPutDailyRecordsLocal(sanitized);
  }
  if (Array.isArray(parsed.cachedDnis) && parsed.cachedDnis.length > 0) {
    await bulkPutCachedDnisLocal(parsed.cachedDnis);
  }
  if (Array.isArray(parsed.signatures) && parsed.signatures.length > 0) {
    for (const sig of parsed.signatures) {
      if (sig && sig.busId && sig.date) await putGaritaSignaturesLocal(sig);
    }
  }
  if (parsed.sheetConfig) {
    await setMeta('sheet_config', parsed.sheetConfig);
  }
  if (parsed.activeBusId) {
    await setMeta('active_bus_id', parsed.activeBusId);
  }

  const [buses, roster, dailyRecords, cachedDnis, sheetConfig, activeBusId] =
    await Promise.all([
      getAllBusesLocal(),
      getAllRosterLocal(),
      getAllDailyRecordsLocal(),
      getAllCachedDnisLocal(),
      getMeta<SheetConfig>('sheet_config', DEFAULT_SHEET_CONFIG),
      getMeta<string>('active_bus_id', ''),
    ]);

  return {
    buses,
    roster,
    dailyRecords,
    cachedDniCount: cachedDnis.length,
    sheetConfig,
    activeBusId: activeBusId || buses[0]?.id || 'bus_principal',
  };
}
