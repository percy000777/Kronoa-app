import React, {useMemo, useState} from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Lock,
  Search,
  ShieldAlert,
  Stamp,
  Users,
  X,
} from 'lucide-react';
import {
  buildGaritaRows,
  exportGaritaToExcel,
  exportGaritaToPdf,
  formatLocalDateTime,
} from '../services/pdfExport';
import type {
  BusUnit,
  DailyRecord,
  GaritaSignatures,
  TripConfig,
} from '../types';

interface GaritaArchiveSectionProps {
  signatures: GaritaSignatures[];
  buses: BusUnit[];
  records: DailyRecord[];
  todayStr: string;
  title?: string;
  subtitle?: string;
  exportLocked?: boolean;
  onBlockedExport?: () => void;
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export const GaritaArchiveSection: React.FC<GaritaArchiveSectionProps> = ({
  signatures,
  buses,
  records,
  todayStr,
  title = 'Reportes de Garita Firmados y Sellados (Últimos 6 Meses)',
  subtitle = 'Historial de hojas de garita con firma del Conductor, V°B° Garita y sello fotográfico (180 días).',
  exportLocked = false,
  onBlockedExport,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'CONFORMITY' | 'CONFORME' | 'OBSERVADO' | 'SEALED'
  >('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [selectedSig, setSelectedSig] = useState<GaritaSignatures | null>(null);

  const sixMonthsCutoff = useMemo(() => addDaysYmd(todayStr, -180), [todayStr]);

  const busMap = useMemo(() => {
    const m = new Map<string, BusUnit>();
    for (const b of buses) {
      m.set(b.id, b);
    }
    return m;
  }, [buses]);

  const archiveItems = useMemo(() => {
    return signatures
      .filter((sig) => {
        const hasEvidence = Boolean(sig.driver || sig.garita || sig.returnReceipt);
        if (!hasEvidence) return false;
        if (!sig.date || sig.date < sixMonthsCutoff) return false;
        return true;
      })
      .sort((a, b) => {
        const keyA = `${a.date}__${String(a.tripNumber || 1).padStart(2, '0')}`;
        const keyB = `${b.date}__${String(b.tripNumber || 1).padStart(2, '0')}`;
        return keyB.localeCompare(keyA);
      });
  }, [signatures, sixMonthsCutoff]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const s of archiveItems) {
      if (s.date.length >= 7) set.add(s.date.slice(0, 7));
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [archiveItems]);

  const resolveItemMeta = (sig: GaritaSignatures) => {
    const bus = busMap.get(sig.busId);
    const tripNo = sig.tripNumber ?? 1;
    const matchedRecords = records.filter((r) => {
      if (r.date !== sig.date) return false;
      if (r.busId && r.busId !== sig.busId) return false;
      if (!r.busId && bus && r.plate.toUpperCase() !== bus.plate.toUpperCase()) return false;
      return (r.tripNumber ?? 1) === tripNo;
    });
    const rows = buildGaritaRows(
      records,
      sig.date,
      sig.busId,
      sig.plate || bus?.plate,
      tripNo
    );
    const firstRec = matchedRecords[0];

    const plate = sig.plate || bus?.plate || firstRec?.plate || 'BUS';
    const clientCompany = sig.clientCompany || bus?.clientCompany || firstRec?.company || 'Empresa';
    const route = sig.route || bus?.route || firstRec?.route || 'Ruta Principal';
    const driverName =
      sig.driverName || sig.driver?.signerName || bus?.driverName || firstRec?.driverName || 'Conductor';
    const garitaCheckpoint = sig.garitaCheckpoint || bus?.garitaCheckpoint || 'Garita Principal';
    const garitaControlTime = sig.garitaControlTime || bus?.garitaDepartureTime || '';
    const manualDepartureTime = sig.manualDepartureTime || bus?.garitaManualDepartureTime || '';
    const passengerCount = rows.length > 0 ? rows.length : sig.passengerCount ?? 0;

    const trip: TripConfig = {
      driverName,
      driverDni: sig.driver?.signerDni || bus?.driverDni || '',
      driverLicense: bus?.driverLicense || '',
      plate,
      route,
      company: clientCompany,
      companyRuc: bus?.companyRuc || '',
      serviceCompany: bus?.serviceCompany || '',
      serviceRuc: bus?.serviceRuc || '',
      vehicleType: bus?.vehicleType || '',
      garitaCheckpoint,
      garitaTime: garitaControlTime,
      garitaManualDepartureTime: manualDepartureTime,
      garitaNotes: sig.returnReceipt?.notes || bus?.garitaNotes || '',
      tripNumber: tripNo,
      tripLabel: sig.tripLabel,
      shift: bus?.shift || 'MAÑANA',
    };

    return {
      bus,
      rows,
      trip,
      plate,
      clientCompany,
      route,
      driverName,
      garitaCheckpoint,
      garitaControlTime,
      manualDepartureTime,
      passengerCount,
    };
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return archiveItems.filter((sig) => {
      if (monthFilter !== 'ALL' && !sig.date.startsWith(monthFilter)) return false;
      if (statusFilter === 'CONFORMITY' && !sig.returnReceipt) return false;
      if (statusFilter === 'CONFORME' && sig.returnReceipt?.status !== 'CONFORME') return false;
      if (statusFilter === 'OBSERVADO' && sig.returnReceipt?.status !== 'OBSERVADO') return false;
      if (statusFilter === 'SEALED' && !sig.returnReceipt?.photoDataUrl) return false;
      if (!q) return true;
      const meta = resolveItemMeta(sig);
      const hay = [
        sig.date,
        meta.plate,
        meta.clientCompany,
        meta.driverName,
        meta.route,
        meta.garitaCheckpoint,
        sig.driver?.signerName || '',
        sig.garita?.signerName || '',
        sig.returnReceipt?.returnedByName || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [archiveItems, monthFilter, statusFilter, search, busMap, records]);

  const selectedMeta = selectedSig ? resolveItemMeta(selectedSig) : null;

  return (
    <div className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Stamp className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">{title}</h2>
            <p className="text-xs text-zinc-600">{subtitle}</p>
          </div>
        </div>
        <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-extrabold text-emerald-800 shrink-0">
          {archiveItems.length} reporte{archiveItems.length === 1 ? '' : 's'} (6 meses)
        </span>
      </div>

      {/* Buscador y Filtros */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <div className="sm:col-span-6 relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por placa, conductor, empresa o fecha..."
            className="min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="sm:col-span-3 min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 focus:border-emerald-600 focus:outline-none"
        >
          <option value="ALL">Todos (Firmados y Sellados)</option>
          <option value="CONFORMITY">Solo Sellados (Conformidad)</option>
          <option value="CONFORME">Conforme</option>
          <option value="OBSERVADO">Observado</option>
          <option value="SEALED">Con foto de sello</option>
        </select>
        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="sm:col-span-3 min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 focus:border-emerald-600 focus:outline-none"
        >
          <option value="ALL">Últimos 6 meses ({archiveItems.length})</option>
          {availableMonths.map((m) => (
            <option key={m} value={m}>
              Mes {m}
            </option>
          ))}
        </select>
      </div>

      {/* Listado de reportes históricos */}
      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-6 text-center space-y-1.5">
          <Stamp className="mx-auto h-7 w-7 text-zinc-400" />
          <p className="text-xs font-bold text-zinc-700">
            {archiveItems.length === 0
              ? 'Aún no hay reportes de Garita firmados o sellados en los últimos 6 meses'
              : 'No se encontraron reportes con ese filtro'}
          </p>
          <p className="text-[11px] text-zinc-500">
            Cuando el Conductor o Garita firmen o suban el sello en la pestaña Garita, aparecerán guardados aquí por 6 meses.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-0.5">
          {filteredItems.map((sig) => {
            const meta = resolveItemMeta(sig);
            const rec = sig.returnReceipt;
            const statusBadge =
              rec?.status === 'OBSERVADO'
                ? {label: 'OBSERVADO', cls: 'bg-amber-100 text-amber-900 border-amber-300'}
                : rec?.status === 'CONFORME'
                ? {label: 'CONFORME', cls: 'bg-emerald-100 text-emerald-900 border-emerald-300'}
                : {label: 'FIRMADO', cls: 'bg-blue-100 text-blue-900 border-blue-300'};

            return (
              <div
                key={sig.key || `${sig.busId}__${sig.date}__v${sig.tripNumber || 1}`}
                className="rounded-xl border border-zinc-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3 hover:border-zinc-300 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {rec?.photoDataUrl ? (
                    <button
                      type="button"
                      onClick={() => setSelectedSig(sig)}
                      className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-zinc-300 bg-zinc-100"
                      title="Ver sello y firmas"
                    >
                      <img
                        src={rec.photoDataUrl}
                        alt={`Sello ${meta.plate}`}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-500">
                      <Stamp className="h-5 w-5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono rounded bg-zinc-900 px-2 py-0.5 text-[11px] font-extrabold text-white">
                        {meta.plate}
                      </span>
                      <span className="font-mono text-xs font-bold text-zinc-800">{sig.date}</span>
                      {(sig.tripNumber ?? 1) >= 1 && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                          Viaje {sig.tripNumber ?? 1}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${statusBadge.cls}`}
                      >
                        {rec?.status === 'OBSERVADO' ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        <span>{statusBadge.label}</span>
                      </span>
                    </div>

                    <div className="text-xs font-bold text-zinc-900 truncate">
                      {meta.clientCompany} · Conductor: {meta.driverName}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-600">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3 text-zinc-400" />
                        <span>{meta.passengerCount} pax</span>
                      </span>
                      {meta.manualDepartureTime && (
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-zinc-800">
                          <Clock className="h-3 w-3 text-amber-600" />
                          <span>Partida: {meta.manualDepartureTime}</span>
                        </span>
                      )}
                      {meta.garitaControlTime && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Clock className="h-3 w-3 text-emerald-600" />
                          <span>Llegada Garita: {meta.garitaControlTime}</span>
                        </span>
                      )}
                      {sig.driver && <span className="text-emerald-700 font-semibold">✓ Firma Conductor</span>}
                      {sig.garita && <span className="text-emerald-700 font-semibold">✓ Firma Garita</span>}
                      {rec?.photoDataUrl && (
                        <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
                          <ImageIcon className="h-3 w-3" />
                          <span>Sello</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedSig(sig)}
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Ver</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (exportLocked) {
                        onBlockedExport?.();
                        return;
                      }
                      exportGaritaToPdf(meta.rows, meta.trip, sig.date, sig);
                    }}
                    className={`min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                      exportLocked
                        ? 'bg-zinc-200 text-zinc-700 hover:bg-zinc-300'
                        : 'bg-zinc-900 text-white hover:bg-zinc-800'
                    }`}
                  >
                    {exportLocked ? <Lock className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (exportLocked) {
                        onBlockedExport?.();
                        return;
                      }
                      void exportGaritaToExcel(meta.rows, meta.trip, sig.date, sig);
                    }}
                    className={`min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                      exportLocked
                        ? 'bg-zinc-200 text-zinc-700 hover:bg-zinc-300'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {exportLocked ? <Lock className="h-3.5 w-3.5" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
                    <span>Excel</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Detalle Completo de Reporte Firmado y Sellado */}
      {selectedSig && selectedMeta && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-zinc-950/75 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-zinc-300 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between gap-3 bg-zinc-950 px-5 py-4 text-white shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono rounded bg-emerald-500 px-2 py-0.5 text-xs font-extrabold text-zinc-950">
                    {selectedMeta.plate}
                  </span>
                  <span className="font-mono text-xs text-zinc-300">{selectedSig.date}</span>
                  <span className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    Viaje {selectedSig.tripNumber ?? 1}
                  </span>
                </div>
                <h3 className="mt-1 text-sm font-extrabold truncate">
                  {selectedMeta.clientCompany} · Conductor: {selectedMeta.driverName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSig(null)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Hora de Partida</div>
                  <div className="mt-0.5 font-mono text-sm font-extrabold text-zinc-950">
                    {selectedMeta.manualDepartureTime || 'No registrada'}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Llegada a Garita</div>
                  <div className="mt-0.5 font-mono text-sm font-extrabold text-zinc-950">
                    {selectedMeta.garitaControlTime || 'No sellada'}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Puesto Garita</div>
                  <div className="mt-0.5 font-bold text-zinc-900 truncate">
                    {selectedMeta.garitaCheckpoint}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Pasajeros</div>
                  <div className="mt-0.5 font-mono text-sm font-extrabold text-zinc-950">
                    {selectedMeta.passengerCount}
                  </div>
                </div>
              </div>

              {selectedSig.returnReceipt && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-emerald-950">
                      Conformidad: {selectedSig.returnReceipt.status} · Responsable:{' '}
                      {selectedSig.returnReceipt.returnedByName}
                    </span>
                    <span className="font-mono text-[11px] text-emerald-800">
                      {formatLocalDateTime(selectedSig.returnReceipt.returnedAt)}
                    </span>
                  </div>
                  {selectedSig.returnReceipt.notes && (
                    <p className="text-zinc-700">Observación: {selectedSig.returnReceipt.notes}</p>
                  )}
                  {selectedSig.returnReceipt.photoDataUrl && (
                    <div className="pt-1">
                      <img
                        src={selectedSig.returnReceipt.photoDataUrl}
                        alt="Sello de Garita"
                        className="max-h-56 rounded-xl border border-emerald-300 bg-white object-contain"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-1.5">
                  <div className="text-[11px] font-extrabold text-zinc-800">Firma del Conductor</div>
                  {selectedSig.driver?.dataUrl ? (
                    <>
                      <img
                        src={selectedSig.driver.dataUrl}
                        alt="Firma Conductor"
                        className="h-24 w-full rounded-lg border border-zinc-200 bg-white object-contain"
                      />
                      <div className="text-[11px] text-zinc-600">
                        {selectedSig.driver.signerName} · {formatLocalDateTime(selectedSig.driver.signedAt)}
                      </div>
                    </>
                  ) : (
                    <div className="text-zinc-400 italic py-4">Sin firma digital del conductor</div>
                  )}
                </div>

                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-1.5">
                  <div className="text-[11px] font-extrabold text-zinc-800">V°B° Garita / Puerta</div>
                  {selectedSig.garita?.dataUrl ? (
                    <>
                      <img
                        src={selectedSig.garita.dataUrl}
                        alt="Firma Garita"
                        className="h-24 w-full rounded-lg border border-zinc-200 bg-white object-contain"
                      />
                      <div className="text-[11px] text-zinc-600">
                        {selectedSig.garita.signerName} · {formatLocalDateTime(selectedSig.garita.signedAt)}
                      </div>
                    </>
                  ) : (
                    <div className="text-zinc-400 italic py-4">Sin firma digital de garita</div>
                  )}
                </div>
              </div>

              {selectedMeta.rows.length > 0 && (
                <div className="rounded-xl border border-zinc-200 overflow-hidden">
                  <div className="bg-zinc-100 px-3 py-2 text-[11px] font-extrabold text-zinc-800">
                    Pasajeros del Manifiesto ({selectedMeta.rows.length})
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-zinc-100">
                    {selectedMeta.rows.map((r) => (
                      <div key={`${r.index}-${r.dni}`} className="px-3 py-1.5 flex items-center justify-between gap-2">
                        <span className="font-mono text-zinc-600">
                          {r.index}. {r.dni}
                        </span>
                        <span className="font-semibold text-zinc-900 flex-1 truncate">{r.fullName}</span>
                        <span className="text-zinc-500 truncate">{r.route}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-zinc-200 bg-zinc-50 px-5 py-3 flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (exportLocked) {
                    onBlockedExport?.();
                    return;
                  }
                  exportGaritaToPdf(
                    selectedMeta.rows,
                    selectedMeta.trip,
                    selectedSig.date,
                    selectedSig
                  );
                }}
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
                  exportLocked
                    ? 'bg-zinc-200 text-zinc-700 hover:bg-zinc-300'
                    : 'bg-zinc-900 text-white hover:bg-zinc-800'
                }`}
              >
                {exportLocked ? <Lock className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                <span>Descargar PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (exportLocked) {
                    onBlockedExport?.();
                    return;
                  }
                  void exportGaritaToExcel(
                    selectedMeta.rows,
                    selectedMeta.trip,
                    selectedSig.date,
                    selectedSig
                  );
                }}
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
                  exportLocked
                    ? 'bg-zinc-200 text-zinc-700 hover:bg-zinc-300'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {exportLocked ? <Lock className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}
                <span>Descargar Excel</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedSig(null)}
                className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
