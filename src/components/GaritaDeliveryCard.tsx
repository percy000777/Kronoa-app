import React from 'react';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {GaritaReturnReceipt, GaritaSignatures} from '../types';
import {VoiceMicButton} from './VoiceMicButton';

const WhatsAppLogoIcon: React.FC<{className?: string}> = ({
  className = 'h-4 w-4 shrink-0',
}) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-1-.328-1.719-.641-3.016-1.297-4.984-4.328-5.141-4.531-.141-.203-1.234-1.641-1.234-3.125s.781-2.219 1.063-2.516c.266-.297.594-.375.797-.375.203 0 .391.016.563.016.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.344-.313.516-.156.188-.328.406-.469.547-.156.156-.328.328-.141.641.188.313.844 1.391 1.813 2.25 1.25 1.109 2.297 1.453 2.609 1.609.313.156.5.125.688-.078.188-.219.797-.922 1.016-1.234.203-.313.422-.266.703-.156.297.109 1.844.875 2.156 1.031.313.156.516.234.594.359.078.125.078.734-.172 1.438z" />
  </svg>
);

interface GaritaDeliveryCardProps {
  returnFormat: GaritaReturnReceipt['format'];
  onChangeReturnFormat: (val: GaritaReturnReceipt['format']) => void;
  returnStatus: GaritaReturnReceipt['status'];
  onChangeReturnStatus: (val: GaritaReturnReceipt['status']) => void;
  returnedByName: string;
  onChangeReturnedByName: (val: string) => void;
  returnNotes: string;
  onChangeReturnNotes: (updater: string | ((prev: string) => string)) => void;
  returnPhotoDataUrl: string;
  sealFileName: string;
  savingReturn: boolean;
  isConformitySaved: boolean;
  signatures: GaritaSignatures;
  waPhone: string;
  onChangeWaPhone: (val: string) => void;
  sendingWaTarget: 'pdf' | 'excel' | null;
  lastWaShare: {
    label: string;
    filename: string;
    waHref: string;
  } | null;
  onSaveReturnSubmit: (e: React.FormEvent) => void;
  onReturnPhotoChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveSealPhoto: () => void;
  onClearReturnReceipt: () => void;
  onSendWhatsApp: (kind: 'pdf' | 'excel') => void;
  onNotify?: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const GaritaDeliveryCard: React.FC<GaritaDeliveryCardProps> = ({
  returnFormat,
  onChangeReturnFormat,
  returnStatus,
  onChangeReturnStatus,
  returnedByName,
  onChangeReturnedByName,
  returnNotes,
  onChangeReturnNotes,
  returnPhotoDataUrl,
  sealFileName,
  savingReturn,
  isConformitySaved,
  signatures,
  waPhone,
  onChangeWaPhone,
  sendingWaTarget,
  lastWaShare,
  onSaveReturnSubmit,
  onReturnPhotoChange,
  onRemoveSealPhoto,
  onClearReturnReceipt,
  onSendWhatsApp,
  onNotify,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      {/* Tarjeta Izquierda: CONFORME / OBSERVADO + Observaciones (con Mic) + Responsable */}
      <form
        id="garita-conformity-form"
        onSubmit={onSaveReturnSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3.5"
      >
        <div className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onChangeReturnStatus('CONFORME')}
            className={`min-h-[44px] rounded-xl px-3 py-1.5 text-sm font-extrabold tracking-wide transition-all ${
              returnStatus === 'CONFORME'
                ? 'bg-[#0d4d3a] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            CONFORME
          </button>
          <button
            type="button"
            onClick={() => onChangeReturnStatus('OBSERVADO')}
            className={`min-h-[44px] rounded-xl px-3 py-1.5 text-sm font-extrabold tracking-wide transition-all ${
              returnStatus === 'OBSERVADO'
                ? 'bg-amber-500 text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            OBSERVADO
          </button>
        </div>

        <div>
          <label
            htmlFor="garita-return-notes"
            className="block text-sm font-bold text-slate-800 mb-1.5"
          >
            Observaciones
          </label>
          <div
            className={`min-h-[46px] flex items-center gap-1.5 rounded-xl border pl-4 pr-1.5 transition-colors ${
              returnStatus === 'CONFORME'
                ? 'border-slate-300 bg-slate-200/85 text-slate-500'
                : 'border-slate-300 bg-white text-slate-900 focus-within:border-emerald-600'
            }`}
          >
            <input
              id="garita-return-notes"
              type="text"
              maxLength={180}
              disabled={returnStatus === 'CONFORME'}
              value={returnStatus === 'CONFORME' ? '' : returnNotes}
              onChange={(e) => onChangeReturnNotes(e.target.value)}
              placeholder={
                returnStatus === 'CONFORME'
                  ? 'Bloqueado en modo Conforme'
                  : 'Escribe o dicta la observación de garita...'
              }
              className="w-full min-w-0 bg-transparent py-2 text-sm font-medium placeholder:text-slate-500 focus:outline-none disabled:cursor-not-allowed"
            />
            <VoiceMicButton
              compact
              label=""
              disabled={returnStatus === 'CONFORME'}
              title={
                returnStatus === 'CONFORME'
                  ? 'Cambia a OBSERVADO para dictar observaciones por voz'
                  : 'Dictar observación de garita por voz'
              }
              onResult={(transcript) => {
                onChangeReturnNotes((prev) =>
                  prev.trim() ? `${prev.trim()} ${transcript}` : transcript
                );
              }}
              onError={(msg) => onNotify?.(msg, 'err')}
              className="!bg-transparent !border-0 !shadow-none !text-slate-600 hover:!text-slate-900 !min-h-[36px] !min-w-[36px] !p-1"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="garita-responsible-input"
            className="block text-sm font-bold text-slate-800 mb-1.5"
          >
            Responsable de Garita o Puerta
          </label>
          <input
            id="garita-responsible-input"
            type="text"
            value={returnedByName}
            onChange={(e) => onChangeReturnedByName(e.target.value)}
            placeholder="Nombre del agente o responsable"
            className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
          <span className="font-bold text-slate-600">Modalidad:</span>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 gap-1">
            <button
              type="button"
              onClick={() => onChangeReturnFormat('digital_firmada')}
              className={`min-h-[36px] rounded-xl px-3 py-1 text-xs font-bold transition-colors ${
                returnFormat === 'digital_firmada'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Digital Firmada
            </button>
            <button
              type="button"
              onClick={() => onChangeReturnFormat('impresa_devuelta')}
              className={`min-h-[36px] rounded-xl px-3 py-1 text-xs font-bold transition-colors ${
                returnFormat === 'impresa_devuelta'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Impresa Devuelta
            </button>
          </div>
        </div>
      </form>

      {/* Columna Derecha: Subir Sello + Guardar Conformidad | WhatsApp Dueño / Garita + Enviar */}
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <label className="min-h-[48px] w-full flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 transition-colors">
            <Camera className="h-4 w-4 text-slate-700 shrink-0" />
            <span>{returnPhotoDataUrl ? 'Cambiar Foto de Sello' : 'Subir Foto de Sello'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={onReturnPhotoChange}
              className="hidden"
            />
          </label>

          {returnPhotoDataUrl && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-2.5 py-2">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <img
                  src={returnPhotoDataUrl}
                  alt="Sello de Garita"
                  className="h-11 w-14 rounded-lg object-cover border border-slate-300 bg-white shrink-0"
                />
                <span className="truncate font-mono text-xs font-semibold text-slate-700">
                  {sealFileName || 'sello_garita.jpg'}
                </span>
              </div>
              <button
                type="button"
                onClick={onRemoveSealPhoto}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-50 shrink-0"
                title="Quitar sello"
                aria-label="Quitar foto del sello"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}

          <button
            type="submit"
            form="garita-conformity-form"
            disabled={savingReturn}
            className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0d7a56] px-4 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-[#0a6345] disabled:opacity-60 transition-colors"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {savingReturn
                ? 'Guardando...'
                : isConformitySaved
                ? 'Actualizar Conformidad'
                : 'Guardar Conformidad'}
            </span>
          </button>

          {signatures.returnReceipt && (
            <div className="flex items-center justify-end pt-0.5 text-xs">
              <button
                type="button"
                onClick={onClearReturnReceipt}
                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-900"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Limpiar</span>
              </button>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div>
            <label
              htmlFor="garita-wa-phone-input"
              className="block text-sm font-bold text-slate-800 mb-1.5"
            >
              WhatsApp Dueño / Garita
            </label>
            <input
              id="garita-wa-phone-input"
              type="tel"
              inputMode="tel"
              value={waPhone}
              onChange={(e) => onChangeWaPhone(e.target.value)}
              placeholder="Ej. 900362461"
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={sendingWaTarget !== null}
              onClick={() => onSendWhatsApp('pdf')}
              title="Enviar PDF por WhatsApp"
              aria-label="Enviar PDF por WhatsApp"
              className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#15803d] px-4 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-[#166534] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <WhatsAppLogoIcon className="h-4 w-4 shrink-0" />
              <span>{sendingWaTarget === 'pdf' ? 'Enviando...' : 'Enviar PDF'}</span>
            </button>

            <button
              type="button"
              disabled={sendingWaTarget !== null}
              onClick={() => onSendWhatsApp('excel')}
              title="Enviar Excel por WhatsApp"
              aria-label="Enviar Excel por WhatsApp"
              className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#134e4a] px-4 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-[#0f3f3c] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <WhatsAppLogoIcon className="h-4 w-4 shrink-0" />
              <span>{sendingWaTarget === 'excel' ? 'Enviando...' : 'Enviar Excel'}</span>
            </button>
          </div>

          {lastWaShare && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <span className="min-w-0 break-words font-medium">
                <strong>{lastWaShare.label}</strong> listo ({lastWaShare.filename}). Toca para abrir WhatsApp y adjuntarlo en el chat.
              </span>
              <a
                href={lastWaShare.waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#15803d] px-3 py-1 text-xs font-extrabold text-white hover:bg-[#166534] shrink-0"
              >
                <span>Abrir WhatsApp</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
