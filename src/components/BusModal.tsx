import React, {useEffect, useState} from 'react';
import {Archive, Bus, Loader2, Search, X} from 'lucide-react';
import {resolveRucThreeTier} from '../services/dniResolver';
import type {BusUnit} from '../types';

interface BusModalProps {
  open: boolean;
  editingBus: BusUnit | null;
  isDriverSimple?: boolean;
  defaultDriverName?: string;
  canArchive?: boolean;
  onArchive?: (bus: BusUnit) => void;
  currentUserEmail?: string;
  defaultCompanyName?: string;
  defaultCompanyRuc?: string;
  isOnline?: boolean;
  onClose: () => void;
  onSave: (
    data: {
      clientCompany: string;
      companyRuc?: string;
      serviceCompany?: string;
      serviceRuc?: string;
      plate: string;
      vehicleType?: string;
      capacity?: number;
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
  isDriverSimple = false,
  defaultDriverName = '',
  canArchive = false,
  onArchive,
  currentUserEmail = '',
  defaultCompanyName = '',
  defaultCompanyRuc = '',
  isOnline = true,
  onClose,
  onSave,
}) => {
  const [clientCompany, setClientCompany] = useState('');
  const [companyRuc, setCompanyRuc] = useState('');
  const [serviceCompany, setServiceCompany] = useState('KRONOS Flotas');
  const [serviceRuc, setServiceRuc] = useState('');
  const [plate, setPlate] = useState('');
  const [vehicleType, setVehicleType] = useState('Bus Interprovincial');
  const [capacity, setCapacity] = useState('45');
  const [driverName, setDriverName] = useState('');
  const [driverDni, setDriverDni] = useState('');
  const [driverLicense, setDriverLicense] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [route, setRoute] = useState('');
  const [garitaCheckpoint, setGaritaCheckpoint] = useState('');
  const [garitaDepartureTime, setGaritaDepartureTime] = useState('');
  const [shift, setShift] = useState<BusUnit['shift']>('MAÑANA');
  const [saving, setSaving] = useState(false);
  const [lookingUpRuc, setLookingUpRuc] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingBus) {
      setClientCompany(editingBus.clientCompany || defaultCompanyName || '');
      setCompanyRuc(editingBus.companyRuc || defaultCompanyRuc || '');
      setServiceCompany(editingBus.serviceCompany || 'KRONOS Flotas');
      setServiceRuc(editingBus.serviceRuc || '');
      setPlate(editingBus.plate || '');
      setVehicleType(editingBus.vehicleType || 'Bus');
      setCapacity(editingBus.capacity ? String(editingBus.capacity) : '45');
      setDriverName(editingBus.driverName || defaultDriverName || '');
      setDriverDni(editingBus.driverDni || '');
      setDriverLicense(editingBus.driverLicense || '');
      setDriverEmail(editingBus.driverEmail || currentUserEmail || '');
      setRoute(editingBus.route || '');
      setGaritaCheckpoint(editingBus.garitaCheckpoint || '');
      setGaritaDepartureTime(editingBus.garitaDepartureTime || '');
      setShift(editingBus.shift || 'MAÑANA');
    } else {
      setClientCompany(defaultCompanyName || '');
      setCompanyRuc(defaultCompanyRuc || '');
      setServiceCompany('KRONOS Flotas');
      setServiceRuc('');
      setPlate('');
      setVehicleType('Bus');
      setCapacity('45');
      setDriverName(defaultDriverName || '');
      setDriverDni('');
      setDriverLicense('');
      setDriverEmail(currentUserEmail || '');
      setRoute('');
      setGaritaCheckpoint('');
      setGaritaDepartureTime('');
      setShift('MAÑANA');
    }
  }, [open, editingBus, defaultDriverName, currentUserEmail, defaultCompanyName, defaultCompanyRuc]);

  if (!open) return null;

  const handleLookupCompanyRuc = async () => {
    const clean = companyRuc.replace(/\D/g, '');
    if (clean.length !== 11) {
      setError('El RUC debe tener 11 dígitos.');
      return;
    }
    setError(null);
    setLookingUpRuc(true);
    try {
      const res = await resolveRucThreeTier(clean, isOnline);
      if (res.found && res.razonSocial) {
        setClientCompany(res.razonSocial);
      } else {
        setError(res.error || 'No se encontró razón social para ese RUC.');
      }
    } finally {
      setLookingUpRuc(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanPlate = plate.trim().toUpperCase();
    const cleanCompany = clientCompany.trim();
    const cleanRoute = route.trim();
    const cleanDriver = driverName.trim();
    if (cleanPlate.length < 3 || cleanCompany.length < 2 || cleanRoute.length < 2 || cleanDriver.length < 2) {
      setError('Completa placa, empresa, ruta y conductor principal.');
      return;
    }
    setSaving(true);
    try {
      const capNum = Number(capacity);
      await onSave(
        {
          clientCompany: cleanCompany,
          companyRuc: companyRuc.replace(/\D/g, '').slice(0, 11) || undefined,
          serviceCompany: serviceCompany.trim() || undefined,
          serviceRuc: serviceRuc.replace(/\D/g, '').slice(0, 11) || undefined,
          plate: cleanPlate,
          vehicleType: vehicleType.trim() || undefined,
          capacity: Number.isFinite(capNum) && capNum > 0 ? Math.round(capNum) : undefined,
          driverName: cleanDriver,
          driverDni: driverDni.replace(/\D/g, '').slice(0, 8) || undefined,
          driverLicense: driverLicense.trim().toUpperCase() || undefined,
          driverEmail: driverEmail.trim().toLowerCase(),
          route: cleanRoute,
          garitaCheckpoint: garitaCheckpoint.trim() || undefined,
          garitaDepartureTime: garitaDepartureTime.trim() || undefined,
          shift,
        },
        editingBus?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el bus.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={editingBus ? `Editar Bus ${editingBus.plate}` : 'Nuevo Bus'}
    >
      <div className="w-full max-w-xl rounded-2xl border border-zinc-300 bg-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 bg-zinc-950 px-5 py-4 text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bus className="h-5 w-5 text-emerald-400 shrink-0" />
            <h2 className="text-base font-extrabold truncate">
              {editingBus ? `Editar Bus · ${editingBus.plate}` : 'Registrar nuevo bus'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-800 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-3.5 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Placa *</span>
              <input
                type="text"
                required
                maxLength={15}
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                placeholder="ABC-123"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono font-bold uppercase"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Turno</span>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value as BusUnit['shift'])}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-semibold"
              >
                <option value="MAÑANA">MAÑANA</option>
                <option value="TARDE">TARDE</option>
                <option value="NOCHE">NOCHE</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Capacidad (asientos)</span>
              <input
                type="number"
                min={1}
                max={120}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-bold"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Ruta *</span>
              <input
                type="text"
                required
                maxLength={100}
                value={route}
                onChange={(e) => setRoute(e.target.value)}
                placeholder="Lima - Mina / Ruta Norte"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Tipo de unidad</span>
              <input
                type="text"
                maxLength={60}
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                placeholder="Bus / Minibús / Sprinter"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block sm:col-span-2">
              <span className="text-xs font-bold text-zinc-700">Empresa contratante / Cliente *</span>
              <input
                type="text"
                required
                maxLength={120}
                value={clientCompany}
                onChange={(e) => setClientCompany(e.target.value)}
                placeholder="Razón social o empresa"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3"
              />
            </label>

            <div className="block">
              <span className="text-xs font-bold text-zinc-700">RUC cliente</span>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="text"
                  maxLength={11}
                  value={companyRuc}
                  onChange={(e) => setCompanyRuc(e.target.value.replace(/\D/g, ''))}
                  placeholder="20..."
                  className="min-h-[44px] w-full rounded-xl border border-zinc-300 px-2.5 font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={lookingUpRuc || !isOnline}
                  onClick={() => void handleLookupCompanyRuc()}
                  title="Buscar razón social por RUC"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 disabled:opacity-50"
                >
                  {lookingUpRuc ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Conductor principal *</span>
              <input
                type="text"
                required
                maxLength={80}
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Nombre completo"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">DNI conductor</span>
              <input
                type="text"
                maxLength={8}
                value={driverDni}
                onChange={(e) => setDriverDni(e.target.value.replace(/\D/g, ''))}
                placeholder="8 dígitos"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Licencia</span>
              <input
                type="text"
                maxLength={20}
                value={driverLicense}
                onChange={(e) => setDriverLicense(e.target.value.toUpperCase())}
                placeholder="Q12345678"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono uppercase"
              />
            </label>
          </div>

          {!isDriverSimple && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">Garita / Punto de control</span>
                <input
                  type="text"
                  maxLength={80}
                  value={garitaCheckpoint}
                  onChange={(e) => setGaritaCheckpoint(e.target.value)}
                  placeholder="Garita Principal"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3"
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold text-zinc-700">Hora programada de salida</span>
                <input
                  type="time"
                  value={garitaDepartureTime}
                  onChange={(e) => setGaritaDepartureTime(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3"
                />
              </label>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-900">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200">
            {canArchive && editingBus && onArchive ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onArchive(editingBus);
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                <Archive className="h-4 w-4" />
                <span>Archivar bus</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] rounded-xl bg-zinc-950 px-5 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                {saving ? 'Guardando...' : editingBus ? 'Guardar cambios' : 'Crear bus'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
