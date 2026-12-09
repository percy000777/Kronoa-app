import React, {useState} from 'react';
import {
  Check,
  Copy,
  Mail,
  MessageCircle,
  PhoneCall,
} from 'lucide-react';
import type {PlatformSettingsConfig} from '../types';

interface ProviderContactCardProps {
  platformSettings: PlatformSettingsConfig;
  userEmail?: string | null;
  companyName?: string | null;
  context?: 'expired' | 'pending' | 'expiring' | 'upgrade';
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
  context = 'upgrade',
  daysRemaining = 0,
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);

  const providerName = platformSettings.providerName?.trim() || 'Operador KRONOS';
  const providerEmail = (platformSettings.providerEmail || '').trim().toLowerCase();
  const waDigits = normalizeWaPhone(platformSettings.providerWhatsapp);

  const cleanEmail = (userEmail || '').trim().toLowerCase() || '';
  const cleanCompany = (companyName || '').trim();

  const messageText =
    context === 'expired'
      ? `Hola ${providerName}, mi mensualidad de KRONOS${
          cleanCompany ? ` (${cleanCompany})` : ''
        } requiere renovación por Yape o Transferencia.${cleanEmail ? ` Cuenta: ${cleanEmail}` : ''}`
      : context === 'expiring'
      ? `Hola ${providerName}, la mensualidad de ${cleanCompany || 'mi empresa'} vence en ${daysRemaining} día(s). Quiero coordinar el pago.${
          cleanEmail ? ` Cuenta: ${cleanEmail}` : ''
        }`
      : `Hola ${providerName}, escribo desde KRONOS${cleanCompany ? ` (${cleanCompany})` : ''}${
          cleanEmail ? ` (${cleanEmail})` : ''
        }.`;

  const whatsappHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(messageText)}`
    : `https://wa.me/?text=${encodeURIComponent(
        providerEmail ? `${messageText}\nContacto: ${providerEmail}` : messageText
      )}`;

  const mailtoHref = providerEmail
    ? `mailto:${encodeURIComponent(providerEmail)}?subject=${encodeURIComponent(
        `KRONOS - Consulta de servicio (${cleanCompany || cleanEmail})`
      )}&body=${encodeURIComponent(messageText)}`
    : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${messageText}${providerEmail ? `\nCorreo: ${providerEmail}` : ''}${
          platformSettings.providerWhatsapp ? ` · WhatsApp: ${platformSettings.providerWhatsapp}` : ''
        }`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
        >
          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
          <span>WhatsApp al Proveedor</span>
        </a>
        {mailtoHref && (
          <a
            href={mailtoHref}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-900 hover:bg-zinc-100 whitespace-nowrap shrink-0"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span>Correo</span>
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-left space-y-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
          <PhoneCall className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-extrabold text-zinc-950 truncate">
            Contacto directo para pagos y soporte
          </div>
          <div className="text-xs text-zinc-700 truncate">
            {providerName}
            {providerEmail ? (
              <>
                {' '}
                · <span className="font-mono">{providerEmail}</span>
              </>
            ) : null}
          </div>
        </div>
      </div>

      <div className={`grid grid-cols-1 ${mailtoHref ? 'sm:grid-cols-2' : ''} gap-2`}>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-xs hover:bg-emerald-700 transition-colors whitespace-nowrap"
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          <span>Escribir por WhatsApp</span>
        </a>

        {mailtoHref && (
          <a
            href={mailtoHref}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-extrabold text-zinc-900 hover:bg-zinc-100 transition-colors whitespace-nowrap"
          >
            <Mail className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>Escribir por correo</span>
          </a>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-emerald-200/80 text-xs text-zinc-700">
        <span className="truncate">
          {platformSettings.providerWhatsapp
            ? `Yape / Plin / WhatsApp: ${platformSettings.providerWhatsapp}`
            : providerEmail
            ? `Correo: ${providerEmail}`
            : 'Canal directo con el operador'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copiado' : 'Copiar datos'}</span>
        </button>
      </div>
    </div>
  );
};
