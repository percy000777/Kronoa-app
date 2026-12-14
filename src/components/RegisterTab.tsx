import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertOctagon,
  Bus,
  Camera,
  ChevronDown,
  Clock,
  Database,
  Edit3,
  FileText,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserMinus,
  UserPlus,
  Volume2,
} from 'lucide-react';
import type {
  ApisPeruQuotaInfo,
  BusUnit,
  DailyRecord,
  ManualStatusOverride,
  PassengerDocumentType,
  PendingConfirmation,
  RosterMember,
  ScanMode,
  ScanSource,
  ScannerPreferenceMode,
  SheetConfig,
  UserRole,
  WorkerStatus,
} from '../types';
import {
  extractDniFromRawScan,
  extractNameFromRawScan,
  fetchMyApisPeruQuota,
  resolveDniZeroToken,
  saveDniEverywhere,
} from '../services/dniResolver';
import {getCachedDniLocal, getOrCreateDeviceIdSync} from '../services/offlineDb';
import {
  attachAudioAutoUnlock,
  triggerDuplicateFeedback,
  triggerScanFeedback,
  unlockAudioContext,
} from '../services/sound';
import {extractSpokenDni} from '../services/voiceInput';
import {evaluateExitBusMembership} from '../utils/exitValidation';
import {
  formatHistoryDayOptionLabel,
  formatShortDmy,
  getLastNDaysYmd,
  getLocalYmd,
} from '../utils/operationalDate';
import {generateSafeRecordId} from '../utils/firestorePayloads';
import {computeScanPayloadHash} from '../utils/scanCrypto';
import {BarcodeScanner} from './BarcodeScanner';
import {BluetoothHidCapture} from './BluetoothHidCapture';
import {KronosLogoMark} from './KronosLogoMark';
import {OtherRegisterModes} from './OtherRegisterModes';
import {RegisterRecentScansSection} from './RegisterRecentScansSection';
import {
  ScanResultFeedback,
  type ScanFlashState,
  type UndoScanState,
} from './ScanResultFeedback';
import {ThunderAlertOverlay, type ThunderAlertData} from './ThunderAlertOverlay';

interface RegisterTabProps {
  role: UserRole;
  canManageBuses?: boolean;
  canEditActiveBus?: boolean;
  canQuickAdjustStatus?: boolean;
  isSingleBusScoped?: boolean;
  busSelectionLocked?: boolean;
  buses: BusUnit[];
  activeBus: BusUnit;
  sheetConfig: SheetConfig;
  activeTripNumber: number;
  availableTrips: number[];
  tripLabels?: Record<number, string>;
  onSelectTrip: (trip: number) => void;
  onCreateTrip: () => void;
  onUpdateTripLabel?: (trip: number, label: string) => void;
  onSelectBus: (busId: string) => void;
  onOpenNewBus: () => void;
  onOpenEditBus: (bus: BusUnit) => void;
  roster: RosterMember[];
  todayRecords: DailyRecord[];
  todayStr: string;
  isOnline: boolean;
  onRecordAdded: (record: DailyRecord, newRosterMember?: RosterMember) => Promise<void>;
  onQuickChangeStatus: (
    recordId: string,
    dni: string,
    nextStatus: 'NUEVO' | 'LABORANDO'
  ) => Promise<void>;
  onUpdateRecord?: (
    recordId: string,
    updates: {
      documentType?: PassengerDocumentType;
      dni?: string;
      fullName: string;
      workerStatus: 'NUEVO' | 'LABORANDO';
      mode: 'ingreso_manana' | 'salida_bus';
      supervisorNote?: string;
    }
  ) => Promise<void>;
  onToggleVoidRecord?: (recordId: string, voided: boolean) => Promise<void>;
  onDeleteRecord?: (id: string) => Promise<void>;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify?: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
  onOpenGarita: () => void;
  onOpenPrivacyPolicy?: () => void;
  pendingSyncCount?: number;
  syncedCount?: number;
  isSyncing?: boolean;
  onSyncNow?: () => void | Promise<void>;
}

interface ScanBannerState {
  recordId?: string;
  isDuplicate?: boolean;
  pendingLookup?: boolean;
  status: WorkerStatus;
  mode: ScanMode;
  dni: string;
  fullName: string;
  message: string;
  subMessage: string;
  tokenInfo: string;
  time: string;
}

function daysBetweenYmd(olderYmd: string, newerYmd: string): number | null {
  const m1 = olderYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const m2 = newerYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m1 || !m2) return null;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((t2 - t1) / 86400000);
}

const MODE_LABELS: Record<'ingreso_manana' | 'salida_bus', {label: string; short: string; desc: string}> = {
  ingreso_manana: {
    label: 'Ingreso Mañana',
    short: 'Ingreso',
    desc: 'Embarque matutino y hoja simultánea de garita',
  },
  salida_bus: {
    label: 'Salida / Retorno Bus',
    short: 'Salida Bus',
    desc: 'Valida que pertenezca a la flota; alerta roja si no pertenece',
  },
};

