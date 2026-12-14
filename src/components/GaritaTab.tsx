import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileDown,
  FileSpreadsheet,
  History,
  Printer,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BusUnit,
  DailyRecord,
  GaritaPartySignature,
  GaritaReturnReceipt,
  GaritaSignatures,
  PassengerDocumentType,
  PendingConfirmation,
  TripConfig,
} from '../types';
import {extractDniFromRawScan, resolveRucThreeTier} from '../services/dniResolver';
import {
  EXCEL_MIME_TYPE,
  buildGaritaCsvBlob,
  buildGaritaRows,
  exportGaritaToExcel,
  exportGaritaToPdf,
  formatLocalHhMm,
  getDeviceHhMm,
  getGaritaCsvFilename,
  getGaritaExcelFilename,
  getGaritaPdfFilename,
  getSpanishDayLabel,
  preloadExcelJs,
  type GaritaPassengerRow,
} from '../services/pdfExport';
import {triggerDuplicateFeedback, triggerScanFeedback} from '../services/sound';
import {
  formatHistoryDayOptionLabel,
  formatShortDmy,
  getLastNDaysYmd,
  getLocalYmd,
} from '../utils/operationalDate';
import {BluetoothHidCapture} from './BluetoothHidCapture';
import {GaritaArchiveSection} from './GaritaArchiveSection';
import {GaritaDeliveryCard} from './GaritaDeliveryCard';
import {GaritaMetaEditorSection} from './GaritaMetaEditorSection';
import {GaritaPrintSheet} from './GaritaPrintSheet';
import {SignatureModal} from './SignatureModal';
import {Button, Field, Modal, SelectInput, StatusChip, TextInput} from './ui';

interface GaritaTabProps {
  records: DailyRecord[];
  activeBus: BusUnit;
  todayStr: string;
  isOnline: boolean;
  garitaPhone: string;
  ownerPhone?: string;
  signatures: GaritaSignatures;
  activeTripNumber: number;
  availableTrips: number[];
  tripLabels?: Record<number, string>;
  onSelectTrip: (trip: number) => void;
  currentUserKey?: string;
  canEditBusDetails?: boolean;
  canExport?: boolean;
  isDriverSimple?: boolean;
  onUpdateGaritaPhone: (phone: string) => void;
  onUpdateBusDetails: (patch: Partial<BusUnit>, options?: {silent?: boolean}) => Promise<void>;
  onSaveSignature: (
    party: 'driver' | 'garita',
    sig: GaritaPartySignature,
    meta?: {
      garitaControlTime?: string;
      manualDepartureTime?: string;
      dateStr?: string;
      tripNumber?: number;
    }
  ) => Promise<void>;
  onSaveReturnReceipt: (
    receipt: GaritaReturnReceipt | undefined,
    meta?: {
      garitaControlTime?: string;
      manualDepartureTime?: string;
      dateStr?: string;
      tripNumber?: number;
    }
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
  onAddManualPassenger?: (input: {
    documentType: PassengerDocumentType;
    dni: string;
    fullName: string;
    workerStatus: 'NUEVO' | 'LABORANDO';
    note?: string;
  }) => Promise<void>;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify?: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
  archiveSignatures?: GaritaSignatures[];
  buses?: BusUnit[];
}

interface GaritaDriverReference {
  clientCompany?: string;
  companyRuc?: string;
  serviceCompany?: string;
  serviceRuc?: string;
  driverName?: string;
  driverDni?: string;
  driverLicense?: string;
  plate?: string;
  vehicleType?: string;
  route?: string;
  garitaCheckpoint?: string;
  garitaManualDepartureTime?: string;
  garitaNotes?: string;
  updatedAt?: string;
}

function readDriverReference(storageKey: string): GaritaDriverReference | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    return JSON.parse(raw) as GaritaDriverReference;
  } catch {
    return null;
  }
}

function writeDriverReference(storageKey: string, ref: GaritaDriverReference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify({...ref, updatedAt: new Date().toISOString()}));
  } catch {
    // ignore storage quota errors
  }
}

function formatWaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) {
    return `51${digits}`;
  }
  return digits;
}

function getNowHhMm(): string {
  return getDeviceHhMm();
}

function readLocalSealName(storageKey: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(storageKey) || '';
  } catch {
    return '';
  }
}

function writeLocalSealName(storageKey: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (value) {
      window.localStorage.setItem(storageKey, value);
    } else {
      window.localStorage.removeItem(storageKey);
    }
  } catch {
    // ignore storage quota errors
  }
}

