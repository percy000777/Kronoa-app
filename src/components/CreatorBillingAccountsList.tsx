import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  Eye,
  Mail,
  MessageCircle,
  MessageSquare,
  Minus,
  MoreHorizontal,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  formatLimaCutoffDateFull,
  getBillingState,
  type BillingStateCode,
  type BillingStateInfo,
} from '../services/billingState';
import {
  adjustCompanyUnitsAndRenewal,
  computePackageBillingSummary,
  computePlanQuotaStatus,
  deleteClientCompany,
  deleteDriverLicense,
  extendCompanyDays,
  grantDriverLicenseDays,
  toggleCompanySuspension,
  toggleDriverLicenseSuspension,
} from '../services/firebaseDb';
import type {
  BusUnit,
  CompanyLicense,
  DailyRecord,
  DriverLicense,
  PaymentRequest,
  PendingConfirmation,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';
import {getPublicShareUrl, getRoleShareUrl} from '../utils/appUrls';

export type UnifiedAccountFilter = 'ALL' | 'COLLECT' | 'WARNING' | 'ACTIVE' | 'SUSPENDED';
export type UnifiedAccountTypeFilter = 'all' | 'empresa' | 'chofer';

export interface UnifiedBillingAccount {
  key: string;
  kind: 'empresa' | 'chofer';
  company: CompanyLicense | null;
  driverLicense: DriverLicense | null;
  title: string;
  subtitleName: string;
  email: string;
  phone: string;
  ruc: string;
  planName: string;
  usedBuses: number;
  allowedBuses: number;
  extraPurchased: number;
  monthlyFeePen: number;
  billing: BillingStateInfo;
  cutoffLabel: string;
  todayScans: number;
  totalScans: number;
  payments: PaymentRequest[];
  pendingPaymentsCount: number;
  hasRenewalRequest: boolean;
  renewalNote: string;
  buyerConfirmed: boolean;
  activationCode?: string;
}

export function buildUnifiedBillingAccounts(params: {
  companies: CompanyLicense[];
  driverLicenses: DriverLicense[];
  buses: BusUnit[];
  records: DailyRecord[];
  payments: PaymentRequest[];
  pricingPackages: PricingPackage[];
  platformSettings: PlatformSettingsConfig;
  todayStr: string;
  nowMs?: number;
}): UnifiedBillingAccount[] {
  const {
    companies,
    driverLicenses,
    buses,
    records,
    payments,
    pricingPackages,
    platformSettings,
    todayStr,
    nowMs = Date.now(),
  } = params;

  const companyIdSet = new Set(companies.map((c) => c.id));
  const companyOwnerEmailSet = new Set(
    companies.map((c) => (c.ownerEmail || '').trim().toLowerCase()).filter(Boolean)
  );
  const accounts: UnifiedBillingAccount[] = [];

  for (const c of companies) {
    const ownerEmailLower = (c.ownerEmail || '').trim().toLowerCase();
    const ownerLic =
      driverLicenses.find(
        (d) =>
          (ownerEmailLower && d.email.toLowerCase() === ownerEmailLower) || d.companyId === c.id
      ) || null;

    const matchedBuses = buses.filter((b) => {
      if (b.companyId && b.companyId === c.id) return true;
      if (!ownerEmailLower) return false;
      return (
        (b.companyOwnerEmail || '').toLowerCase() === ownerEmailLower ||
        (b.creatorEmail || '').toLowerCase() === ownerEmailLower ||
        (b.driverEmail || '').toLowerCase() === ownerEmailLower
      );
    });

    const busIds = new Set(matchedBuses.map((b) => b.id));
    const plates = new Set(matchedBuses.map((b) => b.plate.trim().toUpperCase()).filter(Boolean));
    const matchedRecords = records.filter((r) => {
      if (r.companyId && r.companyId === c.id) return true;
      if (r.busId && busIds.has(r.busId)) return true;
      if (ownerEmailLower && (r.companyOwnerEmail || '').toLowerCase() === ownerEmailLower) {
        return true;
      }
      return plates.has(r.plate.trim().toUpperCase());
    });

    const todayScans = matchedRecords.filter((r) => r.date === todayStr).length;
    const accountPayments = payments.filter(
      (p) =>
        p.empresa_id === c.id || (ownerEmailLower && p.usuario_email.toLowerCase() === ownerEmailLower)
    );
    const pendingPaymentsCount = accountPayments.filter(
      (p) => p.estado === 'pendiente' || p.estado === 'pendiente_revision'
    ).length;

    const billing = getBillingState(
      {
        manualSuspended: Boolean(c.manualSuspended || ownerLic?.manualSuspended),
        trialEndsAtMs: Math.max(Number(c.trialEndsAtMs || 0), Number(ownerLic?.trialEndsAtMs || 0)),
        subscriptionEndsAtMs: Math.max(
          Number(c.subscriptionEndsAtMs || 0),
          Number(ownerLic?.subscriptionEndsAtMs || 0)
        ),
      },
      nowMs
    );

    const quota = computePlanQuotaStatus({
      accountType: 'empresa',
      company: c,
      driverLicense: ownerLic,
      packages: pricingPackages,
      activeBusesCount: matchedBuses.length,
      activeUsersCount: 1,
      nowMs,
    });

    const billingSummary = computePackageBillingSummary({
      company: c,
      driverLicense: ownerLic,
      packages: pricingPackages,
      platformSettings,
      activeBusesCount: matchedBuses.length,
      target: 'empresa',
    });

    const monthlyFeePen =
      typeof c.monthlyFeePen === 'number' && !billing.inTrial
        ? c.monthlyFeePen
        : billingSummary.totalMonthlyPen;

    accounts.push({
      key: `comp:${c.id}`,
      kind: 'empresa',
      company: c,
      driverLicense: ownerLic,
      title: c.companyName || 'Empresa sin nombre',
      subtitleName: c.ownerName || ownerLic?.displayName || 'Responsable',
      email: ownerEmailLower,
      phone: c.ownerPhone || ownerLic?.phone || '',
      ruc: c.ruc || ownerLic?.ruc || '',
      planName: billing.inTrial ? 'Prueba gratis 7d' : quota.packageName,
      usedBuses: matchedBuses.length,
      allowedBuses: quota.allowedBuses,
      extraPurchased: Math.max(0, c.extraBusesPurchased ?? 0),
      monthlyFeePen,
      billing,
      cutoffLabel: billing.cutoffDateYmd ? formatLimaCutoffDateFull(billing.cutoffDateYmd) : '—',
      todayScans,
      totalScans: matchedRecords.length,
      payments: accountPayments,
      pendingPaymentsCount,
      hasRenewalRequest: Boolean(ownerLic?.renewalRequestedAtMs && ownerLic.renewalRequestedAtMs > 0),
      renewalNote: ownerLic?.renewalNote || '',
      buyerConfirmed: c.buyerConfirmed !== false,
      activationCode: c.activationCode,
    });
  }

  for (const lic of driverLicenses) {
    const emailLower = lic.email.trim().toLowerCase();
    if (lic.companyId && companyIdSet.has(lic.companyId)) continue;
    if (emailLower && companyOwnerEmailSet.has(emailLower)) continue;

    const isEnterpriseProfile = lic.accountType === 'empresa';
    const matchedBuses = buses.filter(
      (b) =>
        b.ownerUid === lic.uid ||
        (b.driverEmail || '').toLowerCase() === emailLower ||
        (b.creatorEmail || '').toLowerCase() === emailLower
    );
    const busIds = new Set(matchedBuses.map((b) => b.id));
    const matchedRecords = records.filter(
      (r) =>
        (r.busId ? busIds.has(r.busId) : false) ||
        (r.driverEmail || '').toLowerCase() === emailLower
    );
    const todayScans = matchedRecords.filter((r) => r.date === todayStr).length;
    const accountPayments = payments.filter(
      (p) => p.usuario_id === lic.uid || p.usuario_email.toLowerCase() === emailLower
    );
    const pendingPaymentsCount = accountPayments.filter(
      (p) => p.estado === 'pendiente' || p.estado === 'pendiente_revision'
    ).length;

    const billing = getBillingState(
      {
        manualSuspended: Boolean(lic.manualSuspended),
        trialEndsAtMs: lic.trialEndsAtMs,
        subscriptionEndsAtMs: lic.subscriptionEndsAtMs,
      },
      nowMs
    );

    const billingSummary = computePackageBillingSummary({
      driverLicense: lic,
      packages: pricingPackages,
      platformSettings,
      activeBusesCount: matchedBuses.length,
      target: isEnterpriseProfile ? 'empresa' : 'conductor',
    });

    const monthlyFeePen =
      typeof lic.monthlyFeePen === 'number'
        ? lic.monthlyFeePen
        : billingSummary.totalMonthlyPen;

    accounts.push({
      key: `drv:${lic.uid}`,
      kind: isEnterpriseProfile ? 'empresa' : 'chofer',
      company: null,
      driverLicense: lic,
      title: isEnterpriseProfile
        ? lic.companyName || lic.displayName
        : lic.displayName || 'Conductor',
      subtitleName: isEnterpriseProfile
        ? lic.displayName
        : matchedBuses[0]
        ? `${matchedBuses[0].clientCompany} (${matchedBuses[0].plate})`
        : lic.busName || 'Bus propio por configurar',
      email: emailLower,
      phone: lic.phone || '',
      ruc: lic.ruc || '',
      planName: billing.inTrial
        ? 'Prueba gratis 7d'
        : lic.packageName || (isEnterpriseProfile ? 'Plan Empresa' : 'Plan Conductor'),
      usedBuses: matchedBuses.length,
      allowedBuses: isEnterpriseProfile ? Math.max(3, (lic.includedBuses ?? 3) + (lic.extraBusesPurchased ?? 0)) : 1,
      extraPurchased: Math.max(0, lic.extraBusesPurchased ?? 0),
      monthlyFeePen,
      billing,
      cutoffLabel: billing.cutoffDateYmd ? formatLimaCutoffDateFull(billing.cutoffDateYmd) : '—',
      todayScans,
      totalScans: matchedRecords.length,
      payments: accountPayments,
      pendingPaymentsCount,
      hasRenewalRequest: Boolean(lic.renewalRequestedAtMs && lic.renewalRequestedAtMs > 0),
      renewalNote: lic.renewalNote || '',
      buyerConfirmed: true,
    });
  }

  const priorityRank = (acc: UnifiedBillingAccount): number => {
    if (acc.pendingPaymentsCount > 0 || acc.hasRenewalRequest) return 0;
    const order: Record<BillingStateCode, number> = {
      EXPORT_LOCKED: 1,
      GRACE: 2,
      WARNING: 3,
      SUSPENDED: 4,
      ACTIVE: 5,
    };
    return order[acc.billing.state];
  };

  return accounts.sort((a, b) => {
    const diff = priorityRank(a) - priorityRank(b);
    if (diff !== 0) return diff;
    return a.billing.cutoffAtMs - b.billing.cutoffAtMs;
  });
}

function normalizeWaPhone(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) {
    return `51${digits}`;
  }
  return digits;
}

