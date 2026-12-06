import React from 'react';
import {ChevronDown, ChevronUp, Save, Search, SlidersHorizontal} from 'lucide-react';
import type {TripConfig} from '../types';

interface GaritaMetaEditorSectionProps {
  open: boolean;
  onToggleOpen: () => void;
  canEditBusDetails: boolean;
  trip: TripConfig;
  clientCompany: string;
  onChangeClientCompany: (val: string) => void;
  companyRuc: string;
  onChangeCompanyRuc: (val: string) => void;
  serviceCompany: string;
  onChangeServiceCompany: (val: string) => void;
  serviceRuc: string;
  onChangeServiceRuc: (val: string) => void;
  driverName: string;
  onChangeDriverName: (val: string) => void;
  driverDni: string;
  onChangeDriverDni: (val: string) => void;
  driverLicense: string;
  onChangeDriverLicense: (val: string) => void;
  plate: string;
  onChangePlate: (val: string) => void;
  vehicleType: string;
  onChangeVehicleType: (val: string) => void;
  route: string;
  onChangeRoute: (val: string) => void;
  garitaCheckpoint: string;
  onChangeGaritaCheckpoint: (val: string) => void;
  garitaManualDepartureTime: string;
  onChangeGaritaManualDepartureTime: (val: string) => void;
  garitaTime: string;
  onChangeGaritaTime: (val: string) => void;
  garitaNotes: string;
  onChangeGaritaNotes: (val: string) => void;
  lookingUpRuc: 'company' | 'service' | null;
  onLookupRuc: (target: 'company' | 'service') => void;
  savingMeta: boolean;
  onSaveMeta: (e: React.FormEvent) => Promise<void>;
}

export const GaritaMetaEditorSection: React.FC<GaritaMetaEditorSectionProps> = ({
  open,
  onToggleOpen,
  canEditBusDetails,
  trip,
  clientCompany,
  onChangeClientCompany,
  companyRuc,
  onChangeCompanyRuc,
  serviceCompany,
  onChangeServiceCompany,
  serviceRuc,
  onChangeServiceRuc,
  driverName,
  onChangeDriverName,
  driverDni,
  onChangeDriverDni,
  driverLicense,
  onChangeDriverLicense,
  plate,
  onChangePlate,
  vehicleType,
  onChangeVehicleType,
  route,
  onChangeRoute,
  garitaCheckpoint,
  onChangeGaritaCheckpoint,
  garitaManualDepartureTime,
  onChangeGaritaManualDepartureTime,
  garitaTime,
  onChangeGaritaTime,
  garitaNotes,
  onChangeGaritaNotes,
  lookingUpRuc,
  onLookupRuc,
  savingMeta,
  onSaveMeta,
}) => {
  return (
    <div>
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        className="min-h-[48px] w-full flex items-center justify-between gap-2 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 shadow-2xs transition-colors"
      >
        <span className="w-4 shrink-0 hidden sm:inline" aria-hidden="true" />
        <span className="inline-flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="h-4 w-4 text-slate-700 shrink-0" />
          <span className="truncate">Datos de Garita (RUC, Lic., Hora, Obs.)</span>
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
        )}
      </button>

      {open &&
        (canEditBusDetails ? (
          <form
            onSubmit={onSaveMeta}
            className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5 shadow-xs"
          >
            <div className="border-b border-slate-100 pb-2.5 text-xs sm:text-sm text-slate-600">
              <span>
                Los datos guardados aquí quedan por defecto para los siguientes viajes de este bus y otros días.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">Empresa Cliente</span>
                <input
                  type="text"
                  value={clientCompany}
                  onChange={(e) => onChangeClientCompany(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">RUC Empresa Cliente</span>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="20XXXXXXXXX"
                    value={companyRuc}
                    onChange={(e) =>
                      onChangeCompanyRuc(e.target.value.replace(/\D/g, '').slice(0, 15))
                    }
                    className="min-h-[48px] w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={lookingUpRuc !== null}
                    onClick={() => onLookupRuc('company')}
                    title="Completar Razón Social desde RUC"
                    className="min-h-[48px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50 shrink-0"
                  >
                    <Search className="h-4 w-4" />
                    <span>{lookingUpRuc === 'company' ? '...' : 'RUC'}</span>
                  </button>
                </div>
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">Empresa Transportista</span>
                <input
                  type="text"
                  value={serviceCompany}
                  onChange={(e) => onChangeServiceCompany(e.target.value)}
                  placeholder="KRONOS Flotas"
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">RUC Transportista</span>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="20XXXXXXXXX"
                    value={serviceRuc}
                    onChange={(e) =>
                      onChangeServiceRuc(e.target.value.replace(/\D/g, '').slice(0, 15))
                    }
                    className="min-h-[48px] w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={lookingUpRuc !== null}
                    onClick={() => onLookupRuc('service')}
                    title="Completar Razón Social desde RUC"
                    className="min-h-[48px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50 shrink-0"
                  >
                    <Search className="h-4 w-4" />
                    <span>{lookingUpRuc === 'service' ? '...' : 'RUC'}</span>
                  </button>
                </div>
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">Nombre del Conductor</span>
                <input
                  type="text"
                  value={driverName}
                  onChange={(e) => onChangeDriverName(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">DNI del Conductor</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  placeholder="8 dígitos"
                  value={driverDni}
                  onChange={(e) =>
                    onChangeDriverDni(e.target.value.replace(/\D/g, '').slice(0, 12))
                  }
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">Licencia / Brevete</span>
                <input
                  type="text"
                  placeholder="Ej. Q44556677 (A-IIIb)"
                  value={driverLicense}
                  onChange={(e) => onChangeDriverLicense(e.target.value.toUpperCase())}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">Placa del Vehículo</span>
                <input
                  type="text"
                  value={plate}
                  onChange={(e) => onChangePlate(e.target.value.toUpperCase())}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm uppercase text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">Tipo / Capacidad Unidad</span>
                <input
                  type="text"
                  placeholder="Ej. Bus Mercedes 45 pax"
                  value={vehicleType}
                  onChange={(e) => onChangeVehicleType(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">Ruta del Servicio</span>
                <input
                  type="text"
                  value={route}
                  onChange={(e) => onChangeRoute(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">Garita / Puerta de Control</span>
                <input
                  type="text"
                  placeholder="Ej. Garita Principal / Puerta 2"
                  value={garitaCheckpoint}
                  onChange={(e) => onChangeGaritaCheckpoint(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">Hora de Partida (Manual)</span>
                <input
                  type="time"
                  value={garitaManualDepartureTime}
                  onChange={(e) => onChangeGaritaManualDepartureTime(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">
                  Llegada a Garita (Editable / Auto)
                </span>
                <input
                  type="time"
                  value={garitaTime}
                  onChange={(e) => onChangeGaritaTime(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="flex-1 block">
                <span className="text-xs sm:text-sm font-bold text-slate-700">
                  Observaciones / Documentación en Garita (SOAT, Rev. Técnica, Guías, etc.)
                </span>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="Ej. SOAT y Rev. Técnica vigentes · Unidad inspeccionada conforme"
                  value={garitaNotes}
                  onChange={(e) => onChangeGaritaNotes(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={savingMeta}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2 text-sm font-extrabold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap transition-colors"
              >
                <Save className="h-4 w-4" />
                <span>{savingMeta ? 'Guardando...' : 'Guardar'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
        ))}
    </div>
  );
};
