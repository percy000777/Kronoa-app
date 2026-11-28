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
  context: 'expired' | 'pending' | 'expiring';
  daysRemaining?: number;
  compact?: boolean;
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
}) => {
  const [copied, setCopied] = useState(false);

  const providerName = platformSettings.providerName?.trim() || 'Proveedor Oficial KRONOS';
  const providerEmail = (platformSettings.providerEmail || OWNER_ADMIN_EMAIL).trim().toLowerCase();
  const waDigits = normalizeWaPhone(platformSettings.providerWhatsapp);

  const cleanEmail = (userEmail || '').trim().toLowerCase() || 'mi-correo@gmail.com';
  const cleanCompany = (companyName || '').trim();

  const messageText =
    context === 'expired'
      ? `Hola ${providerName}, mi período de acceso en KRONOS${
          cleanCompany ? ` (${cleanCompany})` : ''
        } ha finalizado. Solicito renovar mi acceso.\n\nCorreo Gmail: ${cleanEmail}`
      : context === 'expiring'
      ? `Hola ${providerName}, mi acceso en KRONOS${
          cleanCompany ? ` (${cleanCompany})` : ''
        } vence en ${daysRemaining} día(s). Deseo coordinar la renovación.\n\nCorreo Gmail: ${cleanEmail}`
      : `Hola ${providerName}, acabo de iniciar sesión en KRONOS con mi Gmail (${cleanEmail})${
          cleanCompany ? ` para la empresa ${cleanCompany}` : ''
        }. Solicito autorización de acceso por 7 días.`;

  const whatsappHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(messageText)}`
    : `https://wa.me/?text=${encodeURIComponent(`${messageText}\nProveedor: ${providerEmail}`)}`;

  const mailSubject =
    context === 'expired'
      ? `KRONOS - Renovación de Acceso (${cleanCompany || cleanEmail})`
      : context === 'expiring'
      ? `KRONOS - Renovar antes de vencer (${cleanCompany || cleanEmail})`
      : `KRONOS - Solicitud de Acceso 7 Días (${cleanEmail})`;

  const mailtoHref = `mailto:${encodeURIComponent(providerEmail)}?subject=${encodeURIComponent(
    mailSubject
  )}&body=${encodeURIComponent(messageText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${messageText}\nContacto Proveedor: ${providerEmail}${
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
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
        >
          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
          <span>WhatsApp Proveedor</span>
        </a>
        <a
          href={mailtoHref}
          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-900 hover:bg-zinc-100 whitespace-nowrap shrink-0"
        >
          <Mail className="h-3.5 w-3.5 shrink-0" />
          <span>Enviar Gmail</span>
        </a>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/75 p-4 text-left space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <PhoneCall className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-zinc-950 truncate">
              Comunicarse con el Proveedor
            </div>
            <div className="text-[11px] text-zinc-700 truncate">
              {providerName} · <span className="font-mono">{providerEmail}</span>
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md bg-white border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800 shrink-0">
          <ShieldCheck className="h-3 w-3" />
          <span>Soporte Directo</span>
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700 transition-colors whitespace-nowrap"
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          <span>{waDigits ? 'WhatsApp al Proveedor' : 'Enviar por WhatsApp'}</span>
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
          <span>{copied ? 'Solicitud copiada' : 'Copiar mensaje'}</span>
        </button>
      </div>
    </div>
  );
};
