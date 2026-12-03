import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileSpreadsheet,
  History,
  KeyRound,
  Lock,
  Plus,
  Search,
  Send,
  Trash2,
  Unlock,
  UserPlus,
  X,
} from 'lucide-react';
import {saveDniEverywhere} from '../services/dniResolver';
import {getCachedDniLocal} from '../services/offlineDb';
import {EXCEL_MIME_TYPE, exportHistoryToExcel, getHistoryExcelFilename} from '../services/pdfExport';
import type {
  BusUnit,
  DailyRecord,
  PendingConfirmation,
  RosterMember,
  UserRole,
} from '../types';
import {apiUrl} from '../utils/appUrls';

interface ControlTabProps {
  role: UserRole;
  canEditRoster?: boolean;
  canEditRecords?: boolean;
  isSingleBusScoped?: boolean;
  unlockedPinLevel?: 'none' | 'chofer' | 'admin';
  onPinUnlockChange?: (level: 'none' | 'chofer' | 'admin') => void;
  buses: BusUnit[];
  activeBus: BusUnit;
  records: DailyRecord[];
  roster: RosterMember[];
  todayStr: string;
  activeTripNumber?: number;
  tripLabels?: Record<number, string>;
  onAddManualRecord?: (record: DailyRecord, newRosterMember?: RosterMember) => Promise<void>;
  onUpdateRecord?: (
    recordId: string,
    updates: {
      fullName: string;
      workerStatus: 'NUEVO' | 'LABORANDO';
      mode: 'ingreso_manana' | 'salida_bus';
      supervisorNote?: string;
    }
  ) => Promise<void>;
  onDeleteRecord: (id: string) => Promise<void>;
  onQuickChangeStatus: (
    recordId: string,
    dni: string,
    nextStatus: 'NUEVO' | 'LABORANDO'
  ) => Promise<void>;
  onSaveRosterMember: (member: RosterMember) => Promise<void>;
  onDeleteRosterMember: (dni: string) => Promise<void>;
  onRequestConfirm: (conf: PendingConfirmation) => void;
  isAuthenticatedDriver?: boolean;
}

type HistoryPreset = '15d' | '30d' | '90d' | '180d' | '365d' | 'custom';

function addDaysToYmd(ymd: string, deltaDays: number): string {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return ymd;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function formatDayChip(ymd: string, todayStr: string): {top: string; bottom: string} {
  if (ymd === todayStr) {
    return {top: 'Hoy', bottom: ymd.slice(5).split('-').reverse().join('/')};
  }
  const yesterdayStr = addDaysToYmd(todayStr, -1);
  if (ymd === yesterdayStr) {
    return {top: 'Ayer', bottom: ymd.slice(5).split('-').reverse().join('/')};
  }
  const parsed = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return {top: ymd, bottom: ''};
  }
  const weekday = new Intl.DateTimeFormat('es-PE', {weekday: 'short', timeZone: 'UTC'})
    .format(parsed)
    .replace('.', '');
  const dayMonth = new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(parsed);
  return {
    top: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    bottom: dayMonth,
  };
}

