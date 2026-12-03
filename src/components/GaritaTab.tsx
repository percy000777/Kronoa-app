import React, {useEffect, useMemo, useState} from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileDown,
  FileSpreadsheet,
  History,
  Lock,
  Printer,
  Save,
  Search,
  SlidersHorizontal,
  Webhook,
} from 'lucide-react';
import type {
  BusUnit,
  DailyRecord,
  GaritaPartySignature,
  GaritaReturnReceipt,
  GaritaSignatures,
  TripConfig,
} from '../types';
import {extractDniFromRawScan, resolveRucThreeTier} from '../services/dniResolver';
import {
  EXCEL_MIME_TYPE,
  buildGaritaRows,
  exportGaritaToExcel,
  exportGaritaToPdf,
  formatLocalHhMm,
  getDeviceHhMm,
  getGaritaExcelFilename,
  getGaritaPdfFilename,
  getSpanishDayLabel,
  preloadExcelJs,
} from '../services/pdfExport';
import {triggerDuplicateFeedback, triggerScanFeedback} from '../services/sound';
import {formatShortDmy, getLocalYmd} from '../utils/operationalDate';
import {BluetoothHidCapture} from './BluetoothHidCapture';
import {GaritaArchiveSection} from './GaritaArchiveSection';
import {GaritaDeliveryCard} from './GaritaDeliveryCard';
import {GaritaPrintSheet} from './GaritaPrintSheet';
import {SignatureModal} from './SignatureModal';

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
  makeConfigured?: boolean;
  canEditBusDetails?: boolean;
  isDriverSimple?: boolean;
  onUpdateGaritaPhone: (phone: string) => void;
  onUpdateBusDetails: (patch: Partial<BusUnit>, options?: {silent?: boolean}) => Promise<void>;
  onSaveSignature: (
    party: 'driver' | 'garita',
    sig: GaritaPartySignature,
    meta?: {garitaControlTime?: string; manualDepartureTime?: string}
  ) => Promise<void>;
  onSaveReturnReceipt: (
    receipt: GaritaReturnReceipt | undefined,
    meta?: {garitaControlTime?: string; manualDepartureTime?: string}
  ) => Promise<void>;
  onSendGaritaToMake?: () => Promise<void>;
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
  makeConfigured = false,
  canEditBusDetails = true,
  isDriverSimple = false,
  onUpdateGaritaPhone,
  onUpdateBusDetails,
  onSaveSignature,
  onSaveReturnReceipt,
  onSendGaritaToMake,
  onNotify,
  archiveSignatures = [],
  buses = [],
}) => {
  const [signingParty, setSigningParty] = useState<'driver' | 'garita' | null>(null);
  const [sendingMake, setSendingMake] = useState(false);
  const [showMetaEditor, setShowMetaEditor] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [viewAllDay, setViewAllDay] = useState(false);
  const [showHistoryContingency, setShowHistoryContingency] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [highlightedDni, setHighlightedDni] = useState<string | null>(null);
  const [lookingUpRuc, setLookingUpRuc] = useState<'company' | 'service' | null>(null);

  const effectiveTripNumber = viewAllDay ? 0 : activeTripNumber;
  const sealStorageKey = `kronos_seal_name__${activeBus.id}__${todayStr}__${effectiveTripNumber}`;
  const busRefKey = `kronos_garita_ref__${currentUserKey}__bus__${activeBus.id}`;
  const lastRefKey = `kronos_garita_ref__${currentUserKey}__last`;

  // Devolución y Conformidad de Garita
  const [returnFormat, setReturnFormat] = useState<GaritaReturnReceipt['format']>(
    signatures.returnReceipt?.format || 'digital_firmada'
  );
  const [returnStatus, setReturnStatus] = useState<GaritaReturnReceipt['status']>(
    signatures.returnReceipt?.status || 'CONFORME'
  );
  const [returnedByName, setReturnedByName] = useState(
    signatures.returnReceipt?.returnedByName || signatures.garita?.signerName || ''
  );
  const [returnNotes, setReturnNotes] = useState(signatures.returnReceipt?.notes || '');
  const [returnPhotoDataUrl, setReturnPhotoDataUrl] = useState(
    signatures.returnReceipt?.photoDataUrl || ''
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
  const [garitaTime, setGaritaTime] = useState(signatures.garitaControlTime || '');
  const [garitaManualDepartureTime, setGaritaManualDepartureTime] = useState(
    signatures.manualDepartureTime ??
      activeBus.garitaManualDepartureTime ??
      savedRefInitial.garitaManualDepartureTime ??
      ''
  );
  const [garitaNotes, setGaritaNotes] = useState(
    activeBus.garitaNotes || savedRefInitial.garitaNotes || ''
  );

  const isConformitySaved = Boolean(signatures.returnReceipt);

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
    setGaritaTime(signatures.garitaControlTime || '');
    setGaritaManualDepartureTime(
      signatures.manualDepartureTime ??
        (activeBus.garitaManualDepartureTime || ref.garitaManualDepartureTime || '')
    );
  }, [
    activeBus.id,
    activeBus.garitaManualDepartureTime,
    activeTripNumber,
    signatures.garitaControlTime,
    signatures.manualDepartureTime,
    busRefKey,
    lastRefKey,
  ]);

  useEffect(() => {
    const savedName = readLocalSealName(sealStorageKey);
    if (signatures.returnReceipt) {
      setReturnFormat(signatures.returnReceipt.format);
      setReturnStatus(signatures.returnReceipt.status);
      setReturnedByName(signatures.returnReceipt.returnedByName);
      setReturnNotes(signatures.returnReceipt.notes || '');
      setReturnPhotoDataUrl(signatures.returnReceipt.photoDataUrl || '');
      setSealFileName(
        savedName || (signatures.returnReceipt.photoDataUrl ? 'sello_garita.jpg' : '')
      );
    } else {
      setReturnedByName((prev) => prev || signatures.garita?.signerName || '');
      setReturnNotes('');
      setReturnPhotoDataUrl('');
      setSealFileName(savedName);
    }
  }, [signatures.returnReceipt, signatures.garita?.signerName, sealStorageKey]);

  useEffect(() => {
    if (garitaPhone) {
      setWaPhone(garitaPhone);
    } else if (ownerPhone) {
      setWaPhone((prev) => prev || ownerPhone);
    }
  }, [garitaPhone, ownerPhone]);

  const dayLabel = useMemo(() => getSpanishDayLabel(todayStr), [todayStr]);
  const activeTripLabel =
    effectiveTripNumber > 0 ? (tripLabels[effectiveTripNumber] || '').trim() : '';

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
    () => buildGaritaRows(records, todayStr, activeBus.id, activeBus.plate, effectiveTripNumber),
    [records, todayStr, activeBus.id, activeBus.plate, effectiveTripNumber]
  );

  const mergedArchiveSignatures = useMemo(() => {
    const map = new Map<string, GaritaSignatures>();
    for (const s of archiveSignatures) {
      const k = s.key || `${s.busId}__${s.date}__v${s.tripNumber ?? 1}`;
      map.set(k, s);
    }
    if (signatures.driver || signatures.garita || signatures.returnReceipt) {
      const currentKey =
        signatures.key ||
        `${signatures.busId || activeBus.id}__${signatures.date || todayStr}__v${
          signatures.tripNumber ?? (activeTripNumber || 1)
        }`;
      map.set(currentKey, {
        ...signatures,
        key: currentKey,
        busId: signatures.busId || activeBus.id,
        date: signatures.date || todayStr,
        tripNumber: signatures.tripNumber ?? (activeTripNumber || 1),
        plate: signatures.plate || trip.plate,
        clientCompany: signatures.clientCompany || trip.company,
        route: signatures.route || trip.route,
        driverName: signatures.driverName || trip.driverName,
        garitaCheckpoint: signatures.garitaCheckpoint || trip.garitaCheckpoint,
        garitaControlTime: signatures.garitaControlTime || trip.garitaTime,
        manualDepartureTime:
          signatures.manualDepartureTime || trip.garitaManualDepartureTime,
        passengerCount: signatures.passengerCount ?? garitaRows.length,
      });
    }
    return [...map.values()];
  }, [
    archiveSignatures,
    signatures,
    activeBus.id,
    todayStr,
    activeTripNumber,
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
    const driverSigTxt = signatures.driver
      ? `FIRMADO (${signatures.driver.signerName} · ${formatLocalHhMm(signatures.driver.signedAt)})`
      : 'Pendiente';
    const garitaSigTxt = signatures.garita
      ? `FIRMADO (${signatures.garita.signerName} · ${formatLocalHhMm(signatures.garita.signedAt)})`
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
      `Día / Fecha / Horario: ${dayLabel ? `${dayLabel} ` : ''}${todayStr} · Partida: ${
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
      ...(signatures.returnReceipt
        ? [
            `Devolución / Conformidad Garita: *${signatures.returnReceipt.status}* (${
              signatures.returnReceipt.format === 'impresa_devuelta'
                ? 'Hoja Impresa Devuelta'
                : 'Hoja Digital Firmada'
            }) · ${signatures.returnReceipt.returnedByName} (${formatLocalHhMm(signatures.returnReceipt.returnedAt)})`,
            ...(signatures.returnReceipt.notes
              ? [`Obs. Devolución: ${signatures.returnReceipt.notes}`]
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
  }, [trip, dayLabel, todayStr, garitaRows, signatures, effectiveTripNumber, activeTripLabel]);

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
    const officerName = (returnedByName || signatures.garita?.signerName || '').trim();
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
      } else {
        onNotify?.(res.error || `No se encontró razón social para RUC ${rucVal}.`, 'err');
      }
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

  const handleExportPdf = () => {
    try {
      exportGaritaToPdf(garitaRows, trip, todayStr, signatures);
      onNotify?.('PDF de Garita descargado correctamente.', 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo generar el PDF de Garita.',
        'err'
      );
    }
  };

  const handleExportExcel = async () => {
    try {
      await exportGaritaToExcel(garitaRows, trip, todayStr, signatures);
      onNotify?.('Hoja Excel de Garita descargada correctamente.', 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo generar la Hoja Excel de Garita.',
        'err'
      );
    }
  };

  const handleSendSingleFileWhatsApp = async (target: 'pdf' | 'excel') => {
    setSendingWaTarget(target);
    try {
      const isPdf = target === 'pdf';
      const blob = isPdf
        ? exportGaritaToPdf(garitaRows, trip, todayStr, signatures, {returnBlob: true})
        : await exportGaritaToExcel(garitaRows, trip, todayStr, signatures, {returnBlob: true});
      const filename = isPdf
        ? getGaritaPdfFilename(trip, todayStr)
        : getGaritaExcelFilename(trip, todayStr);
      const mimeType = isPdf ? 'application/pdf' : EXCEL_MIME_TYPE;
      const label = isPdf ? 'PDF' : 'Excel';

      const waMessage = `*${isPdf ? 'MANIFIESTO PDF DE GARITA' : 'HOJA EXCEL DE GARITA'} — ${trip.plate} (${todayStr})*\nArchivo: ${filename}\n\n${whatsappGaritaText}`;
      const formattedWa = formatWaPhone(waPhone);
      const waHref = formattedWa
        ? `https://wa.me/${formattedWa}?text=${encodeURIComponent(waMessage)}`
        : `https://wa.me/?text=${encodeURIComponent(waMessage)}`;

      const isMobileDevice =
        typeof navigator !== 'undefined' &&
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

      const navShare =
        typeof navigator !== 'undefined'
          ? (navigator as Navigator & {
              canShare?: (data: ShareData) => boolean;
              share?: (data: ShareData) => Promise<void>;
            })
          : null;

      if (isMobileDevice && blob && navShare && typeof navShare.share === 'function') {
        const files = [new File([blob], filename, {type: mimeType})];
        const supportsFiles = !navShare.canShare || navShare.canShare({files});
        if (supportsFiles) {
          try {
            await navShare.share({
              title: `Garita ${label} · ${trip.plate} (${todayStr})`,
              text: waMessage,
              files,
            });
            setLastWaShare(null);
            onNotify?.(`${label} de Garita enviado por WhatsApp correctamente.`, 'ok');
            return;
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
              return;
            }
            try {
              await navShare.share({files});
              setLastWaShare(null);
              onNotify?.(`${label} de Garita enviado por WhatsApp correctamente.`, 'ok');
              return;
            } catch (err2) {
              if (err2 instanceof DOMException && err2.name === 'AbortError') {
                return;
              }
            }
          }
        }
      }

      if (blob) {
        triggerFileBlobDownload(blob, filename);
      } else if (isPdf) {
        exportGaritaToPdf(garitaRows, trip, todayStr, signatures);
      } else {
        await exportGaritaToExcel(garitaRows, trip, todayStr, signatures);
      }

      setLastWaShare({label, filename, waHref});
      triggerExternalLink(waHref);

      onNotify?.(
        `${label} descargado (${filename}) y WhatsApp abierto. Adjunta el archivo descargado en el chat.`,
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

  const handleTriggerMake = async () => {
    if (!onSendGaritaToMake) return;
    setSendingMake(true);
    try {
      await onSendGaritaToMake();
    } finally {
      setSendingMake(false);
    }
  };

  const handlePrint = () => {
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
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 font-mono text-xs font-extrabold tracking-wider text-emerald-300 shrink-0">
              {trip.plate}
            </span>
            <span className="rounded-full bg-amber-400 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-zinc-950 shrink-0">
              {effectiveTripNumber > 0
                ? `VIAJE ${effectiveTripNumber}${activeTripLabel ? ` · ${activeTripLabel}` : ''}`
                : 'TODO EL DÍA'}
            </span>
            <span className="text-xs font-bold uppercase tracking-wide text-slate-300">
              {garitaRows.length} PASAJERO{garitaRows.length === 1 ? '' : 'S'}
            </span>
            {isConformitySaved && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-200">
                <Lock className="h-3 w-3 shrink-0" />
                <span>Conformidad Sellada · PDF No Editable</span>
              </span>
            )}
            {activeBus.shift === 'NOCHE' && todayStr !== getLocalYmd() && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                Turno Noche · {formatShortDmy(todayStr)}
              </span>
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
          {/* Fila 1: Selector de viaje + Más opciones */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="garita-trip-select"
                className="text-sm font-bold text-slate-800 whitespace-nowrap"
              >
                Viaje:
              </label>

              <select
                id="garita-trip-select"
                value={String(activeTripNumber)}
                onChange={(e) => {
                  setViewAllDay(false);
                  onSelectTrip(Number(e.target.value));
                }}
                className="min-h-[44px] rounded-xl border border-slate-800 bg-[#161d29] px-3.5 py-1.5 text-sm font-extrabold text-amber-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              >
                {availableTrips.map((t) => {
                  const lbl = (tripLabels[t] || '').trim();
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
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-xs font-extrabold leading-none ${
                      showHistoryContingency
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {contingencyArchiveCount}
                  </span>
                )}
              </button>

              {!isDriverSimple && onSendGaritaToMake && makeConfigured && (
                <button
                  type="button"
                  onClick={handleTriggerMake}
                  disabled={sendingMake || !isOnline}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-sm font-bold text-blue-900 hover:bg-blue-100 disabled:opacity-50"
                >
                  <Webhook className="h-4 w-4 shrink-0" />
                  <span>{sendingMake ? 'Enviando...' : 'Enviar a Make'}</span>
                </button>
              )}
            </div>
          )}

          {showHistoryContingency && (
            <div className="pt-0.5">
              <GaritaArchiveSection
                signatures={mergedArchiveSignatures}
                buses={buses.length > 0 ? buses : [activeBus]}
                records={records}
                todayStr={todayStr}
                title="Históricos de Garita (Respaldo PDF y Excel)"
                subtitle="PDFs y hojas Excel (.xlsx) guardados para reenviar o entregar cuando los necesites."
              />
            </div>
          )}

          {/* Fila 2: Barra Plegable Datos de Garita (RUC, Lic., Hora, Obs.) */}
          <div>
            <button
              type="button"
              onClick={() => setShowMetaEditor((v) => !v)}
              className="min-h-[42px] w-full flex items-center justify-between gap-2 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-800 hover:bg-slate-50 shadow-2xs transition-colors"
            >
              <span className="w-4 shrink-0 hidden sm:inline" aria-hidden="true" />
              <span className="inline-flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="h-4 w-4 text-slate-700 shrink-0" />
                <span className="truncate">Datos de Garita (RUC, Lic., Hora, Obs.)</span>
              </span>
              {showMetaEditor ? (
                <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
              )}
            </button>

            {showMetaEditor && (
              canEditBusDetails ? (
                <form
                  onSubmit={handleSaveGaritaMeta}
                  className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs"
                >
                  <div className="border-b border-slate-100 pb-2 text-[11px] text-slate-600">
                    <span>
                      Los datos guardados aquí quedan por defecto para los siguientes viajes de este bus y otros días.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Empresa Cliente</span>
                      <input
                        type="text"
                        value={clientCompany}
                        onChange={(e) => setClientCompany(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">RUC Empresa Cliente</span>
                      <div className="mt-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={15}
                          placeholder="20XXXXXXXXX"
                          value={companyRuc}
                          onChange={(e) => setCompanyRuc(e.target.value.replace(/\D/g, '').slice(0, 15))}
                          className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                        />
                        <button
                          type="button"
                          disabled={lookingUpRuc !== null}
                          onClick={() => {
                            void handleLookupRucField('company');
                          }}
                          title="Completar Razón Social desde RUC"
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50 shrink-0"
                        >
                          <Search className="h-3.5 w-3.5" />
                          <span>{lookingUpRuc === 'company' ? '...' : 'RUC'}</span>
                        </button>
                      </div>
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Empresa Transportista</span>
                      <input
                        type="text"
                        value={serviceCompany}
                        onChange={(e) => setServiceCompany(e.target.value)}
                        placeholder="KRONOS Flotas"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">RUC Transportista</span>
                      <div className="mt-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={15}
                          placeholder="20XXXXXXXXX"
                          value={serviceRuc}
                          onChange={(e) => setServiceRuc(e.target.value.replace(/\D/g, '').slice(0, 15))}
                          className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                        />
                        <button
                          type="button"
                          disabled={lookingUpRuc !== null}
                          onClick={() => {
                            void handleLookupRucField('service');
                          }}
                          title="Completar Razón Social desde RUC"
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50 shrink-0"
                        >
                          <Search className="h-3.5 w-3.5" />
                          <span>{lookingUpRuc === 'service' ? '...' : 'RUC'}</span>
                        </button>
                      </div>
                    </label>

                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Nombre del Conductor</span>
                      <input
                        type="text"
                        value={driverName}
                        onChange={(e) => setDriverName(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">DNI del Conductor</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        placeholder="8 dígitos"
                        value={driverDni}
                        onChange={(e) => setDriverDni(e.target.value.replace(/\D/g, '').slice(0, 12))}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Licencia / Brevete</span>
                      <input
                        type="text"
                        placeholder="Ej. Q44556677 (A-IIIb)"
                        value={driverLicense}
                        onChange={(e) => setDriverLicense(e.target.value.toUpperCase())}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Placa del Vehículo</span>
                      <input
                        type="text"
                        value={plate}
                        onChange={(e) => setPlate(e.target.value.toUpperCase())}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-900"
                      />
                    </label>

                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Tipo / Capacidad Unidad</span>
                      <input
                        type="text"
                        placeholder="Ej. Bus Mercedes 45 pax"
                        value={vehicleType}
                        onChange={(e) => setVehicleType(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Ruta del Servicio</span>
                      <input
                        type="text"
                        value={route}
                        onChange={(e) => setRoute(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Garita / Puerta de Control</span>
                      <input
                        type="text"
                        placeholder="Ej. Garita Principal / Puerta 2"
                        value={garitaCheckpoint}
                        onChange={(e) => setGaritaCheckpoint(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">Hora de Partida (Manual)</span>
                      <input
                        type="time"
                        value={garitaManualDepartureTime}
                        onChange={(e) => setGaritaManualDepartureTime(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-slate-600">
                        Llegada a Garita (Editable / Auto)
                      </span>
                      <input
                        type="time"
                        value={garitaTime}
                        onChange={(e) => setGaritaTime(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                      />
                    </label>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <label className="flex-1 block">
                      <span className="text-[11px] font-bold text-slate-600">
                        Observaciones / Documentación en Garita (SOAT, Rev. Técnica, Guías, etc.)
                      </span>
                      <input
                        type="text"
                        maxLength={200}
                        placeholder="Ej. SOAT y Rev. Técnica vigentes · Unidad inspeccionada conforme"
                        value={garitaNotes}
                        onChange={(e) => setGaritaNotes(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={savingMeta}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{savingMeta ? 'Guardando...' : 'Guardar'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-xs text-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <span className="text-slate-500">Empresa: </span>
                    <strong>{trip.company}</strong>
                    {trip.companyRuc ? ` · RUC ${trip.companyRuc}` : ''}
                  </div>
                  <div>
                    <span className="text-slate-500">Conductor: </span>
                    <strong>{trip.driverName}</strong>
                    {trip.driverLicense ? ` · Lic ${trip.driverLicense}` : ''}
                  </div>
                  <div>
                    <span className="text-slate-500">Garita: </span>
                    <strong>{trip.garitaCheckpoint}</strong>
                  </div>
                </div>
              )
            )}
          </div>

          {/* Fila 3: Hora de Partida (Manual) PRIMERO + Llegada a Garita (Auto reloj equipo) SEGUNDO */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-0.5">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-800">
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
                  className="bg-transparent font-mono text-xs font-extrabold text-slate-900 focus:outline-none"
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
            signatures={signatures}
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
            onClearReturnReceipt={() => onSaveReturnReceipt(undefined)}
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
        todayStr={todayStr}
        dayLabel={dayLabel}
        effectiveTripNumber={effectiveTripNumber}
        activeTripLabel={activeTripLabel}
        garitaRows={garitaRows}
        highlightedDni={highlightedDni}
        signatures={signatures}
        onStartSigning={setSigningParty}
      />

      <SignatureModal
        open={signingParty !== null}
        roleLabel={signingParty === 'driver' ? 'Conductor de Unidad' : 'Responsable de Garita / Vigilancia'}
        defaultSignerName={signingParty === 'driver' ? activeBus.driverName : ''}
        existingSignature={signingParty === 'driver' ? signatures.driver : signatures.garita}
        onClose={() => setSigningParty(null)}
        onSave={async (sig) => {
          if (!signingParty) return;
          const {arrivalNow, cleanDeparture} = await stampDeviceArrivalTime();
          await onSaveSignature(signingParty, sig, {
            garitaControlTime: arrivalNow,
            manualDepartureTime: cleanDeparture,
          });
        }}
      />
    </div>
  );
};
