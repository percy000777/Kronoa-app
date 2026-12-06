import React, {useState} from 'react';
import {ArrowLeft, Building2, Bus} from 'lucide-react';
import type {AccountType} from '../types';
import {KronosLogoMark} from './KronosLogoMark';

export interface NewGoogleSetupResult {
  accountType: AccountType;
  displayName: string;
  plate?: string;
  companyName?: string;
}

const SHOW_INDEPENDENT_DRIVER_OPTION = false;

interface NewAccountRoleModalProps {
  defaultName?: string;
  submitting?: boolean;
  onComplete: (result: NewGoogleSetupResult) => Promise<void>;
  onBackToLogin?: () => void;
}

export const NewAccountRoleModal: React.FC<NewAccountRoleModalProps> = ({
  defaultName = '',
  submitting = false,
  onComplete,
  onBackToLogin,
}) => {
  const [selectedRole, setSelectedRole] = useState<AccountType | null>(() =>
    SHOW_INDEPENDENT_DRIVER_OPTION ? null : 'empresa'
  );
  const [displayName, setDisplayName] = useState(defaultName);
  const [plate, setPlate] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRole) return;
    if (!displayName.trim()) {
      setError('Escribe tu nombre completo.');
      return;
    }
    if (selectedRole === 'conductor' && !plate.trim()) {
      setError('Escribe la placa de tu bus (ejemplo: ABC-123).');
      return;
    }
    if (selectedRole === 'empresa' && !companyName.trim()) {
      setError('Escribe el nombre de tu empresa.');
      return;
    }
    setError(null);
    await onComplete({
      accountType: selectedRole,
      displayName: displayName.trim(),
      plate: selectedRole === 'conductor' ? plate.trim().toUpperCase() : undefined,
      companyName: selectedRole === 'empresa' ? companyName.trim() : undefined,
    });
  };

  return (
    <div className="mx-auto max-w-md rounded-3xl border border-amber-500/45 bg-gradient-to-b from-[#1a150b] to-zinc-950 p-6 text-white shadow-2xl space-y-5 mt-6">
      <div className="text-center space-y-2">
        <KronosLogoMark className="mx-auto h-16 w-16 rounded-2xl border border-amber-500/60" />
        <h2 className="font-display text-xl font-extrabold text-white">
          {SHOW_INDEPENDENT_DRIVER_OPTION ? '¿Cómo usarás KRONOS?' : 'Crea tu cuenta de Empresa'}
        </h2>
        <p className="text-sm text-zinc-300">
          {selectedRole
            ? 'Completa estos datos para activar tu prueba gratis (desde 1 bus).'
            : 'Elige una opción para preparar tu pantalla.'}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/60 bg-red-500/15 px-3.5 py-2.5 text-sm text-red-100">
          {error}
        </div>
      )}

      {!selectedRole ? (
        <div className="space-y-3">
          {SHOW_INDEPENDENT_DRIVER_OPTION && (
            <button
              type="button"
              onClick={() => setSelectedRole('conductor')}
              className="w-full min-h-[88px] flex items-center gap-3.5 rounded-2xl border border-amber-400/50 bg-zinc-900 p-4 text-left hover:bg-zinc-800 transition-colors"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-zinc-950">
                <Bus className="h-6 w-6" />
              </div>
              <div>
                <div className="text-base font-extrabold text-white">Chofer / Bus propio</div>
                <div className="text-sm text-zinc-300">
                  Escanea DNI, controla tu bus y firma la garita.
                </div>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSelectedRole('empresa')}
            className="w-full min-h-[88px] flex items-center gap-3.5 rounded-2xl border border-emerald-400/50 bg-zinc-900 p-4 text-left hover:bg-zinc-800 transition-colors"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-zinc-950">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <div className="text-base font-extrabold text-white">
                Empresa / Dueño de bus (desde 1 bus)
              </div>
              <div className="text-sm text-zinc-300">
                ¿Tienes 1 bus o varios? Inicia con el Plan Inicial, administra choferes y reportes.
              </div>
            </div>
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5 text-left">
          <div>
            <label className="block text-sm font-bold text-zinc-200 mb-1">
              Tu nombre completo
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ej. Juan Pérez"
              className="w-full min-h-[48px] rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-base text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          {selectedRole === 'conductor' ? (
            <div>
              <label className="block text-sm font-bold text-zinc-200 mb-1">
                Placa de tu bus
              </label>
              <input
                type="text"
                required
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                placeholder="Ej. ABC-123"
                className="w-full min-h-[48px] rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-2 font-mono text-base uppercase text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label className="block text-sm font-bold text-zinc-200 mb-1">
                Nombre de tu empresa o contratista (desde 1 bus)
              </label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Ej. Transportes Horizonte S.A.C."
                className="w-full min-h-[48px] rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-base text-white placeholder-zinc-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[50px] w-full rounded-2xl bg-emerald-500 px-4 py-3 text-base font-extrabold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {submitting ? 'Guardando...' : 'Empezar ahora'}
          </button>

          {SHOW_INDEPENDENT_DRIVER_OPTION && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSelectedRole(null);
              }}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 text-sm font-bold text-zinc-400 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Elegir otra opción</span>
            </button>
          )}

          {!SHOW_INDEPENDENT_DRIVER_OPTION && onBackToLogin && (
            <button
              type="button"
              onClick={onBackToLogin}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>¿Eres chofer con código? Volver al inicio</span>
            </button>
          )}
        </form>
      )}
    </div>
  );
};
