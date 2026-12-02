import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Ban,
  BarChart3,
  BellRing,
  Bot,
  Building2,
  Bus,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  CreditCard,
  Download,
  Eye,
  History,
  KeyRound,
  MessageCircle,
  PhoneCall,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Stamp,
  Trash2,
  TrendingUp,
  Users,
  Webhook,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import {
  calcularNuevoVencimiento,
  getBillingDaysForCycle,
  roundMoney,
} from '../services/billingMath';
import {
  fetchApisPeruAdminTelemetry,
  fetchDevicesSyncStatus,
  postApisPeruAdminAction,
  triggerForceDeviceResync,
} from '../services/dniResolver';
import {
  DEFAULT_PRICING_PACKAGES,
  activarPlan,
  computeDriverLicenseStatus,
  deleteDriverLicense,
  grantDriverLicenseDays,
  rejectPaymentRequest,
  savePlatformSettings,
  setAutoActivationEnabled,
  toggleDriverLicenseSuspension,
} from '../services/firebaseDb';
import {auth} from '../services/googleAuth';
import type {
  AccessRequest,
  ApisPeruAdminTelemetry,
  AuditLogEntry,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  DeviceSyncSummary,
  DriverLicense,
  GaritaSignatures,
  PaymentRequest,
  PendingConfirmation,
  PlatformSettingsConfig,
  PricingPackage,
  TrialAbuseLogEntry,
} from '../types';
import {apiUrl} from '../utils/appUrls';
import {CompanyLicensesPanel} from './CompanyLicensesPanel';
import {GaritaArchiveSection} from './GaritaArchiveSection';

interface CreatorCompaniesTabProps {
  creatorEmail: string;
  platformSettings: PlatformSettingsConfig;
  driverLicenses?: DriverLicense[];
  companies?: CompanyLicense[];
  accessRequests?: AccessRequest[];
  payments?: PaymentRequest[];
  auditLogs?: AuditLogEntry[];
  pricingPackages?: PricingPackage[];
  buses: BusUnit[];
  records: DailyRecord[];
  garitaSignatures?: GaritaSignatures[];
  todayStr: string;
  isOnline: boolean;
  sharedAppUrl?: string;
  onOpenTab?: (tab: 'make' | 'config') => void;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

function normalizeWaPhone(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) {
    return `51${digits}`;
  }
  return digits;
}