function formatFullDayTitle(ymd: string, todayStr: string): string {
  const parsed = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return ymd;
  const formatted = new Intl.DateTimeFormat('es-PE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
  const capitalized = formatted.charAt(0).toUpperCase() + formatted.slice(1);
  return ymd === todayStr ? `Hoy · ${capitalized}` : capitalized;
}

function modeLabel(mode: DailyRecord['mode']): string {
  if (mode === 'ingreso_manana') return 'Ingreso Mañana';
  if (mode === 'salida_bus') return 'Salida Bus';
  return 'Registro';
}

export const ControlTab: React.FC<ControlTabProps> = ({
  role,
  canEditRoster = true,
  canEditRecords,
  isSingleBusScoped = false,
  unlockedPinLevel = 'none',
  onPinUnlockChange,
  buses,
  activeBus,
  records,
  roster,
  todayStr,
  activeTripNumber = 1,
  tripLabels = {},
  onAddManualRecord,
  onUpdateRecord,
  onDeleteRecord,
  onQuickChangeStatus,
  onSaveRosterMember,
  onDeleteRosterMember,
  onRequestConfirm,
  isAuthenticatedDriver = false,
}) => {
  const [subTab, setSubTab] = useState<'diario' | 'historico' | 'padron'>('diario');
  const [fleetScope, setFleetScope] = useState<'active' | 'all'>('active');
  const [dateFilter, setDateFilter] = useState(todayStr);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('TODOS');
  const [tripFilter, setTripFilter] = useState<'ALL' | number>('ALL');

  // Rango histórico (por defecto últimos 15 días, configurable hasta 1 año / 365 días)
  const oneYearAgoStr = useMemo(() => addDaysToYmd(todayStr, -365), [todayStr]);
  const [historyPreset, setHistoryPreset] = useState<HistoryPreset>('15d');
  const [historyFrom, setHistoryFrom] = useState<string>(() => addDaysToYmd(todayStr, -14));
  const [historyTo, setHistoryTo] = useState<string>(todayStr);
  const [spotlightDate, setSpotlightDate] = useState<string | null>(null);
  const [collapsedDays, setCollapsedDays] = useState<Record<string, boolean>>({});

  // Mantener la fecha diaria e histórica sincronizada al cruzar medianoche o turno noche
  const prevTodayRef = useRef(todayStr);
  useEffect(() => {
    if (prevTodayRef.current !== todayStr) {
      const prevToday = prevTodayRef.current;
      setDateFilter((curr) => (curr === prevToday ? todayStr : curr));
      setHistoryTo((curr) => (curr === prevToday ? todayStr : curr));
      setHistoryFrom((curr) =>
        curr === addDaysToYmd(prevToday, -14) ? addDaysToYmd(todayStr, -14) : curr
      );
      prevTodayRef.current = todayStr;
    }
  }, [todayStr]);

  // Claves de acceso: Chofer (solo su bus) vs Dueña/Supervisor (acceso a todo)
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [adminPinConfigured, setAdminPinConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    fetch(apiUrl('/api/pin/meta'))
      .then((r) => (r.ok ? r.json() : null))
      .then((d: {adminPinConfigured?: boolean} | null) => {
        if (d && typeof d.adminPinConfigured === 'boolean') {
          setAdminPinConfigured(d.adminPinConfigured);
        }
      })
      .catch(() => {});
  }, []);

  const isPadronUnlocked = unlockedPinLevel === 'admin';
  const canEditDailyRecords = Boolean(canEditRecords ?? (canEditRoster || isPadronUnlocked));
  const effectiveFleetScope: 'active' | 'all' = isSingleBusScoped ? 'active' : fleetScope;
  const effectiveSubTab: 'diario' | 'historico' | 'padron' =
    subTab === 'padron' && !(canEditRoster || isPadronUnlocked) ? 'diario' : subTab;

  // Agregar pasajero manualmente al bus desde Control
  const [showAddPassenger, setShowAddPassenger] = useState(false);
  const [addPaxDni, setAddPaxDni] = useState('');
  const [addPaxName, setAddPaxName] = useState('');
  const [addPaxStatus, setAddPaxStatus] = useState<'NUEVO' | 'LABORANDO'>('LABORANDO');
  const [addPaxMode, setAddPaxMode] = useState<'ingreso_manana' | 'salida_bus'>('ingreso_manana');
  const [addPaxTrip, setAddPaxTrip] = useState<number>(activeTripNumber || 1);
  const [addPaxNote, setAddPaxNote] = useState('');
  const [addPaxError, setAddPaxError] = useState<string | null>(null);
  const [savingManualPax, setSavingManualPax] = useState(false);

  // Editar un registro existente de pasajero
  const [editingRecord, setEditingRecord] = useState<DailyRecord | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editStatus, setEditStatus] = useState<'NUEVO' | 'LABORANDO'>('LABORANDO');
  const [editMode, setEditMode] = useState<'ingreso_manana' | 'salida_bus'>('ingreso_manana');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Nuevo trabajador manual en el padrón
  const [newDni, setNewDni] = useState('');
  const [newName, setNewName] = useState('');
  const [newStatus, setNewStatus] = useState<RosterMember['status']>('LABORANDO');
  const [newRoute, setNewRoute] = useState(activeBus.route);
  const [newPhone, setNewPhone] = useState('');

  const activeBusIdSet = useMemo(() => new Set(buses.map((b) => b.id)), [buses]);

  const scopedByBusRecords = useMemo(() => {
    return records.filter((r) => {
      if (effectiveFleetScope === 'active') {
        const matchesBus = r.busId
          ? r.busId === activeBus.id
          : r.plate.toUpperCase() === activeBus.plate.toUpperCase();
        if (!matchesBus) return false;
      }
      return true;
    });
  }, [records, effectiveFleetScope, activeBus]);

  const availableTrips = useMemo(() => {
    const nums = new Set<number>([1]);
    for (const r of scopedByBusRecords) {
      if (r.tripNumber && r.tripNumber >= 1) {
        nums.add(r.tripNumber);
      }
    }
    return [...nums].sort((a, b) => a - b);
  }, [scopedByBusRecords]);

  // Hasta 15 días recientes que ya tienen registros (más Hoy para acceso rápido)
  const recentRegisteredDays = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        total: number;
        nuevos: number;
        alerts: number;
        uniqueDnis: Set<string>;
      }
    >();

    for (const r of scopedByBusRecords) {
      if (!r.date || r.date < oneYearAgoStr || r.date > todayStr) continue;
      let entry = map.get(r.date);
      if (!entry) {
        entry = {
          date: r.date,
          total: 0,
          nuevos: 0,
          alerts: 0,
          uniqueDnis: new Set<string>(),
        };
        map.set(r.date, entry);
      }
      entry.total += 1;
      entry.uniqueDnis.add(r.dni);
      if (r.workerStatus === 'NUEVO') entry.nuevos += 1;
      if (r.workerStatus === 'NO_PERTENECE' || r.workerStatus === 'CESADO') {
        entry.alerts += 1;
      }
    }

    if (!map.has(todayStr)) {
      map.set(todayStr, {
        date: todayStr,
        total: 0,
        nuevos: 0,
        alerts: 0,
        uniqueDnis: new Set<string>(),
      });
    }

    return [...map.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 15)
      .map((item) => ({
        date: item.date,
        total: item.total,
        uniqueCount: item.uniqueDnis.size,
        nuevos: item.nuevos,
        alerts: item.alerts,
      }));
  }, [scopedByBusRecords, oneYearAgoStr, todayStr]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedByBusRecords.filter((r) => {
      if (dateFilter && r.date !== dateFilter) return false;
      if (tripFilter !== 'ALL' && (r.tripNumber ?? 1) !== tripFilter) return false;
      if (statusFilter !== 'TODOS' && r.workerStatus !== statusFilter) {
        return false;
      }
      if (q && !r.dni.includes(q) && !r.fullName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [scopedByBusRecords, dateFilter, tripFilter, statusFilter, search]);

  const effectiveHistoryFrom = historyFrom < oneYearAgoStr ? oneYearAgoStr : historyFrom;
  const effectiveHistoryTo = historyTo > todayStr ? todayStr : historyTo;

  const filteredHistoryRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minD = effectiveHistoryFrom <= effectiveHistoryTo ? effectiveHistoryFrom : effectiveHistoryTo;
    const maxD = effectiveHistoryFrom <= effectiveHistoryTo ? effectiveHistoryTo : effectiveHistoryFrom;

    return scopedByBusRecords.filter((r) => {
      if (!r.date) return false;
      if (spotlightDate) {
        if (r.date !== spotlightDate) return false;
      } else {
        if (r.date < minD || r.date > maxD) return false;
      }
      if (tripFilter !== 'ALL' && (r.tripNumber ?? 1) !== tripFilter) return false;
      if (statusFilter !== 'TODOS' && r.workerStatus !== statusFilter) {
        return false;
      }
      if (q && !r.dni.includes(q) && !r.fullName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [
    scopedByBusRecords,
    effectiveHistoryFrom,
    effectiveHistoryTo,
    spotlightDate,
    tripFilter,
    statusFilter,
    search,
  ]);

  const groupedHistoryDays = useMemo(() => {
    const byDate = new Map<
      string,
      {
        date: string;
        items: DailyRecord[];
        ingresos: number;
        salidas: number;
        nuevos: number;
      }
    >();

    for (const r of filteredHistoryRecords) {
      let bucket = byDate.get(r.date);
      if (!bucket) {
        bucket = {
          date: r.date,
          items: [],
          ingresos: 0,
          salidas: 0,
          nuevos: 0,
        };
        byDate.set(r.date, bucket);
      }
      bucket.items.push(r);
      if (r.mode === 'ingreso_manana') bucket.ingresos += 1;
      if (r.mode === 'salida_bus') bucket.salidas += 1;
      if (r.workerStatus === 'NUEVO') bucket.nuevos += 1;
    }

    return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [filteredHistoryRecords]);

  const historySummary = useMemo(() => {
    const uniqueDnis = new Set<string>();
    let nuevos = 0;
    let alerts = 0;
    for (const r of filteredHistoryRecords) {
      uniqueDnis.add(r.dni);
      if (r.workerStatus === 'NUEVO') nuevos += 1;
      if (r.workerStatus === 'NO_PERTENECE' || r.workerStatus === 'CESADO') {
        alerts += 1;
      }
    }
    return {
      daysCount: groupedHistoryDays.length,
      totalRecords: filteredHistoryRecords.length,
      uniquePax: uniqueDnis.size,
      nuevos,
      alerts,
    };
  }, [filteredHistoryRecords, groupedHistoryDays.length]);

  const applyHistoryPreset = (preset: HistoryPreset) => {
    setHistoryPreset(preset);
    setSpotlightDate(null);
    if (preset === 'custom') return;
    setHistoryTo(todayStr);
    const offset =
      preset === '15d'
        ? -14
        : preset === '30d'
        ? -29
        : preset === '90d'
        ? -89
        : preset === '180d'
        ? -179
        : -365;
    setHistoryFrom(addDaysToYmd(todayStr, offset));
  };

  const handleHistoryFromChange = (val: string) => {
    const clamped = val < oneYearAgoStr ? oneYearAgoStr : val > todayStr ? todayStr : val;
    setHistoryPreset('custom');
    setSpotlightDate(null);
    setHistoryFrom(clamped);
    if (clamped > historyTo) {
      setHistoryTo(clamped);
    }
  };

  const handleHistoryToChange = (val: string) => {
    const clamped = val < oneYearAgoStr ? oneYearAgoStr : val > todayStr ? todayStr : val;
    setHistoryPreset('custom');
    setSpotlightDate(null);
    setHistoryTo(clamped);
    if (clamped < historyFrom) {
      setHistoryFrom(clamped);
    }
  };

  const handleExportHistoryExcel = async () => {
    if (filteredHistoryRecords.length === 0) return;
    const scopeLabel = effectiveFleetScope === 'active' ? activeBus.plate : 'FLOTA';
    await exportHistoryToExcel(filteredHistoryRecords, scopeLabel, effectiveHistoryFrom, effectiveHistoryTo);
  };

  const handleShareHistoryExcel = async () => {
    if (filteredHistoryRecords.length === 0) return;
    const scopeLabel = effectiveFleetScope === 'active' ? activeBus.plate : 'FLOTA';
    const blob = await exportHistoryToExcel(
      filteredHistoryRecords,
      scopeLabel,
      effectiveHistoryFrom,
      effectiveHistoryTo,
      {returnBlob: true}
    );
    const filename = getHistoryExcelFilename(scopeLabel, effectiveHistoryFrom, effectiveHistoryTo);
    if (blob && typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        const xlsFile = new File([blob], filename, {type: EXCEL_MIME_TYPE});
        const navShare = navigator as Navigator & {
          canShare?: (data: ShareData) => boolean;
          share: (data: ShareData) => Promise<void>;
        };
        if (!navShare.canShare || navShare.canShare({files: [xlsFile]})) {
          await navShare.share({
            title: `Control KRONOS (${scopeLabel})`,
            text: `Histórico Excel KRONOS del ${effectiveHistoryFrom} al ${effectiveHistoryTo}`,
            files: [xlsFile],
          });
          return;
        }
      } catch {
        // Fallback a descarga directa
      }
    }
    await exportHistoryToExcel(filteredHistoryRecords, scopeLabel, effectiveHistoryFrom, effectiveHistoryTo);
  };

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...roster]
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .filter((m) => {
        if (statusFilter !== 'TODOS' && statusFilter !== 'NO_PERTENECE') {
          if (m.status !== statusFilter) return false;
        }
        if (q && !m.dni.includes(q) && !m.fullName.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
  }, [roster, search, statusFilter]);

  const handleVerifyPin = async (e: React.FormEvent, requiredLevel: 'any' | 'admin') => {
    e.preventDefault();
    setPinError(null);
    setVerifyingPin(true);
    try {
      const res = await fetch(apiUrl('/api/pin/verify'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          pin: pinInput,
          requiredLevel,
          busId: activeBus.id,
        }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        accessLevel?: 'none' | 'chofer' | 'admin';
        pinNotConfigured?: boolean;
        error?: string;
      };
      if (data.valid && data.accessLevel && data.accessLevel !== 'none') {
        onPinUnlockChange?.(data.accessLevel);
        setPinInput('');
      } else if (data.pinNotConfigured) {
        setPinError(
          data.error ||
            'El PIN maestro no está configurado en el servidor (KRONOS_SHEET_EDIT_PIN). Inicia sesión con tu cuenta autorizada.'
        );
      } else {
        setPinError(
          requiredLevel === 'admin'
            ? 'Clave incorrecta. Se requiere la Clave Maestra de Dueña / Supervisor.'
            : `Clave incorrecta. Usa la Clave de Conductor de ${activeBus.plate} o la Clave de Dueña / Supervisor.`
        );
      }
    } catch {
      setPinError(
        'Sin conexión para validar la clave con el servidor. Conéctate a internet o inicia sesión con tu cuenta.'
      );
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleAddPaxDniChange = async (raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 8);
    setAddPaxDni(clean);
    setAddPaxError(null);
    if (clean.length === 8) {
      const fromRoster = roster.find((m) => m.dni === clean);
      if (fromRoster) {
        setAddPaxName(fromRoster.fullName);
        setAddPaxStatus(fromRoster.status === 'NUEVO' ? 'NUEVO' : 'LABORANDO');
        return;
      }
      const cached = await getCachedDniLocal(clean).catch(() => undefined);
      if (cached?.fullName) {
        setAddPaxName(cached.fullName);
      }
    }
  };

  const handleSubmitManualPassenger = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddManualRecord) return;
    setAddPaxError(null);
    const cleanDni = addPaxDni.trim();
    const cleanName = addPaxName.replace(/\s+/g, ' ').trim().toUpperCase();
    if (!/^\d{8}$/.test(cleanDni)) {
      setAddPaxError('Ingresa un DNI válido de 8 dígitos.');
      return;
    }
    if (cleanName.length < 4) {
      setAddPaxError('Ingresa los apellidos y nombres completos del pasajero.');
      return;
    }
    const targetDate = dateFilter || todayStr;
    const targetTrip = Math.max(1, addPaxTrip || 1);
    const duplicate = records.find((r) => {
      const sameBus = r.busId
        ? r.busId === activeBus.id
        : r.plate.toUpperCase() === activeBus.plate.toUpperCase();
      return (
        sameBus &&
        r.date === targetDate &&
        (r.tripNumber ?? 1) === targetTrip &&
        r.dni === cleanDni &&
        r.mode === addPaxMode &&
        r.workerStatus !== 'NO_PERTENECE'
      );
    });
    if (duplicate) {
      setAddPaxError(
        `El DNI ${cleanDni} (${duplicate.fullName}) ya está registrado en Viaje ${targetTrip} (${modeLabel(addPaxMode)}).`
      );
      return;
    }

    setSavingManualPax(true);
    try {
      const isOnlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
      await saveDniEverywhere(
        {
          dni: cleanDni,
          nombres: cleanName,
          apellidoPaterno: '',
          apellidoMaterno: '',
          fullName: cleanName,
          source: 'manual',
          cachedAt: new Date().toISOString(),
        },
        isOnlineNow
      ).catch(() => {});

      const now = new Date();
      const timeStr = now.toTimeString().slice(0, 8);
      const existingRoster = roster.find((m) => m.dni === cleanDni);
      const record: DailyRecord = {
        id: `${targetDate}_${timeStr}_${cleanDni}_${Math.random().toString(36).slice(2, 6)}`,
        busId: activeBus.id,
        date: targetDate,
        time: timeStr,
        mode: addPaxMode,
        dni: cleanDni,
        fullName: cleanName,
        workerStatus: addPaxStatus,
        route: existingRoster?.route || activeBus.route,
        plate: activeBus.plate,
        driverName: activeBus.driverName,
        company: activeBus.clientCompany,
        supervisorNote: addPaxNote.trim() || 'Agregado manualmente',
        tripNumber: targetTrip,
        tripLabel: tripLabels[targetTrip]?.trim() || undefined,
        syncedToSheets: false,
        tokenSpent: false,
      };
      const newMember: RosterMember = {
        ...(existingRoster || {
          dni: cleanDni,
          fullName: cleanName,
          route: activeBus.route,
          company: activeBus.clientCompany,
          firstSeenAt: targetDate,
          source: 'manual' as const,
        }),
        fullName: cleanName,
        status: addPaxStatus,
        lastSeenAt: targetDate,
      };
      await onAddManualRecord(record, newMember);
      setAddPaxDni('');
      setAddPaxName('');
      setAddPaxNote('');
      setShowAddPassenger(false);
    } finally {
      setSavingManualPax(false);
    }
  };

  const openEditRecordModal = (rec: DailyRecord) => {
    setEditingRecord(rec);
    setEditFullName(rec.fullName);
    setEditStatus(rec.workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO');
    setEditMode(rec.mode === 'salida_bus' ? 'salida_bus' : 'ingreso_manana');
    setEditNote(rec.supervisorNote || '');
  };

  const handleSaveEditRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord || !onUpdateRecord) return;
    const cleanName = editFullName.replace(/\s+/g, ' ').trim().toUpperCase();
    if (cleanName.length < 3) return;
    setSavingEdit(true);
    try {
      await onUpdateRecord(editingRecord.id, {
        fullName: cleanName,
        workerStatus: editStatus,
        mode: editMode,
        supervisorNote: editNote.trim(),
      });
      setEditingRecord(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDni = newDni.trim();
    const cleanName = newName.replace(/\s+/g, ' ').trim().toUpperCase();
    if (!/^\d{8}$/.test(cleanDni) || cleanName.length < 3) return;

    await onSaveRosterMember({
      dni: cleanDni,
      fullName: cleanName,
      status: newStatus,
      route: newRoute.trim() || activeBus.route,
      company: activeBus.clientCompany,
      phone: newPhone.trim(),
      firstSeenAt: todayStr,
      source: 'manual',
    });

    setNewDni('');
    setNewName('');
    setNewPhone('');
  };

  const statusBadgeClass = (status: string) => {
    switch (status) {
      case 'LABORANDO':
        return 'bg-emerald-600 text-white';
      case 'NUEVO':
        return 'bg-amber-400 text-slate-950';
      case 'CESADO':
        return 'bg-slate-950 text-white';
      case 'NO_PERTENECE':
      default:
        return 'bg-red-600 text-white';
    }
  };

  const statusLabel = (status: string) => {
    if (status === 'LABORANDO') return 'TRABAJANDO';
    return status.replace('_', ' ');
  };

  return (
    <div className="space-y-4 min-w-0 overflow-hidden">
      {/* Barra superior de Control */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-xs overflow-hidden min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 min-w-0">
          <div
            className={`grid w-full gap-1 rounded-xl bg-slate-900 p-1 sm:inline-flex sm:w-auto min-w-0 ${
              canEditRoster || isPadronUnlocked ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <button
              type="button"
              onClick={() => setSubTab('diario')}
              className={`min-h-[40px] sm:flex-initial rounded-lg px-2 py-1.5 text-[11px] sm:text-xs font-extrabold transition-colors sm:px-4 text-center leading-tight ${
                effectiveSubTab === 'diario'
                  ? 'bg-emerald-500 text-slate-950 shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {isAuthenticatedDriver ? `Hoy / Por Día (${filteredRecords.length})` : `Control (${filteredRecords.length})`}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('historico')}
              className={`min-h-[40px] sm:flex-initial inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs font-extrabold transition-colors sm:px-4 text-center leading-tight ${
                effectiveSubTab === 'historico'
                  ? 'bg-emerald-500 text-slate-950 shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <History className="h-3.5 w-3.5 shrink-0" />
              <span>{isAuthenticatedDriver ? 'Historial' : 'Histórico'}</span>
            </button>
            {(canEditRoster || isPadronUnlocked) && (
              <button
                type="button"
                onClick={() => setSubTab('padron')}
                className={`min-h-[40px] sm:flex-initial inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs font-extrabold transition-colors sm:px-4 text-center leading-tight ${
                  effectiveSubTab === 'padron'
                    ? 'bg-emerald-500 text-slate-950 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {isPadronUnlocked ? (
                  <Unlock className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>Padrón ({roster.length})</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {effectiveSubTab === 'diario' && canEditDailyRecords && onAddManualRecord && (
              <button
                type="button"
                onClick={() => {
                  setAddPaxTrip(
                    tripFilter !== 'ALL' ? tripFilter : activeTripNumber || 1
                  );
                  setShowAddPassenger((v) => !v);
                  setAddPaxError(null);
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700 transition-colors shadow-xs"
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span>{showAddPassenger ? 'Cerrar Manual' : 'Agregar Pasajero'}</span>
              </button>
            )}
            {effectiveSubTab !== 'padron' && (
              isSingleBusScoped ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white">
                  <Lock className="h-3.5 w-3.5 text-amber-400" />
                  <span>Solo Bus {activeBus.plate}</span>
                </span>
              ) : buses.length > 1 ? (
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setFleetScope('active')}
                    className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-bold ${
                      effectiveFleetScope === 'active'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Bus {activeBus.plate}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFleetScope('all')}
                    className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-bold ${
                      effectiveFleetScope === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todos ({buses.length})
                  </button>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white">
                  <span>Bus {activeBus.plate}</span>
                </span>
              )
            )}
          </div>
        </div>

        {/* Buscador y Filtros */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className={effectiveSubTab === 'diario' ? 'relative sm:col-span-4' : 'relative sm:col-span-5'}>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por DNI o apellidos y nombres..."
              className="min-h-[42px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {effectiveSubTab === 'diario' && (
            <div className="sm:col-span-3 flex items-center gap-1.5">
              <input
                type="date"
                min={oneYearAgoStr}
                max={todayStr}
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              {dateFilter !== todayStr && (
                <button
                  type="button"
                  onClick={() => setDateFilter(todayStr)}
                  className="min-h-[42px] rounded-xl border border-blue-200 bg-blue-50 px-2.5 text-xs font-bold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                >
                  Hoy
                </button>
              )}
            </div>
          )}

          {effectiveSubTab !== 'padron' && (
            <div className={effectiveSubTab === 'diario' ? 'sm:col-span-2' : 'sm:col-span-3'}>
              <select
                value={tripFilter === 'ALL' ? 'ALL' : String(tripFilter)}
                onChange={(e) =>
                  setTripFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
                aria-label="Filtrar por viaje del día"
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="ALL">Todos los viajes</option>
                {availableTrips.map((t) => (
                  <option key={t} value={t}>
                    Viaje {t}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div
            className={
              effectiveSubTab === 'diario'
                ? 'sm:col-span-3'
                : effectiveSubTab === 'historico'
                ? 'sm:col-span-4'
                : 'sm:col-span-7'
            }
          >
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="TODOS">Todos los estados</option>
              <option value="LABORANDO">Verde · Trabajando / Laborando</option>
              <option value="NUEVO">Amarillo · Personal Nuevo</option>
              {effectiveSubTab !== 'padron' && (
                <option value="NO_PERTENECE">Rojo · No Pertenece</option>
              )}
            </select>
          </div>
        </div>

        {/* Scroll horizontal rápido de los últimos 15 días con registros (solo Creador) */}
        {!isAuthenticatedDriver && effectiveSubTab === 'diario' && recentRegisteredDays.length > 0 && (
          <div className="mt-3.5 border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-500">
              <span className="inline-flex items-center gap-1.5 uppercase tracking-wide">
                <Calendar className="h-3.5 w-3.5 text-blue-700" />
                <span>Días registrados (scroll últimos 15 días)</span>
              </span>
              <button
                type="button"
                onClick={() => setSubTab('historico')}
                className="text-blue-700 hover:underline"
              >
                Filtrar hasta 1 año →
              </button>
            </div>
            <div className="flex items-stretch gap-2 overflow-x-auto pb-1.5 snap-x">
              {recentRegisteredDays.map((d) => {
                const selected = dateFilter === d.date;
                const {top, bottom} = formatDayChip(d.date, todayStr);
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => setDateFilter(d.date)}
                    className={`snap-start shrink-0 min-w-[96px] rounded-xl border px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'border-blue-700 bg-blue-700 text-white shadow-xs'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300 hover:bg-blue-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase">{top}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                          selected
                            ? 'bg-white/20 text-white'
                            : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        {d.total}
                      </span>
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] font-medium ${
                        selected ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {bottom}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* VISTA 1: CONTROL DIARIO */}
      {effectiveSubTab === 'diario' && (
        <div className="space-y-3">
          {showAddPassenger && canEditDailyRecords && onAddManualRecord && (
            <form
              onSubmit={handleSubmitManualPassenger}
              className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/70 p-4 space-y-3 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Agregar Pasajero Manualmente · Bus {activeBus.plate}
                  </h3>
                  <p className="text-xs text-slate-600">
                    Digita el DNI (si ya subió antes se autocompleta) y sus datos para añadirlo al viaje sin usar cámara.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddPassenger(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-slate-900"
                  aria-label="Cerrar formulario manual"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {addPaxError && (
                <div className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                  {addPaxError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 items-end">
                <label className="sm:col-span-3 block">
                  <span className="text-[11px] font-bold text-slate-700">DNI (8 dígitos)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    required
                    value={addPaxDni}
                    onChange={(e) => {
                      void handleAddPaxDniChange(e.target.value);
                    }}
                    placeholder="71234567"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </label>

                <label className="sm:col-span-5 block">
                  <span className="text-[11px] font-bold text-slate-700">
                    Apellidos y Nombres Completos
                  </span>
                  <input
                    type="text"
                    required
                    value={addPaxName}
                    onChange={(e) => setAddPaxName(e.target.value)}
                    placeholder="PEREZ GOMEZ JUAN CARLOS"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm uppercase text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </label>

                <label className="sm:col-span-2 block">
                  <span className="text-[11px] font-bold text-slate-700">Modo</span>
                  <select
                    value={addPaxMode}
                    onChange={(e) =>
                      setAddPaxMode(e.target.value as 'ingreso_manana' | 'salida_bus')
                    }
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="ingreso_manana">Ingreso (Subida)</option>
                    <option value="salida_bus">Salida Bus</option>
                  </select>
                </label>

                <label className="sm:col-span-2 block">
                  <span className="text-[11px] font-bold text-slate-700">Estado</span>
                  <select
                    value={addPaxStatus}
                    onChange={(e) =>
                      setAddPaxStatus(e.target.value as 'NUEVO' | 'LABORANDO')
                    }
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="LABORANDO">Trabajando</option>
                    <option value="NUEVO">Nuevo</option>
                  </select>
                </label>

                <label className="sm:col-span-3 block">
                  <span className="text-[11px] font-bold text-slate-700">Viaje del día</span>
                  <select
                    value={addPaxTrip}
                    onChange={(e) => setAddPaxTrip(Number(e.target.value))}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    {availableTrips.map((t) => (
                      <option key={t} value={t}>
                        Viaje {t}
                        {tripLabels[t]?.trim() ? ` · ${tripLabels[t].trim()}` : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sm:col-span-6 block">
                  <span className="text-[11px] font-bold text-slate-700">
                    Nota / Paradero (opcional)
                  </span>
                  <input
                    type="text"
                    maxLength={120}
                    value={addPaxNote}
                    onChange={(e) => setAddPaxNote(e.target.value)}
                    placeholder="Ej. Subió en paradero plaza / cambio manual"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </label>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={savingManualPax}
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{savingManualPax ? 'Guardando...' : 'Guardar Pasajero'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}
          {/* Barra de Clave Matriz (solo vistas sin sesión de chofer o modo Creador) */}
          {!isAuthenticatedDriver && (isSingleBusScoped ? (
            unlockedPinLevel === 'none' ? (
              <form
                onSubmit={(e) => handleVerifyPin(e, 'any')}
                className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 text-xs text-amber-950">
                  <KeyRound className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    <strong>Modo Conductor ({activeBus.plate} · Solo Lectura):</strong> tus escaneos llegan al instante al Dueño.
                    Solo el Dueño o Supervisor puede desbloquear edición con su clave.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="Clave..."
                    className="min-h-[38px] w-28 rounded-lg border border-amber-300 bg-white px-3 text-center font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={verifyingPin || !pinInput.trim()}
                    className="min-h-[38px] rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {verifyingPin ? '...' : 'Desbloquear'}
                  </button>
                </div>
                {pinError && <p className="w-full text-xs font-semibold text-red-600">{pinError}</p>}
              </form>
            ) : (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-emerald-900">
                  {unlockedPinLevel === 'admin'
                    ? `Edición Desbloqueada (Dueño / Supervisor): bus ${activeBus.plate} en Tiempo Real`
                    : `Solo Lectura · Conductor: bus ${activeBus.plate} en Tiempo Real (sin edición)`}
                </span>
                <button
                  type="button"
                  onClick={() => onPinUnlockChange?.('none')}
                  className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  Bloquear Clave
                </button>
              </div>
            )
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Tiempo Real · Conductor → Dueño</span>
                </span>
                <span className="text-slate-600">
                  Unidad activa: <strong>{activeBus.plate}</strong> ({activeBus.clientCompany})
                </span>
              </div>
            </div>
          ))}

          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {filteredRecords.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-slate-700">
                  No hay registros para mostrar en esta fecha o filtro
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Los escaneos que realices en la pestaña Registro aparecerán aquí en tiempo real.
                </p>
              </div>
            ) : (
              <>
                {/* Vista Móvil (Tarjetas sin scroll horizontal) */}
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredRecords.map((rec) => (
                    <div key={rec.id} className="p-3.5 space-y-2.5 min-w-0">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-slate-900 leading-snug break-words">
                            {rec.fullName}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                            <span className="font-mono font-bold tabular-nums text-slate-800">
                              DNI {rec.dni}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{rec.time}</span>
                          </div>
                        </div>

                        {(rec.workerStatus === 'NUEVO' || rec.workerStatus === 'LABORANDO') &&
                        canEditDailyRecords ? (
                          <select
                            value={rec.workerStatus}
                            onChange={(e) =>
                              onQuickChangeStatus(
                                rec.id,
                                rec.dni,
                                e.target.value as 'NUEVO' | 'LABORANDO'
                              )
                            }
                            aria-label={`Cambiar estado de ${rec.fullName}`}
                            className={`min-h-[36px] shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${statusBadgeClass(
                              rec.workerStatus
                            )}`}
                          >
                            <option value="LABORANDO">TRABAJANDO</option>
                            <option value="NUEVO">NUEVO</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-block shrink-0 rounded-md px-2.5 py-1 text-[11px] font-bold ${statusBadgeClass(
                              rec.workerStatus
                            )}`}
                          >
                            {statusLabel(rec.workerStatus)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-slate-600 min-w-0">
                          <span className="font-semibold text-slate-800">
                            {modeLabel(rec.mode)}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono font-semibold text-slate-800">
                            Viaje {rec.tripNumber ?? 1}
                            {rec.tripLabel ? ` (${rec.tripLabel})` : ''}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono font-semibold">{rec.plate}</span>
                          {!isAuthenticatedDriver && rec.busId && !activeBusIdSet.has(rec.busId) && (
                            <span className="ml-1.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                              Bus eliminado (Histórico)
                            </span>
                          )}
                          <span aria-hidden="true"> · </span>
                          <span>{rec.company}</span>
                          {rec.supervisorNote && (
                            <span className="block text-[11px] text-slate-500 mt-0.5">
                              {rec.supervisorNote}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!isAuthenticatedDriver && (
                            <span
                              className={
                                rec.syncedToCloud
                                  ? 'font-semibold text-emerald-700'
                                  : 'font-semibold text-amber-700'
                              }
                            >
                              {rec.syncedToCloud ? 'Nube OK' : 'Local'}
                            </span>
                          )}
                          {canEditDailyRecords && (
                            <div className="flex items-center gap-1.5">
                              {onUpdateRecord && (
                                <button
                                  type="button"
                                  onClick={() => openEditRecordModal(rec)}
                                  className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                                  title="Editar pasajero"
                                >
                                  <Edit3 className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  onRequestConfirm({
                                    title: 'Eliminar registro del control local',
                                    description: `¿Seguro que deseas eliminar el registro de ${rec.fullName} (DNI ${rec.dni})?`,
                                    confirmLabel: 'Eliminar',
                                    destructive: true,
                                    onConfirm: () => onDeleteRecord(rec.id),
                                  })
                                }
                                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600"
                                title="Eliminar registro"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Vista Tablet / Escritorio */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Hora</th>
                        <th className="px-4 py-3">DNI</th>
                        <th className="px-4 py-3">Nombres Completos</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-4 py-3">Modo</th>
                        <th className="px-4 py-3">Empresa / Bus / Ruta</th>
                        {!isAuthenticatedDriver && <th className="px-4 py-3 text-right">Sync</th>}
                        {canEditDailyRecords && (
                          <th className="px-4 py-3 text-right">Acción</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRecords.map((rec) => (
                        <tr key={rec.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                            {rec.time}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-bold tabular-nums text-slate-900 whitespace-nowrap">
                            {rec.dni}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900 min-w-[190px]">
                            {rec.fullName}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {(rec.workerStatus === 'NUEVO' || rec.workerStatus === 'LABORANDO') &&
                            canEditDailyRecords ? (
                              <select
                                value={rec.workerStatus}
                                onChange={(e) =>
                                  onQuickChangeStatus(
                                    rec.id,
                                    rec.dni,
                                    e.target.value as 'NUEVO' | 'LABORANDO'
                                  )
                                }
                                aria-label={`Cambiar estado de ${rec.fullName}`}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${statusBadgeClass(
                                  rec.workerStatus
                                )}`}
                              >
                                <option value="LABORANDO">TRABAJANDO (Verde)</option>
                                <option value="NUEVO">NUEVO (Amarillo)</option>
                              </select>
                            ) : (
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${statusBadgeClass(
                                  rec.workerStatus
                                )}`}
                              >
                                {statusLabel(rec.workerStatus)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            <div className="font-semibold">
                              {modeLabel(rec.mode)}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-600">
                              Viaje {rec.tripNumber ?? 1}
                              {rec.tripLabel ? ` · ${rec.tripLabel}` : ''}
                            </div>
                            {rec.supervisorNote && (
                              <div className="text-[11px] text-slate-500">{rec.supervisorNote}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                            <div className="font-semibold text-slate-800">{rec.company}</div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-semibold">{rec.plate}</span>
                              <span>· {rec.route}</span>
                              {!isAuthenticatedDriver && rec.busId && !activeBusIdSet.has(rec.busId) && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                  Bus eliminado
                                </span>
                              )}
                            </div>
                          </td>
                          {!isAuthenticatedDriver && (
                            <td className="px-4 py-3 text-right text-xs whitespace-nowrap">
                              <span
                                className={
                                  rec.syncedToCloud
                                    ? 'font-semibold text-emerald-700'
                                    : 'font-semibold text-amber-700'
                                }
                              >
                                {rec.syncedToCloud ? 'Nube OK' : 'Local'}
                              </span>
                            </td>
                          )}
                          {canEditDailyRecords && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1">
                                {onUpdateRecord && (
                                  <button
                                    type="button"
                                    onClick={() => openEditRecordModal(rec)}
                                    className="rounded-lg p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700"
                                    title="Editar pasajero"
                                  >
                                    <Edit3 className="h-4 w-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onRequestConfirm({
                                      title: 'Eliminar registro del control local',
                                      description: `¿Seguro que deseas eliminar el registro de ${rec.fullName} (DNI ${rec.dni})?`,
                                      confirmLabel: 'Eliminar',
                                      destructive: true,
                                      onConfirm: () => onDeleteRecord(rec.id),
                                    })
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  title="Eliminar registro"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* VISTA 2: REGISTRO HISTÓRICO (SCROLL DE 15 DÍAS + FILTRO HASTA 1 AÑO) */}
      {effectiveSubTab === 'historico' && (
        <div className="space-y-4">
          {/* Panel de Rango de Fechas hasta 1 Año + Acciones */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isAuthenticatedDriver
                    ? `Historial de Pasajeros (${effectiveHistoryFrom} al ${effectiveHistoryTo})`
                    : `Histórico de Asistencia (${effectiveHistoryFrom} al ${effectiveHistoryTo})`}
                </h3>
                {!isAuthenticatedDriver && (
                  <p className="text-xs text-slate-500">
                    Desliza los días ya registrados (hasta 15 días) o filtra por cualquier rango de fechas hasta 1 año atrás ({oneYearAgoStr}).
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportHistoryExcel}
                  disabled={filteredHistoryRecords.length === 0}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Descargar Excel</span>
                </button>

                {!isAuthenticatedDriver && (
                  <button
                    type="button"
                    onClick={handleShareHistoryExcel}
                    disabled={filteredHistoryRecords.length === 0}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Enviar Excel</span>
                  </button>
                )}
              </div>
            </div>

            {/* Botones rápidos de rango */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(isAuthenticatedDriver
                ? ([
                    {id: '15d', label: '15 días'},
                    {id: '30d', label: '30 días'},
                    {id: '365d', label: 'Todo (1 año)'},
                  ] as const)
                : ([
                    {id: '15d', label: 'Últimos 15 días'},
                    {id: '30d', label: '30 días'},
                    {id: '90d', label: '3 meses'},
                    {id: '180d', label: '6 meses'},
                    {id: '365d', label: '1 Año (365 días)'},
                  ] as const)
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyHistoryPreset(p.id)}
                  className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-bold transition-colors ${
                    historyPreset === p.id && !spotlightDate
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              {spotlightDate && (
                <button
                  type="button"
                  onClick={() => setSpotlightDate(null)}
                  className="min-h-[34px] rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100"
                >
                  Viendo solo {spotlightDate} · Mostrar todo
                </button>
              )}
            </div>

            {/* Selectores Desde / Hasta (límite 1 año) */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4 items-end">
              <label className="block">
                <span className="text-[11px] font-bold text-slate-600">Desde (máx. 1 año atrás)</span>
                <input
                  type="date"
                  min={oneYearAgoStr}
                  max={todayStr}
                  value={effectiveHistoryFrom}
                  onChange={(e) => handleHistoryFromChange(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-bold text-slate-600">Hasta</span>
                <input
                  type="date"
                  min={oneYearAgoStr}
                  max={todayStr}
                  value={effectiveHistoryTo}
                  onChange={(e) => handleHistoryToChange(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Días</div>
                  <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                    {historySummary.daysCount}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Registros</div>
                  <div className="font-mono text-sm font-extrabold text-blue-700 tabular-nums">
                    {historySummary.totalRecords}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Personas</div>
                  <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                    {historySummary.uniquePax}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Nuevos/Obs</div>
                  <div className="font-mono text-sm font-extrabold text-amber-700 tabular-nums">
                    {historySummary.nuevos + historySummary.alerts}
                  </div>
                </div>
              </div>
            </div>

            {/* Scroll horizontal de tarjetas de los últimos 15 días registrados (solo Creador) */}
            {!isAuthenticatedDriver && (
              <div className="border-t border-slate-100 pt-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-blue-700" />
                    <span>Scroll de Días Registrados (hasta 15 días recientes)</span>
                  </span>
                  <span className="text-slate-400">Toca un día para enfocarlo</span>
                </div>
                <div className="flex items-stretch gap-2.5 overflow-x-auto pb-2 snap-x">
                  {recentRegisteredDays.map((d) => {
                    const isSpot = spotlightDate === d.date;
                    const {top, bottom} = formatDayChip(d.date, todayStr);
                    return (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => setSpotlightDate((prev) => (prev === d.date ? null : d.date))}
                        className={`snap-start shrink-0 min-w-[128px] rounded-xl border p-2.5 text-left transition-all ${
                          isSpot
                            ? 'border-blue-700 bg-blue-700 text-white shadow-sm'
                            : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300 hover:bg-blue-50/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold uppercase">{top}</span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                              isSpot
                                ? 'bg-white/20 text-white'
                                : 'bg-white text-slate-900 border border-slate-200'
                            }`}
                          >
                            {d.total} reg.
                          </span>
                        </div>
                        <div
                          className={`mt-0.5 text-[11px] font-semibold ${
                            isSpot ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {bottom}
                        </div>
                        <div
                          className={`mt-1.5 flex items-center gap-2 text-[10px] font-bold ${
                            isSpot ? 'text-blue-50' : 'text-slate-600'
                          }`}
                        >
                          <span>{d.uniqueCount} pax</span>
                          {d.nuevos > 0 && (
                            <span className={isSpot ? 'text-amber-200' : 'text-amber-700'}>
                              · {d.nuevos} nuevo(s)
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Lista Histórica Scrolleable agrupada por día */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {groupedHistoryDays.length === 0 ? (
              <div className="p-10 text-center space-y-1.5">
                <p className="text-sm font-semibold text-slate-700">
                  No hay registros históricos en el rango seleccionado
                </p>
                <p className="text-xs text-slate-500">
                  Prueba ampliando el rango de fechas (hasta 1 año) o verifica el filtro seleccionado.
                </p>
              </div>
            ) : (
              <div className="max-h-[600px] overflow-y-auto divide-y divide-slate-200">
                {groupedHistoryDays.map((group) => {
                  const isCollapsed = Boolean(collapsedDays[group.date]);
                  return (
                    <div key={group.date} className="bg-white">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedDays((prev) => ({
                            ...prev,
                            [group.date]: !prev[group.date],
                          }))
                        }
                        className="sticky top-0 z-10 w-full flex flex-wrap items-center justify-between gap-2 bg-slate-100/95 backdrop-blur-xs px-4 py-2.5 text-left hover:bg-slate-200/70 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Calendar className="h-4 w-4 text-blue-700 shrink-0" />
                          <span className="text-xs font-extrabold text-slate-900 sm:text-sm">
                            {formatFullDayTitle(group.date, todayStr)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                          <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-slate-800 font-mono tabular-nums">
                            {group.items.length} reg.
                          </span>
                          {group.nuevos > 0 && (
                            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-900">
                              {group.nuevos} Nuevo(s)
                            </span>
                          )}
                          {isCollapsed ? (
                            <ChevronDown className="h-4 w-4 text-slate-500" />
                          ) : (
                            <ChevronUp className="h-4 w-4 text-slate-500" />
                          )}
                        </div>
                      </button>

                      {!isCollapsed && (
                        <div className="divide-y divide-slate-100">
                          {group.items.map((rec) => (
                            <div
                              key={rec.id}
                              className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                                    {rec.time}
                                  </span>
                                  <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                                    {rec.dni}
                                  </span>
                                  <span className="text-xs font-bold text-slate-900 sm:text-sm">
                                    {rec.fullName}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600">
                                  <span className="font-semibold text-slate-800">
                                    {modeLabel(rec.mode)}
                                  </span>
                                  {' · '}
                                  <span className="font-semibold text-slate-800">
                                    Viaje {rec.tripNumber ?? 1}
                                    {rec.tripLabel ? ` (${rec.tripLabel})` : ''}
                                  </span>
                                  {' · '}
                                  <span className="font-mono font-semibold">{rec.plate}</span>
                                  {' · '}
                                  <span>{rec.company}</span>
                                  {rec.supervisorNote && (
                                    <span className="text-slate-500"> · {rec.supervisorNote}</span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {(rec.workerStatus === 'NUEVO' ||
                                  rec.workerStatus === 'LABORANDO') &&
                                canEditDailyRecords ? (
                                  <select
                                    value={rec.workerStatus}
                                    onChange={(e) =>
                                      onQuickChangeStatus(
                                        rec.id,
                                        rec.dni,
                                        e.target.value as 'NUEVO' | 'LABORANDO'
                                      )
                                    }
                                    aria-label={`Cambiar estado histórico de ${rec.fullName}`}
                                    className={`min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer ${statusBadgeClass(
                                      rec.workerStatus
                                    )}`}
                                  >
                                    <option value="LABORANDO">TRABAJANDO</option>
                                    <option value="NUEVO">NUEVO</option>
                                  </select>
                                ) : (
                                  <span
                                    className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${statusBadgeClass(
                                      rec.workerStatus
                                    )}`}
                                  >
                                    {statusLabel(rec.workerStatus)}
                                  </span>
                                )}

                                {!isAuthenticatedDriver && (
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      rec.syncedToCloud ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {rec.syncedToCloud ? 'Nube' : 'Local'}
                                  </span>
                                )}

                                {canEditDailyRecords && (
                                  <div className="inline-flex items-center gap-1">
                                    {onUpdateRecord && (
                                      <button
                                        type="button"
                                        onClick={() => openEditRecordModal(rec)}
                                        className="rounded-lg p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700"
                                        title="Editar pasajero"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onRequestConfirm({
                                          title: 'Eliminar registro histórico',
                                          description: `¿Eliminar el registro de ${rec.fullName} (${rec.date} ${rec.time})?`,
                                          confirmLabel: 'Eliminar',
                                          destructive: true,
                                          onConfirm: () => onDeleteRecord(rec.id),
                                        })
                                      }
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                      title="Eliminar registro"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VISTA 2: PADRÓN MANUAL CON CLAVE MAESTRA (DUEÑA Y SUPERVISOR) */}
      {effectiveSubTab === 'padron' && (
        <div className="space-y-4">
          {!isPadronUnlocked ? (
            <form
              onSubmit={(e) => handleVerifyPin(e, 'admin')}
              className="rounded-2xl border border-slate-200 bg-white p-6 max-w-lg mx-auto text-center space-y-4"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white">
                <KeyRound className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Padrón Maestro — Clave Matriz del Dueño (Acceso Total)
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {adminPinConfigured === false
                    ? 'Desbloqueo por PIN deshabilitado: aún no se ha configurado un PIN maestro en el servidor (KRONOS_SHEET_EDIT_PIN). Inicia sesión como Empresa o Creador para administrar el padrón.'
                    : 'Ingresa la Clave Maestra configurada en el servidor para editar el padrón (Trabajando / Nuevo) en tiempo real.'}
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Ingresa Clave Matriz..."
                  className="min-h-[46px] flex-1 rounded-xl border border-slate-300 px-4 text-center font-mono text-base tracking-widest focus:border-blue-700 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={verifyingPin || !pinInput.trim()}
                  className="min-h-[46px] rounded-xl bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {verifyingPin ? 'Validando...' : 'Desbloquear'}
                </button>
              </div>

              {pinError && <p className="text-xs font-semibold text-red-600">{pinError}</p>}
            </form>
          ) : (
            <>
              {/* Barra de acciones con Padrón Desbloqueado */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-emerald-800">
                    EDICIÓN MANUAL DESBLOQUEADA ({role.toUpperCase()})
                  </div>
                  <p className="text-xs text-emerald-700">
                    Cambia estados entre Trabajando (Verde) o Nuevo (Amarillo) en tiempo real.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPinUnlockChange?.('none')}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Bloquear
                  </button>
                </div>
              </div>

              {/* Formulario rápido para agregar personal manualmente */}
              <form
                onSubmit={handleAddMember}
                className="rounded-2xl border border-slate-200 bg-white p-4 grid grid-cols-1 gap-3 sm:grid-cols-12 items-end"
              >
                <label className="sm:col-span-2 block">
                  <span className="text-xs font-semibold text-slate-600">DNI (8 dígitos)</span>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    value={newDni}
                    onChange={(e) => setNewDni(e.target.value.replace(/\D/g, ''))}
                    placeholder="71234567"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </label>
                <label className="sm:col-span-4 block">
                  <span className="text-xs font-semibold text-slate-600">Apellidos y Nombres</span>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="APELLIDOS Y NOMBRES"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </label>
                <label className="sm:col-span-2 block">
                  <span className="text-xs font-semibold text-slate-600">Estado</span>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as RosterMember['status'])}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="LABORANDO">TRABAJANDO (Verde)</option>
                    <option value="NUEVO">NUEVO (Amarillo)</option>
                  </select>
                </label>
                <label className="sm:col-span-2 block">
                  <span className="text-xs font-semibold text-slate-600">Ruta</span>
                  <input
                    type="text"
                    value={newRoute}
                    onChange={(e) => setNewRoute(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </label>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Agregar</span>
                  </button>
                </div>
              </form>
            </>
          )}

          {/* Tabla del Padrón */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {filteredRoster.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-slate-700">Padrón de personal vacío</p>
                <p className="mt-1 text-xs text-slate-500">
                  Al escanear DNIs nuevos o agregar trabajadores manualmente, el padrón se actualizará en tiempo real.
                </p>
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredRoster.map((m) => (
                    <div key={m.dni} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900">{m.fullName}</div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            <span className="font-mono font-bold tabular-nums text-slate-800">
                              DNI {m.dni}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{m.route}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono tabular-nums">{m.firstSeenAt}</span>
                          </div>
                        </div>

                        {isPadronUnlocked ? (
                          <select
                            value={m.status}
                            onChange={(e) =>
                              onSaveRosterMember({
                                ...m,
                                status: e.target.value as RosterMember['status'],
                              })
                            }
                            className={`min-h-[36px] shrink-0 rounded-lg px-2 py-1 text-xs font-bold ${statusBadgeClass(
                              m.status
                            )}`}
                          >
                            <option value="LABORANDO">TRABAJANDO</option>
                            <option value="NUEVO">NUEVO</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-block shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold ${statusBadgeClass(
                              m.status
                            )}`}
                          >
                            {statusLabel(m.status)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">DNI</th>
                        <th className="px-4 py-3">Nombres Completos</th>
                        <th className="px-4 py-3">Estado Laboral</th>
                        <th className="px-4 py-3">Ruta</th>
                        <th className="px-4 py-3">Primer Registro</th>
                        {isPadronUnlocked && <th className="px-4 py-3 text-right">Acción</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRoster.map((m) => (
                        <tr key={m.dni} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-mono text-xs font-bold tabular-nums text-slate-900">
                            {m.dni}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">{m.fullName}</td>
                          <td className="px-4 py-3">
                            {isPadronUnlocked ? (
                              <select
                                value={m.status}
                                onChange={(e) =>
                                  onSaveRosterMember({
                                    ...m,
                                    status: e.target.value as RosterMember['status'],
                                  })
                                }
                                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${statusBadgeClass(
                                  m.status
                                )}`}
                              >
                                <option value="LABORANDO">TRABAJANDO (Verde)</option>
                                <option value="NUEVO">NUEVO (Amarillo)</option>
                              </select>
                            ) : (
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${statusBadgeClass(
                                  m.status
                                )}`}
                              >
                                {statusLabel(m.status)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">{m.route}</td>
                          <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500">
                            {m.firstSeenAt}
                          </td>
                          {isPadronUnlocked && (
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  onRequestConfirm({
                                    title: 'Eliminar trabajador del padrón',
                                    description: `¿Eliminar a ${m.fullName} (DNI ${m.dni}) del padrón local?`,
                                    confirmLabel: 'Eliminar',
                                    destructive: true,
                                    onConfirm: () => onDeleteRosterMember(m.dni),
                                  })
                                }
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal de Edición Manual de Pasajero */}
      {editingRecord && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveEditRecord}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Editar Pasajero en Bus
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  DNI {editingRecord.dni} · {editingRecord.plate} · Viaje{' '}
                  {editingRecord.tripNumber ?? 1}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Cerrar edición"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">Apellidos y Nombres</span>
              <input
                type="text"
                required
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm uppercase text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-xs font-bold text-slate-700">Modo</span>
                <select
                  value={editMode}
                  onChange={(e) =>
                    setEditMode(e.target.value as 'ingreso_manana' | 'salida_bus')
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="ingreso_manana">Ingreso (Subida)</option>
                  <option value="salida_bus">Salida Bus</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-bold text-slate-700">Estado</span>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'NUEVO' | 'LABORANDO')}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="LABORANDO">TRABAJANDO (Verde)</option>
                  <option value="NUEVO">NUEVO (Amarillo)</option>
                </select>
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">
                Nota / Paradero (opcional)
              </span>
              <input
                type="text"
                maxLength={140}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="Ej. Corregido manualmente por conductor"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <p className="text-[11px] text-slate-500">
              Si el número de DNI fue digitado mal, elimina este registro y vuelve a agregarlo con el DNI correcto.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-extrabold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                <span>{savingEdit ? 'Guardando...' : 'Guardar Cambios'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
