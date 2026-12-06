import React, {useEffect, useState} from 'react';
import {Bus, ChevronDown, ChevronUp, Trash2, X} from 'lucide-react';
import type {BusUnit} from '../types';

interface BusModalProps {
  open: boolean;
  editingBus: BusUnit | null;
  currentUserEmail?: string;
  defaultCompanyName?: string;
  defaultCompanyRuc?: string;
  defaultDriverName?: string;
  isDriverSimple?: boolean;
  canDelete?: boolean;
  quotaNotice?: string;
  onDelete?: (bus: BusUnit) => void;
  onClose: () => void;
  onSave: (
    data: {
      clientCompany: string;
      companyRuc?: string;
      serviceCompany?: string;
      serviceRuc?: string;
      plate: string;
      vehicleType?: string;
      driverName: string;
      driverDni?: string;
      driverLicense?: string;
      driverEmail: string;
      route: string;
      garitaCheckpoint?: string;
      garitaDepartureTime?: string;
      shift: BusUnit['shift'];
    },
    editingId?: string
  ) => Promise<void>;
}

export const BusModal: React.FC<BusModalProps> = ({
  open,
  editingBus,
  currentUserEmail = '',
  defaultCompanyName = '',
  defaultCompanyRuc = '',
  defaultDriverName = '',
  isDriverSimple = false,
  canDelete = false,
  quotaNotice,
  onDelete,
  onClose,
  onSave,
}) => {
  const [clientCompany, setClientCompany] = useState('');
  const [companyRuc, setCompanyRuc] = useState('');
  const [serviceCompany, setServiceCompany] = useState('KRONOS Flotas');
  const [serviceRuc, setServiceRuc] = useState('');
  const [plate, setPlate] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverDni, setDriverDni] = useState('');
  const [driverLicense, setDriverLicense] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [route, setRoute] = useState('');
  const [garitaCheckpoint, setGaritaCheckpoint] = useState('');
  const [garitaDepartureTime, setGaritaDepartureTime] = useState('');
  const [shift, setShift] = useState<BusUnit['shift']>('MAÑANA');
  const [showOptionalExtras, setShowOptionalExtras] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingBus) {
      setClientCompany(editingBus.clientCompany);
      setCompanyRuc(editingBus.companyRuc || '');
      setServiceCompany(editingBus.serviceCompany || 'KRONOS Flotas');
      setServiceRuc(editingBus.serviceRuc || '');
      setPlate(editingBus.plate);
      setVehicleType(editingBus.vehicleType || '');
      setDriverName(editingBus.driverName);
      setDriverDni(editingBus.driverDni || '');
      setDriverLicense(editingBus.driverLicense || '');
      setDriverEmail(editingBus.driverEmail || currentUserEmail || '');
      setRoute(editingBus.route);
      setGaritaCheckpoint(editingBus.garitaCheckpoint || '');
      setGaritaDepartureTime(editingBus.garitaDepartureTime || '');
      setShift(editingBus.shift);
    } else {
      setClientCompany(defaultCompanyName || '');
      setCompanyRuc(defaultCompanyRuc || '');
      setServiceCompany('KRONOS Flotas');
      setServiceRuc('');
      setPlate('');
      setVehicleType('');
      setDriverName(defaultDriverName || '');
      setDriverDni('');
      setDriverLicense('');
      setDriverEmail(isDriverSimple ? currentUserEmail : '');
      setRoute('');
      setGaritaCheckpoint('');
      setGaritaDepartureTime('');
      setShift('MAÑANA');
    }
    setShowOptionalExtras(false);
    setErr(null);
  }, [
    open,
    editingBus,
    currentUserEmail,
    defaultCompanyName,
    defaultCompanyRuc,
    defaultDriverName,
    isDriverSimple,
  ]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      clientCompany.trim().length < 2 ||
      plate.trim().length < 2 ||
      driverName.trim().length < 2 ||
      route.trim().length < 2
    ) {
      setErr('Completa el Nombre del Bus, Placa, Conductor y Ruta (mínimo 2 caracteres).');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const cleanedDriverEmail = (
        isDriverSimple ? editingBus?.driverEmail || currentUserEmail : driverEmail
      )
        .trim()
        .toLowerCase();
      if (
        !isDriverSimple &&
        cleanedDriverEmail &&
        (!cleanedDriverEmail.includes('@') || cleanedDriverEmail.length < 5)
      ) {
        setErr('El correo del conductor no es válido.');
        setSaving(false);
        return;
      }
      await onSave(
        {
          clientCompany: clientCompany.trim(),
          companyRuc: companyRuc.trim(),
          serviceCompany: serviceCompany.trim() || 'KRONOS Flotas',
          serviceRuc: serviceRuc.trim(),
          plate: plate.trim().toUpperCase(),
          vehicleType: vehicleType.trim(),
          driverName: driverName.trim(),
          driverDni: driverDni.trim(),
          driverLicense: driverLicense.trim().toUpperCase(),
          driverEmail: cleanedDriverEmail,
          route: route.trim(),
          garitaCheckpoint: garitaCheckpoint.trim(),
          garitaDepartureTime: garitaDepartureTime.trim(),
          shift,
        },
        editingBus?.id
      );
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'No se pudo guardar el bus.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editingBus ? 'Editar datos del bus' : 'Agregar nuevo bus'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl border border-zinc-300 bg-white p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white">
              <Bus className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-zinc-900">
                {editingBus
                  ? isDriverSimple
                    ? 'Configurar Nombre y Datos de tu Bus'
                    : 'Editar Bus y Servicio'
                  : isDriverSimple
                  ? 'Agregar Nuevo Bus'
                  : 'Registrar Bus y Ruta'}
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600">
                {isDriverSimple
                  ? 'Ponle el nombre que prefieras a tu bus para tus registros y hoja de garita.'
                  : 'Ingresa los datos de la unidad para habilitar el escáner y reportes.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 shrink-0"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!editingBus && quotaNotice && (
          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-amber-950">
            {quotaNotice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className={isDriverSimple ? 'block' : 'grid grid-cols-1 gap-3 sm:grid-cols-3'}>
            <label className={isDriverSimple ? 'block' : 'sm:col-span-2 block'}>
              <span className="text-xs sm:text-sm font-bold text-zinc-700">
                {isDriverSimple ? 'Nombre de la Unidad o Empresa' : 'Empresa Cliente'}
              </span>
              <input
                type="text"
                required
                minLength={2}
                placeholder={isDriverSimple ? 'Ej. Bus 01 · Turismo Norte' : 'Ej. Agroindustrial Beta'}
                value={clientCompany}
                onChange={(e) => setClientCompany(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            {!isDriverSimple && (
              <label className="block">
                <span className="text-xs sm:text-sm font-bold text-zinc-700">RUC Cliente</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={15}
                  placeholder="20XXXXXXXXX"
                  value={companyRuc}
                  onChange={(e) => setCompanyRuc(e.target.value.replace(/\D/g, '').slice(0, 15))}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs sm:text-sm font-bold text-zinc-700">Placa del Bus</span>
              <input
                type="text"
                required
                minLength={2}
                placeholder="Ej. C4D-890"
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 px-3 py-2 font-mono text-sm uppercase text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs sm:text-sm font-bold text-zinc-700">
                {isDriverSimple ? 'Tu Nombre (Conductor)' : 'Conductor Asignado'}
              </span>
              <input
                type="text"
                required
                minLength={2}
                placeholder="Nombre del conductor"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
          </div>

          {!isDriverSimple && (
            <label className="block">
              <span className="text-xs sm:text-sm font-bold text-zinc-700">
                Correo del Conductor (Opcional)
              </span>
              <input
                type="email"
                placeholder="conductor@gmail.com"
                value={driverEmail}
                onChange={(e) => setDriverEmail(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <label className="sm:col-span-5 block">
              <span className="text-xs sm:text-sm font-bold text-zinc-700">Ruta</span>
              <input
                type="text"
                required
                minLength={2}
                placeholder="Ej. Piura - Fundo Norte"
                value={route}
                onChange={(e) => setRoute(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="sm:col-span-4 block">
              <span className="text-xs sm:text-sm font-bold text-zinc-700">Capacidad / Tipo</span>
              <input
                type="text"
                placeholder="Ej. Bus 45 pax"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="sm:col-span-3 block">
              <span className="text-xs sm:text-sm font-bold text-zinc-700">Turno</span>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value as BusUnit['shift'])}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              >
                <option value="MAÑANA">MAÑANA</option>
                <option value="TARDE">TARDE</option>
                <option value="NOCHE">NOCHE</option>
              </select>
            </label>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOptionalExtras((v) => !v)}
              className="min-h-[48px] w-full px-3.5 py-2.5 flex items-center justify-between text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100 transition-colors text-left"
            >
              <span>Más opciones (DNI, Licencia, Puerta de Garita)</span>
              {showOptionalExtras ? (
                <ChevronUp className="h-4 w-4 text-zinc-500 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-zinc-500 shrink-0" />
              )}
            </button>

            {showOptionalExtras && (
              <div className="border-t border-zinc-200 p-3 space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-semibold text-zinc-600">DNI Conductor</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={12}
                      placeholder="8 dígitos"
                      value={driverDni}
                      onChange={(e) => setDriverDni(e.target.value.replace(/\D/g, '').slice(0, 12))}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-zinc-600">Licencia / Brevete</span>
                    <input
                      type="text"
                      placeholder="Ej. Q44556677"
                      value={driverLicense}
                      onChange={(e) => setDriverLicense(e.target.value.toUpperCase())}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                    />
                  </label>
                </div>

                {!isDriverSimple && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-600">Empresa Transportista</span>
                      <input
                        type="text"
                        placeholder="Ej. KRONOS Flotas"
                        value={serviceCompany}
                        onChange={(e) => setServiceCompany(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-600">RUC Transportista</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={15}
                        placeholder="20XXXXXXXXX"
                        value={serviceRuc}
                        onChange={(e) => setServiceRuc(e.target.value.replace(/\D/g, '').slice(0, 15))}
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-semibold text-zinc-600">Puerta / Garita</span>
                    <input
                      type="text"
                      placeholder="Ej. Garita Principal"
                      value={garitaCheckpoint}
                      onChange={(e) => setGaritaCheckpoint(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-zinc-600">Hora Habitual</span>
                    <input
                      type="time"
                      value={garitaDepartureTime}
                      onChange={(e) => setGaritaDepartureTime(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {err && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-red-700">
              {err}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
            <div>
              {editingBus && canDelete && onDelete && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const target = editingBus;
                    onClose();
                    onDelete(target);
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Eliminar Bus</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="min-h-[48px] rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[48px] rounded-xl bg-zinc-900 px-5 py-2 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-60"
              >
                {saving ? 'Guardando...' : editingBus ? 'Guardar Cambios' : 'Guardar Bus'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
