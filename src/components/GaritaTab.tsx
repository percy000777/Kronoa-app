import React, {useEffect, useMemo, useState} from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  MessageCircle,
  PenTool,
  Printer,
  RotateCcw,
  Save,
  Send,
  SlidersHorizontal,
  Trash2,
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
import {
  buildGaritaRows,
  exportGaritaToExcel,
  exportGaritaToPdf,
  getGaritaExcelFilename,
  getGaritaPdfFilename,
  getSpanishDayLabel,
} from '../services/pdfExport';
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
  makeConfigured?: boolean;
  canEditBusDetails?: boolean;
  isDriverSimple?: boolean;
  onUpdateGaritaPhone: (phone: string) => void;
  onUpdateBusDetails: (patch: Partial<BusUnit>) => Promise<void>;
  onSaveSignature: (party: 'driver' | 'garita', sig: GaritaPartySignature) => Promise<void>;
  onSaveReturnReceipt: (receipt: GaritaReturnReceipt | undefined) => Promise<void>;
  onSendGaritaToMake?: () => Promise<void>;
  onNotify?: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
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
  return new Date().toTimeString().slice(0, 5);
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
  makeConfigured = false,
  canEditBusDetails = true,
  isDriverSimple = false,
  onUpdateGaritaPhone,
  onUpdateBusDetails,
  onSaveSignature,
  onSaveReturnReceipt,
  onSendGaritaToMake,
  onNotify,
}) => {
  const [signingParty, setSigningParty] = useState<'driver' | 'garita' | null>(null);
  const [sendingMake, setSendingMake] = useState(false);
  const [showMetaEditor, setShowMetaEditor] = useState(false);
  const [viewAllDay, setViewAllDay] = useState(false);
  const [showReturnSection, setShowReturnSection] = useState(
    !isDriverSimple || Boolean(signatures.returnReceipt)
  );
  const [savingMeta, setSavingMeta] = useState(false);

  // Devolución y Conformidad de Garita (Hoja Impresa o Digital Firmada)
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
  const [returnTargetPhone, setReturnTargetPhone] = useState(ownerPhone);
  const [savingReturn, setSavingReturn] = useState(false);

  // Campos completos exigidos en Garita (sincronizables al Bus)
  const [clientCompany, setClientCompany] = useState(activeBus.clientCompany);
  const [companyRuc, setCompanyRuc] = useState(activeBus.companyRuc || '');
  const [serviceCompany, setServiceCompany] = useState(
    activeBus.serviceCompany || 'KRONOS Flotas'
  );
  const [serviceRuc, setServiceRuc] = useState(activeBus.serviceRuc || '');
  const [driverName, setDriverName] = useState(activeBus.driverName);
  const [driverDni, setDriverDni] = useState(activeBus.driverDni || '');
  const [driverLicense, setDriverLicense] = useState(activeBus.driverLicense || '');
  const [plate, setPlate] = useState(activeBus.plate);
  const [vehicleType, setVehicleType] = useState(activeBus.vehicleType || '');
  const [route, setRoute] = useState(activeBus.route);
  const [garitaCheckpoint, setGaritaCheckpoint] = useState(
    activeBus.garitaCheckpoint || 'Garita Principal'
  );
  const [garitaTime, setGaritaTime] = useState(
    activeBus.garitaDepartureTime || getNowHhMm()
  );
  const [garitaNotes, setGaritaNotes] = useState(activeBus.garitaNotes || '');

  useEffect(() => {
    setClientCompany(activeBus.clientCompany);
    setCompanyRuc(activeBus.companyRuc || '');
    setServiceCompany(activeBus.serviceCompany || 'KRONOS Flotas');
    setServiceRuc(activeBus.serviceRuc || '');
    setDriverName(activeBus.driverName);
    setDriverDni(activeBus.driverDni || '');
    setDriverLicense(activeBus.driverLicense || '');
    setPlate(activeBus.plate);
    setVehicleType(activeBus.vehicleType || '');
    setRoute(activeBus.route);
    setGaritaCheckpoint(activeBus.garitaCheckpoint || 'Garita Principal');
    setGaritaTime(activeBus.garitaDepartureTime || getNowHhMm());
    setGaritaNotes(activeBus.garitaNotes || '');
  }, [activeBus]);

  useEffect(() => {
    if (signatures.returnReceipt) {
      setReturnFormat(signatures.returnReceipt.format);
      setReturnStatus(signatures.returnReceipt.status);
      setReturnedByName(signatures.returnReceipt.returnedByName);
      setReturnNotes(signatures.returnReceipt.notes || '');
      setReturnPhotoDataUrl(signatures.returnReceipt.photoDataUrl || '');
    } else {
      setReturnedByName((prev) => prev || signatures.garita?.signerName || '');
      setReturnNotes('');
      setReturnPhotoDataUrl('');
    }
  }, [signatures.returnReceipt, signatures.garita?.signerName]);

  useEffect(() => {
    setReturnTargetPhone((prev) => prev || ownerPhone);
  }, [ownerPhone]);

  const dayLabel = useMemo(() => getSpanishDayLabel(todayStr), [todayStr]);

  const effectiveTripNumber = viewAllDay ? 0 : activeTripNumber;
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
      garitaTime: garitaTime.trim() || getNowHhMm(),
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

  const garitaWa = formatWaPhone(garitaPhone);

  const whatsappGaritaText = useMemo(() => {
    const driverSigTxt = signatures.driver
      ? `FIRMADO (${signatures.driver.signerName} · ${signatures.driver.signedAt.slice(11, 16)})`
      : 'Pendiente';
    const garitaSigTxt = signatures.garita
      ? `FIRMADO (${signatures.garita.signerName} · ${signatures.garita.signedAt.slice(11, 16)})`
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
      `Día / Fecha / Hora: ${dayLabel ? `${dayLabel} ` : ''}${todayStr} · ${trip.garitaTime} (${trip.shift})`,
      `Viaje: ${
        effectiveTripNumber > 0
          ? `Viaje ${effectiveTripNumber}${activeTripLabel ? ` (${activeTripLabel})` : ''}`
          : 'Todos los viajes del día'
      }`,
      `Placa: *${trip.plate}*${trip.vehicleType ? ` · ${trip.vehicleType}` : ''}`,
      `Chofer: ${trip.driverName}${driverExtra ? ` (${driverExtra})` : ''}`,
      `Ruta: ${trip.route}`,
      `Garita / Control: ${trip.garitaCheckpoint || 'Garita Principal'}`,
      ...(trip.garitaNotes ? [`Obs.: ${trip.garitaNotes}`] : []),
      `Total Pasajeros: *${garitaRows.length}*`,
      `Firma Chofer: ${driverSigTxt}`,
      `V°B° Garita: ${garitaSigTxt}`,
      ...(signatures.returnReceipt
        ? [
            `Devolución / Conformidad Garita: *${signatures.returnReceipt.status}* (${
              signatures.returnReceipt.format === 'impresa_devuelta'
                ? 'Hoja Impresa Devuelta'
                : 'Hoja Digital Firmada'
            }) · ${signatures.returnReceipt.returnedByName} (${signatures.returnReceipt.returnedAt.slice(11, 16)})`,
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
  }, [trip, dayLabel, todayStr, garitaRows, signatures]);

  const garitaWaHref = garitaWa
    ? `https://wa.me/${garitaWa}?text=${encodeURIComponent(whatsappGaritaText)}`
    : `https://wa.me/?text=${encodeURIComponent(whatsappGaritaText)}`;

  const returnReceiptWaText = useMemo(() => {
    const rec = signatures.returnReceipt;
    const statusLabel = rec?.status || returnStatus;
    const formatLabel =
      (rec?.format || returnFormat) === 'impresa_devuelta'
        ? 'Hoja Impresa Devuelta (Física)'
        : 'Hoja Digital Firmada';
    const officer = rec?.returnedByName || returnedByName || signatures.garita?.signerName || 'Garita';
    const timePart = rec?.returnedAt
      ? `${rec.returnedAt.slice(0, 10)} ${rec.returnedAt.slice(11, 16)}`
      : `${todayStr} ${getNowHhMm()}`;
    const notesPart = rec?.notes || returnNotes;

    return [
      `*CONSTANCIA DE DEVOLUCIÓN DE GARITA — KRONOS*`,
      `Estado: *${statusLabel}*`,
      `Modalidad: ${formatLabel}`,
      `Bus / Placa: *${trip.plate}* · Empresa: ${trip.company}`,
      `Chofer: ${trip.driverName} · Pasajeros: ${garitaRows.length}`,
      `Garita: ${trip.garitaCheckpoint || 'Garita Principal'}`,
      `Responsable que devuelve: *${officer}*`,
      `Fecha y Hora de Devolución: ${timePart}`,
      ...(notesPart ? [`Observaciones: ${notesPart}`] : []),
      ``,
      `Doy fe de que la hoja de control de pasajeros ha sido revisada y devuelta conforme.`,
    ].join('\n');
  }, [
    signatures.returnReceipt,
    signatures.garita?.signerName,
    returnStatus,
    returnFormat,
    returnedByName,
    returnNotes,
    todayStr,
    trip,
    garitaRows.length,
  ]);

  const returnTargetWa = formatWaPhone(returnTargetPhone);
  const returnWaHref = returnTargetWa
    ? `https://wa.me/${returnTargetWa}?text=${encodeURIComponent(returnReceiptWaText)}`
    : `https://wa.me/?text=${encodeURIComponent(returnReceiptWaText)}`;

  const handleReturnPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setReturnPhotoDataUrl(canvas.toDataURL('image/jpeg', 0.72));
        } else {
          setReturnPhotoDataUrl(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const officerName = (returnedByName || signatures.garita?.signerName || '').trim();
    if (!officerName) {
      onNotify?.('Ingresa el nombre del responsable de Garita que da fe de conformidad.', 'err');
      return;
    }
    setSavingReturn(true);
    try {
      await onSaveReturnReceipt({
        status: returnStatus,
        format: returnFormat,
        returnedByName: officerName,
        returnedAt: new Date().toISOString(),
        notes: returnNotes.trim() || undefined,
        photoDataUrl: returnPhotoDataUrl || undefined,
      });
    } finally {
      setSavingReturn(false);
    }
  };

  const handleSaveGaritaMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeta(true);
    try {
      await onUpdateBusDetails({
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
        garitaCheckpoint: garitaCheckpoint.trim(),
        garitaDepartureTime: garitaTime.trim(),
        garitaNotes: garitaNotes.trim(),
      });
      setShowMetaEditor(false);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSharePdfWhatsApp = async () => {
    const blob = exportGaritaToPdf(garitaRows, trip, todayStr, signatures, {returnBlob: true});
    const filename = getGaritaPdfFilename(trip, todayStr);
    if (blob && typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        const pdfFile = new File([blob], filename, {type: 'application/pdf'});
        const navShare = navigator as Navigator & {
          canShare?: (data: ShareData) => boolean;
          share: (data: ShareData) => Promise<void>;
        };
        if (!navShare.canShare || navShare.canShare({files: [pdfFile]})) {
          await navShare.share({
            title: `Hoja de Garita ${trip.plate} (${todayStr})`,
            text: `Manifiesto de Garita ${trip.company} - Bus ${trip.plate}`,
            files: [pdfFile],
          });
          onNotify?.('Documento PDF de Garita compartido.', 'ok');
          return;
        }
      } catch {
        // Si el usuario cancela o no soporta adjuntar archivo en navegador de escritorio, continúa con descarga + WhatsApp
      }
    }

    exportGaritaToPdf(garitaRows, trip, todayStr, signatures);
    onNotify?.(
      isDriverSimple
        ? 'PDF de Garita descargado en tu dispositivo.'
        : 'PDF descargado en tu dispositivo. Adjunta el archivo descargado en el chat de WhatsApp de Garita.',
      'info'
    );
  };

  const handleShareExcelWhatsApp = async () => {
    const blob = exportGaritaToExcel(garitaRows, trip, todayStr, signatures, {returnBlob: true});
    const filename = getGaritaExcelFilename(trip, todayStr);
    if (blob && typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        const xlsFile = new File([blob], filename, {type: 'application/vnd.ms-excel'});
        const navShare = navigator as Navigator & {
          canShare?: (data: ShareData) => boolean;
          share: (data: ShareData) => Promise<void>;
        };
        if (!navShare.canShare || navShare.canShare({files: [xlsFile]})) {
          await navShare.share({
            title: `Excel Garita ${trip.plate} (${todayStr})`,
            text: `Manifiesto Excel ${trip.company} - Bus ${trip.plate}`,
            files: [xlsFile],
          });
          onNotify?.('Archivo Excel de Garita compartido.', 'ok');
          return;
        }
      } catch {
        // Continúa con descarga directa
      }
    }

    exportGaritaToExcel(garitaRows, trip, todayStr, signatures);
    onNotify?.(
      isDriverSimple
        ? 'Excel (.xls) de Garita descargado en tu dispositivo.'
        : 'Excel (.xls) descargado. Adjunta el archivo descargado en WhatsApp para enviarlo al Dueño o Garita.',
      'info'
    );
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
      exportGaritaToPdf(garitaRows, trip, todayStr, signatures);
      onNotify?.(
        'En celular se generó el PDF de este viaje listo para imprimir o compartir.',
        'info'
      );
      return;
    }
    try {
      window.print();
    } catch {
      exportGaritaToPdf(garitaRows, trip, todayStr, signatures);
      onNotify?.('PDF de Garita descargado para imprimir.', 'info');
    }
  };

  return (
    <div className="space-y-4 min-w-0 overflow-hidden">
      {/* Barra de Acciones e Impresión / Envío a Garita */}
      <div className="no-print rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-sm min-w-0">
        <div className="bg-gradient-to-r from-[#12161f] via-[#171d29] to-[#0d1017] p-4 sm:px-5 text-white space-y-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:space-y-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-black tracking-wider text-emerald-300">
                {trip.plate}
              </span>
              <span className="rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase text-zinc-950">
                {effectiveTripNumber > 0
                  ? `Viaje ${effectiveTripNumber}${activeTripLabel ? ` · ${activeTripLabel}` : ''}`
                  : 'Todo el día'}
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {garitaRows.length} pasajeros
              </span>
            </div>
            <h2 className="mt-1 text-base font-extrabold text-white">
              Hoja de Garita Firmada
            </h2>
            <p className="text-xs text-slate-300">
              {isDriverSimple
                ? 'Lista de pasajeros por viaje para exportar en PDF, Excel, imprimir y firmar en garita.'
                : 'Incluye Chofer (DNI/Licencia), RUC, Placa, Día/Hora, Ruta, Garita y Firmas Digitales.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => exportGaritaToPdf(garitaRows, trip, todayStr, signatures)}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 sm:px-4"
            >
              <FileDown className="h-4 w-4 shrink-0" />
              <span>Exportar PDF</span>
            </button>

            <button
              type="button"
              onClick={() => exportGaritaToExcel(garitaRows, trip, todayStr, signatures)}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 sm:px-4"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-300" />
              <span>Hoja Excel</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="col-span-2 sm:col-span-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 sm:px-4"
            >
              <Printer className="h-4 w-4 shrink-0" />
              <span>Imprimir</span>
            </button>
          </div>
        </div>

        {/* Selector de Reporte por Viaje del Día */}
        <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-600 mr-1">
              Reporte por viaje:
            </span>
            {availableTrips.map((t) => {
              const selected = !viewAllDay && t === activeTripNumber;
              const lbl = (tripLabels[t] || '').trim();
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setViewAllDay(false);
                    onSelectTrip(t);
                  }}
                  className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                    selected
                      ? 'bg-slate-900 text-amber-300'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Viaje {t}{lbl ? ` · ${lbl}` : ''}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setViewAllDay(true)}
              className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                viewAllDay
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              Todo el día
            </button>
          </div>
          <span className="text-[11px] text-slate-500">
            Cada viaje genera PDF y Excel propio
          </span>
        </div>

        <div className="p-4 space-y-3.5">

        {/* Toggle para editar todos los datos obligatorios de Garita (solo Empresa / Supervisor) */}
        <div className="pt-0.5">
          {canEditBusDetails ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowMetaEditor((v) => !v)}
                className="min-h-[40px] w-full sm:w-auto inline-flex items-center justify-between gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 text-left"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                  <span className="leading-snug">
                    Datos de Garita (RUC, Lic., Hora, Obs.)
                  </span>
                </span>
                {showMetaEditor ? (
                  <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
                )}
              </button>

              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-slate-600">
                  Hora Control: {garitaTime || getNowHhMm()}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const now = getNowHhMm();
                    setGaritaTime(now);
                    onUpdateBusDetails({garitaDepartureTime: now}).catch(() => {});
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800 hover:bg-blue-100"
                >
                  <Clock className="h-3 w-3" />
                  <span>Sellar Hora Actual</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <span>
                <strong>Bus {activeBus.plate} (Solo Lectura):</strong> los datos de la unidad son administrados por la Empresa.
              </span>
              <span className="font-mono font-bold text-slate-800">
                Hora Control: {garitaTime || getNowHhMm()}
              </span>
            </div>
          )}

          {canEditBusDetails && showMetaEditor && (
            <form
              onSubmit={handleSaveGaritaMeta}
              className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3"
            >
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">Empresa Cliente</span>
                  <input
                    type="text"
                    value={clientCompany}
                    onChange={(e) => setClientCompany(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">RUC Empresa Cliente</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="20XXXXXXXXX"
                    value={companyRuc}
                    onChange={(e) => setCompanyRuc(e.target.value.replace(/\D/g, '').slice(0, 15))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">Empresa Transportista</span>
                  <input
                    type="text"
                    value={serviceCompany}
                    onChange={(e) => setServiceCompany(e.target.value)}
                    placeholder="KRONOS Flotas"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">RUC Transportista</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="20XXXXXXXXX"
                    value={serviceRuc}
                    onChange={(e) => setServiceRuc(e.target.value.replace(/\D/g, '').slice(0, 15))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">Nombre del Chofer</span>
                  <input
                    type="text"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">DNI del Chofer</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    placeholder="8 dígitos"
                    value={driverDni}
                    onChange={(e) => setDriverDni(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">Licencia / Brevete</span>
                  <input
                    type="text"
                    placeholder="Ej. Q44556677 (A-IIIb)"
                    value={driverLicense}
                    onChange={(e) => setDriverLicense(e.target.value.toUpperCase())}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">Placa del Vehículo</span>
                  <input
                    type="text"
                    value={plate}
                    onChange={(e) => setPlate(e.target.value.toUpperCase())}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs uppercase text-slate-900"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">Tipo / Capacidad Unidad</span>
                  <input
                    type="text"
                    placeholder="Ej. Bus Mercedes 45 pax"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">Ruta del Servicio</span>
                  <input
                    type="text"
                    value={route}
                    onChange={(e) => setRoute(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">Garita / Puerta de Control</span>
                  <input
                    type="text"
                    placeholder="Ej. Garita Principal / Puerta 2"
                    value={garitaCheckpoint}
                    onChange={(e) => setGaritaCheckpoint(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">Hora de Control (HH:mm)</span>
                  <input
                    type="time"
                    value={garitaTime}
                    onChange={(e) => setGaritaTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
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
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                  />
                </label>
                <button
                  type="submit"
                  disabled={savingMeta}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingMeta ? 'Guardando...' : 'Guardar en Bus y Garita'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Bloque Envío Digital a Garita vía WhatsApp / Make (solo Creador) o Compartir PDF/Excel (Chofer) */}
        {isDriverSimple ? (
          <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:items-center">
              <button
                type="button"
                onClick={handleSharePdfWhatsApp}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition-colors"
              >
                <Send className="h-4 w-4 shrink-0" />
                <span>Compartir PDF</span>
              </button>

              <button
                type="button"
                onClick={handleShareExcelWhatsApp}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-600 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-900 hover:bg-teal-100 transition-colors"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0" />
                <span>Compartir Excel</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowReturnSection((v) => !v)}
              className="min-h-[40px] w-full sm:w-auto inline-flex items-center justify-between gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
            >
              <span className="inline-flex items-center gap-1.5">
                <FileCheck2 className="h-4 w-4 text-emerald-700" />
                <span>Conformidad de Garita</span>
              </span>
              {showReturnSection ? (
                <ChevronUp className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              )}
            </button>
          </div>
        ) : (
          <div className="border-t border-slate-100 pt-3 grid grid-cols-1 gap-2.5 md:grid-cols-12 items-end">
            <label className="md:col-span-4 block">
              <span className="text-[11px] font-bold text-slate-600">
                WhatsApp de Garita / Vigilancia (opcional)
              </span>
              <input
                type="tel"
                value={garitaPhone}
                onChange={(e) => onUpdateGaritaPhone(e.target.value)}
                placeholder="Ej. 987654321"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </label>

            <div className="md:col-span-8 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <a
                href={garitaWaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition-colors"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>Enviar Lista WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={handleSharePdfWhatsApp}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition-colors"
              >
                <Send className="h-4 w-4 shrink-0" />
                <span>Enviar PDF</span>
              </button>

              <button
                type="button"
                onClick={handleShareExcelWhatsApp}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-600 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-900 hover:bg-teal-100 transition-colors"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0" />
                <span>Enviar Excel</span>
              </button>

              {onSendGaritaToMake && makeConfigured && (
                <button
                  type="button"
                  onClick={handleTriggerMake}
                  disabled={sendingMake || !isOnline}
                  className="min-h-[42px] sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-900 hover:bg-blue-100 disabled:opacity-50 transition-colors"
                  title="Enviar manifiesto firmado a Make / Bot automático"
                >
                  <Webhook className="h-4 w-4 shrink-0" />
                  <span>{sendingMake ? 'Enviando...' : 'Enviar a Make'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Devolución y Conformidad del Responsable de Garita (Impresa o Digital Firmada) */}
        {(!isDriverSimple || showReturnSection) && (
        <form
          onSubmit={handleSaveReturnSubmit}
          className="border-t border-slate-100 pt-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Devolución y Conformidad de Garita (Hoja Impresa o Digital Firmada)
                </h3>
                <p className="text-[11px] text-slate-500">
                  El responsable de Garita registra la devolución conforme para dar fe al chofer y a la empresa.
                </p>
              </div>
            </div>

            {signatures.returnReceipt && (
              <span
                className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold ${
                  signatures.returnReceipt.status === 'CONFORME'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-500 text-slate-950'
                }`}
              >
                DEVUELTA: {signatures.returnReceipt.status} ·{' '}
                {signatures.returnReceipt.returnedAt.slice(11, 16)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <span className="text-[11px] font-bold text-slate-600">Modalidad de Hoja</span>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setReturnFormat('digital_firmada')}
                  className={`min-h-[38px] rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                    returnFormat === 'digital_firmada'
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Digital Firmada
                </button>
                <button
                  type="button"
                  onClick={() => setReturnFormat('impresa_devuelta')}
                  className={`min-h-[38px] rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                    returnFormat === 'impresa_devuelta'
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Impresa Devuelta
                </button>
              </div>
            </div>

            <div>
              <span className="text-[11px] font-bold text-slate-600">Conformidad</span>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setReturnStatus('CONFORME')}
                  className={`min-h-[38px] rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                    returnStatus === 'CONFORME'
                      ? 'border-emerald-700 bg-emerald-600 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  CONFORME
                </button>
                <button
                  type="button"
                  onClick={() => setReturnStatus('OBSERVADO')}
                  className={`min-h-[38px] rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                    returnStatus === 'OBSERVADO'
                      ? 'border-amber-600 bg-amber-500 text-slate-950'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  OBSERVADO
                </button>
              </div>
            </div>

            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">
                Responsable de Garita que Devuelve
              </span>
              <input
                type="text"
                value={returnedByName}
                onChange={(e) => setReturnedByName(e.target.value)}
                placeholder="Nombre y Apellido / Agente"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">
                Nota / Sello de Conformidad (opcional)
              </span>
              <input
                type="text"
                maxLength={160}
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder="Ej. Pasajeros verificados al 100%"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="min-h-[40px] inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100">
              <Camera className="h-4 w-4 text-blue-700 shrink-0" />
              <span>
                {returnPhotoDataUrl
                  ? 'Cambiar Foto de Hoja / Sello'
                  : 'Foto de Hoja Impresa / Sello (Opcional)'}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleReturnPhotoChange}
                className="hidden"
              />
            </label>

            {returnPhotoDataUrl && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
                <img
                  src={returnPhotoDataUrl}
                  alt="Foto de hoja devuelta"
                  className="h-8 w-8 rounded object-cover border border-slate-300"
                />
                <button
                  type="button"
                  onClick={() => setReturnPhotoDataUrl('')}
                  className="rounded p-1 text-red-600 hover:bg-red-50"
                  title="Quitar foto"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={savingReturn}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {savingReturn
                  ? 'Registrando...'
                  : signatures.returnReceipt
                  ? 'Actualizar Devolución Conforme'
                  : 'Registrar Devolución Conforme'}
              </span>
            </button>

            {signatures.returnReceipt && (
              <button
                type="button"
                onClick={() => onSaveReturnReceipt(undefined)}
                className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>

          {!isDriverSimple && signatures.returnReceipt && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 grid grid-cols-1 gap-2 md:grid-cols-12 items-center">
              <div className="md:col-span-5">
                <label className="block">
                  <span className="text-[11px] font-bold text-emerald-950">
                    Devolver Constancia al Chofer / Dueña por WhatsApp
                  </span>
                  <input
                    type="tel"
                    value={returnTargetPhone}
                    onChange={(e) => setReturnTargetPhone(e.target.value)}
                    placeholder="Teléfono destino (opcional, ej. 987654321)"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-emerald-300 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </label>
              </div>
              <div className="md:col-span-7 flex flex-wrap items-center gap-2 pt-1 md:pt-4 min-w-0">
                <a
                  href={returnWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] w-full sm:w-auto inline-flex sm:flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 text-center"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>Devolver Constancia por WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={handleSharePdfWhatsApp}
                  className="min-h-[38px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 text-center"
                >
                  <Send className="h-4 w-4 shrink-0" />
                  <span>Reenviar PDF Sellado</span>
                </button>
              </div>
            </div>
          )}
        </form>
        )}
        </div>
      </div>

      {/* Documento Imprimible Oficial con Firmas Digitales Duales */}
      <div className="print-only-sheet rounded-2xl border border-slate-300 bg-white p-4 shadow-xs sm:p-6">
        <div className="border-b-2 border-slate-900 pb-4">
          <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                {trip.serviceCompany || 'KRONOS Flotas'}
                {trip.serviceRuc ? ` · RUC ${trip.serviceRuc}` : ''} — Control para Garita
              </p>
              <h1 className="mt-0.5 text-lg font-extrabold text-slate-950 sm:text-xl">
                {trip.company || 'KRONOS'} — Manifiesto Diario de Pasajeros
              </h1>
            </div>
            <div className="sm:text-right">
              <div className="font-mono text-xs font-bold text-slate-900 sm:text-sm">
                {dayLabel ? `${dayLabel.toUpperCase()} ` : ''}
                {todayStr} · {trip.garitaTime}
              </div>
              <div className="text-xs font-semibold text-slate-600">
                TURNO: {trip.shift} ·{' '}
                {effectiveTripNumber > 0
                  ? `VIAJE ${effectiveTripNumber}${activeTripLabel ? ` (${activeTripLabel})` : ''}`
                  : 'TODO EL DÍA'}{' '}
                · {garitaRows.length} PASAJEROS
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:mt-4 sm:gap-3 sm:grid-cols-4">
            <div>
              <span className="block text-slate-500 font-medium">Empresa Cliente</span>
              <strong className="text-slate-900">{trip.company || 'KRONOS'}</strong>
              {trip.companyRuc && (
                <span className="block font-mono text-[11px] text-slate-600">
                  RUC: {trip.companyRuc}
                </span>
              )}
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Empresa Transportista</span>
              <strong className="text-slate-900">{trip.serviceCompany || 'KRONOS Flotas'}</strong>
              {trip.serviceRuc && (
                <span className="block font-mono text-[11px] text-slate-600">
                  RUC: {trip.serviceRuc}
                </span>
              )}
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Chofer</span>
              <strong className="text-slate-900">{trip.driverName || '-'}</strong>
              {(trip.driverDni || trip.driverLicense) && (
                <span className="block font-mono text-[11px] text-slate-600">
                  {[
                    trip.driverDni ? `DNI ${trip.driverDni}` : '',
                    trip.driverLicense ? `Lic ${trip.driverLicense}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Placa / Unidad</span>
              <strong className="font-mono text-slate-900">{trip.plate || '-'}</strong>
              {trip.vehicleType && (
                <span className="block text-[11px] text-slate-600">{trip.vehicleType}</span>
              )}
            </div>
            <div className="col-span-2 sm:col-span-2">
              <span className="block text-slate-500 font-medium">Ruta del Servicio</span>
              <strong className="text-slate-900">{trip.route || '-'}</strong>
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Día y Hora de Control</span>
              <strong className="font-mono text-slate-900">
                {dayLabel ? `${dayLabel} ` : ''}
                {todayStr} · {trip.garitaTime}
              </strong>
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Garita / Puerta</span>
              <strong className="text-slate-900">
                {trip.garitaCheckpoint || 'Garita Principal'}
              </strong>
            </div>
            {trip.garitaNotes && (
              <div className="col-span-2 sm:col-span-4 border-t border-slate-200 pt-2">
                <span className="text-slate-500 font-medium">Observaciones: </span>
                <span className="text-slate-800">{trip.garitaNotes}</span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-900 text-white text-xs">
                <th className="border border-slate-900 px-2 py-2 w-10 text-center sm:px-3 sm:py-2.5 sm:w-14">
                  N°
                </th>
                <th className="border border-slate-900 px-2 py-2 w-24 sm:px-3 sm:py-2.5 sm:w-32">
                  DNI
                </th>
                <th className="border border-slate-900 px-2 py-2 sm:px-3 sm:py-2.5">
                  Nombres Completos
                </th>
                <th className="border border-slate-900 px-2 py-2 sm:px-3 sm:py-2.5 sm:w-52">
                  Ruta
                </th>
              </tr>
            </thead>
            <tbody>
              {garitaRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="border border-slate-300 px-4 py-8 text-center text-xs text-slate-500"
                  >
                    Aún no hay pasajeros registrados hoy para el bus {activeBus.plate} ({activeBus.clientCompany}).
                  </td>
                </tr>
              ) : (
                garitaRows.map((row) => (
                  <tr key={row.dni} className="even:bg-slate-50/70">
                    <td className="border border-slate-300 px-2 py-2 text-center font-mono text-xs font-bold tabular-nums text-slate-700 sm:px-3">
                      {row.index}
                    </td>
                    <td className="border border-slate-300 px-2 py-2 font-mono text-xs font-bold tabular-nums text-slate-900 sm:px-3">
                      {row.dni}
                    </td>
                    <td className="border border-slate-300 px-2 py-2 font-semibold text-slate-900 sm:px-3">
                      {row.fullName}
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-xs text-slate-700 sm:px-3">
                      {row.route}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Firmas Digitales de Ambos: Chofer + Responsable de Garita */}
        <div className="mt-8 grid grid-cols-1 gap-6 pt-4 text-center text-xs text-slate-600 sm:mt-10 sm:grid-cols-2 sm:gap-8">
          <div className="flex flex-col items-center space-y-2 min-w-0">
            {signatures.driver?.dataUrl ? (
              <img
                src={signatures.driver.dataUrl}
                alt="Firma digital del chofer"
                className="h-20 w-full max-w-[208px] object-contain"
              />
            ) : (
              <div className="h-20 w-full max-w-[208px] flex items-center justify-center text-[11px] text-slate-400">
                Sin firma digital del chofer
              </div>
            )}
            <div className="w-full max-w-[224px] border-t border-slate-500 pt-1.5">
              <div className="font-bold text-slate-900 break-words">
                Firma del Chofer ({signatures.driver?.signerName || activeBus.driverName})
              </div>
              {signatures.driver && (
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                  <span>
                    Firmado digitalmente · {signatures.driver.signedAt.slice(11, 16)}
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSigningParty('driver')}
              className="no-print min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
            >
              <PenTool className="h-3.5 w-3.5" />
              <span>{signatures.driver ? 'Volver a Firmar (Chofer)' : 'Firmar como Chofer'}</span>
            </button>
          </div>

          <div className="flex flex-col items-center space-y-2 min-w-0">
            {signatures.garita?.dataUrl ? (
              <img
                src={signatures.garita.dataUrl}
                alt="Firma digital de garita"
                className="h-20 w-full max-w-[208px] object-contain"
              />
            ) : (
              <div className="h-20 w-full max-w-[208px] flex items-center justify-center text-[11px] text-slate-400">
                Sin V°B° digital de garita
              </div>
            )}
            <div className="w-full max-w-[224px] border-t border-slate-500 pt-1.5">
              <div className="font-bold text-slate-900 break-words">
                V°B° Garita / Vigilancia
                {signatures.garita?.signerName ? ` (${signatures.garita.signerName})` : ''}
              </div>
              {signatures.garita && (
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                  <span>
                    Firmado digitalmente · {signatures.garita.signedAt.slice(11, 16)}
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSigningParty('garita')}
              className="no-print min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-blue-700 bg-blue-50 px-3.5 py-1.5 text-xs font-bold text-blue-900 hover:bg-blue-100"
            >
              <PenTool className="h-3.5 w-3.5" />
              <span>
                {signatures.garita ? 'Volver a Firmar (Garita)' : 'Firmar como Garita'}
              </span>
            </button>
          </div>
        </div>

        {/* Cargo Imprimible / Digital de Devolución y Conformidad de Garita */}
        <div
          className={`mt-6 rounded-xl border p-3.5 text-xs ${
            signatures.returnReceipt
              ? signatures.returnReceipt.status === 'CONFORME'
                ? 'border-emerald-600 bg-emerald-50/70'
                : 'border-amber-600 bg-amber-50/70'
              : 'border-dashed border-slate-300 bg-slate-50/60'
          }`}
        >
          {signatures.returnReceipt ? (
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="font-extrabold tracking-wide text-slate-950 uppercase">
                  CONSTANCIA DE DEVOLUCIÓN DE GARITA:{' '}
                  <span
                    className={
                      signatures.returnReceipt.status === 'CONFORME'
                        ? 'text-emerald-800'
                        : 'text-amber-800'
                    }
                  >
                    {signatures.returnReceipt.status}
                  </span>{' '}
                  ·{' '}
                  {signatures.returnReceipt.format === 'impresa_devuelta'
                    ? 'HOJA IMPRESA DEVUELTA'
                    : 'HOJA DIGITAL FIRMADA'}
                </div>
                <p className="text-slate-700">
                  Responsable Garita:{' '}
                  <strong>{signatures.returnReceipt.returnedByName}</strong> · Devuelto el{' '}
                  <span className="font-mono">
                    {signatures.returnReceipt.returnedAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </p>
                {signatures.returnReceipt.notes && (
                  <p className="text-slate-700">
                    Observaciones: <strong>{signatures.returnReceipt.notes}</strong>
                  </p>
                )}
              </div>

              {signatures.returnReceipt.photoDataUrl && (
                <img
                  src={signatures.returnReceipt.photoDataUrl}
                  alt="Constancia física devuelta por Garita"
                  className="h-20 w-28 rounded-lg border border-slate-300 object-cover bg-white"
                />
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
              <span className="font-bold text-slate-800">
                CARGO DE DEVOLUCIÓN GARITA:
              </span>
              <span>[ &nbsp; ] Conforme &nbsp;&nbsp; [ &nbsp; ] Observado</span>
              <span>Modalidad: [ &nbsp; ] Impresa Devuelta &nbsp; [ &nbsp; ] Digital Firmada</span>
              <span>Hora devolución: ________</span>
            </div>
          )}
        </div>
      </div>

      <SignatureModal
        open={signingParty !== null}
        roleLabel={signingParty === 'driver' ? 'Chofer de Unidad' : 'Responsable de Garita / Vigilancia'}
        defaultSignerName={signingParty === 'driver' ? activeBus.driverName : ''}
        existingSignature={signingParty === 'driver' ? signatures.driver : signatures.garita}
        onClose={() => setSigningParty(null)}
        onSave={async (sig) => {
          if (!signingParty) return;
          await onSaveSignature(signingParty, sig);
        }}
      />
    </div>
  );
};