export const CreatorCompaniesTab: React.FC<CreatorCompaniesTabProps> = ({
  creatorEmail,
  platformSettings,
  driverLicenses = [],
  companies = [],
  payments = [],
  auditLogs = [],
  pricingPackages = [],
  buses,
  records,
  garitaSignatures = [],
  todayStr,
  isOnline,
  sharedAppUrl,
  onOpenTab,
  onRequestConfirm,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'TRIAL' | 'ACTIVE' | 'EXPIRING' | 'BLOCKED'>('ALL');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [showContactCard, setShowContactCard] = useState(false);
  const [showRenewalPanel, setShowRenewalPanel] = useState(false);
  const [showPaymentsPanel, setShowPaymentsPanel] = useState(true);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<
    'por_aprobar' | 'pendiente' | 'pendiente_revision' | 'aprobado' | 'rechazado' | 'todos'
  >('por_aprobar');
  const [paymentTypeFilter, setPaymentTypeFilter] = useState<'todos' | 'chofer' | 'empresa'>('todos');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [pendingApprovalPago, setPendingApprovalPago] = useState<PaymentRequest | null>(null);
  const [rejectingPagoId, setRejectingPagoId] = useState<string | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [previewComprobante, setPreviewComprobante] = useState<{title: string; value: string} | null>(null);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [expandedDriverPaymentsUid, setExpandedDriverPaymentsUid] = useState<string | null>(null);
  const [showAuditPanel, setShowAuditPanel] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [directoryTab, setDirectoryTab] = useState<'drivers' | 'companies'>('drivers');
  const [showHistoryArchive, setShowHistoryArchive] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Acordeones persistentes en sessionStorage
  const [showFinancePanel, setShowFinancePanel] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('kronos_acc_creator_finance') === '1';
    } catch {
      return false;
    }
  });
  const [showApisPeruPanel, setShowApisPeruPanel] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('kronos_acc_creator_apisperu') === '1';
    } catch {
      return false;
    }
  });
  const [showAbusePanel, setShowAbusePanel] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('kronos_acc_creator_abuse') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('kronos_acc_creator_finance', showFinancePanel ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showFinancePanel]);

  useEffect(() => {
    try {
      sessionStorage.setItem('kronos_acc_creator_apisperu', showApisPeruPanel ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showApisPeruPanel]);

  useEffect(() => {
    try {
      sessionStorage.setItem('kronos_acc_creator_abuse', showAbusePanel ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showAbusePanel]);

  // Estados de Finanzas editables
  const [finServerPen, setFinServerPen] = useState(String(platformSettings.financeServerPen ?? 20));
  const [finFirebasePen, setFinFirebasePen] = useState(String(platformSettings.financeFirebasePen ?? 0));
  const [finApisPeruPen, setFinApisPeruPen] = useState(String(platformSettings.financeApisPeruPen ?? 0));
  const [finDomainPen, setFinDomainPen] = useState(String(platformSettings.financeDomainPen ?? 5));
  const [finOtherPen, setFinOtherPen] = useState(String(platformSettings.financeOtherPen ?? 0));
  const [finVarBusPen, setFinVarBusPen] = useState(String(platformSettings.financeVarBusPen ?? 0.5));
  const [finCommPct, setFinCommPct] = useState(String(platformSettings.financeCommissionPct ?? 3.5));
  const [finExRate, setFinExRate] = useState(String(platformSettings.financeExchangeRate ?? 3.75));
  const [savingFinanceCfg, setSavingFinanceCfg] = useState(false);

  useEffect(() => {
    setFinServerPen(String(platformSettings.financeServerPen ?? 20));
    setFinFirebasePen(String(platformSettings.financeFirebasePen ?? 0));
    setFinApisPeruPen(String(platformSettings.financeApisPeruPen ?? 0));
    setFinDomainPen(String(platformSettings.financeDomainPen ?? 5));
    setFinOtherPen(String(platformSettings.financeOtherPen ?? 0));
    setFinVarBusPen(String(platformSettings.financeVarBusPen ?? 0.5));
    setFinCommPct(String(platformSettings.financeCommissionPct ?? 3.5));
    setFinExRate(String(platformSettings.financeExchangeRate ?? 3.75));
  }, [platformSettings]);

  // Estados de APISPERU, Sync y Anti-Abuso
  const [apisperuTelemetry, setApisPeruTelemetry] = useState<ApisPeruAdminTelemetry | null>(null);
  const [loadingApisAdmin, setLoadingApisAdmin] = useState(false);
  const [newApisToken, setNewApisToken] = useState('');
  const [editMonthlyLimit, setEditMonthlyLimit] = useState('1000');
  const [editTrialUserLimit, setEditTrialUserLimit] = useState('50');
  const [editPaidUserLimit, setEditPaidUserLimit] = useState('500');
  const [editPerMinLimit, setEditPerMinLimit] = useState('15');
  const [savingApisAdmin, setSavingApisAdmin] = useState(false);
  const [testRucInput, setTestRucInput] = useState('');
  const [testingRuc, setTestingRuc] = useState(false);
  const [testRucMsg, setTestRucMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [devicesSync, setDevicesSync] = useState<DeviceSyncSummary[]>([]);
  const [forcingSyncId, setForcingSyncId] = useState<string | null>(null);
  const [abuseLogs, setAbuseLogs] = useState<TrialAbuseLogEntry[]>([]);
  const [loadingAbuseLogs, setLoadingAbuseLogs] = useState(false);

  const loadApisAndSyncData = async () => {
    if (!isOnline) return;
    setLoadingApisAdmin(true);
    try {
      const [telemetry, devices] = await Promise.all([
        fetchApisPeruAdminTelemetry(),
        fetchDevicesSyncStatus(),
      ]);
      if (telemetry) {
        setApisPeruTelemetry(telemetry);
        setEditMonthlyLimit(String(telemetry.monthLimit));
        setEditTrialUserLimit(String(telemetry.trialUserLimit));
        setEditPaidUserLimit(String(telemetry.paidUserLimit));
        setEditPerMinLimit(String(telemetry.perMinuteUserLimit));
      }
      setDevicesSync(devices);
    } finally {
      setLoadingApisAdmin(false);
    }
  };

  const loadAbuseLogs = async () => {
    if (!isOnline) return;
    setLoadingAbuseLogs(true);
    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      const headers: Record<string, string> = {};
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const res = await fetch(apiUrl('/api/trial/abuse-logs'), {headers});
      if (res.ok) {
        const data = (await res.json()) as {logs?: TrialAbuseLogEntry[]};
        if (Array.isArray(data.logs)) {
          setAbuseLogs(data.logs);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoadingAbuseLogs(false);
    }
  };

  useEffect(() => {
    if (!isOnline) return;
    void loadApisAndSyncData();
    void loadAbuseLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);

  const sealedCount = useMemo(
    () => garitaSignatures.filter((s) => Boolean(s.driver || s.garita || s.returnReceipt)).length,
    [garitaSignatures]
  );

  const renewalRequests = useMemo(
    () =>
      driverLicenses
        .filter((lic) => Boolean(lic.renewalRequestedAtMs && lic.renewalRequestedAtMs > 0))
        .sort((a, b) => (b.renewalRequestedAtMs || 0) - (a.renewalRequestedAtMs || 0)),
    [driverLicenses]
  );

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.estado === 'pendiente' || p.estado === 'pendiente_revision'),
    [payments]
  );

  const operationCodeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of payments) {
      const code = p.codigo_operacion.trim().toUpperCase();
      if (!code) continue;
      counts.set(code, (counts.get(code) || 0) + 1);
    }
    return counts;
  }, [payments]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (paymentStatusFilter === 'por_aprobar') {
        if (p.estado !== 'pendiente' && p.estado !== 'pendiente_revision') return false;
      } else if (paymentStatusFilter !== 'todos' && p.estado !== paymentStatusFilter) {
        return false;
      }
      if (paymentTypeFilter !== 'todos' && p.tipo !== paymentTypeFilter) return false;
      if (q) {
        const hay = `${p.usuario_nombre} ${p.usuario_email} ${p.codigo_operacion} ${p.plan_solicitado_nombre} ${p.metodo_pago}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, paymentStatusFilter, paymentTypeFilter, paymentSearch]);

  useEffect(() => {
    if (renewalRequests.length === 0) {
      setShowRenewalPanel(false);
    }
  }, [renewalRequests.length]);

  const duplicateBlockedAccounts = useMemo(() => {
    const blockedComps = companies.filter((c) => c.trialBlockedDuplicate);
    const blockedDrvs = driverLicenses.filter((d) => d.trialBlockedDuplicate);
    return {blockedComps, blockedDrvs, total: blockedComps.length + blockedDrvs.length};
  }, [companies, driverLicenses]);

  // Cálculos de Finanzas y Rentabilidad
  const financeMetrics = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    const approvedAll = payments.filter((p) => p.estado === 'aprobado');
    const approvedThisMonth = approvedAll.filter((p) => {
      const ts = p.fecha_aprobacion_ms || p.fecha_reporte_ms || 0;
      if (!ts) return false;
      const d = new Date(ts);
      return d.getFullYear() === curYear && d.getMonth() === curMonth;
    });

    const commPct = Math.max(0, Number(finCommPct) || 0);
    let grossMonth = 0;
    let commissionMonth = 0;
    let netRevenueMonth = 0;

    for (const p of approvedThisMonth) {
      grossMonth += Number(p.monto || 0);
      const calcComm =
        typeof p.comision === 'number'
          ? p.comision
          : p.metodo_pago === 'Pasarela'
          ? roundMoney(p.monto * (commPct / 100))
          : 0;
      commissionMonth += calcComm;
      netRevenueMonth +=
        typeof p.monto_neto === 'number' ? p.monto_neto : roundMoney(p.monto - calcComm);
    }

    grossMonth = roundMoney(grossMonth);
    commissionMonth = roundMoney(commissionMonth);
    netRevenueMonth = roundMoney(netRevenueMonth);

    const fixedCosts = roundMoney(
      (Number(finServerPen) || 0) +
        (Number(finFirebasePen) || 0) +
        (Number(finApisPeruPen) || 0) +
        (Number(finDomainPen) || 0) +
        (Number(finOtherPen) || 0)
    );
    const varPerBus = Math.max(0, Number(finVarBusPen) || 0);
    const variableCosts = roundMoney(buses.length * varPerBus);
    const totalCosts = roundMoney(fixedCosts + variableCosts);
    const netProfit = roundMoney(netRevenueMonth - totalCosts);
    const marginPct = netRevenueMonth > 0 ? roundMoney((netProfit / netRevenueMonth) * 100) : 0;

    // Proyección del próximo mes: clientes activos pagados
    const activePaidCompanies = companies.filter((c) => {
      const hasPaid =
        Boolean(c.packageId || c.lastActivatedAtMs) ||
        (c.subscriptionEndsAtMs || 0) > (c.trialEndsAtMs || 0) + 60_000;
      return !c.manualSuspended && hasPaid && (c.subscriptionEndsAtMs || 0) > Date.now();
    });
    const activePaidDrivers = driverLicenses.filter((d) => {
      if (d.accountType === 'empresa' || d.companyId) return false;
      const st = computeDriverLicenseStatus(d);
      const hasPaid =
        Boolean(d.packageId || d.lastActivatedAtMs) ||
        (d.subscriptionEndsAtMs || 0) > (d.trialEndsAtMs || 0) + 60_000;
      return st.active && !st.inTrial && hasPaid;
    });

    const catalog = pricingPackages.length > 0 ? pricingPackages : DEFAULT_PRICING_PACKAGES;
    const planBreakdownMap = new Map<
      string,
      {name: string; clients: number; monthlyRevenue: number}
    >();

    let projectedNextMonth = 0;
    for (const c of activePaidCompanies) {
      const fee = Math.max(0, Number(c.monthlyFeePen ?? 30));
      projectedNextMonth += fee;
      const pName = c.packageName || 'Plan Empresa';
      const prev = planBreakdownMap.get(pName) || {name: pName, clients: 0, monthlyRevenue: 0};
      prev.clients += 1;
      prev.monthlyRevenue = roundMoney(prev.monthlyRevenue + fee);
      planBreakdownMap.set(pName, prev);
    }
    for (const d of activePaidDrivers) {
      const fee = Math.max(
        0,
        Number(d.monthlyFeePen ?? platformSettings.driverMonthlyFeePen ?? 10)
      );
      projectedNextMonth += fee;
      const pName = d.packageName || 'Plan Conductor';
      const prev = planBreakdownMap.get(pName) || {name: pName, clients: 0, monthlyRevenue: 0};
      prev.clients += 1;
      prev.monthlyRevenue = roundMoney(prev.monthlyRevenue + fee);
      planBreakdownMap.set(pName, prev);
    }
    projectedNextMonth = roundMoney(projectedNextMonth);

    const planBreakdown = [...planBreakdownMap.values()].sort(
      (a, b) => b.monthlyRevenue - a.monthlyRevenue
    );

    const avgCompanyFee =
      activePaidCompanies.length > 0
        ? activePaidCompanies.reduce((acc, c) => acc + Number(c.monthlyFeePen ?? 30), 0) /
          activePaidCompanies.length
        : Number(catalog.find((p) => p.target === 'empresa')?.pricePen || 30);
    const breakEvenCompanies =
      avgCompanyFee > 0 ? Math.max(1, Math.ceil(totalCosts / avgCompanyFee)) : 0;

    const totalAccounts = Math.max(
      companies.length +
        driverLicenses.filter((d) => d.accountType !== 'empresa' && !d.companyId).length,
      1
    );
    const paidAccountsCount = activePaidCompanies.length + activePaidDrivers.length;
    const trialConversionPct = roundMoney((paidAccountsCount / totalAccounts) * 100);

    // Estimación de capacidad gratuita Firestore (~50k lecturas / 20k escrituras día)
    const estimatedDailyReads = Math.max(
      10,
      buses.length * 45 + records.filter((r) => r.date === todayStr).length * 4
    );
    const firestoreReadPct = roundMoney((estimatedDailyReads / 50000) * 100);

    return {
      grossMonth,
      commissionMonth,
      netRevenueMonth,
      fixedCosts,
      variableCosts,
      totalCosts,
      netProfit,
      marginPct,
      projectedNextMonth,
      planBreakdown,
      breakEvenCompanies,
      trialConversionPct,
      paidAccountsCount,
      totalAccounts,
      estimatedDailyReads,
      firestoreReadPct,
      approvedThisMonth,
    };
  }, [
    payments,
    finCommPct,
    finServerPen,
    finFirebasePen,
    finApisPeruPen,
    finDomainPen,
    finOtherPen,
    finVarBusPen,
    buses.length,
    companies,
    driverLicenses,
    pricingPackages,
    platformSettings.driverMonthlyFeePen,
    records,
    todayStr,
  ]);

  // Configuración simple de contacto del Creador
  const [providerName, setProviderName] = useState(
    platformSettings.providerName || 'Desarrollador KRONOS'
  );
  const [providerWhatsapp, setProviderWhatsapp] = useState(
    platformSettings.providerWhatsapp || ''
  );
  const [providerEmail, setProviderEmail] = useState(
    platformSettings.providerEmail || creatorEmail
  );
  const [trialDays, setTrialDays] = useState(String(platformSettings.trialDays || 7));
  const [savingContact, setSavingContact] = useState(false);

  useEffect(() => {
    setProviderName(platformSettings.providerName || 'Desarrollador KRONOS');
    setProviderWhatsapp(platformSettings.providerWhatsapp || '');
    setProviderEmail(platformSettings.providerEmail || creatorEmail);
    setTrialDays(String(platformSettings.trialDays || 7));
  }, [platformSettings, creatorEmail]);

  const alertDays = platformSettings.alertDaysBefore || 3;

  const driverAnalytics = useMemo(() => {
    const map = new Map<
      string,
      {
        buses: BusUnit[];
        todayScans: number;
        totalScans: number;
      }
    >();

    for (const lic of driverLicenses) {
      const emailLower = lic.email.toLowerCase();
      const matchedBuses = buses.filter(
        (b) =>
          b.ownerUid === lic.uid ||
          (b.driverEmail || '').toLowerCase() === emailLower ||
          (b.creatorEmail || '').toLowerCase() === emailLower
      );
      const busIdSet = new Set(matchedBuses.map((b) => b.id));
      const matchedRecords = records.filter(
        (r) =>
          (r.busId ? busIdSet.has(r.busId) : false) ||
          (r.driverEmail || '').toLowerCase() === emailLower
      );
      const todayScans = matchedRecords.filter((r) => r.date === todayStr).length;
      map.set(lic.uid, {
        buses: matchedBuses,
        todayScans,
        totalScans: matchedRecords.length,
      });
    }
    return map;
  }, [driverLicenses, buses, records, todayStr]);

  const kpis = useMemo(() => {
    let trialCount = 0;
    let paidActiveCount = 0;
    let blockedCount = 0;
    for (const lic of driverLicenses) {
      const st = computeDriverLicenseStatus(lic);
      if (!st.active) {
        blockedCount += 1;
      } else if (st.inTrial) {
        trialCount += 1;
      } else {
        paidActiveCount += 1;
      }
    }
    return {
      total: driverLicenses.length,
      trialCount,
      paidActiveCount,
      blockedCount,
    };
  }, [driverLicenses]);

  const filteredDrivers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return driverLicenses
      .filter((lic) => {
        const st = computeDriverLicenseStatus(lic);
        if (statusFilter === 'TRIAL' && (!st.active || !st.inTrial)) return false;
        if (statusFilter === 'ACTIVE' && !st.active) return false;
        if (statusFilter === 'EXPIRING' && (!st.active || st.daysRemaining > alertDays)) return false;
        if (statusFilter === 'BLOCKED' && st.active) return false;
        if (q) {
          const analytics = driverAnalytics.get(lic.uid);
          const busText = (analytics?.buses || [])
            .map((b) => `${b.clientCompany} ${b.plate} ${b.route}`)
            .join(' ');
          const hay = `${lic.displayName} ${lic.email} ${lic.busName || ''} ${lic.renewalNote || ''} ${busText}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.renewalRequestedAtMs || 0) - (a.renewalRequestedAtMs || 0));
  }, [driverLicenses, statusFilter, search, alertDays, driverAnalytics]);

  const handleGrantDays = async (lic: DriverLicense, days: number) => {
    setBusyUid(lic.uid);
    try {
      await grantDriverLicenseDays(lic, days);
      onNotify?.(`Se agregaron +${days} días a ${lic.displayName}.`, 'ok');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudieron agregar días.', 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleSuspend = async (lic: DriverLicense, suspend: boolean) => {
    setBusyUid(lic.uid);
    try {
      await toggleDriverLicenseSuspension(
        lic,
        suspend,
        suspend ? 'Acceso pausado por el desarrollador de KRONOS.' : ''
      );
      onNotify?.(
        suspend
          ? `Acceso pausado para ${lic.displayName}.`
          : `Acceso reactivado para ${lic.displayName}.`,
        suspend ? 'info' : 'ok'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo cambiar el estado.', 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDeleteDriver = (lic: DriverLicense) => {
    const execute = async () => {
      setBusyUid(lic.uid);
      try {
        await deleteDriverLicense(lic.uid);
        onNotify?.(`Registro de ${lic.displayName} eliminado.`, 'info');
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'No se pudo eliminar.', 'err');
      } finally {
        setBusyUid(null);
      }
    };

    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Eliminar a ${lic.displayName}`,
        description: `Se quitará la licencia de ${lic.email} de tu lista. Si vuelve a iniciar sesión recibirá una nueva prueba gratis.`,
        confirmLabel: 'Eliminar',
        destructive: true,
        onConfirm: execute,
      });
    } else {
      void execute();
    }
  };

  const handleToggleAutoActivation = async () => {
    setTogglingAuto(true);
    const next = !platformSettings.autoActivationEnabled;
    try {
      await setAutoActivationEnabled(creatorEmail, next, platformSettings);
      onNotify?.(
        next
          ? 'Activación automática ACTIVADA (bot /api/webhook-pagos habilitado).'
          : 'Activación automática DESACTIVADA (modo aprobación manual).',
        'info'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo cambiar la activación automática.',
        'err'
      );
    } finally {
      setTogglingAuto(false);
    }
  };

  const handleApprovePayment = (pago: PaymentRequest) => {
    setPendingApprovalPago(pago);
  };

  const handleExecuteApprovePayment = async (pago: PaymentRequest) => {
    setBusyPaymentId(pago.id);
    try {
      const res = await activarPlan(pago.id, 'manual', creatorEmail);
      onNotify?.(
        `Pago aprobado para ${pago.usuario_nombre}. Plan activado (${res.allowedBuses} bus(es) · ${res.allowedUsers} usuario(s)).`,
        'ok'
      );
      setPendingApprovalPago(null);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo aprobar y activar el plan.',
        'err'
      );
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleSaveFinanceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFinanceCfg(true);
    try {
      await savePlatformSettings(creatorEmail, {
        ...platformSettings,
        financeServerPen: Math.max(0, Number(finServerPen) || 0),
        financeFirebasePen: Math.max(0, Number(finFirebasePen) || 0),
        financeApisPeruPen: Math.max(0, Number(finApisPeruPen) || 0),
        financeDomainPen: Math.max(0, Number(finDomainPen) || 0),
        financeOtherPen: Math.max(0, Number(finOtherPen) || 0),
        financeVarBusPen: Math.max(0, Number(finVarBusPen) || 0),
        financeCommissionPct: Math.max(0, Math.min(50, Number(finCommPct) || 0)),
        financeExchangeRate: Math.max(0.5, Number(finExRate) || 3.75),
      });
      onNotify?.('Parámetros financieros guardados.', 'ok');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo guardar.', 'err');
    } finally {
      setSavingFinanceCfg(false);
    }
  };

  const handleExportFinanceCsv = () => {
    const rows: string[][] = [
      ['KRONOS - Reporte Financiero Mensual'],
      ['Generado', new Date().toLocaleString('es-PE')],
      ['Ingresos Brutos Mes (S/)', financeMetrics.grossMonth.toFixed(2)],
      ['Comisiones Pasarela (S/)', financeMetrics.commissionMonth.toFixed(2)],
      ['Ingresos Netos Mes (S/)', financeMetrics.netRevenueMonth.toFixed(2)],
      ['Costos Fijos (S/)', financeMetrics.fixedCosts.toFixed(2)],
      ['Costos Variables por Bus (S/)', financeMetrics.variableCosts.toFixed(2)],
      ['Costos Totales (S/)', financeMetrics.totalCosts.toFixed(2)],
      ['Utilidad Neta Mes (S/)', financeMetrics.netProfit.toFixed(2)],
      ['Margen (%)', `${financeMetrics.marginPct.toFixed(1)}%`],
      ['Proyeccion Proximo Mes (S/)', financeMetrics.projectedNextMonth.toFixed(2)],
      ['Punto de Equilibrio (Empresas)', String(financeMetrics.breakEvenCompanies)],
      ['Conversion Prueba a Pago (%)', `${financeMetrics.trialConversionPct.toFixed(1)}%`],
      [],
      ['Detalle de Pagos Aprobados del Mes'],
      ['Fecha', 'Cliente', 'Correo', 'Tipo', 'Operacion', 'Plan', 'Ciclo', 'Metodo', 'Codigo', 'Bruto (S/)', 'Comision (S/)', 'Neto (S/)'],
    ];

    for (const p of financeMetrics.approvedThisMonth) {
      const ts = p.fecha_aprobacion_ms || p.fecha_reporte_ms || Date.now();
      rows.push([
        new Date(ts).toLocaleString('es-PE'),
        p.usuario_nombre,
        p.usuario_email,
        p.tipo,
        p.tipo_operacion || 'renovacion',
        p.plan_solicitado_nombre,
        p.ciclo || 'mensual',
        p.metodo_pago,
        p.codigo_operacion,
        p.monto.toFixed(2),
        Number(p.comision || 0).toFixed(2),
        Number(p.monto_neto ?? p.monto).toFixed(2),
      ]);
    }

    const csvText =
      '\uFEFF' +
      rows
        .map((cols) =>
          cols
            .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
            .join(',')
        )
        .join('\r\n');
    const blob = new Blob([csvText], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KRONOS_Finanzas_${new Date().toISOString().slice(0, 7)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify?.('CSV financiero mensual descargado.', 'ok');
  };

  const handleConfirmRejectPayment = async (pago: PaymentRequest) => {
    if (rejectReasonInput.trim().length < 3) {
      onNotify?.('Indica un motivo de rechazo (mínimo 3 caracteres).', 'err');
      return;
    }
    setBusyPaymentId(pago.id);
    try {
      await rejectPaymentRequest(pago.id, rejectReasonInput.trim(), creatorEmail);
      onNotify?.(`Pago ${pago.codigo_operacion} marcado como rechazado.`, 'info');
      setRejectingPagoId(null);
      setRejectReasonInput('');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo rechazar el pago.', 'err');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingContact(true);
    try {
      await savePlatformSettings(creatorEmail, {
        ...platformSettings,
        trialDays: Math.max(1, Math.min(30, Math.round(Number(trialDays) || 7))),
        alertDaysBefore: platformSettings.alertDaysBefore || 3,
        publicAppUrl: platformSettings.publicAppUrl || '',
        providerName: providerName.trim() || 'Desarrollador KRONOS',
        providerWhatsapp: providerWhatsapp.trim(),
        providerEmail: providerEmail.trim().toLowerCase() || creatorEmail,
      });
      onNotify?.('Tu contacto de renovaciones se guardó correctamente.', 'ok');
      setShowContactCard(false);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo guardar.', 'err');
    } finally {
      setSavingContact(false);
    }
  };

  const renderDriverCard = (lic: DriverLicense) => {
    const st = computeDriverLicenseStatus(lic);
    const analytics = driverAnalytics.get(lic.uid);
    const busy = busyUid === lic.uid;
    const endDateLabel =
      st.effectiveEndsAtMs > 0
        ? new Date(st.effectiveEndsAtMs).toLocaleDateString('es-PE', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : '---';

    const busSummaryText =
      analytics && analytics.buses.length > 0
        ? analytics.buses.map((b) => `${b.clientCompany} (${b.plate})`).join(' · ')
        : lic.busName || 'Sin bus configurado aún';

    const statusBadge =
      st.status === 'SUSPENDED'
        ? {label: 'PAUSADO', cls: 'bg-red-600 text-white'}
        : st.status === 'EXPIRED'
        ? {label: 'VENCIDO · 0 DÍAS', cls: 'bg-red-600 text-white'}
        : st.daysRemaining <= alertDays
        ? {label: `POR VENCER · ${st.daysRemaining}D`, cls: 'bg-amber-400 text-zinc-950'}
        : st.inTrial
        ? {label: `PRUEBA GRATIS · ${st.daysRemaining}D`, cls: 'bg-zinc-900 text-white'}
        : {label: `PLAN ACTIVO · ${st.daysRemaining}D`, cls: 'bg-emerald-600 text-white'};

    const driverWa = normalizeWaPhone(lic.phone);
    const waMsg = encodeURIComponent(
      `Hola ${lic.displayName}, te saluda ${providerName} de KRONOS. Tu cuenta (${lic.email}) tiene estado: ${statusBadge.label}.`
    );
    const waHref = driverWa ? `https://wa.me/${driverWa}?text=${waMsg}` : '';
    const driverPayments = payments.filter(
      (p) => p.usuario_id === lic.uid || p.usuario_email === lic.email.toLowerCase()
    );
    const showDriverPayments = expandedDriverPaymentsUid === lic.uid;

    return (
      <div
        key={lic.uid}
        className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3 bg-white"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-base font-extrabold text-zinc-950">
                {lic.displayName}
              </span>
              {lic.accountType === 'empresa' && (
                <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-blue-900">
                  EMPRESA
                </span>
              )}
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide tabular-nums ${statusBadge.cls}`}
              >
                {statusBadge.label}
              </span>
              {lic.renewalRequestedAtMs && lic.renewalRequestedAtMs > 0 && (
                <span className="rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-zinc-950">
                  SOLICITA RENOVACIÓN
                </span>
              )}
            </div>

            <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="font-mono font-semibold text-zinc-800">{lic.email}</span>
              <span className="inline-flex items-center gap-1 text-zinc-700">
                <Clock className="h-3.5 w-3.5 text-zinc-500" />
                <span>Vence: {endDateLabel}</span>
              </span>
              {lic.packageName && (
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold text-zinc-700">
                  {lic.packageName}
                </span>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 pt-0.5">
              <Bus className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>{busSummaryText}</span>
            </div>

            {lic.renewalRequestedAtMs && lic.renewalRequestedAtMs > 0 && (
              <div className="mt-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950">
                {lic.renewalNote || 'El conductor o empresa solicitó actualización o renovación de su plan.'}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 text-right text-xs shrink-0">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5">
              <div className="font-mono text-sm font-extrabold tabular-nums text-zinc-950">
                {analytics?.todayScans || 0}
              </div>
              <div className="text-[10px] text-zinc-500">Hoy</div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5">
              <div className="font-mono text-sm font-extrabold tabular-nums text-zinc-950">
                {analytics?.totalScans || 0}
              </div>
              <div className="text-[10px] text-zinc-500">Total</div>
            </div>
          </div>
        </div>

        {/* Acciones en 1 clic */}
        <div className="border-t border-zinc-200 pt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void handleGrantDays(lic, 7)}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>+7 días</span>
            </button>

            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void handleGrantDays(lic, 30)}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>+30 días</span>
            </button>

            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void handleGrantDays(lic, 365)}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 whitespace-nowrap"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>+1 año</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setExpandedDriverPaymentsUid((prev) => (prev === lic.uid ? null : lic.uid))
              }
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100 whitespace-nowrap"
            >
              <CreditCard className="h-3.5 w-3.5 text-zinc-600" />
              <span>Pagos ({driverPayments.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </a>
            )}

            {!lic.manualSuspended && st.active ? (
              <button
                type="button"
                disabled={busy || !isOnline}
                onClick={() => void handleToggleSuspend(lic, true)}
                className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>Pausar</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !isOnline}
                onClick={() => void handleToggleSuspend(lic, false)}
                className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Activar</span>
              </button>
            )}

            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => handleDeleteDriver(lic)}
              title="Eliminar de la lista"
              className="min-h-[38px] inline-flex items-center justify-center rounded-xl border border-red-200 bg-red-50 px-2.5 text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {showDriverPayments && (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-zinc-700">
              Historial de Pagos ({driverPayments.length})
            </div>
            {driverPayments.length === 0 ? (
              <p className="text-xs text-zinc-500">Sin pagos reportados.</p>
            ) : (
              driverPayments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-zinc-900">{p.plan_solicitado_nombre}</span>{' '}
                    <span className="font-mono text-zinc-600">
                      · {p.metodo_pago} Op: {p.codigo_operacion}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-zinc-950">
                      S/ {p.monto.toFixed(2)}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                        p.estado === 'aprobado'
                          ? 'bg-emerald-100 text-emerald-800'
                          : p.estado === 'rechazado'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {p.estado}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Encabezado Intuitivo del Creador */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 text-white shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 shrink-0">
              <Users className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight text-white">
                Panel del Creador · Empresas, Conductores y Planes
              </h1>
              <p className="text-xs text-zinc-400">
                Cada empresa o conductor nuevo recibe 7 días gratis. Gestiona licencias, automatización y archivo de garita.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Switch maestro de activación automática (Bot futuro Yape/Plin) */}
            <button
              type="button"
              disabled={togglingAuto || !isOnline}
              onClick={handleToggleAutoActivation}
              className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition-colors disabled:opacity-50 whitespace-nowrap ${
                platformSettings.autoActivationEnabled
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
              title="Habilita o desactiva el modo automático para la conexión futura con bot de pagos"
            >
              <Bot className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                Activación automática:{' '}
                <strong className={platformSettings.autoActivationEnabled ? 'text-emerald-300' : 'text-amber-300'}>
                  {platformSettings.autoActivationEnabled ? 'ON' : 'OFF'}
                </strong>
              </span>
            </button>

            {onOpenTab && (
              <button
                type="button"
                onClick={() => onOpenTab('make')}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-400/25 whitespace-nowrap"
              >
                <Webhook className="h-4 w-4" />
                <span>Automatización</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowContactCard((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap"
            >
              <PhoneCall className="h-4 w-4" />
              <span>{showContactCard ? 'Ocultar Mi Contacto' : 'Mi WhatsApp / Contacto'}</span>
            </button>
          </div>
        </div>

        {/* 5 Indicadores Claros */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-white">
              {kpis.total}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Conductores</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-amber-300">
              {kpis.trialCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Prueba 7d</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-emerald-400">
              {kpis.paidActiveCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Activos</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-red-400">
              {kpis.blockedCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Vencidos</div>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-amber-400">
              {pendingPayments.length}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Pagos por Aprobar</div>
          </div>
        </div>

        {/* Alerta Principal: Pagos Reportados Pendientes de Validación */}
        {pendingPayments.length > 0 && (
          <button
            type="button"
            onClick={() => setShowPaymentsPanel(true)}
            className="w-full min-h-[46px] flex items-center justify-between gap-3 rounded-xl border-2 border-emerald-400 bg-emerald-500/20 px-4 py-2.5 text-left text-emerald-100 hover:bg-emerald-500/30 transition-colors"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <span className="inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 shrink-0" />
              <CreditCard className="h-4 w-4 text-emerald-300 shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold truncate">
                {pendingPayments.length}{' '}
                {pendingPayments.length === 1
                  ? 'pago pendiente de aprobación o revisión'
                  : 'pagos pendientes de aprobación o revisión'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-2.5 py-1 text-[11px] font-extrabold text-zinc-950 shrink-0">
              Revisar Ahora
            </span>
          </button>
        )}

        {/* Botón de Alerta: Solicitudes de renovación simples */}
        {renewalRequests.length > 0 && (
          <button
            type="button"
            onClick={() => setShowRenewalPanel((v) => !v)}
            className="w-full min-h-[46px] flex items-center justify-between gap-3 rounded-xl border-2 border-amber-400 bg-amber-400/20 px-4 py-2.5 text-left text-amber-100 hover:bg-amber-400/30 transition-colors"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <span className="inline-flex rounded-full h-2.5 w-2.5 bg-amber-400 shrink-0" />
              <BellRing className="h-4 w-4 text-amber-300 shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold truncate">
                Alerta de Renovación: {renewalRequests.length}{' '}
                {renewalRequests.length === 1 ? 'solicitud pendiente' : 'solicitudes pendientes'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-zinc-950 shrink-0">
              <span>{showRenewalPanel ? 'Ocultar' : 'Renovar Plan'}</span>
              {showRenewalPanel ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </span>
          </button>
        )}
      </div>

      {/* Cola Centralizada de Aprobación de Pagos (`pagos`) */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowPaymentsPanel((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 shrink-0">
              <CreditCard className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Cola de Pagos Reportados y Activación de Planes
              </span>
              <span className="block text-[11px] text-zinc-500">
                {pendingPayments.length} por revisar · {payments.length} total · Webhook: POST /api/webhook-pagos
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            {pendingPayments.length > 0 && (
              <span className="rounded-full bg-amber-400 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-zinc-950">
                {pendingPayments.length}
              </span>
            )}
            {showPaymentsPanel ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        {showPaymentsPanel && (
          <div className="border-t border-zinc-200 p-4 space-y-3 bg-zinc-50/70">
            {/* Filtros */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Buscar por usuario, correo, plan o código de operación..."
                  className="min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <select
                value={paymentStatusFilter}
                onChange={(e) => setPaymentStatusFilter(e.target.value as typeof paymentStatusFilter)}
                className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800"
              >
                <option value="por_aprobar">Por aprobar ({pendingPayments.length})</option>
                <option value="pendiente">
                  Manuales pendientes ({payments.filter((p) => p.estado === 'pendiente').length})
                </option>
                <option value="pendiente_revision">
                  En revisión ({payments.filter((p) => p.estado === 'pendiente_revision').length})
                </option>
                <option value="aprobado">
                  Aprobados ({payments.filter((p) => p.estado === 'aprobado').length})
                </option>
                <option value="rechazado">
                  Rechazados ({payments.filter((p) => p.estado === 'rechazado').length})
                </option>
                <option value="todos">Todos ({payments.length})</option>
              </select>
              <select
                value={paymentTypeFilter}
                onChange={(e) => setPaymentTypeFilter(e.target.value as typeof paymentTypeFilter)}
                className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800"
              >
                <option value="todos">Todos los roles</option>
                <option value="empresa">Empresas</option>
                <option value="chofer">Choferes</option>
              </select>
            </div>

            {filteredPayments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-6 text-center text-xs text-zinc-500">
                No hay pagos reportados en el filtro seleccionado.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredPayments.map((pago) => {
                  const isBusy = busyPaymentId === pago.id;
                  const codeNorm = pago.codigo_operacion.trim().toUpperCase();
                  const isDuplicateCode = (operationCodeCounts.get(codeNorm) || 0) > 1;
                  const totalAllowedUsers =
                    pago.tipo === 'chofer' ? 1 : pago.buses_plan + pago.buses_adicionales + 1;
                  const reportDate = pago.fecha_reporte_ms
                    ? new Date(pago.fecha_reporte_ms).toLocaleString('es-PE', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Reciente';
                  const isImageProof = Boolean(
                    pago.comprobante && pago.comprobante.startsWith('data:image/')
                  );
                  const isRejecting = rejectingPagoId === pago.id;
                  const isActionable =
                    pago.estado === 'pendiente' || pago.estado === 'pendiente_revision';

                  return (
                    <div
                      key={pago.id}
                      className={`rounded-2xl border p-4 space-y-3 bg-white ${
                        isActionable ? 'border-amber-300 shadow-xs' : 'border-zinc-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-zinc-950">
                              {pago.usuario_nombre}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                pago.tipo === 'empresa'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {pago.tipo === 'empresa' ? 'Empresa' : 'Chofer'}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                pago.estado === 'aprobado'
                                  ? 'bg-emerald-600 text-white'
                                  : pago.estado === 'rechazado'
                                  ? 'bg-red-600 text-white'
                                  : pago.estado === 'pendiente_revision'
                                  ? 'bg-orange-500 text-white'
                                  : 'bg-amber-400 text-zinc-950'
                              }`}
                            >
                              {pago.estado === 'pendiente_revision'
                                ? 'En revisión'
                                : pago.estado}
                              {pago.estado === 'aprobado' && pago.aprobado_por
                                ? ` · ${pago.aprobado_por}`
                                : ''}
                            </span>
                            {pago.tipo_operacion && (
                              <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-zinc-700">
                                {pago.tipo_operacion.replace('_', ' ')} · {pago.ciclo || 'mensual'}
                              </span>
                            )}
                            {isDuplicateCode && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-red-100 border border-red-300 px-2 py-0.5 text-[10px] font-extrabold text-red-800 uppercase">
                                <AlertTriangle className="h-3 w-3" />
                                <span>Código repetido</span>
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono">{pago.usuario_email}</span>
                            <span>· Reportado: {reportDate}</span>
                          </div>

                          <div className="text-xs text-zinc-800 pt-0.5">
                            Plan: <strong>{pago.plan_solicitado_nombre}</strong> ·{' '}
                            <span className="font-semibold">
                              {pago.tipo === 'chofer'
                                ? '1 bus · 1 usuario'
                                : `${pago.buses_plan} + ${pago.buses_adicionales} extra = ${
                                    pago.buses_plan + pago.buses_adicionales
                                  } buses (${totalAllowedUsers} usuarios)`}
                            </span>
                            {pago.inicio_periodo_ms && pago.fin_periodo_ms ? (
                              <span className="block text-[11px] text-zinc-500 mt-0.5">
                                Vigencia: {new Date(pago.inicio_periodo_ms).toLocaleDateString('es-PE')} al{' '}
                                {new Date(pago.fin_periodo_ms).toLocaleDateString('es-PE')}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                            <span className="rounded-lg bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-800">
                              Método: {pago.metodo_pago}
                              {pago.proveedor ? ` (${pago.proveedor})` : ''}
                            </span>
                            <span className="rounded-lg bg-zinc-100 px-2.5 py-1 font-mono font-bold text-zinc-900">
                              Op: {pago.codigo_operacion}
                            </span>
                            {typeof pago.comision === 'number' && pago.comision > 0 && (
                              <span className="rounded-lg bg-zinc-100 px-2.5 py-1 font-mono text-[11px] text-zinc-700">
                                Com: S/ {pago.comision.toFixed(2)} · Neto: S/{' '}
                                {(pago.monto_neto ?? pago.monto - pago.comision).toFixed(2)}
                              </span>
                            )}
                            {pago.comprobante && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewComprobante({
                                    title: `Comprobante · ${pago.usuario_nombre} (Op: ${pago.codigo_operacion})`,
                                    value: pago.comprobante || '',
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>{isImageProof ? 'Ver Captura' : 'Ver Nota'}</span>
                              </button>
                            )}
                          </div>

                          {pago.estado === 'rechazado' && pago.motivo_rechazo && (
                            <div className="mt-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-900">
                              Motivo: {pago.motivo_rechazo}
                            </div>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-[10px] font-bold uppercase text-zinc-500">
                            Monto Reportado
                          </div>
                          <div className="font-mono text-lg font-extrabold tabular-nums text-emerald-700">
                            S/ {pago.monto.toFixed(2)}
                          </div>
                        </div>
                      </div>

                      {isActionable && (
                        <div className="border-t border-zinc-200 pt-3 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy || !isOnline}
                              onClick={() => handleApprovePayment(pago)}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>{isBusy ? 'Activando...' : 'Revisar y aprobar plan'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || !isOnline}
                              onClick={() => {
                                setRejectingPagoId(isRejecting ? null : pago.id);
                                setRejectReasonInput('');
                              }}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-extrabold text-red-800 hover:bg-red-100 disabled:opacity-50"
                            >
                              <XCircle className="h-4 w-4" />
                              <span>Rechazar</span>
                            </button>
                          </div>

                          {isRejecting && (
                            <div className="flex flex-col sm:flex-row gap-2 pt-1">
                              <input
                                type="text"
                                value={rejectReasonInput}
                                onChange={(e) => setRejectReasonInput(e.target.value)}
                                placeholder="Escribe el motivo del rechazo (ej. código no encontrado o monto incompleto)..."
                                className="min-h-[38px] flex-1 rounded-xl border border-red-300 bg-white px-3 text-xs text-zinc-900 focus:border-red-500 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirmRejectPayment(pago)}
                                className="min-h-[38px] rounded-xl bg-red-600 px-4 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                Confirmar Rechazo
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Panel de Solicitudes de Renovación (desplegado al tocar el botón de alerta) */}
      {showRenewalPanel && renewalRequests.length > 0 && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50/90 p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-amber-700 shrink-0" />
              <h2 className="text-xs sm:text-sm font-extrabold text-amber-950">
                Solicitudes de Renovación de Plan ({renewalRequests.length})
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-amber-900">
              Al otorgar días (+7, +30 o +1 año), la alerta se cerrará automáticamente.
            </span>
          </div>
          <div className="space-y-3">{renewalRequests.map((lic) => renderDriverCard(lic))}</div>
        </div>
      )}

      {/* Mi Contacto para Renovaciones (desplegable) */}
      {showContactCard && (
        <form
          onSubmit={handleSaveContact}
          className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-sm font-extrabold text-zinc-950">
                Tu Contacto para que Conductores y Empresas Renueven su Plan
              </h2>
              <p className="text-xs text-zinc-600">
                Cuando terminen sus 7 días gratis, los conductores y empresas verán estos datos para escribirte.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Tu Nombre</span>
              <input
                type="text"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                placeholder="Ej. Percy Acuña"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Tu WhatsApp</span>
              <input
                type="tel"
                value={providerWhatsapp}
                onChange={(e) => setProviderWhatsapp(e.target.value)}
                placeholder="Ej. 987654321"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Tu Correo Gmail</span>
              <input
                type="email"
                value={providerEmail}
                onChange={(e) => setProviderEmail(e.target.value)}
                placeholder={creatorEmail}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Días Gratis Iniciales</span>
              <input
                type="number"
                min={1}
                max={30}
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingContact || !isOnline}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{savingContact ? 'Guardando...' : 'Guardar Contacto'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Ventana Desplegable 1: Lista de Conductores y Empresas */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowDirectory((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 shrink-0">
              <Users className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Lista de Conductores y Empresas
              </span>
              <span className="block text-[11px] text-zinc-500">
                {driverLicenses.length} conductor{driverLicenses.length === 1 ? '' : 'es'} ·{' '}
                {companies.length} empresa{companies.length === 1 ? '' : 's'}
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-zinc-700">
              {driverLicenses.length + companies.length}
            </span>
            {showDirectory ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        {showDirectory && (
          <div className="border-t border-zinc-200 p-4 space-y-4 bg-zinc-50/70">
            {/* Selector interno: Conductores vs Empresas */}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setDirectoryTab('drivers')}
                className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  directoryTab === 'drivers'
                    ? 'bg-zinc-900 text-white shadow-xs'
                    : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>Conductores ({driverLicenses.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setDirectoryTab('companies')}
                className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  directoryTab === 'companies'
                    ? 'bg-zinc-900 text-white shadow-xs'
                    : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                <span>Empresas ({companies.length})</span>
              </button>
            </div>

            {directoryTab === 'drivers' ? (
              <div className="space-y-3">
                {/* Buscador y Filtros */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar conductor o empresa por nombre, correo, bus o placa..."
                      className="min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                    className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="ALL">Todos ({driverLicenses.length})</option>
                    <option value="TRIAL">En Prueba 7d ({kpis.trialCount})</option>
                    <option value="ACTIVE">Activos ({kpis.trialCount + kpis.paidActiveCount})</option>
                    <option value="EXPIRING">Por Vencer</option>
                    <option value="BLOCKED">Vencidos / Pausados ({kpis.blockedCount})</option>
                  </select>
                </div>

                {filteredDrivers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center space-y-2">
                    <Users className="mx-auto h-8 w-8 text-zinc-400" />
                    <p className="text-sm font-bold text-zinc-800">
                      {driverLicenses.length === 0
                        ? 'Aún no hay conductores ni empresas registradas'
                        : 'No hay conductores que coincidan con tu búsqueda'}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Apenas un conductor o empresa inicie sesión en KRONOS, aparecerá aquí automáticamente con sus 7 días gratis.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredDrivers.map((lic) => renderDriverCard(lic))}
                  </div>
                )}
              </div>
            ) : (
              <CompanyLicensesPanel
                creatorEmail={creatorEmail}
                platformSettings={platformSettings}
                companies={companies}
                payments={payments}
                sharedAppUrl={sharedAppUrl}
                onNotify={onNotify}
              />
            )}
          </div>
        )}
      </div>

      {/* Ventana Desplegable 4: Finanzas y Rentabilidad */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowFinancePanel((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 shrink-0">
              <TrendingUp className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Finanzas y Rentabilidad
              </span>
              <span className="block text-[11px] text-zinc-500">
                Ingresos del mes S/ {financeMetrics.netRevenueMonth.toFixed(2)} · Utilidad neta S/{' '}
                {financeMetrics.netProfit.toFixed(2)} · Proyección próximo mes S/{' '}
                {financeMetrics.projectedNextMonth.toFixed(2)}
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
                financeMetrics.netProfit >= 0
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-red-100 text-red-900'
              }`}
            >
              S/ {financeMetrics.netProfit.toFixed(2)}
            </span>
            {showFinancePanel ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        <div
          className={`grid transition-all duration-300 ease-out ${
            showFinancePanel ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="overflow-hidden">
            <div className="border-t border-zinc-200 p-4 space-y-4 bg-zinc-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-zinc-800 inline-flex items-center gap-1.5">
                  <BarChart3 className="h-4 w-4 text-emerald-700" />
                  <span>Resumen del Mes Actual</span>
                </span>
                <button
                  type="button"
                  onClick={handleExportFinanceCsv}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 text-xs font-bold text-white hover:bg-zinc-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Exportar CSV financiero mensual</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl border border-zinc-200 bg-white p-3">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Ingresos Netos Mes</div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-emerald-700">
                    S/ {financeMetrics.netRevenueMonth.toFixed(2)}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Bruto S/ {financeMetrics.grossMonth.toFixed(2)} (-S/{' '}
                    {financeMetrics.commissionMonth.toFixed(2)} com.)
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-white p-3">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Costos Totales Mes</div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
                    S/ {financeMetrics.totalCosts.toFixed(2)}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Fijos S/ {financeMetrics.fixedCosts.toFixed(2)} + Var. S/{' '}
                    {financeMetrics.variableCosts.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-white p-3">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Utilidad Neta y Margen</div>
                  <div
                    className={`mt-0.5 font-mono text-base font-extrabold tabular-nums ${
                      financeMetrics.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    S/ {financeMetrics.netProfit.toFixed(2)} ({financeMetrics.marginPct.toFixed(1)}%)
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Próx. mes est.: S/ {financeMetrics.projectedNextMonth.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-white p-3">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Equilibrio y Conversión</div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
                    {financeMetrics.breakEvenCompanies} emp. · {financeMetrics.trialConversionPct.toFixed(0)}%
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {financeMetrics.paidAccountsCount} de {financeMetrics.totalAccounts} cuentas activas
                  </div>
                </div>
              </div>

              {/* Alertas de capa gratuita 70% / 90% */}
              {(financeMetrics.firestoreReadPct >= 70 ||
                (apisperuTelemetry && apisperuTelemetry.percentUsed >= 70)) && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
                  <div className="font-extrabold inline-flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-700" />
                    <span>Alertas de capacidad de capa gratuita</span>
                  </div>
                  {financeMetrics.firestoreReadPct >= 70 && (
                    <p>
                      Firebase Firestore: uso diario estimado al{' '}
                      <strong className="font-mono">{financeMetrics.firestoreReadPct.toFixed(1)}%</strong> (~
                      {financeMetrics.estimatedDailyReads} lecturas/día).
                    </p>
                  )}
                  {apisperuTelemetry && apisperuTelemetry.percentUsed >= 70 && (
                    <p>
                      APISPERU mensual al{' '}
                      <strong className="font-mono">{apisperuTelemetry.percentUsed}%</strong> (
                      {apisperuTelemetry.monthUsed} de {apisperuTelemetry.monthLimit} consultas).
                    </p>
                  )}
                </div>
              )}

              {/* Rentabilidad por Plan */}
              {financeMetrics.planBreakdown.length > 0 && (
                <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2">
                  <div className="text-xs font-extrabold text-zinc-900">
                    Ingresos Recurrentes por Plan
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                    {financeMetrics.planBreakdown.map((item) => (
                      <div
                        key={item.name}
                        className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-zinc-900">{item.name}</div>
                          <div className="text-[11px] text-zinc-500">{item.clients} cliente(s)</div>
                        </div>
                        <div className="font-mono font-extrabold text-emerald-700">
                          S/ {item.monthlyRevenue.toFixed(2)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Formulario editable de Costos y Tipo de Cambio */}
              <form
                onSubmit={handleSaveFinanceSettings}
                className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-3"
              >
                <div className="text-xs font-extrabold text-zinc-950">
                  Costos Fijos, Variables, Comisiones y Tipo de Cambio (Editables)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
                  <label className="block">
                    <span className="text-[10px] font-bold text-zinc-600">Servidor (S/)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={finServerPen}
                      onChange={(e) => setFinServerPen(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-zinc-600">Firebase (S/)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={finFirebasePen}
                      onChange={(e) => setFinFirebasePen(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-zinc-600">APISPERU (S/)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={finApisPeruPen}
                      onChange={(e) => setFinApisPeruPen(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-zinc-600">Dominio (S/)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={finDomainPen}
                      onChange={(e) => setFinDomainPen(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-zinc-600">Otros (S/)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={finOtherPen}
                      onChange={(e) => setFinOtherPen(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-zinc-600">Var / Bus (S/)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={finVarBusPen}
                      onChange={(e) => setFinVarBusPen(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-zinc-600">Comisión (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="50"
                      value={finCommPct}
                      onChange={(e) => setFinCommPct(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-zinc-600">T.C. USD/PEN</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.5"
                      value={finExRate}
                      onChange={(e) => setFinExRate(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                    />
                  </label>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingFinanceCfg || !isOnline}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{savingFinanceCfg ? 'Guardando...' : 'Guardar Costos'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>

      {/* Ventana Desplegable 5: Centro de Control APISPERU, Caché y Sincronización */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowApisPeruPanel((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-emerald-400 shrink-0">
              <Cpu className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                APISPERU, Caché Global y Dispositivos Offline
              </span>
              <span className="block text-[11px] text-zinc-500">
                {apisperuTelemetry
                  ? `Créditos: ${apisperuTelemetry.monthUsed} de ${apisperuTelemetry.monthLimit} (${apisperuTelemetry.percentUsed}%) · Ahorro caché: ${apisperuTelemetry.cacheHitsSaved}`
                  : 'Token servidor, cuotas de consulta y monitoreo de sincronización'}
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            {apisperuTelemetry && (
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
                  apisperuTelemetry.percentUsed >= 90
                    ? 'bg-red-100 text-red-800'
                    : apisperuTelemetry.percentUsed >= 70
                    ? 'bg-amber-200 text-amber-950'
                    : 'bg-emerald-100 text-emerald-900'
                }`}
              >
                {apisperuTelemetry.monthUsed}/{apisperuTelemetry.monthLimit}
              </span>
            )}
            {showApisPeruPanel ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        <div
          className={`grid transition-all duration-300 ease-out ${
            showApisPeruPanel ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="overflow-hidden">
            <div className="border-t border-zinc-200 p-4 space-y-4 bg-zinc-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-zinc-700">
                  Token actual:{' '}
                  <span className="font-mono text-zinc-950">
                    {apisperuTelemetry?.tokenMask || 'Sin configurar'}
                  </span>{' '}
                  ({apisperuTelemetry?.tokenSource || 'none'})
                </div>
                <button
                  type="button"
                  disabled={loadingApisAdmin || !isOnline}
                  onClick={() => void loadApisAndSyncData()}
                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingApisAdmin ? 'animate-spin' : ''}`} />
                  <span>Actualizar telemetría</span>
                </button>
              </div>

              {apisperuTelemetry && (
                <>
                  {/* Barra de créditos mensuales */}
                  <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>
                        Créditos usados este mes: {apisperuTelemetry.monthUsed} de{' '}
                        {apisperuTelemetry.monthLimit}
                      </span>
                      <span className="font-mono">{apisperuTelemetry.percentUsed}%</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          apisperuTelemetry.percentUsed >= 90
                            ? 'bg-red-600'
                            : apisperuTelemetry.percentUsed >= 70
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                        }`}
                        style={{width: `${Math.min(100, apisperuTelemetry.percentUsed)}%`}}
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 text-center text-xs">
                      <div className="rounded-lg bg-zinc-50 p-2">
                        <div className="font-mono font-extrabold text-zinc-950">
                          {apisperuTelemetry.todayUsed}
                        </div>
                        <div className="text-[10px] text-zinc-500">Hoy</div>
                      </div>
                      <div className="rounded-lg bg-zinc-50 p-2">
                        <div className="font-mono font-extrabold text-zinc-950">
                          {apisperuTelemetry.weekUsed}
                        </div>
                        <div className="text-[10px] text-zinc-500">Semana</div>
                      </div>
                      <div className="rounded-lg bg-zinc-50 p-2">
                        <div className="font-mono font-extrabold text-emerald-700">
                          {apisperuTelemetry.cacheHitsSaved}
                        </div>
                        <div className="text-[10px] text-zinc-500">Ahorradas caché</div>
                      </div>
                      <div className="rounded-lg bg-zinc-50 p-2">
                        <div className="font-mono font-extrabold text-zinc-950">
                          {apisperuTelemetry.cachedDniCount}
                        </div>
                        <div className="text-[10px] text-zinc-500">DNIs en caché</div>
                      </div>
                      <div className="rounded-lg bg-zinc-50 p-2">
                        <div className="font-mono font-extrabold text-zinc-950">
                          {apisperuTelemetry.cachedRucCount}
                        </div>
                        <div className="text-[10px] text-zinc-500">RUCs en caché</div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Actualizar Token + Límites */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5 text-xs">
                  <div className="font-extrabold text-zinc-950 inline-flex items-center gap-1.5">
                    <KeyRound className="h-4 w-4 text-emerald-700" />
                    <span>Token APISPERU Único del Servidor</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="password"
                      value={newApisToken}
                      onChange={(e) => setNewApisToken(e.target.value)}
                      placeholder="Pega nuevo token APISPERU..."
                      className="min-h-[38px] flex-1 rounded-xl border border-zinc-300 px-3 font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={savingApisAdmin || !newApisToken.trim() || !isOnline}
                      onClick={async () => {
                        setSavingApisAdmin(true);
                        try {
                          const res = await postApisPeruAdminAction({
                            action: 'update_token',
                            token: newApisToken.trim(),
                          });
                          if (res.ok && res.telemetry) {
                            setApisPeruTelemetry(res.telemetry);
                            setNewApisToken('');
                            onNotify?.('Token APISPERU guardado en servidor.', 'ok');
                          } else {
                            onNotify?.(res.error || 'No se pudo guardar token.', 'err');
                          }
                        } finally {
                          setSavingApisAdmin(false);
                        }
                      }}
                      className="min-h-[38px] rounded-xl bg-zinc-900 px-3 font-bold text-white disabled:opacity-50"
                    >
                      Guardar token
                    </button>
                    {apisperuTelemetry?.hasCustomToken && (
                      <button
                        type="button"
                        disabled={savingApisAdmin || !isOnline}
                        onClick={async () => {
                          setSavingApisAdmin(true);
                          try {
                            const res = await postApisPeruAdminAction({action: 'clear_token'});
                            if (res.ok && res.telemetry) {
                              setApisPeruTelemetry(res.telemetry);
                              onNotify?.('Token personalizado removido.', 'info');
                            }
                          } finally {
                            setSavingApisAdmin(false);
                          }
                        }}
                        className="min-h-[38px] rounded-xl border border-red-200 bg-red-50 px-3 font-bold text-red-700"
                      >
                        Quitar
                      </button>
                    )}
                  </div>

                  {/* Prueba rápida de RUC */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-100">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={11}
                      value={testRucInput}
                      onChange={(e) => setTestRucInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="Probar RUC 11 dígitos"
                      className="min-h-[36px] flex-1 rounded-lg border border-zinc-300 px-3 font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={testingRuc || testRucInput.length !== 11 || !isOnline}
                      onClick={async () => {
                        setTestingRuc(true);
                        setTestRucMsg(null);
                        try {
                          const idToken = await auth.currentUser?.getIdToken().catch(() => '');
                          const headers: Record<string, string> = {};
                          if (idToken) headers.Authorization = `Bearer ${idToken}`;
                          const r = await fetch(apiUrl(`/api/ruc/${testRucInput}?refresh=1`), {
                            headers,
                          });
                          const d = (await r.json()) as {
                            found?: boolean;
                            error?: string;
                            record?: {razonSocial?: string};
                          };
                          if (r.ok && d.found && d.record?.razonSocial) {
                            setTestRucMsg({ok: true, text: `RUC OK: ${d.record.razonSocial}`});
                          } else {
                            setTestRucMsg({ok: false, text: d.error || 'No encontrado.'});
                          }
                        } catch {
                          setTestRucMsg({ok: false, text: 'Error consultando servidor.'});
                        } finally {
                          setTestingRuc(false);
                        }
                      }}
                      className="min-h-[36px] rounded-lg border border-zinc-300 bg-zinc-50 px-3 font-bold text-zinc-800 disabled:opacity-50"
                    >
                      {testingRuc ? '...' : 'Probar RUC'}
                    </button>
                  </div>
                  {testRucMsg && (
                    <p
                      className={`text-[11px] font-semibold ${
                        testRucMsg.ok ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {testRucMsg.text}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5 text-xs">
                  <div className="font-extrabold text-zinc-950">
                    Cuotas y Protección Anti-Abuso
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className="block">
                      <span className="text-[10px] font-bold text-zinc-600">Tope Mes</span>
                      <input
                        type="number"
                        min="1"
                        value={editMonthlyLimit}
                        onChange={(e) => setEditMonthlyLimit(e.target.value)}
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-bold text-zinc-600">Prueba/Usr</span>
                      <input
                        type="number"
                        min="1"
                        value={editTrialUserLimit}
                        onChange={(e) => setEditTrialUserLimit(e.target.value)}
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-bold text-zinc-600">Pago/Usr</span>
                      <input
                        type="number"
                        min="1"
                        value={editPaidUserLimit}
                        onChange={(e) => setEditPaidUserLimit(e.target.value)}
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-bold text-zinc-600">Por Minuto</span>
                      <input
                        type="number"
                        min="1"
                        value={editPerMinLimit}
                        onChange={(e) => setEditPerMinLimit(e.target.value)}
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingApisAdmin || !isOnline}
                      onClick={async () => {
                        setSavingApisAdmin(true);
                        try {
                          const res = await postApisPeruAdminAction({action: 'reset_counter'});
                          if (res.ok && res.telemetry) {
                            setApisPeruTelemetry(res.telemetry);
                            onNotify?.('Contador mensual APISPERU reiniciado.', 'info');
                          }
                        } finally {
                          setSavingApisAdmin(false);
                        }
                      }}
                      className="min-h-[36px] rounded-xl border border-amber-300 bg-amber-50 px-3 font-bold text-amber-950"
                    >
                      Resetear contador mensual
                    </button>
                    <button
                      type="button"
                      disabled={savingApisAdmin || !isOnline}
                      onClick={async () => {
                        setSavingApisAdmin(true);
                        try {
                          const res = await postApisPeruAdminAction({
                            action: 'update_limits',
                            monthlyLimit: Math.max(1, Number(editMonthlyLimit) || 1000),
                            trialUserLimit: Math.max(1, Number(editTrialUserLimit) || 50),
                            paidUserLimit: Math.max(1, Number(editPaidUserLimit) || 500),
                            perMinuteUserLimit: Math.max(1, Number(editPerMinLimit) || 15),
                          });
                          if (res.ok && res.telemetry) {
                            setApisPeruTelemetry(res.telemetry);
                            onNotify?.('Límites APISPERU actualizados.', 'ok');
                          }
                        } finally {
                          setSavingApisAdmin(false);
                        }
                      }}
                      className="min-h-[36px] rounded-xl bg-emerald-600 px-3.5 font-extrabold text-white"
                    >
                      Guardar límites
                    </button>
                  </div>
                </div>
              </div>

              {/* Últimas 20 consultas reales */}
              {apisperuTelemetry && apisperuTelemetry.recentRealLookups.length > 0 && (
                <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2 text-xs">
                  <div className="font-extrabold text-zinc-900">
                    Últimas Consultas Reales APISPERU ({apisperuTelemetry.recentRealLookups.length})
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-zinc-100">
                    {apisperuTelemetry.recentRealLookups.slice(0, 20).map((q) => (
                      <div key={q.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-zinc-950">
                            {q.type} {q.value}
                          </span>{' '}
                          <span className="text-zinc-700">· {q.resultName}</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-500">
                          {q.userEmail} · {new Date(q.at).toLocaleTimeString('es-PE')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Dispositivos activos y pendientes */}
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-zinc-950 inline-flex items-center gap-1.5">
                    <Wifi className="h-4 w-4 text-emerald-700" />
                    <span>Dispositivos Conectados y Cola Offline ({devicesSync.length})</span>
                  </span>
                  <button
                    type="button"
                    disabled={forcingSyncId !== null || !isOnline}
                    onClick={async () => {
                      setForcingSyncId('ALL');
                      try {
                        const ok = await triggerForceDeviceResync();
                        onNotify?.(
                          ok
                            ? 'Resincronización general solicitada a todos los dispositivos.'
                            : 'No se pudo solicitar resincronización.',
                          ok ? 'ok' : 'err'
                        );
                        await loadApisAndSyncData();
                      } finally {
                        setForcingSyncId(null);
                      }
                    }}
                    className="min-h-[34px] rounded-lg bg-zinc-900 px-3 text-[11px] font-bold text-white disabled:opacity-50"
                  >
                    {forcingSyncId === 'ALL' ? 'Enviando...' : 'Forzar resincronización'}
                  </button>
                </div>

                {devicesSync.length === 0 ? (
                  <p className="text-zinc-500">No hay dispositivos reportados recientemente.</p>
                ) : (
                  <div className="divide-y divide-zinc-100">
                    {devicesSync.map((dev) => (
                      <div
                        key={dev.deviceId}
                        className="py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-zinc-950">
                            {dev.displayName || dev.userEmail}{' '}
                            {dev.plate ? `(${dev.plate})` : ''}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            {dev.deviceId} · {dev.role} ·{' '}
                            {dev.isOnline ? 'En línea' : 'Sin conexión'} · Pend:{' '}
                            {dev.pendingSyncCount} sync / {dev.pendingLookupCount} datos
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={forcingSyncId !== null || !isOnline}
                          onClick={async () => {
                            setForcingSyncId(dev.deviceId);
                            try {
                              const ok = await triggerForceDeviceResync(dev.deviceId);
                              onNotify?.(
                                ok
                                  ? `Resincronización enviada a ${dev.displayName || dev.userEmail}.`
                                  : 'Error enviando solicitud.',
                                ok ? 'ok' : 'err'
                              );
                            } finally {
                              setForcingSyncId(null);
                            }
                          }}
                          className="min-h-[32px] rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 text-[11px] font-bold text-zinc-800 hover:bg-zinc-100"
                        >
                          {forcingSyncId === dev.deviceId ? '...' : 'Forzar sync'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Ventana Desplegable 6: Alertas de Pruebas Duplicadas (Anti-Abuso) */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowAbusePanel((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800 shrink-0">
              <ShieldAlert className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Alertas de Pruebas Duplicadas (Anti-Abuso)
              </span>
              <span className="block text-[11px] text-zinc-500">
                Bloqueo de prueba repetida por mismo RUC, DNI o teléfono
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-900">
              {abuseLogs.length + duplicateBlockedAccounts.total}
            </span>
            {showAbusePanel ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        <div
          className={`grid transition-all duration-300 ease-out ${
            showAbusePanel ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="overflow-hidden">
            <div className="border-t border-zinc-200 p-4 space-y-3 bg-zinc-50/70 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-700">
                  Intentos interceptados por RUC / DNI / Teléfono ({abuseLogs.length})
                </span>
                <button
                  type="button"
                  disabled={loadingAbuseLogs || !isOnline}
                  onClick={() => void loadAbuseLogs()}
                  className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 font-bold text-zinc-800"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingAbuseLogs ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              </div>
              {abuseLogs.length === 0 && duplicateBlockedAccounts.total === 0 ? (
                <p className="text-zinc-500 py-2">No se han detectado intentos de pruebas duplicadas.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {abuseLogs.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-amber-200 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-bold uppercase text-amber-900">
                          {item.matchedField}: {item.matchedValue}
                        </span>{' '}
                        <span className="text-zinc-700">
                          · Intento de {item.attemptedEmail} ({item.accountType})
                        </span>
                      </div>
                      <span className="text-[11px] text-zinc-500">
                        {new Date(item.at).toLocaleString('es-PE')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Ventana Desplegable 7: Archivos Históricos de Garita (PDF y Excel Sellados) */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowHistoryArchive((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800 shrink-0">
              <Stamp className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Archivos Históricos de Garita (PDF y Excel Sellados)
              </span>
              <span className="block text-[11px] text-zinc-500">
                Historial de 6 meses con manifiestos firmados y sellados de toda la flota
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-900">
              {sealedCount}
            </span>
            {showHistoryArchive ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        {showHistoryArchive && (
          <div className="border-t border-zinc-200 p-3 sm:p-4 bg-zinc-50/70">
            <GaritaArchiveSection
              signatures={garitaSignatures}
              buses={buses}
              records={records}
              todayStr={todayStr}
              title="PDF y Excel Sellados de Garita — Creador"
              subtitle="Repositorio completo de manifiestos de garita firmados y sellados de todas las empresas (últimos 6 meses)."
            />
          </div>
        )}
      </div>

      {/* Ventana Desplegable 8: Auditoría de Activaciones y Cambios */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowAuditPanel((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-800 shrink-0">
              <History className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Registro de Auditoría (Quién aprobó, cambió unidades o activó planes)
              </span>
              <span className="block text-[11px] text-zinc-500">
                Bitácora inmutable de acciones manuales y automáticas del sistema
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-zinc-700">
              {auditLogs.length}
            </span>
            {showAuditPanel ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        {showAuditPanel && (
          <div className="border-t border-zinc-200 p-4 bg-zinc-50/70">
            {auditLogs.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-4">
                Aún no hay eventos de auditoría registrados.
              </p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs space-y-0.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-extrabold text-zinc-900">
                        {log.accion}
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        {log.fechaMs
                          ? new Date(log.fechaMs).toLocaleString('es-PE', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Reciente'}
                      </span>
                    </div>
                    <div className="text-zinc-800 font-semibold">
                      Objetivo: {log.objetivo} · Por: <span className="font-mono">{log.quien}</span>
                    </div>
                    {log.detalle && <p className="text-zinc-600">{log.detalle}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Herramientas Avanzadas Plegadas por Defecto */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-zinc-700 hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-zinc-500" />
            <span>Opciones Avanzadas (Dominio, ApisPeru y Automatización)</span>
          </span>
          {showAdvanced ? (
            <ChevronUp className="h-4 w-4 text-zinc-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-500" />
          )}
        </button>

        {showAdvanced && (
          <div className="border-t border-zinc-200 p-4 space-y-4 bg-zinc-50/70">
            {onOpenTab && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenTab('config')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                >
                  <Settings className="h-4 w-4" />
                  <span>Dominio, ApisPeru y Respaldos</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('make')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                >
                  <Webhook className="h-4 w-4" />
                  <span>Automatización (Make, Zapier, n8n, Webhook)</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal de Desglose Pre-Aprobación de Pago */}
      {pendingApprovalPago && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden">
            <div className="bg-zinc-950 px-5 py-4 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                <div>
                  <h3 className="text-sm font-extrabold">Confirmar Aprobación y Activación</h3>
                  <p className="text-[11px] text-zinc-400">
                    Verifica montos, cupos y fechas calculadas antes de activar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingApprovalPago(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              const p = pendingApprovalPago;
              const comp = companies.find(
                (c) =>
                  c.id === p.empresa_id ||
                  (c.ownerEmail || '').toLowerCase() === p.usuario_email.toLowerCase()
              );
              const drv = driverLicenses.find(
                (d) => d.uid === p.usuario_id || d.email.toLowerCase() === p.usuario_email.toLowerCase()
              );
              const curEnds = Math.max(
                comp?.subscriptionEndsAtMs || 0,
                comp?.trialEndsAtMs || 0,
                drv?.subscriptionEndsAtMs || 0,
                drv?.trialEndsAtMs || 0
              );
              const daysToAdd = getBillingDaysForCycle(
                p.ciclo || 'mensual',
                platformSettings.billingPeriodDays || 30
              );
              const dates = calcularNuevoVencimiento({
                currentEndsAtMs: curEnds,
                operationType: p.tipo_operacion || 'renovacion',
                daysToAdd,
              });
              const comm =
                typeof p.comision === 'number'
                  ? p.comision
                  : p.metodo_pago === 'Pasarela'
                  ? roundMoney(p.monto * ((platformSettings.financeCommissionPct ?? 3.5) / 100))
                  : 0;
              const net = roundMoney(p.monto_neto ?? p.monto - comm);
              const prevBuses =
                p.tipo === 'chofer' ? 1 : (comp?.includedBuses || 3) + (comp?.extraBusesPurchased || 0);
              const nextBuses =
                p.tipo === 'chofer' ? 1 : p.buses_plan + p.buses_adicionales;
              const nextUsers = p.tipo === 'chofer' ? 1 : nextBuses + 1;

              return (
                <div className="p-5 space-y-4 text-xs">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Cliente:</span>
                      <span className="font-extrabold text-zinc-950">
                        {p.usuario_nombre} ({p.usuario_email})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Operación y Ciclo:</span>
                      <span className="font-bold text-zinc-900 uppercase">
                        {(p.tipo_operacion || 'renovacion').replace('_', ' ')} ·{' '}
                        {p.ciclo || 'mensual'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Plan solicitado:</span>
                      <span className="font-bold text-zinc-900">{p.plan_solicitado_nombre}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Código operación:</span>
                      <span className="font-mono font-bold text-zinc-900">
                        {p.metodo_pago} · {p.codigo_operacion}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Buses / Usuarios:</span>
                      <span className="font-mono font-bold text-zinc-900">
                        {prevBuses}b → {nextBuses}b ({nextUsers} usuarios)
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Nuevo período:</span>
                      <span className="font-mono font-bold text-emerald-700">
                        {new Date(dates.inicioMs).toLocaleDateString('es-PE')} →{' '}
                        {new Date(dates.finMs).toLocaleDateString('es-PE')}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-zinc-200 flex justify-between gap-2 text-sm">
                      <span className="font-bold text-zinc-800">
                        Bruto S/ {p.monto.toFixed(2)} (Com. S/ {comm.toFixed(2)})
                      </span>
                      <span className="font-mono font-extrabold text-emerald-700">
                        Neto: S/ {net.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingApprovalPago(null)}
                      className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={busyPaymentId === p.id || !isOnline}
                      onClick={() => void handleExecuteApprovePayment(p)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {busyPaymentId === p.id ? 'Activando...' : 'Confirmar y Activar Plan'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Visor inline de comprobante */}
      {previewComprobante && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between gap-2 bg-zinc-50">
              <span className="text-xs font-extrabold text-zinc-900 truncate">
                {previewComprobante.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewComprobante(null)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 max-h-[75vh] overflow-y-auto">
              {previewComprobante.value.startsWith('data:image/') ? (
                <img
                  src={previewComprobante.value}
                  alt="Comprobante de pago"
                  className="w-full rounded-xl border border-zinc-200 object-contain"
                />
              ) : (
                <pre className="whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800 font-mono">
                  {previewComprobante.value}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