function getBillingStatusPresentation(billing: BillingStateInfo): {
  label: string;
  toneClass: string;
  icon: 'ok' | 'warn' | 'alert' | 'ban';
} {
  switch (billing.state) {
    case 'SUSPENDED':
      return {
        label: 'Suspendida (escaneo bloqueado)',
        toneClass: 'text-red-700',
        icon: 'ban',
      };
    case 'EXPORT_LOCKED':
      return {
        label: `Exportación pausada · ${billing.daysOverdue}d mora`,
        toneClass: 'text-amber-800',
        icon: 'alert',
      };
    case 'GRACE':
      return {
        label: `En gracia · ${billing.daysOverdue}d vencida`,
        toneClass: 'text-amber-800',
        icon: 'warn',
      };
    case 'WARNING':
      return {
        label:
          billing.daysUntilCutoff === 0
            ? 'Vence hoy (23:59 Lima)'
            : `Por vencer · quedan ${billing.daysUntilCutoff}d`,
        toneClass: 'text-amber-800',
        icon: 'warn',
      };
    default:
      return {
        label: `${billing.inTrial ? 'Prueba gratis' : 'Al día'} · quedan ${billing.daysUntilCutoff}d`,
        toneClass: 'text-emerald-700',
        icon: 'ok',
      };
  }
}

