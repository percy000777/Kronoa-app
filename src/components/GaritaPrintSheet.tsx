import React from 'react';
import {Ban, CheckCircle2, Edit3, PenTool, UserPlus} from 'lucide-react';
import type {BusUnit, GaritaSignatures, TripConfig} from '../types';
import {
  formatLocalDateTime,
  formatLocalHhMm,
  type GaritaPassengerRow,
} from '../services/pdfExport';
import {StatusChip} from './ui';

interface GaritaPrintSheetProps {
  trip: TripConfig;
  activeBus: BusUnit;
  todayStr: string;
  dayLabel: string;
  effectiveTripNumber: number;
  activeTripLabel: string;
  garitaRows: GaritaPassengerRow[];
  highlightedDni: string | null;
  signatures: GaritaSignatures;
  onStartSigning: (party: 'driver' | 'garita') => void;
  canEditRows?: boolean;
  onAddManualRow?: () => void;
  onEditRow?: (row: GaritaPassengerRow) => void;
  onVoidRow?: (row: GaritaPassengerRow) => void;
}

export const GaritaPrintSheet: React.FC<GaritaPrintSheetProps> = ({
  trip,
  activeBus,
  todayStr,
  dayLabel,
  effectiveTripNumber,
  activeTripLabel,
  garitaRows,
  highlightedDni,
  signatures,
  onStartSigning,
  canEditRows = false,
  onAddManualRow,
  onEditRow,
  onVoidRow,
}) => {
  const showActionCol = Boolean(canEditRows && (onEditRow || onVoidRow));

  return (
    <div className="print-only-sheet rounded-2xl border border-slate-300 bg-white p-4 shadow-xs sm:p-6">
      <div className="border-b-2 border-slate-900 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-4">
          <div>
            <p className="text-xs font-bold tracking-wider text-slate-600 uppercase">
              {trip.serviceCompany || 'KRONOS Flotas'}
              {trip.serviceRuc ? ` · RUC ${trip.serviceRuc}` : ''} — Control para Garita
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-extrabold text-slate-950 sm:text-xl">
                {trip.company || 'KRONOS'} — Hoja de Garita / Pasajeros
              </h1>
              {signatures.corrected && (
                <StatusChip tone="amber" className="uppercase">
                  Garita Corregida
                </StatusChip>
              )}
            </div>
          </div>
          <div className="sm:text-right">
            <div className="font-mono text-xs font-bold text-slate-900 sm:text-sm">
              {dayLabel ? `${dayLabel.toUpperCase()} ` : ''}
              {todayStr} · Partida: {trip.garitaManualDepartureTime || 'Pendiente'} · Llegada Garita:{' '}
              {trip.garitaTime || 'Pendiente'}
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
              <span className="block font-mono text-xs text-slate-600">RUC: {trip.companyRuc}</span>
            )}
          </div>
          <div>
            <span className="block text-slate-500 font-medium">Empresa Transportista</span>
            <strong className="text-slate-900">{trip.serviceCompany || 'KRONOS Flotas'}</strong>
            {trip.serviceRuc && (
              <span className="block font-mono text-xs text-slate-600">RUC: {trip.serviceRuc}</span>
            )}
          </div>
          <div>
            <span className="block text-slate-500 font-medium">Conductor</span>
            <strong className="text-slate-900">{trip.driverName || '-'}</strong>
            {(trip.driverDni || trip.driverLicense) && (
              <span className="block font-mono text-xs text-slate-600">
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
            {trip.vehicleType && <span className="block text-xs text-slate-600">{trip.vehicleType}</span>}
          </div>
          <div className="col-span-2 sm:col-span-2">
            <span className="block text-slate-500 font-medium">Ruta del Servicio</span>
            <strong className="text-slate-900">{trip.route || '-'}</strong>
          </div>
          <div>
            <span className="block text-slate-500 font-medium">Partida y Llegada a Garita</span>
            <strong className="font-mono text-slate-900">
              {dayLabel ? `${dayLabel} ` : ''}
              {todayStr} · Partida {trip.garitaManualDepartureTime || 'Pendiente'} · Llegada{' '}
              {trip.garitaTime || 'Pendiente'}
            </strong>
          </div>
          <div>
            <span className="block text-slate-500 font-medium">Garita / Puerta</span>
            <strong className="text-slate-900">{trip.garitaCheckpoint || 'Garita Principal'}</strong>
          </div>
          {trip.garitaNotes && (
            <div className="col-span-2 sm:col-span-4 border-t border-slate-200 pt-2">
              <span className="text-slate-500 font-medium">Observaciones: </span>
              <span className="text-slate-800">{trip.garitaNotes}</span>
            </div>
          )}
        </div>
      </div>

      {canEditRows && onAddManualRow && (
        <div className="no-print mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-600">
            Edición en línea activa: los cambios sobre una garita cerrada se registran como{' '}
            <strong className="text-amber-800">Corregida</strong>.
          </span>
          <button
            type="button"
            onClick={onAddManualRow}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/35 bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100"
          >
            <UserPlus className="h-4 w-4" />
            <span>Agregar fila manual</span>
          </button>
        </div>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="bg-slate-900 text-white text-xs sm:text-sm">
              <th className="border border-slate-900 px-2 py-2.5 w-10 text-center sm:px-3 sm:w-14">
                N°
              </th>
              <th className="border border-slate-900 px-2 py-2.5 w-24 sm:px-3 sm:w-36">
                Documento
              </th>
              <th className="border border-slate-900 px-2 py-2.5 sm:px-3">Nombres Completos</th>
              <th className="border border-slate-900 px-2 py-2.5 sm:px-3 sm:w-48">Ruta</th>
              {showActionCol && (
                <th className="no-print border border-slate-900 px-2 py-2.5 text-center w-28 sm:px-3">
                  Acciones
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {garitaRows.length === 0 ? (
              <tr>
                <td
                  colSpan={showActionCol ? 5 : 4}
                  className="border border-slate-300 px-4 py-8 text-center text-sm text-slate-500"
                >
                  Aún no hay pasajeros registrados hoy para el bus {activeBus.plate} ({activeBus.clientCompany}).
                </td>
              </tr>
            ) : (
              garitaRows.map((row) => (
                <tr
                  key={row.recordId || `${row.documentType || 'DNI'}_${row.dni}`}
                  id={`garita-row-${row.dni}`}
                  className={
                    highlightedDni === row.dni
                      ? 'bg-emerald-100 ring-2 ring-inset ring-emerald-500 transition-colors'
                      : 'even:bg-slate-50/70'
                  }
                >
                  <td className="border border-slate-300 px-2 py-2 text-center font-mono text-xs sm:text-sm font-bold tabular-nums text-slate-700 sm:px-3">
                    {row.index}
                  </td>
                  <td className="border border-slate-300 px-2 py-2 font-mono text-xs sm:text-sm font-bold tabular-nums text-slate-900 sm:px-3">
                    {row.documentType && row.documentType !== 'DNI' ? (
                      <span className="block text-[10px] font-sans uppercase text-slate-500">
                        {row.documentType}
                      </span>
                    ) : null}
                    {row.dni}
                  </td>
                  <td className="border border-slate-300 px-2 py-2 font-semibold text-slate-900 sm:px-3">
                    <span>{row.fullName}</span>
                    {(row.isManual || (row.correctionCount || 0) > 0) && (
                      <span className="no-print ml-1.5 inline-flex flex-wrap items-center gap-1 align-middle">
                        {row.isManual && <StatusChip tone="sky">Manual</StatusChip>}
                        {(row.correctionCount || 0) > 0 && (
                          <StatusChip tone="amber">Corregido</StatusChip>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="border border-slate-300 px-2 py-2 text-xs sm:text-sm text-slate-700 sm:px-3">
                    {row.route}
                  </td>
                  {showActionCol && (
                    <td className="no-print border border-slate-300 px-2 py-1.5 text-center sm:px-2.5">
                      {row.recordId ? (
                        <div className="inline-flex items-center gap-1">
                          {onEditRow && (
                            <button
                              type="button"
                              onClick={() => onEditRow(row)}
                              title={`Editar a ${row.fullName}`}
                              aria-label={`Editar fila de ${row.fullName}`}
                              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {onVoidRow && (
                            <button
                              type="button"
                              onClick={() => onVoidRow(row)}
                              title={`Anular fila de ${row.fullName}`}
                              aria-label={`Anular fila de ${row.fullName}`}
                              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Firmas Digitales de Ambos: Conductor + Responsable de Garita */}
      <div className="print-keep-together mt-8 grid grid-cols-1 gap-6 pt-4 text-center text-xs text-slate-600 sm:mt-10 sm:grid-cols-2 sm:gap-8">
        <div className="flex flex-col items-center space-y-2 min-w-0">
          {signatures.driver?.dataUrl ? (
            <img
              src={signatures.driver.dataUrl}
              alt="Firma digital del conductor"
              className="h-20 w-full max-w-[208px] object-contain"
            />
          ) : (
            <div className="h-20 w-full max-w-[208px] flex items-center justify-center text-xs text-slate-400">
              Sin firma digital del conductor
            </div>
          )}
          <div className="w-full max-w-[224px] border-t border-slate-500 pt-1.5">
            <div className="font-bold text-slate-900 break-words">
              Firma del Conductor ({signatures.driver?.signerName || activeBus.driverName})
            </div>
            {signatures.driver && (
              <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Firmado · {formatLocalHhMm(signatures.driver.signedAt)}</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onStartSigning('driver')}
            className="no-print min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100"
          >
            <PenTool className="h-4 w-4" />
            <span>{signatures.driver ? 'Volver a Firmar (Conductor)' : 'Firmar como Conductor'}</span>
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
            <div className="h-20 w-full max-w-[208px] flex items-center justify-center text-xs text-slate-400">
              Sin V°B° digital de garita
            </div>
          )}
          <div className="w-full max-w-[224px] border-t border-slate-500 pt-1.5">
            <div className="font-bold text-slate-900 break-words">
              V°B° Garita / Vigilancia
              {signatures.garita?.signerName ? ` (${signatures.garita.signerName})` : ''}
            </div>
            {signatures.garita && (
              <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Firmado · {formatLocalHhMm(signatures.garita.signedAt)}</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onStartSigning('garita')}
            className="no-print min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-blue-700 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-900 hover:bg-blue-100"
          >
            <PenTool className="h-4 w-4" />
            <span>{signatures.garita ? 'Volver a Firmar (Garita)' : 'Firmar como Garita'}</span>
          </button>
        </div>
      </div>

      {/* Cargo Imprimible / Digital de Devolución y Conformidad de Garita */}
      <div
        className={`print-keep-together mt-6 rounded-xl border p-3.5 text-xs ${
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
                Responsable Garita: <strong>{signatures.returnReceipt.returnedByName}</strong> · Llegada
                Garita: <strong className="font-mono">{trip.garitaTime || 'Sellada'}</strong> · Devuelto
                el <span className="font-mono">{formatLocalDateTime(signatures.returnReceipt.returnedAt)}</span>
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
            <span className="font-bold text-slate-800">CARGO DE DEVOLUCIÓN GARITA:</span>
            <span>[ &nbsp; ] Conforme &nbsp;&nbsp; [ &nbsp; ] Observado</span>
            <span>Modalidad: [ &nbsp; ] Impresa Devuelta &nbsp; [ &nbsp; ] Digital Firmada</span>
            <span>Hora devolución: ________</span>
          </div>
        )}
      </div>
    </div>
  );
};
