import React, {useState} from 'react';
import {
  Check,
  Copy,
  Mail,
  MessageCircle,
  PhoneCall,
  ShieldCheck,
} from 'lucide-react';
import {OWNER_ADMIN_EMAIL} from '../services/firebaseDb';
import type {PlatformSettingsConfig} from '../types';

interface ProviderContactCardProps {
  platformSettings: PlatformSettingsConfig;
  userEmail?: string | null;
  companyName?: string | null;
  context: 'expired' | 'pending' | 'expiring' | 'upgrade';
  daysRemaining?: number;
  compact?: boolean;
  onRequestPlanRenewal?: () => Promise<void>;
  renewalRequestedAtMs?: number;
  requestingRenewal?: boolean;
}

function normalizeWaPhone(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) {
    return `51${digits}`;
  }
  return digits;
}

export const ProviderContactCard: React.FC<ProviderContactCardProps> = ({
  platformSettings,
  userEmail,
  companyName,
  context,
  daysRemaining = 0,
  compact = false,
  onRequestPlanRenewal,
  renewalRequestedAtMs,
  requestingRenewal = false,
}) => {
  const [copied, setCopied] = useState(false);

  const providerName = platformSettings.providerName?.trim() || 'Desarrollador KRONOS';
  const providerEmail = (platformSettings.providerEmail || OWNER_ADMIN_EMAIL).trim().toLowerCase();
  const waDigits = normalizeWaPhone(platformSettings.providerWhatsapp);

  const cleanEmail = (userEmail || '').trim().toLowerCase() || 'mi-correo@gmail.com';
  const cleanCompany = (companyName || '').trim();

  const messageText =
    context === 'expired'
      ? `Hola ${providerName}, terminaron mis 7 días gratis en KRONOS${
          cleanCompany ? ` (${cleanCompany})` : ''
        }. Quiero actualizar mi plan para seguir usando la app.\n\nMi correo: ${cleanEmail}`
      : context === 'expiring'
      ? `Hola ${providerName}, mi plan en KRONOS${
          cleanCompany ? ` (${cleanCompany})` : ''
        } vence en ${daysRemaining} día(s). Quiero renovarlo.\n\nMi correo: ${cleanEmail}`
      : context === 'upgrade'
      ? `Hola ${providerName}, estoy usando KRONOS${
          cleanCompany ? ` (${cleanCompany})` : ''
        } y quiero actualizar mi plan.\n\nMi correo: ${cleanEmail}`
      : `Hola ${providerName}, acabo de ingresar a KRONOS con mi correo (${cleanEmail})${
          cleanCompany ? ` para el bus ${cleanCompany}` : ''
        }.`;

  const whatsappHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(messageText)}`
    : `https://wa.me/?text=${encodeURIComponent(`${messageText}\nDesarrollador: ${providerEmail}`)}`;

  const mailSubject =
    context === 'expired'
      ? `KRONOS - Actualizar mi plan (${cleanCompany || cleanEmail})`
      : context === 'expiring'
      ? `KRONOS - Renovar mi plan (${cleanCompany || cleanEmail})`
      : `KRONOS - Consulta de plan (${cleanEmail})`;

  const mailtoHref = `mailto:${encodeURIComponent(providerEmail)}?subject=${encodeURIComponent(
    mailSubject
  )}&body=${encodeURIComponent(messageText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${messageText}\nContacto Desarrollador: ${providerEmail}${
          platformSettings.providerWhatsapp ? ` · WhatsApp: ${platformSettings.providerWhatsapp}` : ''
        }`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {onRequestPlanRenewal && (
          <button
            type="button"
            disabled={requestingRenewal}
            onClick={() => void onRequestPlanRenewal()}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-zinc-950 hover:bg-amber-300 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>
              {requestingRenewal
                ? 'Enviando solicitud...'
                : renewalRequestedAtMs
                ? 'Solicitud enviada (Volver a enviar)'
                : 'Solicitar Renovación'}
            </span>
          </button>
        )}
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
        >
          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
          <span>WhatsApp al Desarrollador</span>
        </a>
        <a
          href={mailtoHref}
          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-900 hover:bg-zinc-100 whitespace-nowrap shrink-0"
        >
          <Mail className="h-3.5 w-3.5 shrink-0" />
          <span>Escribir por Gmail</span>
        </a>
      </div>
    );
  }

  const requestedDateStr =
    renewalRequestedAtMs && renewalRequestedAtMs > 0
      ? new Date(renewalRequestedAtMs).toLocaleString('es-PE', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';

  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-left space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <PhoneCall className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-zinc-950 truncate">
              Hablar con el Desarrollador
            </div>
            <div className="text-[11px] text-zinc-700 truncate">
              {providerName} · <span className="font-mono">{providerEmail}</span>
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md bg-white border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800 shrink-0">
          <ShieldCheck className="h-3 w-3" />
          <span>Atención Directa</span>
        </span>
      </div>

      {onRequestPlanRenewal && (
        <div className="space-y-1.5">
          <button
            type="button"
            disabled={requestingRenewal}
            onClick={() => void onRequestPlanRenewal()}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-xs font-extrabold text-amber-300 shadow-xs hover:bg-zinc-900 disabled:opacity-60 transition-colors"
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              {requestingRenewal
                ? 'Enviando solicitud al desarrollador...'
                : 'Solicitar Actualización de Plan en el Sistema'}
            </span>
          </button>
          {requestedDateStr && (
            <div className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-emerald-800">
              <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>Solicitud registrada el {requestedDateStr}. También puedes escribir por WhatsApp:</span>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700 transition-colors whitespace-nowrap"
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          <span>{waDigits ? 'WhatsApp al Desarrollador' : 'Enviar por WhatsApp'}</span>
        </a>

        <a
          href={mailtoHref}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-extrabold text-zinc-900 hover:bg-zinc-100 transition-colors whitespace-nowrap"
        >
          <Mail className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>Escribir por Gmail</span>
        </a>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-200/80 text-[11px] text-zinc-700">
        <span className="truncate">
          {platformSettings.providerWhatsapp
            ? `WhatsApp: ${platformSettings.providerWhatsapp}`
            : `Correo: ${providerEmail}`}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Mensaje copiado' : 'Copiar mensaje'}</span>
        </button>
      </div>
    </div>
  );
};