export const RegisterTab: React.FC<RegisterTabProps> = ({
  role,
  canManageBuses = true,
  canEditActiveBus = false,
  canQuickAdjustStatus = true,
  isSingleBusScoped = false,
  busSelectionLocked = false,
  buses,
  activeBus,
  sheetConfig,
  activeTripNumber,
  availableTrips,
  tripLabels = {},
  onSelectTrip,
  onCreateTrip,
  onUpdateTripLabel,
  onSelectBus,
  onOpenNewBus,
  onOpenEditBus,
  roster,
  todayRecords,
  todayStr,
  isOnline,
  onRecordAdded,
  onQuickChangeStatus,
  onUpdateRecord,
  onToggleVoidRecord,
  onDeleteRecord,
  onRequestConfirm,
  onNotify,
  onOpenGarita,
  onOpenPrivacyPolicy,
  pendingSyncCount,
  syncedCount,
  isSyncing = false,
  onSyncNow,
}) => {
  const isDriverView = role === 'chofer';
  const [mode, setMode] = useState<'ingreso_manana' | 'salida_bus'>('ingreso_manana');
  const [statusOverride, setStatusOverride] = useState<ManualStatusOverride>('AUTO');
  const [showScanOptions, setShowScanOptions] = useState(false);
  const [showOtherModes, setShowOtherModes] = useState(false);
  const [dniInput, setDniInput] = useState('');
  const [voiceStatusMsg, setVoiceStatusMsg] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [banner, setBanner] = useState<ScanBannerState | null>(null);
  const [scanFlash, setScanFlash] = useState<ScanFlashState | null>(null);
  const [undoScan, setUndoScan] = useState<UndoScanState | null>(null);
  const [undoingRecord, setUndoingRecord] = useState(false);
  const [thunderAlert, setThunderAlert] = useState<ThunderAlertData | null>(null);
  const [quotaInfo, setQuotaInfo] = useState<ApisPeruQuotaInfo | null>(null);
  const [scannerMode, setScannerMode] = useState<ScannerPreferenceMode>(() => {
    if (typeof window === 'undefined') return 'auto';
    try {
      const saved = window.localStorage.getItem(`kronos_scanner_mode_${getOrCreateDeviceIdSync()}`);
      if (saved === 'camera' || saved === 'bluetooth' || saved === 'auto') return saved;
    } catch {
      // ignore
    }
    return 'auto';
  });
  const [showCameraInBtMode, setShowCameraInBtMode] = useState(false);
  const [recentScansOpen, setRecentScansOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.sessionStorage.getItem('kronos_acc_reg_scans') !== '0';
    } catch {
      return true;
    }
  });
  const [ley29733Ack, setLey29733Ack] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem('kronos_ley29733_ack_v1') === '1';
    } catch {
      return false;
    }
  });
  const lastManualCryptoRef = useRef<{scanSource: ScanSource; payloadHash: string} | null>(null);

  const acknowledgeLey29733 = () => {
    setLey29733Ack(true);
    try {
      window.localStorage.setItem('kronos_ley29733_ack_v1', '1');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    attachAudioAutoUnlock();
  }, []);

  useEffect(() => {
    const syncMode = () => {
      try {
        const saved = window.localStorage.getItem(`kronos_scanner_mode_${getOrCreateDeviceIdSync()}`);
        if (saved === 'camera' || saved === 'bluetooth' || saved === 'auto') {
          setScannerMode(saved);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('kronos:scanner-mode-changed', syncMode);
    window.addEventListener('storage', syncMode);
    return () => {
      window.removeEventListener('kronos:scanner-mode-changed', syncMode);
      window.removeEventListener('storage', syncMode);
    };
  }, []);

  useEffect(() => {
    if (!isOnline || isDriverView) return;
    let cancelled = false;
    fetchMyApisPeruQuota()
      .then((q) => {
        if (!cancelled && q) setQuotaInfo(q);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOnline, isDriverView]);

  const toggleRecentScansAccordion = () => {
    setRecentScansOpen((prev) => {
      const next = !prev;
      try {
        window.sessionStorage.setItem('kronos_acc_reg_scans', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Registro manual único si el DNI no está en caché y no hay token ApisPeru / internet
  const [manualPrompt, setManualPrompt] = useState<{
    dni: string;
    errorHint?: string;
  } | null>(null);
  const [manualFullName, setManualFullName] = useState('');
  const [manualStatus, setManualStatus] = useState<'NUEVO' | 'LABORANDO'>('NUEVO');

  // Panel directo de "Agregar Pasajero Manual" y edición rápida de Lista de hoy
  const [showDirectManualForm, setShowDirectManualForm] = useState(false);
  const [directManualDocType, setDirectManualDocType] = useState<PassengerDocumentType>('DNI');
  const [directManualDni, setDirectManualDni] = useState('');
  const [directManualName, setDirectManualName] = useState('');
  const [directManualStatus, setDirectManualStatus] = useState<'NUEVO' | 'LABORANDO'>('LABORANDO');
  const [directManualNote, setDirectManualNote] = useState('');
  const [editingRecent, setEditingRecent] = useState<DailyRecord | null>(null);
  const [editRecentDocType, setEditRecentDocType] = useState<PassengerDocumentType>('DNI');
  const [editRecentDni, setEditRecentDni] = useState('');
  const [editRecentName, setEditRecentName] = useState('');
  const [editRecentStatus, setEditRecentStatus] = useState<'NUEVO' | 'LABORANDO'>('LABORANDO');
  const [editRecentMode, setEditRecentMode] = useState<'ingreso_manana' | 'salida_bus'>('ingreso_manana');
  const [editRecentNote, setEditRecentNote] = useState('');
  const [savingRecentEdit, setSavingRecentEdit] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const inFlightScanKeysRef = useRef<Set<string>>(new Set());

  const availableModes: Array<'ingreso_manana' | 'salida_bus'> = useMemo(
    () => ['ingreso_manana', 'salida_bus'],
    []
  );

  const activeTripLabel = (tripLabels[activeTripNumber] || '').trim();

  const [selectedListDate, setSelectedListDate] = useState<string>(todayStr);
  const prevTodayStrRef = useRef<string>(todayStr);
  useEffect(() => {
    if (prevTodayStrRef.current !== todayStr) {
      if (selectedListDate === prevTodayStrRef.current) {
        setSelectedListDate(todayStr);
      }
      prevTodayStrRef.current = todayStr;
    }
  }, [todayStr, selectedListDate]);

  const busRecordsAllDates = useMemo(() => {
    const isPlaceholderDriver = isDriverView && activeBus.id === 'placeholder_empty';
    const activePlateUpper = (activeBus.plate || '').trim().toUpperCase();
    return todayRecords.filter((r) => {
      return isPlaceholderDriver
        ? true
        : r.busId && r.busId !== 'placeholder_empty'
        ? r.busId === activeBus.id ||
          (isDriverView &&
            busSelectionLocked &&
            Boolean(activePlateUpper) &&
            activePlateUpper !== 'SIN-BUS' &&
            (r.plate || '').trim().toUpperCase() === activePlateUpper)
        : isDriverView ||
          (Boolean(activePlateUpper) &&
            (r.plate || '').trim().toUpperCase() === activePlateUpper);
    });
  }, [todayRecords, activeBus, isDriverView, busSelectionLocked]);

  const busRecordsToday = useMemo(
    () =>
      busRecordsAllDates.filter(
        (r) => r.date === todayStr && (r.tripNumber ?? 1) === activeTripNumber
      ),
    [busRecordsAllDates, todayStr, activeTripNumber]
  );

  const historyDateOptions = useMemo(() => {
    const countsByDate = new Map<string, number>();
    for (const r of busRecordsAllDates) {
      if (!r.date || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
      if (!r.voided) {
        countsByDate.set(r.date, (countsByDate.get(r.date) || 0) + 1);
      } else if (!countsByDate.has(r.date)) {
        countsByDate.set(r.date, 0);
      }
    }
    const baseTwoWeeks = getLastNDaysYmd(todayStr, 14);
    const mergedDates = new Set<string>([...baseTwoWeeks, ...countsByDate.keys()]);
    return [...mergedDates]
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= todayStr)
      .sort((a, b) => b.localeCompare(a))
      .map((ymd) => ({
        ymd,
        label: formatHistoryDayOptionLabel(ymd, todayStr),
        count: countsByDate.get(ymd) || 0,
      }));
  }, [busRecordsAllDates, todayStr]);

  const busRecordsTodayRef = useRef(busRecordsToday);
  busRecordsTodayRef.current = busRecordsToday;
  const localTripRegistryRef = useRef<Map<string, DailyRecord>>(new Map());
  const localExitAlertRegistryRef = useRef<Map<string, DailyRecord>>(new Map());
  const seenBusRecordIdsRef = useRef<Set<string>>(new Set());

  const makeTripScanKey = (
    docType: PassengerDocumentType,
    dni: string,
    effectiveMode: 'ingreso_manana' | 'salida_bus'
  ) => `${todayStr}__${activeBus.id}__${activeTripNumber}__${effectiveMode}__${docType}__${dni}`;

  useEffect(() => {
    const scopePrefix = `${todayStr}__${activeBus.id}__${activeTripNumber}__`;
    const activeById = new Map(busRecordsToday.map((r) => [r.id, r]));

    for (const r of busRecordsToday) {
      seenBusRecordIdsRef.current.add(r.id);
      const docType: PassengerDocumentType = r.documentType || 'DNI';
      const key = `${scopePrefix}${r.mode}__${docType}__${r.dni}`;
      if (r.voided) {
        localTripRegistryRef.current.delete(key);
        localExitAlertRegistryRef.current.delete(key);
      } else if (r.workerStatus === 'NO_PERTENECE') {
        localExitAlertRegistryRef.current.set(key, r);
      } else {
        localTripRegistryRef.current.set(key, r);
      }
    }

    for (const [key, rec] of localTripRegistryRef.current.entries()) {
      if (!key.startsWith(scopePrefix)) {
        localTripRegistryRef.current.delete(key);
      } else if (!activeById.has(rec.id) && seenBusRecordIdsRef.current.has(rec.id)) {
        localTripRegistryRef.current.delete(key);
      }
    }
    for (const [key, rec] of localExitAlertRegistryRef.current.entries()) {
      if (!key.startsWith(scopePrefix)) {
        localExitAlertRegistryRef.current.delete(key);
      } else if (!activeById.has(rec.id) && seenBusRecordIdsRef.current.has(rec.id)) {
        localExitAlertRegistryRef.current.delete(key);
      }
    }
  }, [busRecordsToday, todayStr, activeBus.id, activeTripNumber]);

  const findDuplicateInTrip = (
    dni: string,
    docType: PassengerDocumentType,
    effectiveMode: 'ingreso_manana' | 'salida_bus'
  ): DailyRecord | undefined => {
    const fromState = busRecordsTodayRef.current.find(
      (r) =>
        !r.voided &&
        r.dni === dni &&
        (r.documentType || 'DNI') === docType &&
        r.mode === effectiveMode &&
        r.workerStatus !== 'NO_PERTENECE'
    );
    if (fromState) return fromState;
    const localRec = localTripRegistryRef.current.get(makeTripScanKey(docType, dni, effectiveMode));
    if (!localRec) return undefined;
    const voidedLater = busRecordsTodayRef.current.some((r) => r.id === localRec.id && r.voided);
    return voidedLater ? undefined : localRec;
  };

  const findExistingAlertInTrip = (
    dni: string,
    docType: PassengerDocumentType,
    effectiveMode: 'ingreso_manana' | 'salida_bus'
  ): DailyRecord | undefined => {
    const fromState = busRecordsTodayRef.current.find(
      (r) =>
        !r.voided &&
        r.dni === dni &&
        (r.documentType || 'DNI') === docType &&
        r.mode === effectiveMode &&
        r.workerStatus === 'NO_PERTENECE'
    );
    if (fromState) return fromState;
    return localExitAlertRegistryRef.current.get(makeTripScanKey(docType, dni, effectiveMode));
  };

  const stats = useMemo(() => {
    const activeToday = busRecordsToday.filter((r) => !r.voided);
    const uniqueBoarded = new Set(
      activeToday
        .filter(
          (r) =>
            r.mode === 'ingreso_manana' &&
            r.workerStatus !== 'NO_PERTENECE' &&
            r.workerStatus !== 'CESADO'
        )
        .map((r) => `${r.documentType || 'DNI'}:${r.dni}`)
    );
    return {
      totalBoarded: uniqueBoarded.size,
      laborando: activeToday.filter((r) => r.workerStatus === 'LABORANDO').length,
      nuevo: activeToday.filter((r) => r.workerStatus === 'NUEVO').length,
      cesado: activeToday.filter((r) => r.workerStatus === 'CESADO').length,
      alertas: activeToday.filter((r) => r.workerStatus === 'NO_PERTENECE').length,
    };
  }, [busRecordsToday]);

  const getLastAttendanceDateBeforeToday = (
    dni: string,
    rosterEntry?: RosterMember
  ): string | null => {
    let latest: string | null = null;
    const consider = (candidate?: string) => {
      if (!candidate || !/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return;
      if (candidate >= todayStr) return;
      if (!latest || candidate > latest) {
        latest = candidate;
      }
    };

    for (const r of todayRecords) {
      if (
        !r.voided &&
        r.dni === dni &&
        r.date < todayStr &&
        r.workerStatus !== 'NO_PERTENECE' &&
        r.workerStatus !== 'CESADO'
      ) {
        consider(r.date);
      }
    }

    consider(rosterEntry?.lastSeenAt);
    consider(rosterEntry?.firstSeenAt);
    return latest;
  };

  const showDuplicateBlockedBanner = (
    existing: DailyRecord,
    effectiveMode: 'ingreso_manana' | 'salida_bus'
  ) => {
    triggerDuplicateFeedback();
    const subMsg = `${
      effectiveMode === 'ingreso_manana' ? 'Subida' : 'Bajada'
    } ya registrada a las ${existing.time} (Viaje ${activeTripNumber}). Sin duplicado.`;
    setScanFlash({
      id: Date.now(),
      status: 'DUPLICATE',
      mode: effectiveMode,
      dni: existing.dni,
      fullName: existing.fullName,
      message: 'Ya registrado en este viaje',
      subMessage: subMsg,
    });
    const isPendingRecord =
      Boolean(existing.pendingLookup) ||
      /^PENDIENTE DE DATOS/i.test(String(existing.fullName || '').trim());
    setBanner({
      recordId: existing.id,
      isDuplicate: true,
      pendingLookup: isPendingRecord,
      status: existing.workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO',
      mode: effectiveMode,
      dni: existing.dni,
      fullName: existing.fullName,
      message: 'YA REGISTRADO EN ESTE VIAJE · SIN DUPLICADO',
      subMessage: isPendingRecord
        ? `${subMsg} Aún falta completar su nombre: toca "Escribir nombre ahora" o reintenta con conexión.`
        : subMsg,
      tokenInfo: 'Duplicado evitado (0 tokens)',
      time: existing.time,
    });
    setDniInput('');
    setManualPrompt(null);
    setManualFullName('');
    inputRef.current?.focus();
  };

  const handleUndoScan = async (recordId: string) => {
    if ((!onDeleteRecord && !onToggleVoidRecord) || undoingRecord) return;
    setUndoingRecord(true);
    try {
      if (onDeleteRecord) {
        await onDeleteRecord(recordId);
      } else if (onToggleVoidRecord) {
        await onToggleVoidRecord(recordId, true);
      }
      for (const [k, rec] of localTripRegistryRef.current.entries()) {
        if (rec.id === recordId) localTripRegistryRef.current.delete(k);
      }
      for (const [k, rec] of localExitAlertRegistryRef.current.entries()) {
        if (rec.id === recordId) localExitAlertRegistryRef.current.delete(k);
      }
      setUndoScan(null);
      setBanner((prev) => (prev?.recordId === recordId ? null : prev));
      setThunderAlert(null);
      if (onDeleteRecord) {
        onNotify?.('Último escaneo deshecho correctamente.', 'info');
      }
    } finally {
      setUndoingRecord(false);
    }
  };

  const commitScan = async (
    dni: string,
    fullName: string,
    resolvedSource: string,
    tokenSpent: boolean,
    explicitRosterStatus?: 'NUEVO' | 'LABORANDO',
    overrides?: {mode?: 'ingreso_manana' | 'salida_bus'; status?: ManualStatusOverride; note?: string},
    extraMeta?: {
      pendingLookup?: boolean;
      pendingReason?: 'offline' | 'quota' | 'no_token' | 'api_error';
      errorDetail?: string;
      scanSource?: ScanSource;
      payloadHash?: string;
      documentType?: PassengerDocumentType;
      isManual?: boolean;
    }
  ) => {
    const effectiveMode = overrides?.mode ?? mode;
    const effectiveDocType: PassengerDocumentType = extraMeta?.documentType || 'DNI';
    if (selectedListDate !== todayStr) {
      setSelectedListDate(todayStr);
    }
    const existingDuplicate = findDuplicateInTrip(dni, effectiveDocType, effectiveMode);
    if (existingDuplicate) {
      showDuplicateBlockedBanner(existingDuplicate, effectiveMode);
      return;
    }

    const effectiveOverride = overrides?.status ?? statusOverride;
    const effectiveNote = (overrides?.note || '').trim();
    const now = new Date();
    const timeStr = now.toTimeString().slice(0, 8);
    const rosterEntry =
      effectiveDocType === 'DNI' ? roster.find((m) => m.dni === dni) : undefined;
    const manualChoice = effectiveOverride !== 'AUTO' ? effectiveOverride : undefined;
    const lastDateBeforeToday =
      effectiveDocType === 'DNI' ? getLastAttendanceDateBeforeToday(dni, rosterEntry) : null;
    const sameDayValid = todayRecords.find(
      (r) =>
        !r.voided &&
        r.date === todayStr &&
        r.dni === dni &&
        (r.documentType || 'DNI') === effectiveDocType &&
        r.workerStatus !== 'NO_PERTENECE' &&
        r.workerStatus !== 'CESADO'
    );

    let workerStatus: WorkerStatus = 'NUEVO';
    let newRosterMember: RosterMember | undefined;
    let message = '';
    let subMessage = '';

    if (effectiveMode === 'salida_bus') {
      const exitCheck = evaluateExitBusMembership({
        dni,
        documentType: effectiveDocType,
        todayStr,
        activeBus,
        todayRecords,
        rosterEntry,
      });

      if (!exitCheck.belongs) {
        workerStatus = 'NO_PERTENECE';
        if (exitCheck.reason === 'CESADO') {
          message = '¡ALERTA ROJA! PERSONAL CESADO / NO AUTORIZADO';
          subMessage = `NO SUBIR AL BUS ${activeBus.plate} — Personal cesado o bloqueado.`;
        } else if (exitCheck.reason === 'OTHER_BUS') {
          message = `¡ALERTA ROJA! PERTENECE A OTRO BUS (${exitCheck.otherBusPlate})`;
          subMessage = `NO CORRESPONDE A ${activeBus.plate} — Esta persona abordó en el bus ${exitCheck.otherBusPlate}.`;
        } else if (exitCheck.reason === 'NOT_ON_THIS_BUS') {
          message = '¡ALERTA ROJA! NO PERTENECE A ESTE BUS';
          subMessage = `NO SUBIR A ${activeBus.plate} — No figura en la lista de subida de hoy de este bus.`;
        } else if (exitCheck.reason === 'DIFFERENT_ROUTE') {
          message = '¡ALERTA ROJA! OTRA RUTA · NO PERTENECE AL BUS';
          subMessage = `Asignado a ${rosterEntry?.route || 'otra ruta'}, no a ${activeBus.route} (${activeBus.plate}).`;
        } else {
          message = '¡ALERTA ROJA! NO PERTENECE A ESTE BUS';
          subMessage = `NO SUBIR A ${activeBus.plate} — Persona ajena al padrón de ${activeBus.clientCompany}.`;
        }
      } else {
        if (manualChoice) {
          workerStatus = manualChoice;
        } else if (sameDayValid) {
          workerStatus = sameDayValid.workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO';
        } else if (lastDateBeforeToday) {
          const diffDays = daysBetweenYmd(lastDateBeforeToday, todayStr);
          workerStatus = diffDays !== null && diffDays > 5 ? 'NUEVO' : 'LABORANDO';
        } else {
          workerStatus = rosterEntry?.status === 'LABORANDO' ? 'LABORANDO' : 'NUEVO';
        }

        const nextRosterStatus: 'NUEVO' | 'LABORANDO' =
          workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO';
        if (
          !extraMeta?.pendingLookup &&
          (!rosterEntry ||
            rosterEntry.status !== nextRosterStatus ||
            rosterEntry.lastSeenAt !== todayStr)
        ) {
          newRosterMember = {
            ...(rosterEntry || {
              dni,
              fullName,
              route: activeBus.route,
              company: activeBus.clientCompany,
              firstSeenAt: todayStr,
              source: tokenSpent ? 'apisperu' : 'manual',
            }),
            status: nextRosterStatus,
            lastSeenAt: todayStr,
          };
        }

        message =
          workerStatus === 'NUEVO'
            ? 'SALIDA AUTORIZADA · PERSONAL NUEVO'
            : 'SALIDA AUTORIZADA · TRABAJANDO';
        subMessage = exitCheck.boardedThisBusToday
          ? `Pertenece a este bus (${activeBus.plate}) · Subida verificada.`
          : `Pertenece al padrón de ${activeBus.plate}.`;
      }
    } else {
      // INGRESO MAÑANA (SUBIDA / ENTRADA)
      if (!rosterEntry && !lastDateBeforeToday && !sameDayValid) {
        workerStatus = manualChoice || explicitRosterStatus || 'NUEVO';
        if (!extraMeta?.pendingLookup) {
          newRosterMember = {
            dni,
            fullName,
            status: workerStatus === 'LABORANDO' ? 'LABORANDO' : 'NUEVO',
            route: activeBus.route,
            company: activeBus.clientCompany,
            firstSeenAt: todayStr,
            lastSeenAt: todayStr,
            source: tokenSpent ? 'apisperu' : 'manual',
          };
        }
        message = extraMeta?.pendingLookup
          ? extraMeta.pendingReason === 'quota'
            ? 'ESCANEO GUARDADO · LÍMITE RENIEC ALCANZADO'
            : extraMeta.pendingReason === 'no_token'
            ? 'ESCANEO GUARDADO · COMPLETAR NOMBRE'
            : extraMeta.pendingReason === 'api_error'
            ? 'ESCANEO GUARDADO · SIN RESPUESTA RENIEC'
            : 'ESCANEO EN COLA · SIN SEÑAL DE INTERNET'
          : workerStatus === 'NUEVO'
          ? 'PERSONAL NUEVO — PRIMER INGRESO'
          : 'PERSONAL TRABAJANDO REGISTRADO';
        subMessage = extraMeta?.pendingLookup
          ? extraMeta.errorDetail
            ? `${extraMeta.errorDetail} Guardado sin bloquear; puedes escribir el nombre abajo.`
            : extraMeta.pendingReason === 'quota'
            ? 'Embarque guardado sin bloquear. Se alcanzó el límite de consultas RENIEC; puedes escribir el nombre editando este registro abajo.'
            : extraMeta.pendingReason === 'no_token'
            ? 'Embarque guardado sin bloquear. La consulta automática de DNI no está activa; puedes completar el nombre abajo en Últimos scaneos.'
            : extraMeta.pendingReason === 'api_error'
            ? 'Embarque guardado sin bloquear. RENIEC/APISPERU no respondió; se completará luego o puedes editar el nombre abajo.'
            : 'Sin conexión a internet: embarque guardado en el celular y se completará solo al volver la señal.'
          : 'Guardado en el sistema; no volverá a gastar tokens ApisPeru.';
      } else if (sameDayValid) {
        workerStatus =
          manualChoice || (sameDayValid.workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO');
        if (
          rosterEntry &&
          (rosterEntry.status !== workerStatus || rosterEntry.lastSeenAt !== todayStr)
        ) {
          newRosterMember = {
            ...rosterEntry,
            status: workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO',
            lastSeenAt: todayStr,
            route: activeBus.route,
            company: activeBus.clientCompany,
          };
        }
        message =
          workerStatus === 'NUEVO'
            ? 'PERSONAL NUEVO — INGRESO REGISTRADO'
            : 'PERSONAL TRABAJANDO — BIENVENIDO';
        subMessage = `Registrado en Viaje ${activeTripNumber} · Bus ${activeBus.plate} (0 tokens).`;
      } else if (lastDateBeforeToday) {
        const diffDays = daysBetweenYmd(lastDateBeforeToday, todayStr);
        const returnedAfterAbsence = diffDays !== null && diffDays > 5;
        workerStatus = manualChoice || (returnedAfterAbsence ? 'NUEVO' : 'LABORANDO');
        const nextRosterStatus: 'NUEVO' | 'LABORANDO' =
          workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO';
        newRosterMember = {
          ...(rosterEntry || {
            dni,
            fullName,
            route: activeBus.route,
            company: activeBus.clientCompany,
            firstSeenAt: lastDateBeforeToday,
            source: tokenSpent ? 'apisperu' : 'manual',
          }),
          status: nextRosterStatus,
          lastSeenAt: todayStr,
          route: activeBus.route,
          company: activeBus.clientCompany,
        };
        if (returnedAfterAbsence) {
          message = 'PERSONAL NUEVO — REINGRESO (+5 DÍAS SIN ASISTIR)';
          subMessage = `Estuvo ${diffDays} días sin asistir (último: ${lastDateBeforeToday}). Guardado sin gastar tokens.`;
        } else {
          message = 'PERSONAL TRABAJANDO — BIENVENIDO';
          subMessage = 'Trabajador activo · Validado al instante sin gastar tokens ApisPeru.';
        }
      } else {
        // En padrón creado hoy sin registro previo
        workerStatus =
          manualChoice || (rosterEntry?.status === 'LABORANDO' ? 'LABORANDO' : 'NUEVO');
        if (
          rosterEntry &&
          (rosterEntry.status !== workerStatus || rosterEntry.lastSeenAt !== todayStr)
        ) {
          newRosterMember = {
            ...rosterEntry,
            status: workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO',
            lastSeenAt: todayStr,
            route: activeBus.route,
            company: activeBus.clientCompany,
          };
        }
        message =
          workerStatus === 'NUEVO'
            ? 'PERSONAL NUEVO — INGRESO REGISTRADO'
            : 'PERSONAL TRABAJANDO — BIENVENIDO';
        subMessage = 'Agregado automáticamente a la Hoja de Garita (0 tokens).';
      }
    }

    const tokenLabel =
      resolvedSource === 'offline_queue'
        ? extraMeta?.pendingReason === 'quota'
          ? 'Límite de consultas RENIEC alcanzado · editable abajo'
          : extraMeta?.pendingReason === 'no_token'
          ? 'Consulta automática inactiva · editable abajo'
          : extraMeta?.pendingReason === 'api_error'
          ? 'Sin respuesta RENIEC · pendiente de completar'
          : 'Sin internet · se completará al volver la señal'
        : role === 'chofer'
        ? tokenSpent
          ? 'Nombre encontrado y guardado para próximos escaneos'
          : 'Sin gasto de tokens · Guardado en sistema'
        : tokenSpent
        ? 'Consulta única ApisPeru (1 token usado y guardado en caché para siempre)'
        : `Desde ${
            resolvedSource === 'roster'
              ? 'Padrón KRONOS'
              : resolvedSource === 'local_cache'
              ? 'Caché Offline del teléfono'
              : resolvedSource === 'server_cache'
              ? 'Caché compartida del servidor'
              : 'Registro manual'
          } (0 tokens)`;

    const recordId = generateSafeRecordId(todayStr, timeStr, dni);
    const resolvedPayloadHash = extraMeta?.payloadHash || (await computeScanPayloadHash(dni));
    const record: DailyRecord = {
      id: recordId,
      busId: activeBus.id,
      date: todayStr,
      time: timeStr,
      mode: effectiveMode,
      documentType: effectiveDocType,
      dni,
      fullName,
      workerStatus,
      route: rosterEntry?.route || activeBus.route,
      plate: activeBus.plate,
      driverName: activeBus.driverName,
      company: activeBus.clientCompany,
      supervisorNote: effectiveNote,
      tripNumber: activeTripNumber,
      tripLabel: activeTripLabel || undefined,
      syncedToSheets: false,
      tokenSpent,
      pendingLookup: extraMeta?.pendingLookup ? true : undefined,
      isManual: extraMeta?.isManual ? true : undefined,
      deviceId: getOrCreateDeviceIdSync(),
      scanSource: extraMeta?.scanSource || 'manual_dni',
      payloadHash: resolvedPayloadHash,
      correctionCount: 0,
      updatedAtMs: Date.now(),
    };

    const existingAlert =
      workerStatus === 'NO_PERTENECE'
        ? findExistingAlertInTrip(dni, effectiveDocType, effectiveMode)
        : undefined;

    triggerScanFeedback(workerStatus, effectiveMode);
    if (workerStatus === 'NO_PERTENECE') {
      setScanFlash(null);
      setThunderAlert({
        status: workerStatus,
        dni,
        fullName,
        message,
        subMessage,
        plate: activeBus.plate,
        company: activeBus.clientCompany,
        time: timeStr,
      });
    } else {
      setThunderAlert(null);
      setScanFlash({
        id: Date.now(),
        status: workerStatus,
        mode: effectiveMode,
        dni,
        fullName,
        message,
        subMessage,
      });
    }

    if (existingAlert) {
      setBanner({
        recordId: existingAlert.id,
        isDuplicate: false,
        pendingLookup: false,
        status: workerStatus,
        mode: effectiveMode,
        dni,
        fullName: existingAlert.fullName || fullName,
        message,
        subMessage,
        tokenInfo: 'Alerta repetida sin duplicar fila (0 tokens)',
        time: existingAlert.time || timeStr,
      });
      setDniInput('');
      setManualPrompt(null);
      setManualFullName('');
      inputRef.current?.focus();
      return;
    }

    if (onDeleteRecord || onToggleVoidRecord) {
      setUndoScan({
        recordId,
        dni,
        fullName,
        status: workerStatus,
        createdAtMs: Date.now(),
      });
    }
    setBanner({
      recordId,
      isDuplicate: false,
      pendingLookup: Boolean(extraMeta?.pendingLookup),
      status: workerStatus,
      mode: effectiveMode,
      dni,
      fullName,
      message,
      subMessage,
      tokenInfo: tokenLabel,
      time: timeStr,
    });

    const tripKey = makeTripScanKey(effectiveDocType, dni, effectiveMode);
    if (workerStatus === 'NO_PERTENECE') {
      localExitAlertRegistryRef.current.set(tripKey, record);
    } else {
      localTripRegistryRef.current.set(tripKey, record);
    }
    if (busRecordsTodayRef.current.length === 0) {
      setRecentScansOpen(true);
    }

    await onRecordAdded(record, newRosterMember);
    setDniInput('');
    setManualPrompt(null);
    setManualFullName('');
    inputRef.current?.focus();
  };

  const handleScanOrSubmit = async (
    rawValue: string,
    overrides?: {
      mode?: 'ingreso_manana' | 'salida_bus';
      status?: ManualStatusOverride;
      note?: string;
      fullName?: string;
      scanSource?: ScanSource;
    }
  ) => {
    unlockAudioContext();
    const effectiveMode = overrides?.mode ?? mode;
    const scanSource: ScanSource = overrides?.scanSource || 'manual_dni';
    const payloadHash = await computeScanPayloadHash(rawValue);
    const dni = extractDniFromRawScan(rawValue);
    if (!dni) {
      const safePreview = rawValue.replace(/\D/g, '').slice(0, 8) || '---';
      setScanFlash({
        id: Date.now(),
        status: 'NO_PERTENECE',
        mode: effectiveMode,
        dni: '--------',
        fullName: 'Código no reconocido',
        message: 'No se detectó un DNI válido de 8 dígitos',
        subMessage: 'Verifica el código de barras o digita los 8 números.',
      });
      setBanner({
        status: 'NO_PERTENECE',
        mode: effectiveMode,
        dni: safePreview,
        fullName: 'CÓDIGO INVÁLIDO',
        message: 'No se detectó un DNI válido de 8 dígitos',
        subMessage: 'Verifica el código de barras/QR o digita los 8 números del DNI.',
        tokenInfo: role === 'chofer' ? 'Debe tener 8 dígitos' : '0 tokens consumidos',
        time: new Date().toTimeString().slice(0, 8),
      });
      return;
    }

    lastManualCryptoRef.current = {scanSource, payloadHash};

    // Evitar duplicados en este bus + viaje + modo (ignorando anulados)
    const duplicateInTrip = findDuplicateInTrip(dni, 'DNI', effectiveMode);
    if (duplicateInTrip) {
      const isPendingDuplicate =
        Boolean(duplicateInTrip.pendingLookup) ||
        /^PENDIENTE DE DATOS/i.test(String(duplicateInTrip.fullName || '').trim());
      if (isPendingDuplicate) {
        const embeddedDupName = overrides?.fullName || extractNameFromRawScan(rawValue) || '';
        let resolvedDupName = embeddedDupName;
        if (!resolvedDupName && isOnline) {
          const dupLookup = await resolveDniZeroToken(dni, roster, true).catch(() => null);
          if (dupLookup?.found && dupLookup.fullName) {
            resolvedDupName = dupLookup.fullName;
          }
        }
        if (resolvedDupName && !/^PENDIENTE/i.test(resolvedDupName)) {
          await saveDniEverywhere(
            {
              dni,
              nombres: resolvedDupName,
              apellidoPaterno: '',
              apellidoMaterno: '',
              fullName: resolvedDupName,
              source: embeddedDupName ? 'manual' : 'apisperu',
              cachedAt: new Date().toISOString().slice(0, 10),
            },
            isOnline
          ).catch(() => {});
          if (onUpdateRecord) {
            await onUpdateRecord(duplicateInTrip.id, {
              documentType: duplicateInTrip.documentType || 'DNI',
              dni,
              fullName: resolvedDupName,
              workerStatus: duplicateInTrip.workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO',
              mode: duplicateInTrip.mode === 'salida_bus' ? 'salida_bus' : 'ingreso_manana',
              supervisorNote: duplicateInTrip.supervisorNote || '',
            }).catch(() => {});
          }
          showDuplicateBlockedBanner(
            {...duplicateInTrip, fullName: resolvedDupName, pendingLookup: false},
            effectiveMode
          );
          return;
        }
      }
      showDuplicateBlockedBanner(duplicateInTrip, effectiveMode);
      return;
    }

    const scanLockKey = `${todayStr}__${activeBus.id}__${activeTripNumber}__${effectiveMode}__${dni}`;
    if (inFlightScanKeysRef.current.has(scanLockKey)) {
      return;
    }
    inFlightScanKeysRef.current.add(scanLockKey);

    setIsLookingUp(true);
    setManualPrompt(null);

    try {
      let exitMatchedName: string | undefined;
      // En Salida Bus: verificar pertenencia a ESTE bus antes de gastar tokens ApisPeru
      if (effectiveMode === 'salida_bus') {
        const rosterEntry = roster.find((m) => m.dni === dni);
        const exitCheck = evaluateExitBusMembership({
          dni,
          documentType: 'DNI',
          todayStr,
          activeBus,
          todayRecords,
          rosterEntry,
        });
        exitMatchedName = exitCheck.matchedFullName;

        if (!exitCheck.belongs) {
          const cachedLocal = await getCachedDniLocal(dni).catch(() => undefined);
          const embeddedExitName = overrides?.fullName || extractNameFromRawScan(rawValue) || '';
          const fallbackLabel =
            exitCheck.reason === 'OTHER_BUS'
              ? `PASAJERO DE OTRO BUS (${exitCheck.otherBusPlate})`
              : 'NO PERTENECE A ESTE BUS';
          await commitScan(
            dni,
            exitCheck.matchedFullName || cachedLocal?.fullName || embeddedExitName || fallbackLabel,
            cachedLocal ? 'local_cache' : 'not_found',
            false,
            undefined,
            overrides,
            {scanSource, payloadHash}
          );
          return;
        }
      }

      const lookup = await resolveDniZeroToken(dni, roster, isOnline);
      if (lookup.quota && !isDriverView) {
        setQuotaInfo(lookup.quota);
      }

      if (lookup.found && lookup.fullName) {
        await commitScan(
          dni,
          lookup.fullName,
          lookup.source,
          lookup.tokenSpent,
          undefined,
          overrides,
          {scanSource, payloadHash}
        );
        return;
      }

      const embeddedName = overrides?.fullName || extractNameFromRawScan(rawValue) || '';
      if (embeddedName.length >= 4) {
        await saveDniEverywhere(
          {
            dni,
            nombres: embeddedName,
            apellidoPaterno: '',
            apellidoMaterno: '',
            fullName: embeddedName,
            source: 'manual',
            cachedAt: new Date().toISOString(),
          },
          isOnline
        );
        await commitScan(
          dni,
          embeddedName,
          'manual',
          false,
          overrides?.status === 'LABORANDO' ? 'LABORANDO' : 'NUEVO',
          overrides,
          {scanSource, payloadHash}
        );
        return;
      }

      if (effectiveMode === 'salida_bus') {
        await commitScan(
          dni,
          exitMatchedName && !/^PENDIENTE/i.test(exitMatchedName)
            ? exitMatchedName
            : 'NO PERTENECE A ESTE BUS',
          exitMatchedName ? 'roster' : 'not_found',
          false,
          undefined,
          overrides,
          {scanSource, payloadHash}
        );
        return;
      }

      // Cola offline / límite alcanzado / falta de token / fallo temporal: no bloquear el abordaje
      const pendingReason: 'offline' | 'quota' | 'no_token' | 'api_error' = !isOnline
        ? 'offline'
        : lookup.limitReached
        ? 'quota'
        : lookup.needsToken
        ? 'no_token'
        : 'api_error';

      await commitScan(
        dni,
        `PENDIENTE DE DATOS · ${dni}`,
        'offline_queue',
        false,
        undefined,
        overrides,
        {
          pendingLookup: true,
          pendingReason,
          errorDetail: isOnline ? lookup.error : undefined,
          scanSource,
          payloadHash,
        }
      );

      if (pendingReason === 'offline') {
        onNotify?.(
          'Sin señal de internet: escaneo guardado en el celular y se completará al volver la conexión.',
          'info'
        );
      } else if (pendingReason === 'quota') {
        onNotify?.(
          'Límite de consultas RENIEC alcanzado: escaneo guardado sin bloquear. Puedes completar el nombre editando el registro en Lista de hoy.',
          'info'
        );
      } else if (pendingReason === 'no_token') {
        onNotify?.(
          lookup.error ||
            'Consulta automática de DNI no activa: escaneo guardado. Puedes escribir el nombre con "Escribir nombre ahora".',
          'info'
        );
      } else {
        onNotify?.(
          lookup.error ||
            'No hubo respuesta de RENIEC/APISPERU: guardado como pendiente para completar al sincronizar o editar.',
          'info'
        );
      }
    } finally {
      inFlightScanKeysRef.current.delete(scanLockKey);
      setIsLookingUp(inFlightScanKeysRef.current.size > 0);
    }
  };

  const handleVoiceDniCommand = async (transcript: string) => {
    const dni = extractSpokenDni(transcript);
    if (dni) {
      setVoiceStatusMsg(`DNI por voz: ${dni}`);
      setDniInput(dni);
      await handleScanOrSubmit(dni, {scanSource: 'voice_dni'});
    } else {
      setVoiceStatusMsg(`No se detectaron 8 dígitos. Di los 8 números del DNI (escuchado: "${transcript}").`);
    }
  };

  const handleManualSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualPrompt) return;
    const cleanName = manualFullName.replace(/\s+/g, ' ').trim().toUpperCase();
    if (cleanName.length < 4) return;

    await saveDniEverywhere(
      {
        dni: manualPrompt.dni,
        nombres: cleanName,
        apellidoPaterno: '',
        apellidoMaterno: '',
        fullName: cleanName,
        source: 'manual',
        cachedAt: new Date().toISOString(),
      },
      isOnline
    );

    const cryptoMeta = lastManualCryptoRef.current;
    const fallbackHash = cryptoMeta?.payloadHash || (await computeScanPayloadHash(manualPrompt.dni));
    await commitScan(manualPrompt.dni, cleanName, 'manual', false, manualStatus, undefined, {
      scanSource: cryptoMeta?.scanSource || 'manual_dni',
      payloadHash: fallbackHash,
      documentType: 'DNI',
      isManual: true,
    });
  };

  const handleQuickBannerToggle = async (nextStatus: 'NUEVO' | 'LABORANDO') => {
    if (!banner || !banner.recordId) return;
    await onQuickChangeStatus(banner.recordId, banner.dni, nextStatus);
    triggerScanFeedback(nextStatus, banner.mode);
    setBanner({
      ...banner,
      status: nextStatus,
      message:
        nextStatus === 'NUEVO'
          ? 'PERSONAL NUEVO (ACTUALIZADO MANUALMENTE)'
          : 'PERSONAL TRABAJANDO (ACTUALIZADO MANUALMENTE)',
      subMessage: `Clasificación guardada en el padrón y registro de ${activeBus.plate}.`,
    });
  };

  const handleDirectManualDocTypeChange = (nextType: PassengerDocumentType) => {
    setDirectManualDocType(nextType);
    if (nextType === 'DNI') {
      setDirectManualDni((prev) => prev.replace(/\D/g, '').slice(0, 8));
    }
  };

  const handleDirectManualDniChange = async (raw: string) => {
    if (directManualDocType === 'DNI') {
      const clean = raw.replace(/\D/g, '').slice(0, 8);
      setDirectManualDni(clean);
      if (clean.length === 8) {
        const fromRoster = roster.find((m) => m.dni === clean);
        if (fromRoster) {
          setDirectManualName(fromRoster.fullName);
          setDirectManualStatus(fromRoster.status === 'NUEVO' ? 'NUEVO' : 'LABORANDO');
          return;
        }
        const cached = await getCachedDniLocal(clean).catch(() => undefined);
        if (cached?.fullName) {
          setDirectManualName(cached.fullName);
        }
      }
      return;
    }
    const cleanDoc = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
    setDirectManualDni(cleanDoc);
  };

  const handleDirectManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDoc =
      directManualDocType === 'DNI'
        ? directManualDni.replace(/\D/g, '').slice(0, 8)
        : directManualDni.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
    const cleanName = directManualName.replace(/\s+/g, ' ').trim().toUpperCase();

    if (directManualDocType === 'DNI' && !/^\d{8}$/.test(cleanDoc)) {
      onNotify?.('Ingresa un DNI válido de 8 dígitos.', 'err');
      return;
    }
    if (directManualDocType !== 'DNI' && cleanDoc.length < 4) {
      onNotify?.('El número de documento debe tener al menos 4 caracteres.', 'err');
      return;
    }
    if (cleanName.length < 3) {
      onNotify?.('Ingresa los apellidos y nombres completos.', 'err');
      return;
    }

    const manualLockKey = `${todayStr}__${activeBus.id}__${activeTripNumber}__${mode}__${directManualDocType}__${cleanDoc}`;
    if (inFlightScanKeysRef.current.has(manualLockKey)) {
      return;
    }
    inFlightScanKeysRef.current.add(manualLockKey);
    try {
      const payloadHash = await computeScanPayloadHash(`${directManualDocType}:${cleanDoc}`);
      if (directManualDocType === 'DNI') {
        await saveDniEverywhere(
          {
            dni: cleanDoc,
            nombres: cleanName,
            apellidoPaterno: '',
            apellidoMaterno: '',
            fullName: cleanName,
            source: 'manual',
            cachedAt: new Date().toISOString(),
          },
          isOnline
        ).catch(() => {});
      }

      await commitScan(
        cleanDoc,
        cleanName,
        'manual',
        false,
        directManualStatus,
        {
          mode,
          status: directManualStatus,
          note: directManualNote.trim() || 'Registro manual',
        },
        {
          documentType: directManualDocType,
          isManual: true,
          scanSource: 'manual_dni',
          payloadHash,
        }
      );

      setDirectManualDni('');
      setDirectManualName('');
      setDirectManualNote('');
      setShowDirectManualForm(false);
    } finally {
      inFlightScanKeysRef.current.delete(manualLockKey);
    }
  };

  const handleSaveRecentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecent || !onUpdateRecord) return;
    const cleanDoc =
      editRecentDocType === 'DNI'
        ? editRecentDni.replace(/\D/g, '').slice(0, 8)
        : editRecentDni.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
    if (editRecentDocType === 'DNI' && !/^\d{8}$/.test(cleanDoc)) {
      onNotify?.('El DNI debe tener exactamente 8 dígitos.', 'err');
      return;
    }
    if (editRecentDocType !== 'DNI' && cleanDoc.length < 4) {
      onNotify?.('El número de documento debe tener entre 4 y 20 caracteres.', 'err');
      return;
    }
    const cleanName = editRecentName.replace(/\s+/g, ' ').trim().toUpperCase();
    if (cleanName.length < 3) return;
    setSavingRecentEdit(true);
    try {
      await onUpdateRecord(editingRecent.id, {
        documentType: editRecentDocType,
        dni: cleanDoc,
        fullName: cleanName,
        workerStatus: editRecentStatus,
        mode: editRecentMode,
        supervisorNote: editRecentNote.trim(),
      });
      if (editRecentDocType === 'DNI' && /^\d{8}$/.test(cleanDoc) && !cleanName.startsWith('PENDIENTE')) {
        await saveDniEverywhere(
          {
            dni: cleanDoc,
            nombres: cleanName,
            apellidoPaterno: '',
            apellidoMaterno: '',
            fullName: cleanName,
            source: 'manual',
            cachedAt: new Date().toISOString(),
          },
          isOnline
        ).catch(() => {});
      }
      setBanner((prev) =>
        prev && prev.recordId === editingRecent.id
          ? {
              ...prev,
              dni: cleanDoc,
              fullName: cleanName,
              pendingLookup: false,
              status: editRecentStatus,
              mode: editRecentMode,
            }
          : prev
      );
      setEditingRecent(null);
    } finally {
      setSavingRecentEdit(false);
    }
  };

  const bannerStyles = useMemo(() => {
    if (!banner) return null;
    switch (banner.status) {
      case 'LABORANDO':
        return {
          wrap: 'border-emerald-500 bg-emerald-600 text-white',
          sub: 'text-emerald-50',
          icon: <UserCheck className="h-8 w-8 shrink-0" />,
          badge: 'VERDE · TRABAJANDO',
        };
      case 'NUEVO':
        return {
          wrap: 'border-amber-500 bg-amber-400 text-slate-950',
          sub: 'text-slate-900/85',
          icon: <UserPlus className="h-8 w-8 shrink-0" />,
          badge: 'AMARILLO · PERSONAL NUEVO',
        };
      case 'CESADO':
        return {
          wrap: 'border-slate-950 bg-slate-950 text-white',
          sub: 'text-slate-300',
          icon: <UserMinus className="h-8 w-8 shrink-0 text-amber-400" />,
          badge: 'NEGRO · PERSONAL CESADO',
        };
      case 'NO_PERTENECE':
      default:
        return {
          wrap: 'border-red-700 bg-red-600 text-white',
          sub: 'text-red-50',
          icon: <AlertOctagon className="h-9 w-9 shrink-0" />,
          badge: 'ROJO · ALERTA DE SEGURIDAD',
        };
    }
  }, [banner]);

  const isViewingListToday = selectedListDate === todayStr;

  const recentToday = useMemo(() => {
    if (isViewingListToday) return busRecordsToday;
    return busRecordsAllDates
      .filter((r) => r.date === selectedListDate)
      .sort(
        (a, b) =>
          (b.time || '').localeCompare(a.time || '') ||
          (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
      );
  }, [isViewingListToday, busRecordsToday, busRecordsAllDates, selectedListDate]);

  return (
    <div className="space-y-4 min-w-0 overflow-x-clip">
      {/* Hero Card diferenciada: Cabina de Chofer (Ámbar) vs Gestión Empresarial (Esmeralda/Obsidiana) */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 text-white shadow-xl space-y-3 overflow-hidden min-w-0 md:backdrop-blur-md ${
          isDriverView
            ? 'border-amber-500/45 bg-gradient-to-br from-zinc-950 via-[#1c160b] to-black'
            : 'border-emerald-500/35 bg-gradient-to-br from-zinc-950 via-[#0d1915] to-black'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {!isDriverView && (
              <KronosLogoMark className="h-11 w-11 rounded-xl border border-emerald-500/50 bg-zinc-900 shadow-xs" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                <span
                  className={`text-xs font-extrabold uppercase tracking-wider shrink-0 ${
                    isDriverView ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {isDriverView ? 'Mi Bus' : 'Flota Empresa'}
                </span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span className="font-mono text-xs font-extrabold tracking-wider text-zinc-100 shrink-0">
                  {activeBus.plate}
                </span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <h1 className="truncate max-w-full text-sm sm:text-base font-extrabold text-white tracking-tight">
                  {activeBus.clientCompany}
                </h1>
              </div>
              <p className="text-xs text-zinc-400 truncate mt-1">
                {activeBus.route} · {activeBus.driverName} · {activeBus.shift}
              </p>
              {activeBus.shift === 'NOCHE' && todayStr !== getLocalYmd() && (
                <p className="mt-1 text-xs font-semibold text-amber-200">
                  Jornada turno noche · Fecha operativa {formatShortDmy(todayStr)}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
            <div className="flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-900/90 px-3 py-2 text-xs">
              <span className="text-zinc-400 font-medium">
                {isDriverView ? 'Pasajeros:' : 'En Garita:'}
              </span>
              <span className="font-mono font-extrabold text-zinc-100 tabular-nums">
                {stats.totalBoarded}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {(canManageBuses || canEditActiveBus) && (
                <>
                  {canManageBuses && (
                    <button
                      type="button"
                      onClick={onOpenNewBus}
                      className="min-h-[44px] inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold text-zinc-950 hover:bg-zinc-200 transition-colors whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{isDriverView ? 'Nuevo Bus' : 'Bus'}</span>
                    </button>
                  )}
                  {canEditActiveBus && (
                    <button
                      type="button"
                      onClick={() => onOpenEditBus(activeBus)}
                      className="min-h-[44px] inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800/90 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-700 transition-colors whitespace-nowrap"
                      title="Configurar nombre y datos del bus"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{isDriverView ? 'Editar Bus' : 'Editar'}</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Selector rápido de unidad */}
        {!isSingleBusScoped && buses.length > 1 && (
          <div className="flex items-center gap-2.5 border-t border-zinc-800 pt-2.5">
            <label htmlFor="active-bus-select" className="text-[11px] font-bold text-zinc-400 whitespace-nowrap">
              {isSingleBusScoped ? 'Unidad asignada:' : 'Cambiar bus:'}
            </label>
            <select
              id="active-bus-select"
              value={activeBus.id}
              disabled={busSelectionLocked || buses.length <= 1}
              onChange={(e) => onSelectBus(e.target.value)}
              className="min-h-[36px] flex-1 rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 text-xs font-semibold text-white focus:border-emerald-400 focus:outline-none disabled:opacity-75"
            >
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.plate} · {b.clientCompany} · {b.route} ({b.driverName})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Selector de Viaje del Día (Múltiples viajes por bus/día para reportes separados) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-400 mr-1">
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              <span>Viaje de hoy:</span>
            </span>
            {availableTrips.map((t) => {
              const selected = t === activeTripNumber;
              const lbl = (tripLabels[t] || '').trim();
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => onSelectTrip(t)}
                  className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                    selected
                      ? 'bg-amber-400 text-zinc-950 shadow-xs'
                      : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white'
                  }`}
                >
                  Viaje {t}{lbl ? ` · ${lbl}` : ''}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onCreateTrip}
              className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-extrabold text-emerald-300 hover:bg-emerald-500/25"
              title="Crear otro viaje en el mismo día con su propia Hoja de Garita y reporte"
            >
              <Plus className="h-3 w-3" />
              <span>Nuevo Viaje</span>
            </button>
          </div>

          {onUpdateTripLabel && (
            <input
              type="text"
              maxLength={40}
              value={tripLabels[activeTripNumber] || ''}
              onChange={(e) => onUpdateTripLabel(activeTripNumber, e.target.value)}
              placeholder={`Horario Viaje ${activeTripNumber} (ej. 06:00 - 14:00)`}
              aria-label={`Horario o nombre del Viaje ${activeTripNumber}`}
              className="min-h-[32px] w-full sm:w-56 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />
          )}
        </div>
      </div>

      {/* Barra fija superior del escáner: Subida / Bajada grande + estado de sincronización */}
      <div className="sticky top-[58px] z-20 rounded-2xl border border-zinc-300/90 bg-white/95 p-2 shadow-md backdrop-blur-md space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="grid grid-cols-2 gap-2 w-full sm:flex-1 min-w-0">
            {availableModes.map((m) => {
              const active = mode === m;
              const info = MODE_LABELS[m];
              const modeIcon =
                m === 'ingreso_manana' ? (
                  <UserCheck className="h-5 w-5 shrink-0" />
                ) : (
                  <Bus className="h-5 w-5 shrink-0" />
                );
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    unlockAudioContext();
                    setMode(m);
                  }}
                  title={info.desc}
                  className={`min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm sm:text-base font-extrabold transition-all active:scale-[0.98] min-w-0 ${
                    active
                      ? m === 'salida_bus'
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'bg-emerald-600 text-white shadow-sm'
                      : 'border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
                  }`}
                >
                  {modeIcon}
                  <span className="truncate">
                    {m === 'ingreso_manana' ? 'Subida' : 'Bajada'}
                  </span>
                </button>
              );
            })}
          </div>

          {canQuickAdjustStatus && (
            <button
              type="button"
              onClick={() => setShowScanOptions((prev) => !prev)}
              className={`min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors shrink-0 ${
                statusOverride !== 'AUTO'
                  ? statusOverride === 'NUEVO'
                    ? 'border-amber-400 bg-amber-100 text-amber-950'
                    : 'border-emerald-400 bg-emerald-100 text-emerald-950'
                  : 'border-zinc-300/80 bg-white text-zinc-800 hover:bg-zinc-100'
              }`}
              title="Más opciones de clasificación manual"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>
                {statusOverride === 'AUTO'
                  ? 'Más opciones'
                  : statusOverride === 'NUEVO'
                  ? 'Forzar: Nuevo'
                  : 'Forzar: Trabajando'}
              </span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${showScanOptions ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </div>

        {/* Barra en vivo: Sincronizados vs Pendientes + Botón Sincronizar ahora */}
        {(() => {
          const computedPending =
            pendingSyncCount ?? todayRecords.filter((r) => !r.syncedToCloud).length;
          const computedSynced =
            syncedCount ?? Math.max(0, todayRecords.length - computedPending);
          const hasPending = computedPending > 0;
          return (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs sm:text-sm font-bold ${
                !isOnline || hasPending
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-emerald-200 bg-emerald-50/90 text-emerald-950'
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
                <span>
                  {hasPending
                    ? `${computedPending} pendiente${computedPending > 1 ? 's' : ''} por subir`
                    : isOnline
                    ? 'Todo al día en la nube'
                    : 'Modo sin señal (guardado en celular)'}
                </span>
                <span className="text-xs font-semibold opacity-80">
                  · {computedSynced} guardado{computedSynced === 1 ? '' : 's'}
                </span>
              </div>
              {onSyncNow && (
                <button
                  type="button"
                  onClick={() => void onSyncNow()}
                  disabled={isSyncing}
                  className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-extrabold transition-colors shrink-0 ${
                    hasPending
                      ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400 shadow-xs'
                      : 'border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100'
                  } disabled:opacity-60`}
                >
                  <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Subiendo...' : 'Sincronizar ahora'}</span>
                </button>
              )}
            </div>
          );
        })()}
      </div>

      {/* Opciones avanzadas plegadas por defecto para mantener limpia la pantalla */}
      {canQuickAdjustStatus && showScanOptions && (
        <div className="rounded-xl border border-zinc-300/80 bg-white/95 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
          <span className="text-[11px] font-semibold text-zinc-600">
            Clasificación al escanear (opcional):
          </span>
          <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 gap-1">
            <button
              type="button"
              onClick={() => setStatusOverride('AUTO')}
              className={`min-h-[32px] rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                statusOverride === 'AUTO'
                  ? 'bg-zinc-900 text-white shadow-xs'
                  : 'text-zinc-700 hover:bg-white'
              }`}
            >
              Automático
            </button>
            <button
              type="button"
              onClick={() => setStatusOverride('NUEVO')}
              className={`min-h-[32px] rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                statusOverride === 'NUEVO'
                  ? 'bg-amber-400 text-zinc-950 shadow-xs'
                  : 'text-amber-800 hover:bg-amber-100'
              }`}
            >
              Nuevo
            </button>
            <button
              type="button"
              onClick={() => setStatusOverride('LABORANDO')}
              className={`min-h-[32px] rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                statusOverride === 'LABORANDO'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              Trabajando
            </button>
          </div>
        </div>
      )}

      {/* Resultado Visual Inmediato (Verde / Amarillo / Rojo / Sin Duplicados) */}
      {banner && bannerStyles && (
        <div
          className={`rounded-2xl border-2 p-4 sm:p-5 shadow-lg transition-all overflow-hidden min-w-0 ${
            banner.isDuplicate
              ? 'border-blue-500 bg-blue-950 text-white'
              : bannerStyles.wrap
          }`}
          role="alert"
        >
          <div className="flex items-start justify-between gap-3 min-w-0">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              {bannerStyles.icon}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-extrabold tracking-wide opacity-90 break-words">
                  {banner.isDuplicate ? 'CONTROL ANTI-DUPLICADOS' : bannerStyles.badge} · {banner.time}
                </div>
                <h2 className="mt-1 text-lg sm:text-xl font-extrabold leading-tight break-words">
                  {banner.fullName}
                </h2>
                <p className="mt-0.5 font-mono text-sm font-semibold">DNI: {banner.dni}</p>
                <p
                  className={`mt-2 text-sm font-bold break-words ${
                    banner.isDuplicate ? 'text-blue-200' : bannerStyles.sub
                  }`}
                >
                  {banner.message}
                </p>
                <p
                  className={`text-xs break-words ${
                    banner.isDuplicate ? 'text-blue-100' : bannerStyles.sub
                  }`}
                >
                  {banner.subMessage}
                </p>
                {!isDriverView && (
                  <div
                    className={`mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium ${
                      banner.isDuplicate ? 'text-blue-200' : bannerStyles.sub
                    }`}
                  >
                    <Database className="h-3.5 w-3.5 shrink-0" />
                    <span>{banner.tokenInfo}</span>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                banner.isDuplicate
                  ? triggerDuplicateFeedback()
                  : triggerScanFeedback(banner.status, banner.mode)
              }
              className="rounded-xl bg-black/20 p-2.5 hover:bg-black/30 transition-colors shrink-0"
              title="Repetir sonido de alerta"
            >
              <Volume2 className="h-5 w-5" />
            </button>
          </div>

          {banner.pendingLookup && banner.recordId && onUpdateRecord && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/15 pt-3">
              <button
                type="button"
                onClick={() => {
                  const target = busRecordsToday.find((r) => r.id === banner.recordId);
                  if (!target) return;
                  setEditingRecent(target);
                  setEditRecentDocType(target.documentType || 'DNI');
                  setEditRecentDni(target.dni);
                  setEditRecentName('');
                  setEditRecentStatus(target.workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO');
                  setEditRecentMode(target.mode === 'salida_bus' ? 'salida_bus' : 'ingreso_manana');
                  setEditRecentNote(target.supervisorNote || '');
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-zinc-800"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Escribir nombre ahora</span>
              </button>
            </div>
          )}

          {/* Cambio manual instantáneo entre Nuevo y Trabajando (solo Empresa / Supervisor) */}
          {canQuickAdjustStatus &&
            banner.recordId &&
            (banner.status === 'NUEVO' || banner.status === 'LABORANDO') && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-black/15 pt-3">
              <span className="text-xs font-bold opacity-90">Ajuste rápido manual:</span>
              {banner.status !== 'NUEVO' && (
                <button
                  type="button"
                  onClick={() => handleQuickBannerToggle('NUEVO')}
                  className="min-h-[38px] rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 shadow-xs hover:bg-amber-300"
                >
                  Cambiar a Nuevo (Amarillo)
                </button>
              )}
              {banner.status !== 'LABORANDO' && (
                <button
                  type="button"
                  onClick={() => handleQuickBannerToggle('LABORANDO')}
                  className="min-h-[38px] rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
                >
                  Cambiar a Trabajando (Verde)
                </button>
              )}
            </div>
          )}

          {!isDriverView && (banner.status === 'NO_PERTENECE' || banner.status === 'CESADO') && (() => {
            const alertText = encodeURIComponent(
              `*ALERTA CRÍTICA KRONOS*\nEmpresa: ${activeBus.clientCompany}\nEvento: ${banner.message}\nDNI: ${banner.dni}\nPersona: ${banner.fullName}\nHora: ${banner.time} (${todayStr})\nUnidad: ${activeBus.plate} · Conductor: ${activeBus.driverName}\nRuta: ${activeBus.route}\nDetalle: ${banner.subMessage}`
            );
            const fmt = (raw: string) => {
              const d = raw.replace(/\D/g, '');
              return d.length === 9 && d.startsWith('9') ? `51${d}` : d;
            };
            const ownerDigits = fmt(sheetConfig.whatsappOwnerPhone);
            const adminDigits = fmt(sheetConfig.whatsappAdminPhone);

            return (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/25 pt-3">
                <a
                  href={
                    ownerDigits
                      ? `https://wa.me/${ownerDigits}?text=${alertText}`
                      : `https://wa.me/?text=${alertText}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-xs hover:bg-slate-100 transition-colors"
                >
                  <MessageCircle className="h-4 w-4 text-emerald-600" />
                  <span>
                    {ownerDigits
                      ? 'Enviar Alerta WhatsApp a Dueña'
                      : 'Enviar Alerta Crítica por WhatsApp'}
                  </span>
                </a>
                {adminDigits && (
                  <a
                    href={`https://wa.me/${adminDigits}?text=${alertText}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-black/25 px-3.5 py-2 text-xs font-bold text-white hover:bg-black/35 transition-colors"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Alertar a Encargado</span>
                  </a>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Modal inline de registro manual único */}
      {manualPrompt && (
        <form
          onSubmit={handleManualSave}
          className="rounded-2xl border-2 border-blue-600 bg-blue-50/70 p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Registrar DNI {manualPrompt.dni} por primera vez
              </h3>
              <p className="text-xs text-slate-600">
                {isDriverView
                  ? 'Escribe los apellidos y nombres una sola vez para guardarlo en tu lista.'
                  : manualPrompt.errorHint ||
                    'Ingresa los apellidos y nombres una sola vez; quedará guardado en caché para no gastar tokens nunca más.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setManualPrompt(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              Cancelar
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="sm:col-span-2 block">
              <span className="text-xs font-semibold text-slate-700">
                Apellidos y Nombres Completos
              </span>
              <input
                type="text"
                required
                autoFocus
                placeholder="Ej. PEREZ GOMEZ JUAN CARLOS"
                value={manualFullName}
                onChange={(e) => setManualFullName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm uppercase text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Estado Inicial</span>
              <select
                value={manualStatus}
                onChange={(e) => setManualStatus(e.target.value as 'NUEVO' | 'LABORANDO')}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="NUEVO">NUEVO (Amarillo)</option>
                <option value="LABORANDO">TRABAJANDO (Verde)</option>
              </select>
            </label>
          </div>

          <button
            type="submit"
            className="min-h-[44px] w-full rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 transition-colors"
          >
            Guardar en Caché y Registrar Embarque
          </button>
        </form>
      )}

      {/* Aviso breve de Privacidad (Ley N° 29733) en el primer uso del escáner */}
      {!ley29733Ack && (
        <div
          role="region"
          aria-label="Aviso de privacidad Ley 29733"
          className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-4 shadow-sm space-y-2.5 text-slate-900"
        >
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold text-slate-950">
                Protección de datos de pasajeros (Ley N° 29733)
              </h3>
              <p className="text-sm leading-relaxed text-slate-800">
                Al escanear el DNI, KRONOS solo guarda el número de DNI, nombre, hora de abordaje y una huella segura SHA-256. No almacenamos fotos del documento ni el texto bruto del código de barras.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={acknowledgeLey29733}
              className="min-h-[48px] rounded-xl bg-emerald-700 px-4 py-2 text-sm font-extrabold text-white hover:bg-emerald-800 transition-colors"
            >
              Entendido, continuar
            </button>
            {onOpenPrivacyPolicy && (
              <button
                type="button"
                onClick={onOpenPrivacyPolicy}
                className="min-h-[48px] rounded-xl border border-emerald-700/40 bg-white px-4 py-2 text-sm font-bold text-emerald-900 hover:bg-emerald-100/70 transition-colors"
              >
                Ver Política (Ley 29733)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Barra de Escáner Bluetooth HID + Cuota APISPERU */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 shadow-2xs">
        <BluetoothHidCapture
          enabled={!manualPrompt && !editingRecent && !showDirectManualForm}
          onScan={(raw) => {
            void handleScanOrSubmit(raw, {scanSource: 'bluetooth_hid'});
          }}
          label="Escáner listo"
          compact
        />

        <div className="flex flex-wrap items-center gap-2">
          {!isDriverView && quotaInfo && (
            <span
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1 font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                quotaInfo.globalBlocked || quotaInfo.userBlocked
                  ? 'border-red-300 bg-red-50 text-red-800'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
              title="Consultas APISPERU usadas en el periodo actual"
            >
              <Database className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>Consultas: {quotaInfo.used} de {quotaInfo.limit}</span>
            </span>
          )}
          {scannerMode === 'bluetooth' && (
            <button
              type="button"
              onClick={() => setShowCameraInBtMode((v) => !v)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 transition-colors"
            >
              <Camera className="h-4 w-4" />
              <span>{showCameraInBtMode ? 'Ocultar cámara' : 'Usar cámara'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Área principal en 2 columnas en Desktop: Escáner + Otras formas + Resumen */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {scannerMode === 'bluetooth' && !showCameraInBtMode ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-white/95 p-6 text-center shadow-xs space-y-2.5 min-h-[220px]">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">
                Modo Escáner Bluetooth 2D Activo
              </h3>
              <p className="max-w-sm text-sm text-slate-600">
                Apunta tu lector Bluetooth al código del DNI. Los escaneos entran automáticamente sin abrir el teclado virtual.
              </p>
              <button
                type="button"
                onClick={() => setShowCameraInBtMode(true)}
                className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100"
              >
                <Camera className="h-4 w-4" />
                <span>Abrir cámara de apoyo</span>
              </button>
            </div>
          ) : (
            <BarcodeScanner
              onDniDetected={(dni, rawText) =>
                handleScanOrSubmit(rawText || dni, {scanSource: 'camera_pdf417'})
              }
              onOpenOtherModes={() => {
                setShowOtherModes(true);
                setTimeout(() => inputRef.current?.focus(), 100);
              }}
            />
          )}
        </div>

        <div className="lg:col-span-5 flex flex-col gap-3.5">
          <OtherRegisterModes
            open={showOtherModes}
            onToggleOpen={() => setShowOtherModes((v) => !v)}
            isDriverView={isDriverView}
            dniInput={dniInput}
            onDniInputChange={setDniInput}
            onSubmitDni={(e) => {
              e.preventDefault();
              if (dniInput.trim()) void handleScanOrSubmit(dniInput, {scanSource: 'manual_dni'});
            }}
            inputRef={inputRef}
            isLookingUp={isLookingUp}
            voiceStatusMsg={voiceStatusMsg}
            onVoiceResult={handleVoiceDniCommand}
            onVoiceError={(msg) => setVoiceStatusMsg(msg)}
            showDirectManualForm={showDirectManualForm}
            onToggleDirectManualForm={() => setShowDirectManualForm((v) => !v)}
            directManualDocType={directManualDocType}
            directManualDni={directManualDni}
            directManualName={directManualName}
            directManualStatus={directManualStatus}
            directManualNote={directManualNote}
            activeBusPlate={activeBus.plate}
            activeTripNumber={activeTripNumber}
            onDirectManualDocTypeChange={handleDirectManualDocTypeChange}
            onDirectManualDniChange={handleDirectManualDniChange}
            onDirectManualNameChange={setDirectManualName}
            onDirectManualStatusChange={setDirectManualStatus}
            onDirectManualNoteChange={setDirectManualNote}
            onDirectManualSubmit={handleDirectManualSubmit}
          />

          {/* Resumen compacto del día por Bus y Viaje */}
          <div className="rounded-2xl border border-zinc-300/80 bg-white/95 p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-zinc-600">
              <span>
                Resumen Hoy · {activeBus.plate} · Viaje {activeTripNumber}
                {activeTripLabel ? ` (${activeTripLabel})` : ''}
              </span>
              {stats.alertas > 0 && (
                <span className="text-red-600 tabular-nums">
                  {stats.alertas} Alerta{stats.alertas > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-zinc-100/90 p-2 border border-zinc-200/80">
                <div className="font-mono text-lg font-extrabold tabular-nums text-zinc-900">
                  {stats.totalBoarded}
                </div>
                <div className="text-xs font-semibold text-zinc-600">En Garita</div>
              </div>
              <div className="rounded-xl bg-zinc-100/90 p-2 border border-zinc-200/80">
                <div className="font-mono text-lg font-extrabold tabular-nums text-emerald-700">
                  {stats.laborando}
                </div>
                <div className="text-xs font-semibold text-zinc-600">Activos</div>
              </div>
              <div className="rounded-xl bg-zinc-100/90 p-2 border border-zinc-200/80">
                <div className="font-mono text-lg font-extrabold tabular-nums text-amber-700">
                  {stats.nuevo}
                </div>
                <div className="text-xs font-semibold text-zinc-600">Nuevos</div>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenGarita}
              className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-zinc-50 px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100 transition-colors"
            >
              <FileText className="h-4 w-4 text-zinc-700" />
              <span>
                Hoja de Garita Viaje {activeTripNumber} ({stats.totalBoarded}) · PDF / Excel
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Lista de hoy e Historial de 14 días — Acordeón suave persistido + Editar / Anular / Deshacer */}
      <RegisterRecentScansSection
        recentToday={recentToday}
        activeBusPlate={activeBus.plate}
        activeTripNumber={activeTripNumber}
        isDriverView={isDriverView}
        recentScansOpen={recentScansOpen}
        onToggleAccordion={toggleRecentScansAccordion}
        todayStr={todayStr}
        selectedListDate={selectedListDate}
        historyDateOptions={historyDateOptions}
        onSelectListDate={setSelectedListDate}
        canQuickAdjustStatus={isViewingListToday || !isDriverView ? canQuickAdjustStatus : false}
        onQuickChangeStatus={onQuickChangeStatus}
        onUpdateRecord={isViewingListToday || !isDriverView ? onUpdateRecord : undefined}
        onToggleVoidRecord={isViewingListToday || !isDriverView ? onToggleVoidRecord : undefined}
        onDeleteRecord={isViewingListToday || !isDriverView ? onDeleteRecord : undefined}
        onRequestConfirm={onRequestConfirm}
        editingRecent={editingRecent}
        onOpenEditModal={(rec) => {
          setEditingRecent(rec);
          setEditRecentDocType(rec.documentType || 'DNI');
          setEditRecentDni(rec.dni);
          setEditRecentName(rec.fullName);
          setEditRecentStatus(rec.workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO');
          setEditRecentMode(rec.mode === 'salida_bus' ? 'salida_bus' : 'ingreso_manana');
          setEditRecentNote(rec.supervisorNote || '');
        }}
        onCloseEditModal={() => setEditingRecent(null)}
        editRecentDocType={editRecentDocType}
        onEditRecentDocTypeChange={(val) => {
          setEditRecentDocType(val);
          if (val === 'DNI') {
            setEditRecentDni((prev) => prev.replace(/\D/g, '').slice(0, 8));
          }
        }}
        editRecentDni={editRecentDni}
        onEditRecentDniChange={(val) => {
          if (editRecentDocType === 'DNI') {
            setEditRecentDni(val.replace(/\D/g, '').slice(0, 8));
          } else {
            setEditRecentDni(val.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20));
          }
        }}
        editRecentName={editRecentName}
        onEditRecentNameChange={setEditRecentName}
        editRecentMode={editRecentMode}
        onEditRecentModeChange={setEditRecentMode}
        editRecentStatus={editRecentStatus}
        onEditRecentStatusChange={setEditRecentStatus}
        editRecentNote={editRecentNote}
        onEditRecentNoteChange={setEditRecentNote}
        savingRecentEdit={savingRecentEdit}
        onSaveRecentEdit={handleSaveRecentEdit}
      />

      {/* Pantalla completa 1.5s al escanear + barra de Deshacer por 5s */}
      <ScanResultFeedback
        flash={scanFlash}
        undo={undoScan}
        undoLoading={undoingRecord}
        onDismissFlash={() => setScanFlash(null)}
        onUndoScan={handleUndoScan}
        onDismissUndo={() => setUndoScan(null)}
      />

      {/* Trueno Rojo en Toda la Pantalla para Pasajero No Correspondiente / Cesado */}
      <ThunderAlertOverlay
        alert={thunderAlert}
        whatsappOwnerPhone={sheetConfig.whatsappOwnerPhone}
        hideWhatsapp={isDriverView}
        onReplayThunder={() => {
          if (thunderAlert) {
            triggerScanFeedback(thunderAlert.status, 'salida_bus');
          }
        }}
        onDismiss={() => setThunderAlert(null)}
      />
    </div>
  );
};