interface CreatorBillingAccountsListProps {
  accounts: UnifiedBillingAccount[];
  creatorEmail: string;
  platformSettings: PlatformSettingsConfig;
  sharedAppUrl?: string;
  isOnline: boolean;
  filterState: UnifiedAccountFilter;
  onChangeFilterState: (next: UnifiedAccountFilter) => void;
  onPreviewCompany: (company: CompanyLicense) => void;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const CreatorBillingAccountsList: React.FC<CreatorBillingAccountsListProps> = ({
  accounts,
  creatorEmail,
  platformSettings,
  sharedAppUrl,
  isOnline,
  filterState,
  onChangeFilterState,
  onPreviewCompany,
  onRequestConfirm,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<UnifiedAccountTypeFilter>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [expandedPaymentsKey, setExpandedPaymentsKey] = useState<string | null>(null);
  const [expandedMoreKey, setExpandedMoreKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const effectivePublicUrl = getPublicShareUrl(sharedAppUrl, platformSettings.publicAppUrl);
  const empresaShareUrl = getRoleShareUrl(effectivePublicUrl, 'empresa');
  const providerName = (platformSettings.providerName || 'Desarrollador KRONOS').trim();
  const providerYapePhone = (platformSettings.providerWhatsapp || '').trim();

  const stateCounts = useMemo(() => {
    let collect = 0;
    let warning = 0;
    let active = 0;
    let suspended = 0;
    for (const acc of accounts) {
      if (acc.billing.state === 'GRACE' || acc.billing.state === 'EXPORT_LOCKED') collect += 1;
      else if (acc.billing.state === 'WARNING') warning += 1;
      else if (acc.billing.state === 'SUSPENDED') suspended += 1;
      else active += 1;
    }
    return {all: accounts.length, collect, warning, active, suspended};
  }, [accounts]);

  const typeCounts = useMemo(() => {
    let empresas = 0;
    let choferes = 0;
    for (const acc of accounts) {
      if (acc.kind === 'empresa') empresas += 1;
      else choferes += 1;
    }
    return {all: accounts.length, empresas, choferes};
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (typeFilter !== 'all' && acc.kind !== typeFilter) return false;
      if (filterState === 'COLLECT') {
        if (acc.billing.state !== 'GRACE' && acc.billing.state !== 'EXPORT_LOCKED') return false;
      } else if (filterState === 'WARNING') {
        if (acc.billing.state !== 'WARNING') return false;
      } else if (filterState === 'ACTIVE') {
        if (acc.billing.state !== 'ACTIVE') return false;
      } else if (filterState === 'SUSPENDED') {
        if (acc.billing.state !== 'SUSPENDED') return false;
      }
      if (q) {
        const hay = `${acc.title} ${acc.subtitleName} ${acc.email} ${acc.phone} ${acc.ruc} ${acc.planName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, typeFilter, filterState, search]);

  const handleExtendDays = async (acc: UnifiedBillingAccount, days: number) => {
    setBusyKey(acc.key);
    try {
      if (acc.company) {
        await extendCompanyDays(acc.company, days);
      } else if (acc.driverLicense) {
        await grantDriverLicenseDays(acc.driverLicense, days);
      }
      onNotify?.(`Se agregaron +${days} días a ${acc.title}.`, 'ok');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudieron agregar días.', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAdjustBuses = async (acc: UnifiedBillingAccount, delta: number) => {
    if (!acc.company) return;
    setBusyKey(acc.key);
    try {
      await adjustCompanyUnitsAndRenewal({
        company: acc.company,
        creatorEmail,
        deltaExtraBuses: delta,
      });
      onNotify?.(
        delta > 0
          ? `Se agregó +1 bus adicional a ${acc.title}.`
          : `Se quitó 1 bus adicional de ${acc.title}.`,
        'ok'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo ajustar el cupo.', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleSuspend = (acc: UnifiedBillingAccount, suspend: boolean) => {
    const execute = async () => {
      setBusyKey(acc.key);
      try {
        if (acc.company) {
          await toggleCompanySuspension(
            acc.company,
            suspend,
            suspend ? 'Servicio suspendido manualmente desde Cobranza KRONOS.' : ''
          );
        } else if (acc.driverLicense) {
          await toggleDriverLicenseSuspension(
            acc.driverLicense,
            suspend,
            suspend ? 'Acceso pausado manualmente desde Cobranza KRONOS.' : ''
          );
        }
        onNotify?.(
          suspend
            ? `Cuenta suspendida para ${acc.title}. Escaneo y sincronización bloqueados.`
            : `Cuenta reactivada para ${acc.title}.`,
          suspend ? 'info' : 'ok'
        );
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'No se pudo actualizar el estado.', 'err');
      } finally {
        setBusyKey(null);
      }
    };

    if (suspend && onRequestConfirm) {
      onRequestConfirm({
        title: `Suspender servicio a ${acc.title}`,
        description:
          'Al suspender manualmente, esta cuenta y sus conductores no podrán escanear DNI ni sincronizar hasta que la reactives.',
        confirmLabel: 'Sí, suspender',
        destructive: true,
        onConfirm: execute,
      });
      return;
    }

    void execute();
  };

  const handleDeleteAccount = (acc: UnifiedBillingAccount) => {
    const execute = async () => {
      setBusyKey(acc.key);
      try {
        if (acc.company) {
          await deleteClientCompany(acc.company.id, acc.company.activationCode);
        } else if (acc.driverLicense) {
          await deleteDriverLicense(acc.driverLicense.uid);
        }
        onNotify?.(`Registro eliminado: ${acc.title}.`, 'info');
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'No se pudo eliminar.', 'err');
      } finally {
        setBusyKey(null);
      }
    };

    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Eliminar a ${acc.title}`,
        description: `Se quitará este registro (${acc.email || 'sin correo'}) de tu listado de cobranza.`,
        confirmLabel: 'Eliminar',
        destructive: true,
        onConfirm: execute,
      });
    } else {
      void execute();
    }
  };

  const buildCollectionMessage = (acc: UnifiedBillingAccount): string => {
    const amountStr = `S/ ${acc.monthlyFeePen.toFixed(2)}`;
    const yapeNote = providerYapePhone
      ? `\n\nPuedes pagar por Yape / Plin al ${providerYapePhone} (${providerName}) o solicitar cuenta por Transferencia, y reportar tu número de operación dentro de KRONOS.`
      : `\n\nEscríbeme por aquí para enviarte el número de Yape, Plin o Transferencia y activar tu período.`;

    if (acc.billing.state === 'SUSPENDED') {
      return `Hola ${acc.subtitleName}, te saluda ${providerName} de KRONOS. Tu cuenta "${acc.title}" se encuentra suspendida (Plan ${acc.planName} · ${amountStr}/mes).${yapeNote}`;
    }
    if (acc.billing.state === 'EXPORT_LOCKED') {
      return `Hola ${acc.subtitleName}, te saluda ${providerName} de KRONOS. Tu plan "${acc.planName}" para ${acc.title} venció el ${acc.cutoffLabel} y la exportación PDF/Excel está pausada (el escaneo en ruta sigue funcionando).\nMonto de renovación: ${amountStr}.${yapeNote}`;
    }
    if (acc.billing.state === 'GRACE') {
      return `Hola ${acc.subtitleName}, te saluda ${providerName} de KRONOS. Tu cuenta "${acc.title}" venció el ${acc.cutoffLabel} y está en período de gracia (quedan pocos días antes de pausar exportaciones PDF/Excel).\nPlan: ${acc.planName} · Monto: ${amountStr}.${yapeNote}`;
    }
    if (acc.billing.state === 'WARNING') {
      return `Hola ${acc.subtitleName}, te saluda ${providerName} de KRONOS. Te recordamos que tu ${
        acc.billing.inTrial ? 'prueba gratuita' : `plan (${acc.planName})`
      } para "${acc.title}" vence el ${acc.cutoffLabel} (23:59 hora Lima).\nMonto mensual: ${amountStr}.${yapeNote}`;
    }
    if (!acc.buyerConfirmed && acc.activationCode) {
      return `Hola ${acc.subtitleName}, ya está lista tu empresa "${acc.title}" en KRONOS.\n\n1. Abre el enlace para Empresas: ${empresaShareUrl}\n2. Inicia sesión con Google${
        acc.email ? ` (${acc.email})` : ''
      }.\n3. Ingresa tu código de confirmación: ${acc.activationCode}`;
    }
    return `Hola ${acc.subtitleName}, te saluda ${providerName} de KRONOS respecto a tu cuenta "${acc.title}" (Plan ${acc.planName}, vigente hasta ${acc.cutoffLabel}, tarifa ${amountStr}/mes).${yapeNote}`;
  };

  return (
    <section className="space-y-4">
      {/* Filtros y búsqueda */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-zinc-950">Cuentas y Cobranza</h2>
            <p className="text-xs text-zinc-600">
              Ordenadas por urgencia de cobro · Corte a las 23:59 hora Lima
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1">
            {(
              [
                {id: 'all', label: `Todas (${typeCounts.all})`},
                {id: 'empresa', label: `Empresas (${typeCounts.empresas})`},
                {id: 'chofer', label: `Choferes (${typeCounts.choferes})`},
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === tab.id
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar empresa, dueño, RUC, correo o teléfono..."
              className="min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1">
            {(
              [
                {id: 'ALL', label: `Todos (${stateCounts.all})`},
                {id: 'COLLECT', label: `Por cobrar (${stateCounts.collect})`},
                {id: 'WARNING', label: `Por vencer (${stateCounts.warning})`},
                {id: 'ACTIVE', label: `Al día (${stateCounts.active})`},
                {id: 'SUSPENDED', label: `Suspendidas (${stateCounts.suspended})`},
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onChangeFilterState(f.id)}
                className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  filterState === f.id
                    ? 'bg-zinc-950 text-white'
                    : 'text-zinc-700 hover:bg-white/70'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Lista unificada */}
      {filteredAccounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center space-y-1.5">
          <p className="text-sm font-bold text-zinc-900">
            {accounts.length === 0
              ? 'Aún no hay cuentas registradas en KRONOS'
              : 'Ninguna cuenta coincide con los filtros actuales'}
          </p>
          <p className="text-xs text-zinc-600">
            Apenas una empresa o conductor inicie sesión o la registres en Nueva Empresa, aparecerá aquí.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAccounts.map((acc) => {
            const busy = busyKey === acc.key;
            const statusInfo = getBillingStatusPresentation(acc.billing);
            const waDigits = normalizeWaPhone(acc.phone);
            const cleanDigits = acc.phone.replace(/\D/g, '');
            const msgText = buildCollectionMessage(acc);
            const waHref = waDigits
              ? `https://wa.me/${waDigits}?text=${encodeURIComponent(msgText)}`
              : `https://wa.me/?text=${encodeURIComponent(msgText)}`;
            const smsHref = cleanDigits
              ? `sms:${cleanDigits}?body=${encodeURIComponent(msgText)}`
              : '';
            const mailHref = acc.email
              ? `mailto:${encodeURIComponent(acc.email)}?subject=${encodeURIComponent(
                  `KRONOS - Estado de cuenta (${acc.title})`
                )}&body=${encodeURIComponent(msgText)}`
              : '';

            const needsAttention =
              acc.billing.state === 'GRACE' ||
              acc.billing.state === 'EXPORT_LOCKED' ||
              acc.billing.state === 'WARNING';
            const overQuota = acc.usedBuses > acc.allowedBuses;
            const showPayments = expandedPaymentsKey === acc.key;
            const showMore = expandedMoreKey === acc.key;

            return (
              <article
                key={acc.key}
                className={`rounded-2xl border bg-white p-4 sm:p-5 space-y-3.5 ${
                  acc.billing.state === 'SUSPENDED'
                    ? 'border-red-300'
                    : needsAttention
                    ? 'border-amber-300'
                    : 'border-zinc-200'
                }`}
              >
                {/* Fila superior: identidad y estado explícito sin píldoras */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <h3 className="font-display text-base sm:text-lg font-extrabold text-zinc-950 truncate">
                        {acc.title}
                      </h3>
                      <span className="text-xs font-semibold text-zinc-500">
                        {acc.kind === 'empresa' ? 'Empresa' : 'Chofer independiente'}
                      </span>
                      {acc.ruc && (
                        <>
                          <span aria-hidden="true" className="text-zinc-300">
                            ·
                          </span>
                          <span className="font-mono text-xs text-zinc-600">RUC {acc.ruc}</span>
                        </>
                      )}
                      {!acc.buyerConfirmed && (
                        <>
                          <span aria-hidden="true" className="text-zinc-300">
                            ·
                          </span>
                          <span className="text-xs font-bold text-amber-800">
                            Pendiente confirmar código
                          </span>
                        </>
                      )}
                    </div>

                    <div className="text-xs sm:text-sm text-zinc-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-zinc-800">{acc.subtitleName}</span>
                      {acc.email && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-xs text-zinc-700">{acc.email}</span>
                        </>
                      )}
                      {acc.phone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-xs text-zinc-700">{acc.phone}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-start sm:items-end gap-0.5 shrink-0">
                    <div
                      className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold ${statusInfo.toneClass}`}
                    >
                      {statusInfo.icon === 'ban' ? (
                        <Ban className="h-4 w-4 shrink-0" />
                      ) : statusInfo.icon === 'alert' ? (
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                      ) : statusInfo.icon === 'warn' ? (
                        <Clock className="h-4 w-4 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      )}
                      <span>{statusInfo.label}</span>
                    </div>
                    {acc.pendingPaymentsCount > 0 && (
                      <div className="text-xs font-bold text-amber-800">
                        {acc.pendingPaymentsCount} pago(s) por aprobar arriba
                      </div>
                    )}
                    {acc.hasRenewalRequest && (
                      <div className="text-xs font-bold text-amber-800">
                        Solicitó renovación{acc.renewalNote ? `: ${acc.renewalNote}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                {/* Cuadrícula de métricas reales */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs sm:text-sm">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
                    <div className="text-[11px] font-medium text-zinc-500">Plan actual</div>
                    <div className="font-bold text-zinc-950 truncate">{acc.planName}</div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
                    <div className="text-[11px] font-medium text-zinc-500">
                      Buses usados / permitidos
                    </div>
                    <div
                      className={`font-mono font-extrabold tabular-nums ${
                        overQuota ? 'text-amber-800' : 'text-zinc-950'
                      }`}
                    >
                      {acc.usedBuses} / {acc.allowedBuses}
                      {overQuota ? ' (excede cupo)' : ''}
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
                    <div className="text-[11px] font-medium text-zinc-500">
                      Vencimiento (Lima 23:59)
                    </div>
                    <div className="font-mono font-extrabold tabular-nums text-zinc-950">
                      {acc.cutoffLabel}
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
                    <div className="text-[11px] font-medium text-zinc-500">
                      Tarifa y uso hoy
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono font-extrabold tabular-nums text-emerald-700">
                        S/ {acc.monthlyFeePen.toFixed(2)}
                      </span>
                      <span className="font-mono text-xs text-zinc-600 tabular-nums">
                        {acc.todayScans} hoy
                      </span>
                    </div>
                  </div>
                </div>

                {/* Acciones directas del Creador */}
                <div className="pt-2 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-extrabold whitespace-nowrap transition-colors ${
                        needsAttention
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                      }`}
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" />
                      <span>{needsAttention ? 'Recordar por WhatsApp' : 'WhatsApp'}</span>
                    </a>

                    <button
                      type="button"
                      disabled={busy || !isOnline}
                      onClick={() => void handleExtendDays(acc, 7)}
                      className="min-h-[44px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs sm:text-sm font-bold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      <CalendarPlus className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>+7d</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy || !isOnline}
                      onClick={() => void handleExtendDays(acc, 30)}
                      className="min-h-[44px] inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-2 text-xs sm:text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <CalendarPlus className="h-4 w-4 shrink-0" />
                      <span>+30d</span>
                    </button>

                    {acc.company && (
                      <button
                        type="button"
                        onClick={() => onPreviewCompany(acc.company!)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs sm:text-sm font-bold text-zinc-900 hover:bg-zinc-100 whitespace-nowrap"
                      >
                        <Eye className="h-4 w-4 text-zinc-700 shrink-0" />
                        <span>Ver Resumen</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPaymentsKey((prev) => (prev === acc.key ? null : acc.key))
                      }
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100 whitespace-nowrap"
                    >
                      <CreditCard className="h-4 w-4 text-zinc-600 shrink-0" />
                      <span>Pagos ({acc.payments.length})</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          showPayments ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || !isOnline}
                      onClick={() => handleToggleSuspend(acc, !acc.billing.isSuspended)}
                      className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-extrabold whitespace-nowrap disabled:opacity-50 ${
                        acc.billing.isSuspended
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'border border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                      }`}
                    >
                      {acc.billing.isSuspended ? (
                        <>
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          <span>Reactivar</span>
                        </>
                      ) : (
                        <>
                          <Ban className="h-4 w-4 shrink-0" />
                          <span>Suspender</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedMoreKey((prev) => (prev === acc.key ? null : acc.key))
                      }
                      aria-label={`Más acciones para ${acc.title}`}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-zinc-300 bg-white px-2.5 text-zinc-700 hover:bg-zinc-100"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Acciones secundarias (cupos de bus, invitación SMS/Email/código, +1 año, eliminar) */}
                {showMore && (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {acc.company && (
                        <>
                          <button
                            type="button"
                            disabled={busy || !isOnline}
                            onClick={() => void handleAdjustBuses(acc, 1)}
                            className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5 text-emerald-700" />
                            <span>+1 bus al cupo</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy || !isOnline || acc.extraPurchased <= 0}
                            onClick={() => void handleAdjustBuses(acc, -1)}
                            className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-700 hover:bg-zinc-100 disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" />
                            <span>-1 bus extra</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={busy || !isOnline}
                        onClick={() => void handleExtendDays(acc, 365)}
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        <span>+1 año (365d)</span>
                      </button>

                      {smsHref && (
                        <a
                          href={smsHref}
                          className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>SMS</span>
                        </a>
                      )}

                      {mailHref && (
                        <a
                          href={mailHref}
                          className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>Correo</span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(msgText);
                            setCopiedKey(acc.key);
                            window.setTimeout(() => setCopiedKey(null), 1800);
                            onNotify?.(`Mensaje de cobro/invitación copiado para ${acc.title}.`, 'info');
                          } catch {
                            // ignore
                          }
                        }}
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                      >
                        {copiedKey === acc.key ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === acc.key ? 'Copiado' : 'Copiar mensaje'}</span>
                      </button>

                      {acc.activationCode && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(acc.activationCode || '');
                              onNotify?.(`Código ${acc.activationCode} copiado.`, 'info');
                            } catch {
                              // ignore
                            }
                          }}
                          className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 font-mono text-xs font-bold text-zinc-900 hover:bg-zinc-100"
                        >
                          <span>Cód: {acc.activationCode}</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={busy || !isOnline}
                      onClick={() => handleDeleteAccount(acc)}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Eliminar cuenta</span>
                    </button>
                  </div>
                )}

                {/* Historial de pagos de la cuenta */}
                {showPayments && (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2">
                    <div className="text-xs font-extrabold text-zinc-800">
                      Historial de pagos reportados ({acc.payments.length})
                    </div>
                    {acc.payments.length === 0 ? (
                      <p className="text-xs text-zinc-500">
                        Sin pagos reportados en el sistema.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {acc.payments.map((p) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-zinc-900">
                                {p.plan_solicitado_nombre}
                              </span>{' '}
                              <span className="font-mono text-zinc-600">
                                · {p.metodo_pago} Op: {p.codigo_operacion}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 font-mono">
                              <span className="font-extrabold text-zinc-950 tabular-nums">
                                S/ {p.monto.toFixed(2)}
                              </span>
                              <span
                                className={`font-bold ${
                                  p.estado === 'aprobado'
                                    ? 'text-emerald-700'
                                    : p.estado === 'rechazado'
                                    ? 'text-red-700'
                                    : 'text-amber-800'
                                }`}
                              >
                                · {p.estado === 'pendiente_revision' ? 'En revisión' : p.estado}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