function triggerExternalLink(url: string): void {
  if (typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function triggerFileBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const GaritaTab: React.FC<GaritaTabProps> = ({
  records,
  activeBus,
  todayStr,
  isOnline,
  garitaPhone,
  ownerPhone = '',
  signatures,
  activeTripNumber,
  availableTrips,
  tripLabels = {},
  onSelectTrip,
  currentUserKey = 'local',
  canEditBusDetails = true,
  canExport = true,
  isDriverSimple = false,
  onUpdateGaritaPhone,
  onUpdateBusDetails,
  onSaveSignature,
  onSaveReturnReceipt,
  onUpdateRecord,
  onToggleVoidRecord,
  onAddManualPassenger,
  onRequestConfirm,
  onNotify,
  archiveSignatures = [],
  buses = [],
}) => {
  const [signingParty, setSigningParty] = useState<'driver' | 'garita' | null>(null);
  const [showMetaEditor, setShowMetaEditor] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [viewAllDay, setViewAllDay] = useState(false);
  const [showHistoryContingency, setShowHistoryContingency] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [highlightedDni, setHighlightedDni] = useState<string | null>(null);
  const [lookingUpRuc, setLookingUpRuc] = useState<'company' | 'service' | null>(null);

  // Edición en línea / agregado manual de filas en Garita
  const [editingRowRecord, setEditingRowRecord] = useState<DailyRecord | null>(null);
  const [editRowDocType, setEditRowDocType] = useState<PassengerDocumentType>('DNI');
  const [editRowDni, setEditRowDni] = useState('');
  const [editRowName, setEditRowName] = useState('');
  const [editRowNote, setEditRowNote] = useState('');
  const [savingRowEdit, setSavingRowEdit] = useState(false);

  const [manualRowModalOpen, setManualRowModalOpen] = useState(false);
  const [manualRowDocType, setManualRowDocType] = useState<PassengerDocumentType>('DNI');
  const [manualRowDni, setManualRowDni] = useState('');
  const [manualRowName, setManualRowName] = useState('');
  const [manualRowStatus, setManualRowStatus] = useState<'NUEVO' | 'LABORANDO'>('LABORANDO');
  const [manualRowNote, setManualRowNote] = useState('');
  const [savingManualRow, setSavingManualRow] = useState(false);

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [historyTripNumber, setHistoryTripNumber] = useState<number>(1);
  const prevTodayStrRef = useRef<string>(todayStr);

  useEffect(() => {
    if (prevTodayStrRef.current !== todayStr) {
      if (selectedDate === prevTodayStrRef.current) {
        setSelectedDate(todayStr);
      }
      prevTodayStrRef.current = todayStr;
    }
  }, [todayStr, selectedDate]);

  const isViewingToday = selectedDate === todayStr;

  const historyDateOptions = useMemo(() => {
    const busPlateUpper = (activeBus.plate || '').trim().toUpperCase();
    const datesWithData = new Set<string>(getLastNDaysYmd(todayStr, 14));
    for (const r of records) {
      if (!r.date || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
      const matchesBus =
        activeBus.id === 'placeholder_empty'
          ? true
          : r.busId === activeBus.id ||
            (Boolean(busPlateUpper) &&
              busPlateUpper !== 'SIN-BUS' &&
              (r.plate || '').trim().toUpperCase() === busPlateUpper);
      if (matchesBus) datesWithData.add(r.date);
    }
    for (const s of archiveSignatures) {
      if (!s.date || !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) continue;
      const matchesBus =
        activeBus.id === 'placeholder_empty'
          ? true
          : s.busId === activeBus.id ||
            (Boolean(busPlateUpper) &&
              busPlateUpper !== 'SIN-BUS' &&
              (s.plate || '').trim().toUpperCase() === busPlateUpper);
      if (matchesBus) datesWithData.add(s.date);
    }
    return [...datesWithData]
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= todayStr)
      .sort((a, b) => b.localeCompare(a))
      .map((ymd) => ({
        ymd,
        label: formatHistoryDayOptionLabel(ymd, todayStr),
        count: buildGaritaRows(records, ymd, activeBus.id, activeBus.plate, 0).length,
      }));
  }, [records, archiveSignatures, activeBus.id, activeBus.plate, todayStr]);

  const effectiveAvailableTrips = useMemo(() => {
    if (isViewingToday) return availableTrips;
    const busPlateUpper = (activeBus.plate || '').trim().toUpperCase();
    const trips = new Set<number>([1]);
    for (const r of records) {
      if (r.date !== selectedDate || r.voided) continue;
      const matchesBus =
        activeBus.id === 'placeholder_empty'
          ? true
          : r.busId === activeBus.id ||
            (Boolean(busPlateUpper) &&
              busPlateUpper !== 'SIN-BUS' &&
              (r.plate || '').trim().toUpperCase() === busPlateUpper);
      if (matchesBus) {
        trips.add(Math.max(1, Number(r.tripNumber) || 1));
      }
    }
    for (const s of archiveSignatures) {
      if (s.date !== selectedDate) continue;
      if (s.busId === activeBus.id) {
        trips.add(Math.max(1, Number(s.tripNumber) || 1));
      }
    }
    return [...trips].sort((a, b) => a - b);
  }, [isViewingToday, availableTrips, records, archiveSignatures, selectedDate, activeBus.id, activeBus.plate]);

  const currentTripNumber = isViewingToday
    ? activeTripNumber
    : effectiveAvailableTrips.includes(historyTripNumber)
    ? historyTripNumber
    : effectiveAvailableTrips[0] || 1;
  const effectiveTripNumber = viewAllDay ? 0 : currentTripNumber;

  const activeSignatures = useMemo<GaritaSignatures>(() => {
    const targetTrip = currentTripNumber || 1;
    if (
      isViewingToday &&
      signatures.busId === activeBus.id &&
      signatures.date === todayStr &&
      (signatures.tripNumber ?? 1) === targetTrip
    ) {
      return signatures;
    }
    const matched = archiveSignatures.find(
      (s) =>
        s.busId === activeBus.id &&
        s.date === selectedDate &&
        (s.tripNumber ?? 1) === targetTrip
    );
    if (matched) return matched;
    return {
      busId: activeBus.id,
      date: selectedDate,
      tripNumber: targetTrip,
    };
  }, [isViewingToday, signatures, archiveSignatures, activeBus.id, todayStr, selectedDate, currentTripNumber]);

  const sealStorageKey = `kronos_seal_name__${activeBus.id}__${selectedDate}__${effectiveTripNumber}`;
  const busRefKey = `kronos_garita_ref__${currentUserKey}__bus__${activeBus.id}`;
  const lastRefKey = `kronos_garita_ref__${currentUserKey}__last`;

  // Devolución y Conformidad de Garita
  const [returnFormat, setReturnFormat] = useState<GaritaReturnReceipt['format']>(
    activeSignatures.returnReceipt?.format || 'digital_firmada'
  );
  const [returnStatus, setReturnStatus] = useState<GaritaReturnReceipt['status']>(
    activeSignatures.returnReceipt?.status || 'CONFORME'
  );
  const [returnedByName, setReturnedByName] = useState(
    activeSignatures.returnReceipt?.returnedByName || activeSignatures.garita?.signerName || ''
  );
  const [returnNotes, setReturnNotes] = useState(activeSignatures.returnReceipt?.notes || '');
  const [returnPhotoDataUrl, setReturnPhotoDataUrl] = useState(
    activeSignatures.returnReceipt?.photoDataUrl || ''
  );
  const [sealFileName, setSealFileName] = useState(() => readLocalSealName(sealStorageKey));
  const [waPhone, setWaPhone] = useState(garitaPhone || ownerPhone || '');
  const [savingReturn, setSavingReturn] = useState(false);
  const [sendingWaTarget, setSendingWaTarget] = useState<'pdf' | 'excel' | null>(null);
  const [lastWaShare, setLastWaShare] = useState<{
    label: string;
    filename: string;
    waHref: string;
  } | null>(null);

  useEffect(() => {
    void preloadExcelJs();
  }, []);

  const savedRefInitial =
    readDriverReference(busRefKey) || readDriverReference(lastRefKey) || {};

  // Campos de Datos de Garita (sincronizables al Bus y guardados como referencia del conductor)
  const [clientCompany, setClientCompany] = useState(
    activeBus.clientCompany || savedRefInitial.clientCompany || ''
  );
  const [companyRuc, setCompanyRuc] = useState(
    activeBus.companyRuc || savedRefInitial.companyRuc || ''
  );
  const [serviceCompany, setServiceCompany] = useState(
    activeBus.serviceCompany || savedRefInitial.serviceCompany || 'KRONOS Flotas'
  );
  const [serviceRuc, setServiceRuc] = useState(
    activeBus.serviceRuc || savedRefInitial.serviceRuc || ''
  );
  const [driverName, setDriverName] = useState(
    activeBus.driverName || savedRefInitial.driverName || ''
  );
  const [driverDni, setDriverDni] = useState(
    activeBus.driverDni || savedRefInitial.driverDni || ''
  );
  const [driverLicense, setDriverLicense] = useState(
    activeBus.driverLicense || savedRefInitial.driverLicense || ''
  );
  const [plate, setPlate] = useState(activeBus.plate || savedRefInitial.plate || '');
  const [vehicleType, setVehicleType] = useState(
    activeBus.vehicleType || savedRefInitial.vehicleType || ''
  );
  const [route, setRoute] = useState(activeBus.route || savedRefInitial.route || '');
  const [garitaCheckpoint, setGaritaCheckpoint] = useState(
    activeBus.garitaCheckpoint || savedRefInitial.garitaCheckpoint || 'Garita Principal'
  );
  const [garitaTime, setGaritaTime] = useState(activeSignatures.garitaControlTime || '');
  const [garitaManualDepartureTime, setGaritaManualDepartureTime] = useState(
    activeSignatures.manualDepartureTime ??
      activeBus.garitaManualDepartureTime ??
      savedRefInitial.garitaManualDepartureTime ??
      ''
  );
  const [garitaNotes, setGaritaNotes] = useState(
    activeBus.garitaNotes || savedRefInitial.garitaNotes || ''
  );

  const isConformitySaved = Boolean(activeSignatures.returnReceipt);
  const isClosedGarita = Boolean(
    activeSignatures.driver || activeSignatures.garita || activeSignatures.returnReceipt
  );
  const canEditGaritaRows = Boolean(
    canEditBusDetails &&
      (isViewingToday || !isDriverSimple) &&
      (onUpdateRecord || onToggleVoidRecord || onAddManualPassenger)
  );

  useEffect(() => {
    const ref = readDriverReference(busRefKey) || readDriverReference(lastRefKey) || {};
    setClientCompany(activeBus.clientCompany || ref.clientCompany || '');
    setCompanyRuc(activeBus.companyRuc || ref.companyRuc || '');
    setServiceCompany(
      activeBus.serviceCompany || ref.serviceCompany || 'KRONOS Flotas'
    );
    setServiceRuc(activeBus.serviceRuc || ref.serviceRuc || '');
    setDriverName(activeBus.driverName || ref.driverName || '');
    setDriverDni(activeBus.driverDni || ref.driverDni || '');
    setDriverLicense(activeBus.driverLicense || ref.driverLicense || '');
    setPlate(activeBus.plate || ref.plate || '');
    setVehicleType(activeBus.vehicleType || ref.vehicleType || '');
    setRoute(activeBus.route || ref.route || '');
    setGaritaCheckpoint(
      activeBus.garitaCheckpoint || ref.garitaCheckpoint || 'Garita Principal'
    );
    setGaritaNotes(activeBus.garitaNotes || ref.garitaNotes || '');
  }, [activeBus, busRefKey, lastRefKey]);

  useEffect(() => {
    const ref = readDriverReference(busRefKey) || readDriverReference(lastRefKey) || {};
    setGaritaTime(activeSignatures.garitaControlTime || '');
    setGaritaManualDepartureTime(
      activeSignatures.manualDepartureTime ??
        (activeBus.garitaManualDepartureTime || ref.garitaManualDepartureTime || '')
    );
  }, [
    activeBus.id,
    activeBus.garitaManualDepartureTime,
    selectedDate,
    currentTripNumber,
    activeSignatures.garitaControlTime,
    activeSignatures.manualDepartureTime,
    busRefKey,
    lastRefKey,
  ]);

  useEffect(() => {
    const savedName = readLocalSealName(sealStorageKey);
    if (activeSignatures.returnReceipt) {
      setReturnFormat(activeSignatures.returnReceipt.format);
      setReturnStatus(activeSignatures.returnReceipt.status);
      setReturnedByName(activeSignatures.returnReceipt.returnedByName);
      setReturnNotes(activeSignatures.returnReceipt.notes || '');
      setReturnPhotoDataUrl(activeSignatures.returnReceipt.photoDataUrl || '');
      setSealFileName(
        savedName || (activeSignatures.returnReceipt.photoDataUrl ? 'sello_garita.jpg' : '')
      );
    } else {
      setReturnedByName(activeSignatures.garita?.signerName || '');
      setReturnNotes('');
      setReturnPhotoDataUrl('');
      setSealFileName(savedName);
    }
  }, [activeSignatures.returnReceipt, activeSignatures.garita?.signerName, sealStorageKey]);

  useEffect(() => {
    if (garitaPhone) {
      setWaPhone(garitaPhone);
    } else if (ownerPhone) {
      setWaPhone((prev) => prev || ownerPhone);
    }
  }, [garitaPhone, ownerPhone]);

  const dayLabel = useMemo(() => getSpanishDayLabel(selectedDate), [selectedDate]);
  const activeTripLabel =
    effectiveTripNumber > 0 && isViewingToday
      ? (tripLabels[effectiveTripNumber] || '').trim()
      : activeSignatures.tripLabel || '';

  const trip: TripConfig = useMemo(
    () => ({
      driverName: driverName.trim() || activeBus.driverName,
      driverDni: driverDni.trim(),
      driverLicense: driverLicense.trim(),
      plate: plate.trim().toUpperCase() || activeBus.plate,
      route: route.trim() || activeBus.route,
      company: clientCompany.trim() || activeBus.clientCompany,
      companyRuc: companyRuc.trim(),
      serviceCompany: serviceCompany.trim() || 'KRONOS Flotas',
      serviceRuc: serviceRuc.trim(),
      vehicleType: vehicleType.trim(),
      garitaCheckpoint: garitaCheckpoint.trim() || 'Garita Principal',
      garitaTime: garitaTime.trim(),
      garitaManualDepartureTime: garitaManualDepartureTime.trim(),
      garitaDayLabel: dayLabel,
      garitaNotes: garitaNotes.trim(),
      shift: activeBus.shift,
      tripNumber: effectiveTripNumber,
      tripLabel: activeTripLabel || (viewAllDay ? 'Todo el día' : undefined),
    }),
    [
      activeBus.driverName,
      activeBus.plate,
      activeBus.route,
      activeBus.clientCompany,
      activeBus.shift,
      driverName,
      driverDni,
      driverLicense,
      plate,
      route,
      clientCompany,
      companyRuc,
      serviceCompany,
      serviceRuc,
      vehicleType,
      garitaCheckpoint,
      garitaTime,
      garitaManualDepartureTime,
      dayLabel,
      garitaNotes,
      effectiveTripNumber,
      activeTripLabel,
      viewAllDay,
    ]
  );

  const garitaRows = useMemo(
    () => buildGaritaRows(records, selectedDate, activeBus.id, activeBus.plate, effectiveTripNumber),
    [records, selectedDate, activeBus.id, activeBus.plate, effectiveTripNumber]
  );

  const mergedArchiveSignatures = useMemo(() => {
    const map = new Map<string, GaritaSignatures>();
    for (const s of archiveSignatures) {
      const k = s.key || `${s.busId}__${s.date}__v${s.tripNumber ?? 1}`;
      map.set(k, s);
    }
    if (activeSignatures.driver || activeSignatures.garita || activeSignatures.returnReceipt) {
      const currentKey =
        activeSignatures.key ||
        `${activeSignatures.busId || activeBus.id}__${activeSignatures.date || selectedDate}__v${
          activeSignatures.tripNumber ?? (currentTripNumber || 1)
        }`;
      map.set(currentKey, {
        ...activeSignatures,
        key: currentKey,
        busId: activeSignatures.busId || activeBus.id,
        date: activeSignatures.date || selectedDate,
        tripNumber: activeSignatures.tripNumber ?? (currentTripNumber || 1),
        plate: activeSignatures.plate || trip.plate,
        clientCompany: activeSignatures.clientCompany || trip.company,
        route: activeSignatures.route || trip.route,
        driverName: activeSignatures.driverName || trip.driverName,
        garitaCheckpoint: activeSignatures.garitaCheckpoint || trip.garitaCheckpoint,
        garitaControlTime: activeSignatures.garitaControlTime || trip.garitaTime,
        manualDepartureTime:
          activeSignatures.manualDepartureTime || trip.garitaManualDepartureTime,
        passengerCount: activeSignatures.passengerCount ?? garitaRows.length,
      });
    }
    return [...map.values()];
  }, [
    archiveSignatures,
    activeSignatures,
    activeBus.id,
    selectedDate,
    currentTripNumber,
    trip.plate,
    trip.company,
    trip.route,
    trip.driverName,
    trip.garitaCheckpoint,
    trip.garitaTime,
    trip.garitaManualDepartureTime,
    garitaRows.length,
  ]);

  const contingencyArchiveCount = useMemo(
    () =>
      mergedArchiveSignatures.filter((sig) =>
        Boolean(sig.driver || sig.garita || sig.returnReceipt)
      ).length,
    [mergedArchiveSignatures]
  );

  const whatsappGaritaText = useMemo(() => {
    const driverSigTxt = activeSignatures.driver
      ? `FIRMADO (${activeSignatures.driver.signerName} · ${formatLocalHhMm(activeSignatures.driver.signedAt)})`
      : 'Pendiente';
    const garitaSigTxt = activeSignatures.garita
      ? `FIRMADO (${activeSignatures.garita.signerName} · ${formatLocalHhMm(activeSignatures.garita.signedAt)})`
      : 'Pendiente';

    const driverExtra = [
      trip.driverDni ? `DNI ${trip.driverDni}` : '',
      trip.driverLicense ? `Lic ${trip.driverLicense}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const lines = [
      `*MANIFIESTO DE CONTROL GARITA — KRONOS*`,
      `Transportista: *${trip.serviceCompany || 'KRONOS Flotas'}*${
        trip.serviceRuc ? ` (RUC ${trip.serviceRuc})` : ''
      }`,
      `Empresa Cliente: *${trip.company}*${
        trip.companyRuc ? ` (RUC ${trip.companyRuc})` : ''
      }`,
      `Día / Fecha / Horario: ${dayLabel ? `${dayLabel} ` : ''}${selectedDate} · Partida: ${
        trip.garitaManualDepartureTime || 'Pendiente'
      } · Llegada Garita: ${trip.garitaTime || 'Pendiente'} (${trip.shift})`,
      `Viaje: ${
        effectiveTripNumber > 0
          ? `Viaje ${effectiveTripNumber}${activeTripLabel ? ` (${activeTripLabel})` : ''}`
          : 'Todos los viajes del día'
      }`,
      `Placa: *${trip.plate}*${trip.vehicleType ? ` · ${trip.vehicleType}` : ''}`,
      `Conductor: ${trip.driverName}${driverExtra ? ` (${driverExtra})` : ''}`,
      `Ruta: ${trip.route}`,
      `Garita / Control: ${trip.garitaCheckpoint || 'Garita Principal'}`,
      ...(trip.garitaNotes ? [`Obs.: ${trip.garitaNotes}`] : []),
      `Total Pasajeros: *${garitaRows.length}*`,
      `Firma Conductor: ${driverSigTxt}`,
      `V°B° Garita: ${garitaSigTxt}`,
      ...(activeSignatures.returnReceipt
        ? [
            `Devolución / Conformidad Garita: *${activeSignatures.returnReceipt.status}* (${
              activeSignatures.returnReceipt.format === 'impresa_devuelta'
                ? 'Hoja Impresa Devuelta'
                : 'Hoja Digital Firmada'
            }) · ${activeSignatures.returnReceipt.returnedByName} (${formatLocalHhMm(activeSignatures.returnReceipt.returnedAt)})`,
            ...(activeSignatures.returnReceipt.notes
              ? [`Obs. Devolución: ${activeSignatures.returnReceipt.notes}`]
              : []),
          ]
        : []),
      '',
      `*RELACIÓN DE PASAJEROS (DNI · Nombres · Ruta):*`,
      ...(garitaRows.length > 0
        ? garitaRows.map((r) => `${r.index}. ${r.dni} · ${r.fullName} · ${r.route}`)
        : ['- Sin pasajeros registrados aún']),
    ];
    return lines.join('\n');
  }, [trip, dayLabel, selectedDate, garitaRows, activeSignatures, effectiveTripNumber, activeTripLabel]);

  const handleReturnPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const chosenName = (file.name || 'sello_garita.jpg').trim();
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) return;
      const img = new Image();
      img.onload = () => {
        const maxWidth = 900;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        const compressed = ctx
          ? (() => {
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              return canvas.toDataURL('image/jpeg', 0.72);
            })()
          : rawUrl;
        setReturnPhotoDataUrl(compressed);
        setSealFileName(chosenName);
        setReturnFormat('impresa_devuelta');
        writeLocalSealName(sealStorageKey, chosenName);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveSealPhoto = () => {
    setReturnPhotoDataUrl('');
    setSealFileName('');
    writeLocalSealName(sealStorageKey, '');
  };

  const persistDriverReferenceSnapshot = (overrideDeparture?: string) => {
    const snapshot: GaritaDriverReference = {
      clientCompany: clientCompany.trim() || activeBus.clientCompany,
      companyRuc: companyRuc.trim(),
      serviceCompany: serviceCompany.trim() || 'KRONOS Flotas',
      serviceRuc: serviceRuc.trim(),
      driverName: driverName.trim() || activeBus.driverName,
      driverDni: driverDni.trim(),
      driverLicense: driverLicense.trim().toUpperCase(),
      plate: plate.trim().toUpperCase() || activeBus.plate,
      vehicleType: vehicleType.trim(),
      route: route.trim() || activeBus.route,
      garitaCheckpoint: garitaCheckpoint.trim() || 'Garita Principal',
      garitaManualDepartureTime: (overrideDeparture ?? garitaManualDepartureTime).trim(),
      garitaNotes: garitaNotes.trim(),
    };
    writeDriverReference(busRefKey, snapshot);
    writeDriverReference(lastRefKey, snapshot);
    return snapshot;
  };

  const stampDeviceArrivalTime = async () => {
    const arrivalNow = getNowHhMm();
    const cleanDeparture = garitaManualDepartureTime.trim();
    setGaritaTime(arrivalNow);
    persistDriverReferenceSnapshot(cleanDeparture);
    if (canEditBusDetails) {
      await onUpdateBusDetails(
        {
          garitaDepartureTime: arrivalNow,
          garitaManualDepartureTime: cleanDeparture,
        },
        {silent: true}
      ).catch(() => {});
    }
    return {arrivalNow, cleanDeparture};
  };

  const handleSaveReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const officerName = (returnedByName || activeSignatures.garita?.signerName || '').trim();
    if (!officerName) {
      onNotify?.('Ingresa el nombre del responsable de Garita o Puerta.', 'err');
      return;
    }
    const effectiveNotes = returnStatus === 'OBSERVADO' ? returnNotes.trim() : '';
    if (returnStatus === 'OBSERVADO' && !effectiveNotes) {
      onNotify?.('Describe o dicta la observación antes de guardar en modo Observado.', 'err');
      return;
    }
    setSavingReturn(true);
    try {
      const {arrivalNow, cleanDeparture} = await stampDeviceArrivalTime();
      await onSaveReturnReceipt(
        {
          status: returnStatus,
          format: returnPhotoDataUrl ? 'impresa_devuelta' : returnFormat,
          returnedByName: officerName,
          returnedAt: new Date().toISOString(),
          notes: effectiveNotes || undefined,
          photoDataUrl: returnPhotoDataUrl || undefined,
        },
        {
          garitaControlTime: arrivalNow,
          manualDepartureTime: cleanDeparture,
          dateStr: selectedDate,
          tripNumber: currentTripNumber || 1,
        }
      );
      if (sealFileName) {
        writeLocalSealName(sealStorageKey, sealFileName);
      }
    } finally {
      setSavingReturn(false);
    }
  };

  const handleSaveGaritaMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeta(true);
    try {
      const snapshot = persistDriverReferenceSnapshot();
      await onUpdateBusDetails({
        clientCompany: snapshot.clientCompany || activeBus.clientCompany,
        companyRuc: snapshot.companyRuc || '',
        serviceCompany: snapshot.serviceCompany || 'KRONOS Flotas',
        serviceRuc: snapshot.serviceRuc || '',
        driverName: snapshot.driverName || activeBus.driverName,
        driverDni: snapshot.driverDni || '',
        driverLicense: snapshot.driverLicense || '',
        plate: snapshot.plate || activeBus.plate,
        vehicleType: snapshot.vehicleType || '',
        route: snapshot.route || activeBus.route,
        garitaCheckpoint: snapshot.garitaCheckpoint || 'Garita Principal',
        garitaDepartureTime: garitaTime.trim(),
        garitaManualDepartureTime: snapshot.garitaManualDepartureTime || '',
        garitaNotes: snapshot.garitaNotes || '',
      });
      setShowMetaEditor(false);
      onNotify?.(
        'Datos de Garita guardados como referencia para los siguientes viajes y otros días.',
        'ok'
      );
    } catch {
      onNotify?.(
        'Los datos quedaron guardados en el teléfono, pero no pudieron subir a la nube. Verifica tu señal e inténtalo de nuevo.',
        'err'
      );
    } finally {
      setSavingMeta(false);
    }
  };

  const handleLookupRucField = async (target: 'company' | 'service') => {
    const rucVal = (target === 'company' ? companyRuc : serviceRuc).replace(/\D/g, '').trim();
    if (!/^\d{11}$/.test(rucVal)) {
      onNotify?.('Ingresa un RUC válido de 11 dígitos antes de buscar.', 'err');
      return;
    }
    setLookingUpRuc(target);
    try {
      const res = await resolveRucThreeTier(rucVal, isOnline);
      if (res.found && res.razonSocial) {
        if (target === 'company') {
          setClientCompany(res.razonSocial);
        } else {
          setServiceCompany(res.razonSocial);
        }
        onNotify?.(
          `RUC ${rucVal}: ${res.razonSocial} (${
            res.source === 'apisperu' ? 'APISPERU' : 'Caché 0 tokens'
          }).`,
          'ok'
        );
      } else if (!isOnline) {
        onNotify?.(
          `Sin señal de internet y el RUC ${rucVal} no está guardado aún. Escribe el nombre de la empresa manualmente.`,
          'info'
        );
      } else if (res.limitReached) {
        onNotify?.(
          'Se alcanzó el límite de consultas automáticas SUNAT/APISPERU. Escribe el nombre de la empresa manualmente.',
          'info'
        );
      } else {
        onNotify?.(
          res.error ||
            `No se encontró razón social para RUC ${rucVal}. Verifica los 11 dígitos o escríbela manualmente.`,
          'err'
        );
      }
    } catch {
      onNotify?.(
        `No se pudo consultar el RUC ${rucVal} en este momento. Puedes escribir la razón social manualmente.`,
        'err'
      );
    } finally {
      setLookingUpRuc(null);
    }
  };

  const handleBluetoothVerifyScan = (rawText: string) => {
    const dni = extractDniFromRawScan(rawText);
    if (!dni) {
      onNotify?.('Lectura Bluetooth sin DNI válido de 8 dígitos.', 'err');
      return;
    }
    const matched = garitaRows.find((r) => r.dni === dni);
    if (matched) {
      setHighlightedDni(dni);
      triggerScanFeedback('LABORANDO', 'ingreso_manana');
      onNotify?.(
        `Pasajero verificado en manifiesto: ${matched.fullName} (DNI ${dni}).`,
        'ok'
      );
      window.setTimeout(() => {
        document.getElementById(`garita-row-${dni}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 60);
    } else {
      setHighlightedDni(null);
      triggerDuplicateFeedback();
      onNotify?.(`DNI ${dni} no figura en el manifiesto de este viaje.`, 'err');
    }
  };

  const ensureCanExport = () => {
    if (canExport) return true;
    onNotify?.(
      isDriverSimple
        ? 'Exportación no disponible. Avisa al administrador.'
        : 'Exportación PDF/Excel pausada por mensualidad vencida. Reporta tu pago en Resumen o Ajustes.',
      'err'
    );
    return false;
  };

  const handleExportPdf = () => {
    if (!ensureCanExport()) return;
    try {
      exportGaritaToPdf(garitaRows, trip, selectedDate, activeSignatures);
      onNotify?.('PDF de Garita descargado correctamente.', 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo generar el PDF de Garita.',
        'err'
      );
    }
  };

  const handleExportExcel = async () => {
    if (!ensureCanExport()) return;
    try {
      await exportGaritaToExcel(garitaRows, trip, selectedDate, activeSignatures);
      onNotify?.('Hoja Excel de Garita descargada correctamente.', 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo generar la Hoja Excel de Garita.',
        'err'
      );
    }
  };

  const handleSendSingleFileWhatsApp = async (target: 'pdf' | 'excel') => {
    if (!ensureCanExport()) return;
    setSendingWaTarget(target);
    try {
      const isPdf = target === 'pdf';
      const label = isPdf ? 'PDF' : 'Excel';
      const formattedWa = formatWaPhone(waPhone);
      const waMessageFor = (fileLabel: string, fileName: string) =>
        `*${fileLabel} — ${trip.plate} (${selectedDate})*\nArchivo: ${fileName}\n\n${whatsappGaritaText}`;
      const buildWaHref = (msg: string) =>
        formattedWa
          ? `https://wa.me/${formattedWa}?text=${encodeURIComponent(msg)}`
          : `https://wa.me/?text=${encodeURIComponent(msg)}`;

      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      const maxTouch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
      const isMobileOrTouch =
        /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1);

      const navShare =
        typeof navigator !== 'undefined'
          ? (navigator as Navigator & {
              canShare?: (data: ShareData) => boolean;
              share?: (data: ShareData) => Promise<void>;
            })
          : null;

      const tryShareFile = async (
        file: File,
        shareTitle: string,
        shareText: string
      ): Promise<'shared' | 'aborted' | 'unsupported'> => {
        if (!navShare || typeof navShare.share !== 'function') return 'unsupported';
        if (typeof navShare.canShare === 'function' && !navShare.canShare({files: [file]})) {
          return 'unsupported';
        }
        try {
          await navShare.share({title: shareTitle, text: shareText, files: [file]});
          return 'shared';
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return 'aborted';
          }
          try {
            await navShare.share({files: [file]});
            return 'shared';
          } catch (err2) {
            if (err2 instanceof DOMException && err2.name === 'AbortError') {
              return 'aborted';
            }
            return 'unsupported';
          }
        }
      };

      if (isPdf) {
        const filename = getGaritaPdfFilename(trip, selectedDate);
        const waMessage = waMessageFor('MANIFIESTO PDF DE GARITA', filename);
        const waHref = buildWaHref(waMessage);
        const pdfBlob = exportGaritaToPdf(garitaRows, trip, selectedDate, activeSignatures, {
          returnBlob: true,
        });

        if (isMobileOrTouch && pdfBlob) {
          const pdfFile = new File([pdfBlob], filename, {type: 'application/pdf'});
          const res = await tryShareFile(
            pdfFile,
            `Garita PDF · ${trip.plate} (${selectedDate})`,
            waMessage
          );
          if (res === 'shared') {
            setLastWaShare(null);
            onNotify?.('PDF de Garita enviado por WhatsApp correctamente.', 'ok');
            return;
          }
          if (res === 'aborted') {
            return;
          }
        }

        if (pdfBlob) {
          triggerFileBlobDownload(pdfBlob, filename);
        } else {
          exportGaritaToPdf(garitaRows, trip, selectedDate, activeSignatures);
        }
        setLastWaShare({label, filename, waHref});
        triggerExternalLink(waHref);
        onNotify?.(
          `PDF descargado (${filename}) y WhatsApp abierto. Adjunta el archivo descargado en el chat.`,
          'ok'
        );
        return;
      }

      // Envío de Excel por WhatsApp:
      // 1) Comprobar de forma síncrona (antes de cualquier await) qué tipo de hoja permite compartir el navegador.
      //    Chrome en Android bloquea .xlsx en Web Share, pero SÍ permite .csv compatible con Excel.
      const hasNativeShare = Boolean(isMobileOrTouch && navShare && typeof navShare.share === 'function');
      const canShareXlsx = Boolean(
        hasNativeShare &&
          typeof navShare?.canShare === 'function' &&
          navShare.canShare({
            files: [new File([new Uint8Array(1)], 'garita.xlsx', {type: EXCEL_MIME_TYPE})],
          })
      );
      const canShareCsv = Boolean(
        hasNativeShare &&
          (!navShare?.canShare ||
            navShare.canShare({
              files: [new File([new Uint8Array(1)], 'garita.csv', {type: 'text/csv'})],
            }))
      );

      // En Android Chrome (!canShareXlsx && canShareCsv): generar hoja .csv síncronamente (0 ms)
      // para no perder el gesto del usuario y abrir WhatsApp con el archivo listo para enviar.
      if (!canShareXlsx && canShareCsv) {
        const csvFilename = getGaritaCsvFilename(trip, selectedDate);
        const csvBlob = buildGaritaCsvBlob(garitaRows, trip, selectedDate, activeSignatures);
        const csvFile = new File([csvBlob], csvFilename, {type: 'text/csv'});
        const csvMessage = waMessageFor('HOJA EXCEL DE GARITA', csvFilename);
        const res = await tryShareFile(
          csvFile,
          `Garita Excel · ${trip.plate} (${selectedDate})`,
          csvMessage
        );
        if (res === 'shared') {
          setLastWaShare(null);
          onNotify?.(
            'Hoja Excel (.csv compatible con Excel) enviada por WhatsApp correctamente.',
            'ok'
          );
          return;
        }
        if (res === 'aborted') {
          return;
        }
      }

      // Si el dispositivo sí soporta compartir .xlsx nativamente (ej. iPhone/iPad Safari):
      const xlsxFilename = getGaritaExcelFilename(trip, selectedDate);
      const waMessage = waMessageFor('HOJA EXCEL DE GARITA', xlsxFilename);
      const waHref = buildWaHref(waMessage);
      const xlsxBlob = await exportGaritaToExcel(
        garitaRows,
        trip,
        selectedDate,
        activeSignatures,
        {
          returnBlob: true,
        }
      );

      if (canShareXlsx && xlsxBlob) {
        const xlsxFile = new File([xlsxBlob], xlsxFilename, {type: EXCEL_MIME_TYPE});
        const res = await tryShareFile(
          xlsxFile,
          `Garita Excel · ${trip.plate} (${selectedDate})`,
          waMessage
        );
        if (res === 'shared') {
          setLastWaShare(null);
          onNotify?.('Excel de Garita enviado por WhatsApp correctamente.', 'ok');
          return;
        }
        if (res === 'aborted') {
          return;
        }
      }

      // Respaldo para PC o navegadores sin Web Share de archivos: descarga .xlsx y abre WhatsApp
      if (xlsxBlob) {
        triggerFileBlobDownload(xlsxBlob, xlsxFilename);
      } else {
        await exportGaritaToExcel(garitaRows, trip, selectedDate, activeSignatures);
      }

      setLastWaShare({label, filename: xlsxFilename, waHref});
      triggerExternalLink(waHref);

      onNotify?.(
        `Excel descargado (${xlsxFilename}) y WhatsApp abierto. Adjunta el archivo descargado en el chat.`,
        'ok'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : `No se pudo preparar el archivo ${target === 'pdf' ? 'PDF' : 'Excel'} para WhatsApp.`,
        'err'
      );
    } finally {
      setSendingWaTarget(null);
    }
  };

  const handlePrint = () => {
    if (!ensureCanExport()) return;
    const isCapacitorNative =
      typeof window !== 'undefined' &&
      Boolean(
        (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor?.isNativePlatform?.()
      );
    if (isCapacitorNative || typeof window.print !== 'function') {
      handleExportPdf();
      onNotify?.(
        'Se generó el PDF oficial de este viaje listo para imprimir o compartir.',
        'info'
      );
      return;
    }
    let didStartPrint = false;
    const onBeforePrint = () => {
      didStartPrint = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, {once: true});
    try {
      window.print();
      window.setTimeout(() => {
        window.removeEventListener('beforeprint', onBeforePrint);
        if (!didStartPrint) {
          handleExportPdf();
          onNotify?.('Se descargó el PDF oficial listo para imprimir.', 'info');
        }
      }, 450);
    } catch {
      window.removeEventListener('beforeprint', onBeforePrint);
      handleExportPdf();
      onNotify?.('PDF de Garita descargado para imprimir.', 'info');
    }
  };

  return (
    <div className="space-y-4 min-w-0 overflow-hidden">
      {/* Panel Principal de Garita (Fiel al diseño operativo) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-[#f4f6f8] overflow-hidden shadow-md min-w-0">
        {/* Franja Superior Oscura: Placa + Viaje + Pasajeros | Exportar PDF / Hoja Excel / Imprimir */}
        <div className="bg-gradient-to-r from-[#12161f] via-[#161d29] to-[#0f141e] px-4 py-3 text-white flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 text-xs">
            <span className="font-mono font-extrabold tracking-wider text-emerald-300 shrink-0">
              {trip.plate}
            </span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="font-extrabold uppercase tracking-wide text-amber-300 shrink-0">
              {effectiveTripNumber > 0
                ? `VIAJE ${effectiveTripNumber}${activeTripLabel ? ` · ${activeTripLabel}` : ''}`
                : 'TODO EL DÍA'}
            </span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="font-bold uppercase tracking-wide text-slate-300 tabular-nums">
              {garitaRows.length} PASAJERO{garitaRows.length === 1 ? '' : 'S'}
            </span>
            {(isClosedGarita || activeSignatures.corrected) && (
              <>
                <span aria-hidden="true" className="text-slate-500">·</span>
                {activeSignatures.corrected ? (
                  <StatusChip tone="amber" className="uppercase">
                    Garita Corregida
                  </StatusChip>
                ) : (
                  <span className="inline-flex items-center gap-1 font-extrabold uppercase tracking-wide text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Cerrada y Firmada</span>
                  </span>
                )}
              </>
            )}
            {!isViewingToday && (
              <>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="font-extrabold uppercase tracking-wide text-sky-300">
                  HISTORIAL · {formatShortDmy(selectedDate)}
                </span>
              </>
            )}
            {activeBus.shift === 'NOCHE' && isViewingToday && todayStr !== getLocalYmd() && (
              <>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="font-bold text-amber-200">
                  Turno Noche · {formatShortDmy(todayStr)}
                </span>
              </>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={handleExportPdf}
              className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 sm:px-4 py-2 text-xs sm:text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shadow-xs"
            >
              <FileDown className="h-4 w-4 shrink-0" />
              <span>Exportar PDF</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void handleExportExcel();
              }}
              className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-white/20 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4 text-teal-300 shrink-0" />
              <span>Hoja Excel</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-white/20 transition-colors whitespace-nowrap"
            >
              <Printer className="h-4 w-4 text-slate-200 shrink-0" />
              <span>Imprimir</span>
            </button>
          </div>
        </div>

        {/* Contenido operativo de Garita */}
        <div className="p-3.5 sm:p-5 space-y-3.5">
          {/* Fila 1: Selector de fecha (14 días) + viaje + Más opciones */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="garita-date-select"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800 whitespace-nowrap"
              >
                <Calendar className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>Fecha:</span>
              </label>

              <select
                id="garita-date-select"
                value={selectedDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setViewAllDay(false);
                  setSelectedDate(nextDate);
                  setHistoryTripNumber(1);
                }}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              >
                {historyDateOptions.map((opt) => (
                  <option key={opt.ymd} value={opt.ymd}>
                    {opt.label} ({opt.count})
                  </option>
                ))}
              </select>

              {!isViewingToday && (
                <button
                  type="button"
                  onClick={() => {
                    setViewAllDay(false);
                    setSelectedDate(todayStr);
                  }}
                  className="min-h-[44px] rounded-xl bg-emerald-600 px-3.5 py-1.5 text-sm font-extrabold text-white hover:bg-emerald-700 transition-colors"
                >
                  Volver a hoy
                </button>
              )}

              <label
                htmlFor="garita-trip-select"
                className="text-sm font-bold text-slate-800 whitespace-nowrap"
              >
                Viaje:
              </label>

              <select
                id="garita-trip-select"
                value={String(currentTripNumber)}
                onChange={(e) => {
                  const nextTrip = Number(e.target.value);
                  setViewAllDay(false);
                  if (isViewingToday) {
                    onSelectTrip(nextTrip);
                  } else {
                    setHistoryTripNumber(nextTrip);
                  }
                }}
                className="min-h-[44px] rounded-xl border border-slate-800 bg-[#161d29] px-3.5 py-1.5 text-sm font-extrabold text-amber-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              >
                {effectiveAvailableTrips.map((t) => {
                  const lbl = isViewingToday ? (tripLabels[t] || '').trim() : '';
                  return (
                    <option key={t} value={t}>
                      Viaje {t}{lbl ? ` · ${lbl}` : ''}
                    </option>
                  );
                })}
              </select>

              <button
                type="button"
                onClick={() => setShowMoreOptions((prev) => !prev)}
                className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-sm font-bold transition-colors ${
                  showMoreOptions || viewAllDay || showHistoryContingency
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0" />
                <span>Más opciones</span>
                {showMoreOptions ? (
                  <ChevronUp className="h-4 w-4 shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" />
                )}
              </button>
            </div>

            <BluetoothHidCapture
              enabled={!signingParty && !showMetaEditor}
              onScan={handleBluetoothVerifyScan}
              label="Escáner verificación listo"
              compact
            />
          </div>

          {showMoreOptions && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
              <button
                type="button"
                onClick={() => setViewAllDay((prev) => !prev)}
                className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-sm font-bold transition-colors ${
                  viewAllDay
                    ? 'border-[#0d7a56] bg-[#0d7a56] text-white shadow-xs'
                    : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <span>Ver todo el día</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${viewAllDay ? 'rotate-180' : ''}`}
                />
              </button>

              <button
                type="button"
                onClick={() => setShowHistoryContingency((prev) => !prev)}
                className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-sm font-bold transition-colors ${
                  showHistoryContingency
                    ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                    : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <History className="h-4 w-4 shrink-0" />
                <span>Históricos de Garita</span>
                {contingencyArchiveCount > 0 && (
                  <StatusChip tone={showHistoryContingency ? 'emerald' : 'neutral'}>
                    {contingencyArchiveCount}
                  </StatusChip>
                )}
              </button>
            </div>
          )}

          {showHistoryContingency && (
            <div className="pt-0.5">
              <GaritaArchiveSection
                signatures={mergedArchiveSignatures}
                buses={buses.length > 0 ? buses : [activeBus]}
                records={records}
                todayStr={todayStr}
                canExport={canExport}
                onBlockedExport={ensureCanExport}
                title="Históricos de Garita (Respaldo PDF y Excel)"
                subtitle="PDFs y hojas Excel (.xlsx) guardados para reenviar o entregar cuando los necesites."
              />
            </div>
          )}

          {/* Fila 2: Barra Plegable Datos de Garita (RUC, Lic., Hora, Obs.) */}
          <GaritaMetaEditorSection
            open={showMetaEditor}
            onToggleOpen={() => setShowMetaEditor((v) => !v)}
            canEditBusDetails={canEditBusDetails}
            trip={trip}
            clientCompany={clientCompany}
            onChangeClientCompany={setClientCompany}
            companyRuc={companyRuc}
            onChangeCompanyRuc={setCompanyRuc}
            serviceCompany={serviceCompany}
            onChangeServiceCompany={setServiceCompany}
            serviceRuc={serviceRuc}
            onChangeServiceRuc={setServiceRuc}
            driverName={driverName}
            onChangeDriverName={setDriverName}
            driverDni={driverDni}
            onChangeDriverDni={setDriverDni}
            driverLicense={driverLicense}
            onChangeDriverLicense={setDriverLicense}
            plate={plate}
            onChangePlate={setPlate}
            vehicleType={vehicleType}
            onChangeVehicleType={setVehicleType}
            route={route}
            onChangeRoute={setRoute}
            garitaCheckpoint={garitaCheckpoint}
            onChangeGaritaCheckpoint={setGaritaCheckpoint}
            garitaManualDepartureTime={garitaManualDepartureTime}
            onChangeGaritaManualDepartureTime={setGaritaManualDepartureTime}
            garitaTime={garitaTime}
            onChangeGaritaTime={setGaritaTime}
            garitaNotes={garitaNotes}
            onChangeGaritaNotes={setGaritaNotes}
            lookingUpRuc={lookingUpRuc}
            onLookupRuc={(target) => {
              void handleLookupRucField(target);
            }}
            savingMeta={savingMeta}
            onSaveMeta={handleSaveGaritaMeta}
          />

          {/* Fila 3: Hora de Partida (Manual) PRIMERO + Llegada a Garita (Auto reloj equipo) SEGUNDO */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-0.5">
            <div className="flex flex-wrap items-center gap-3">
              <label className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800">
                <span className="whitespace-nowrap">Hora de Partida:</span>
                <input
                  type="time"
                  value={garitaManualDepartureTime}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setGaritaManualDepartureTime(nextVal);
                  }}
                  onBlur={(e) => {
                    const nextVal = e.target.value.trim();
                    persistDriverReferenceSnapshot(nextVal);
                    if (canEditBusDetails) {
                      void onUpdateBusDetails(
                        {garitaManualDepartureTime: nextVal},
                        {silent: true}
                      ).catch(() => {});
                    }
                  }}
                  className="bg-transparent font-mono text-sm font-extrabold text-slate-900 focus:outline-none"
                />
              </label>

              <div className="font-mono text-sm sm:text-base font-bold text-slate-900 tracking-wide">
                Llegada a Garita:{' '}
                <span className="tabular-nums text-emerald-800">
                  {garitaTime || 'Pendiente al firmar'}
                </span>
              </div>
            </div>
          </div>

          <GaritaDeliveryCard
            returnFormat={returnFormat}
            onChangeReturnFormat={setReturnFormat}
            returnStatus={returnStatus}
            onChangeReturnStatus={setReturnStatus}
            returnedByName={returnedByName}
            onChangeReturnedByName={setReturnedByName}
            returnNotes={returnNotes}
            onChangeReturnNotes={setReturnNotes}
            returnPhotoDataUrl={returnPhotoDataUrl}
            sealFileName={sealFileName}
            savingReturn={savingReturn}
            isConformitySaved={isConformitySaved}
            signatures={activeSignatures}
            waPhone={waPhone}
            onChangeWaPhone={(val) => {
              setWaPhone(val);
              onUpdateGaritaPhone(val);
            }}
            sendingWaTarget={sendingWaTarget}
            lastWaShare={lastWaShare}
            onSaveReturnSubmit={handleSaveReturnSubmit}
            onReturnPhotoChange={handleReturnPhotoChange}
            onRemoveSealPhoto={handleRemoveSealPhoto}
            onClearReturnReceipt={() =>
              onSaveReturnReceipt(undefined, {
                dateStr: selectedDate,
                tripNumber: currentTripNumber || 1,
              })
            }
            onSendWhatsApp={(kind) => {
              void handleSendSingleFileWhatsApp(kind);
            }}
            onNotify={onNotify}
          />
        </div>
      </div>

      {/* Documento Imprimible Oficial con Firmas Digitales Duales */}
      <GaritaPrintSheet
        trip={trip}
        activeBus={activeBus}
        todayStr={selectedDate}
        dayLabel={dayLabel}
        effectiveTripNumber={effectiveTripNumber}
        activeTripLabel={activeTripLabel}
        garitaRows={garitaRows}
        highlightedDni={highlightedDni}
        signatures={activeSignatures}
        onStartSigning={setSigningParty}
        canEditRows={canEditGaritaRows}
        onAddManualRow={
          canEditGaritaRows && onAddManualPassenger && isViewingToday
            ? () => {
                setManualRowDocType('DNI');
                setManualRowDni('');
                setManualRowName('');
                setManualRowStatus('LABORANDO');
                setManualRowNote('');
                setManualRowModalOpen(true);
              }
            : undefined
        }
        onEditRow={
          canEditGaritaRows && onUpdateRecord
            ? (row: GaritaPassengerRow) => {
                if (!row.recordId) return;
                const matched = records.find((r) => r.id === row.recordId);
                if (!matched) return;
                setEditingRowRecord(matched);
                setEditRowDocType(matched.documentType || 'DNI');
                setEditRowDni(matched.dni);
                setEditRowName(matched.fullName);
                setEditRowNote(matched.supervisorNote || '');
              }
            : undefined
        }
        onVoidRow={
          canEditGaritaRows && onToggleVoidRecord
            ? (row: GaritaPassengerRow) => {
                if (!row.recordId) return;
                const recordId = row.recordId;
                const docLabel =
                  row.documentType && row.documentType !== 'DNI' ? row.documentType : 'DNI';
                if (onRequestConfirm) {
                  onRequestConfirm({
                    title: 'Anular pasajero de Garita',
                    description: `¿Anular a ${row.fullName} (${docLabel} ${row.dni}) de esta Hoja de Garita?${
                      isClosedGarita
                        ? ' Como la Garita ya está cerrada, quedará marcada como Corregida.'
                        : ''
                    } Podrás deshacerlo hoy desde Registrar.`,
                    confirmLabel: 'Anular pasajero',
                    destructive: true,
                    onConfirm: () => onToggleVoidRecord(recordId, true),
                  });
                } else {
                  void onToggleVoidRecord(recordId, true);
                }
              }
            : undefined
        }
      />

      <Modal
        open={Boolean(editingRowRecord)}
        title="Editar fila de Garita"
        subtitle={
          isClosedGarita
            ? 'Al guardar en una garita cerrada, el manifiesto quedará marcado como Corregida.'
            : undefined
        }
        onClose={() => setEditingRowRecord(null)}
      >
        {editingRowRecord && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!onUpdateRecord) return;
              const cleanDoc =
                editRowDocType === 'DNI'
                  ? editRowDni.replace(/\D/g, '').slice(0, 8)
                  : editRowDni.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
              if (editRowDocType === 'DNI' && !/^\d{8}$/.test(cleanDoc)) {
                onNotify?.('El DNI debe tener exactamente 8 dígitos.', 'err');
                return;
              }
              if (editRowDocType !== 'DNI' && cleanDoc.length < 4) {
                onNotify?.('El documento debe tener entre 4 y 20 caracteres.', 'err');
                return;
              }
              const cleanName = editRowName.replace(/\s+/g, ' ').trim().toUpperCase();
              if (cleanName.length < 3) {
                onNotify?.('Ingresa el nombre completo del pasajero.', 'err');
                return;
              }
              setSavingRowEdit(true);
              try {
                await onUpdateRecord(editingRowRecord.id, {
                  documentType: editRowDocType,
                  dni: cleanDoc,
                  fullName: cleanName,
                  workerStatus:
                    editingRowRecord.workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO',
                  mode:
                    editingRowRecord.mode === 'salida_bus' ? 'salida_bus' : 'ingreso_manana',
                  supervisorNote: editRowNote.trim(),
                });
                setEditingRowRecord(null);
              } finally {
                setSavingRowEdit(false);
              }
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Tipo de documento">
                <SelectInput
                  value={editRowDocType}
                  onChange={(e) => {
                    const nextType = e.target.value as PassengerDocumentType;
                    setEditRowDocType(nextType);
                    if (nextType === 'DNI') {
                      setEditRowDni((prev) => prev.replace(/\D/g, '').slice(0, 8));
                    }
                  }}
                >
                  <option value="DNI">DNI</option>
                  <option value="CE">CE</option>
                  <option value="PASAPORTE">Pasaporte</option>
                  <option value="OTRO">Otro</option>
                </SelectInput>
              </Field>
              <Field label="Número de documento">
                <TextInput
                  type="text"
                  required
                  inputMode={editRowDocType === 'DNI' ? 'numeric' : 'text'}
                  maxLength={editRowDocType === 'DNI' ? 8 : 20}
                  value={editRowDni}
                  onChange={(e) => {
                    if (editRowDocType === 'DNI') {
                      setEditRowDni(e.target.value.replace(/\D/g, '').slice(0, 8));
                    } else {
                      setEditRowDni(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20)
                      );
                    }
                  }}
                  className="font-mono uppercase"
                />
              </Field>
            </div>
            <Field label="Nombres completos">
              <TextInput
                type="text"
                required
                value={editRowName}
                onChange={(e) => setEditRowName(e.target.value)}
                className="uppercase"
              />
            </Field>
            <Field label="Nota / Paradero (opcional)">
              <TextInput
                type="text"
                maxLength={140}
                value={editRowNote}
                onChange={(e) => setEditRowNote(e.target.value)}
              />
            </Field>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditingRowRecord(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={savingRowEdit}>
                <Check className="h-4 w-4" />
                <span>{savingRowEdit ? 'Guardando...' : 'Guardar cambios'}</span>
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={manualRowModalOpen}
        title="Agregar fila manual a Garita"
        subtitle={
          isClosedGarita
            ? 'Al agregar un pasajero a una garita cerrada, quedará marcada como Corregida.'
            : `Bus ${activeBus.plate} · Viaje ${activeTripNumber}`
        }
        onClose={() => setManualRowModalOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!onAddManualPassenger) return;
            const cleanDoc =
              manualRowDocType === 'DNI'
                ? manualRowDni.replace(/\D/g, '').slice(0, 8)
                : manualRowDni.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
            if (manualRowDocType === 'DNI' && !/^\d{8}$/.test(cleanDoc)) {
              onNotify?.('Ingresa un DNI válido de 8 dígitos.', 'err');
              return;
            }
            if (manualRowDocType !== 'DNI' && cleanDoc.length < 4) {
              onNotify?.('El número de documento debe tener entre 4 y 20 caracteres.', 'err');
              return;
            }
            const cleanName = manualRowName.replace(/\s+/g, ' ').trim().toUpperCase();
            if (cleanName.length < 3) {
              onNotify?.('Ingresa los apellidos y nombres completos.', 'err');
              return;
            }
            setSavingManualRow(true);
            try {
              await onAddManualPassenger({
                documentType: manualRowDocType,
                dni: cleanDoc,
                fullName: cleanName,
                workerStatus: manualRowStatus,
                note: manualRowNote.trim() || 'Agregado manualmente en Garita',
              });
              setManualRowModalOpen(false);
            } finally {
              setSavingManualRow(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Tipo de documento">
              <SelectInput
                value={manualRowDocType}
                onChange={(e) => {
                  const nextType = e.target.value as PassengerDocumentType;
                  setManualRowDocType(nextType);
                  if (nextType === 'DNI') {
                    setManualRowDni((prev) => prev.replace(/\D/g, '').slice(0, 8));
                  }
                }}
              >
                <option value="DNI">DNI (8 dígitos)</option>
                <option value="CE">CE</option>
                <option value="PASAPORTE">Pasaporte</option>
                <option value="OTRO">Otro</option>
              </SelectInput>
            </Field>
            <Field label="Número de documento">
              <TextInput
                type="text"
                required
                inputMode={manualRowDocType === 'DNI' ? 'numeric' : 'text'}
                maxLength={manualRowDocType === 'DNI' ? 8 : 20}
                value={manualRowDni}
                onChange={(e) => {
                  if (manualRowDocType === 'DNI') {
                    setManualRowDni(e.target.value.replace(/\D/g, '').slice(0, 8));
                  } else {
                    setManualRowDni(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20)
                    );
                  }
                }}
                placeholder={manualRowDocType === 'DNI' ? 'Ej. 71234567' : 'N° documento'}
                className="font-mono uppercase"
              />
            </Field>
          </div>
          <Field label="Apellidos y Nombres">
            <TextInput
              type="text"
              required
              value={manualRowName}
              onChange={(e) => setManualRowName(e.target.value)}
              placeholder="Ej. PEREZ GOMEZ JUAN"
              className="uppercase"
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Estado">
              <SelectInput
                value={manualRowStatus}
                onChange={(e) =>
                  setManualRowStatus(e.target.value as 'NUEVO' | 'LABORANDO')
                }
              >
                <option value="LABORANDO">Trabajando</option>
                <option value="NUEVO">Nuevo</option>
              </SelectInput>
            </Field>
            <Field label="Nota (opcional)">
              <TextInput
                type="text"
                maxLength={140}
                value={manualRowNote}
                onChange={(e) => setManualRowNote(e.target.value)}
                placeholder="Paradero o detalle"
              />
            </Field>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setManualRowModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={savingManualRow}>
              <Check className="h-4 w-4" />
              <span>{savingManualRow ? 'Guardando...' : 'Agregar a Garita'}</span>
            </Button>
          </div>
        </form>
      </Modal>

      <SignatureModal
        open={signingParty !== null}
        roleLabel={signingParty === 'driver' ? 'Conductor de Unidad' : 'Responsable de Garita / Vigilancia'}
        defaultSignerName={signingParty === 'driver' ? activeBus.driverName : ''}
        existingSignature={
          signingParty === 'driver' ? activeSignatures.driver : activeSignatures.garita
        }
        onClose={() => setSigningParty(null)}
        onSave={async (sig) => {
          if (!signingParty) return;
          const {arrivalNow, cleanDeparture} = await stampDeviceArrivalTime();
          await onSaveSignature(signingParty, sig, {
            garitaControlTime: arrivalNow,
            manualDepartureTime: cleanDeparture,
            dateStr: selectedDate,
            tripNumber: currentTripNumber || 1,
          });
        }}
      />
    </div>
  );
};
