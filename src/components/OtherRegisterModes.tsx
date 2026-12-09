import React from 'react';
import {Check, ChevronDown, Keyboard, Search, UserPlus, X} from 'lucide-react';
import type {PassengerDocumentType} from '../types';
import {StatusChip} from './ui';
import {VoiceMicButton} from './VoiceMicButton';

interface OtherRegisterModesProps {
  open: boolean;
  onToggleOpen: () => void;
  isDriverView: boolean;
  dniInput: string;
  onDniInputChange: (val: string) => void;
  onSubmitDni: (e: React.FormEvent) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  isLookingUp: boolean;
  voiceStatusMsg: string | null;
  onVoiceResult: (transcript: string) => void | Promise<void>;
  onVoiceError: (msg: string) => void;
  showDirectManualForm: boolean;
  onToggleDirectManualForm: () => void;
  directManualDocType: PassengerDocumentType;
  directManualDni: string;
  directManualName: string;
  directManualStatus: 'NUEVO' | 'LABORANDO';
  directManualNote: string;
  activeBusPlate: string;
  activeTripNumber: number;
  onDirectManualDocTypeChange: (val: PassengerDocumentType) => void;
  onDirectManualDniChange: (raw: string) => void | Promise<void>;
  onDirectManualNameChange: (val: string) => void;
  onDirectManualStatusChange: (val: 'NUEVO' | 'LABORANDO') => void;
  onDirectManualNoteChange: (val: string) => void;
  onDirectManualSubmit: (e: React.FormEvent) => void;
}

export const OtherRegisterModes: React.FC<OtherRegisterModesProps> = ({
  open,
  onToggleOpen,
  isDriverView,
  dniInput,
  onDniInputChange,
  onSubmitDni,
  inputRef,
  isLookingUp,
  voiceStatusMsg,
  onVoiceResult,
  onVoiceError,
  showDirectManualForm,
  onToggleDirectManualForm,
  directManualDocType,
  directManualDni,
  directManualName,
  directManualStatus,
  directManualNote,
  activeBusPlate,
  activeTripNumber,
  onDirectManualDocTypeChange,
  onDirectManualDniChange,
  onDirectManualNameChange,
  onDirectManualStatusChange,
  onDirectManualNoteChange,
  onDirectManualSubmit,
}) => {
  return (
    <div className="rounded-2xl border border-zinc-300/80 bg-white/95 shadow-xs overflow-hidden">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        className="min-h-[48px] w-full flex items-center justify-between gap-2.5 px-4 py-3 text-left hover:bg-zinc-50 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-800 border border-zinc-200">
            <Keyboard className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-zinc-900 truncate">
              Registro manual o por teclado
            </div>
            <div className="text-xs sm:text-sm text-zinc-600 truncate">
              Digitar DNI, dictar por voz o agregar documento manual (DNI, CE, Pasaporte)
            </div>
          </div>
        </div>
        <ChevronDown
          className={`h-5 w-5 text-zinc-500 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="border-t border-zinc-200/80 p-3.5 sm:p-4 space-y-3.5">
          <form onSubmit={onSubmitDni} className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-900">
                  {isDriverView ? 'Digitar o dictar DNI' : 'Ingreso Manual / USB / Voz'}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-600">
                  Escribe los 8 números del DNI o usa el micrófono
                </p>
              </div>
              <VoiceMicButton
                compact
                label="DNI Voz"
                listeningLabel="Oído..."
                title="Dictar 8 dígitos del DNI por voz"
                onResult={onVoiceResult}
                onError={onVoiceError}
              />
            </div>

            {voiceStatusMsg && (
              <p className="rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-800">
                {voiceStatusMsg}
              </p>
            )}

            <div className="flex gap-2 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={24}
                  value={dniInput}
                  onChange={(e) => onDniInputChange(e.target.value)}
                  placeholder="Ej. 71234567"
                  className="min-h-[48px] w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50/70 pl-9 pr-3 font-mono text-base font-semibold tracking-wider text-zinc-900 focus:border-zinc-900 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isLookingUp || !dniInput.trim()}
                className="min-h-[48px] rounded-xl bg-zinc-900 px-4 sm:px-5 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 shadow-xs"
              >
                {isLookingUp ? 'Validando...' : 'Validar'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-zinc-600">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Trabajando
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Nuevo
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-red-600" /> Ajeno
                </span>
              </div>
              <button
                type="button"
                onClick={onToggleDirectManualForm}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/35 bg-emerald-50 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-emerald-900 hover:bg-emerald-100"
              >
                <UserPlus className="h-4 w-4" />
                <span>{showDirectManualForm ? 'Cerrar Manual' : 'Registro Manual'}</span>
              </button>
            </div>
          </form>

          {showDirectManualForm && (
            <form
              onSubmit={onDirectManualSubmit}
              className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/80 p-3.5 space-y-2.5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-extrabold text-slate-900">
                    Registro Manual ({activeBusPlate} · Viaje {activeTripNumber})
                  </h4>
                  <StatusChip tone="sky">Manual</StatusChip>
                </div>
                <button
                  type="button"
                  onClick={onToggleDirectManualForm}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-700 hover:bg-white hover:text-slate-950"
                  aria-label="Cerrar formulario manual"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  aria-label="Tipo de documento"
                  value={directManualDocType}
                  onChange={(e) =>
                    onDirectManualDocTypeChange(e.target.value as PassengerDocumentType)
                  }
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  <option value="DNI">DNI (8 dígitos)</option>
                  <option value="CE">Carné Extranjería (CE)</option>
                  <option value="PASAPORTE">Pasaporte</option>
                  <option value="OTRO">Otro documento</option>
                </select>
                <input
                  type="text"
                  inputMode={directManualDocType === 'DNI' ? 'numeric' : 'text'}
                  maxLength={directManualDocType === 'DNI' ? 8 : 20}
                  required
                  value={directManualDni}
                  onChange={(e) => {
                    void onDirectManualDniChange(e.target.value);
                  }}
                  placeholder={
                    directManualDocType === 'DNI'
                      ? 'Número DNI (8 dígitos)'
                      : 'N° de documento (4–20)'
                  }
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-base uppercase text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
                <select
                  aria-label="Estado del trabajador"
                  value={directManualStatus}
                  onChange={(e) =>
                    onDirectManualStatusChange(e.target.value as 'NUEVO' | 'LABORANDO')
                  }
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  <option value="LABORANDO">Trabajando (Verde)</option>
                  <option value="NUEVO">Nuevo (Amarillo)</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={directManualName}
                onChange={(e) => onDirectManualNameChange(e.target.value)}
                placeholder="Apellidos y Nombres Completos"
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm uppercase text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
              <input
                type="text"
                maxLength={100}
                value={directManualNote}
                onChange={(e) => onDirectManualNoteChange(e.target.value)}
                placeholder="Nota / Paradero (opcional)"
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isLookingUp}
                className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>Guardar Manual (Funciona sin internet)</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
