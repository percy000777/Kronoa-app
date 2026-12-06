import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Eye,
  History,
  PhoneCall,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Stamp,
  Users,
  Webhook,
  XCircle,
} from 'lucide-react';
import {roundMoney} from '../services/billingMath';
import {formatLimaCutoffDateFull, getLimaYmd} from '../services/billingState';
import {
  fetchApisPeruAdminTelemetry,
  fetchDevicesSyncStatus,
} from '../services/dniResolver';
import {
  DEFAULT_PRICING_PACKAGES,
  activarPlan,
  rejectPaymentRequest,
  savePlatformSettings,
} from '../services/firebaseDb';
import {auth} from '../services/googleAuth';
import type {
  AccessGrant,
  AccessRequest,
  ApisPeruAdminTelemetry,
  AuditLogEntry,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  DeviceSyncSummary,
  DriverInvite,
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
import {CreatorApisPeruCenter} from './CreatorApisPeruCenter';
import {
  CreatorBillingAccountsList,
  type UnifiedAccountFilter,
  buildUnifiedBillingAccounts,
} from './CreatorBillingAccountsList';
import {CreatorCompanyPreviewModal} from './CreatorCompanyPreviewModal';
import {CreatorFinanceDrawer} from './CreatorFinanceDrawer';
import {CreatorPaymentReviewModal} from './CreatorPaymentReviewModal';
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
  driverInvites?: DriverInvite[];
  accessGrants?: AccessGrant[];
  todayStr: string;
  isOnline: boolean;
  sharedAppUrl?: string;
  onOpenTab?: (tab: 'make' | 'config') => void;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

type CreatorSectionTab = 'cobranza' | 'alta' | 'sistema';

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
  driverInvites = [],
  accessGrants = [],
  todayStr,
  isOnline,
  sharedAppUrl,
  onOpenTab,
  onRequestConfirm,
  onNotify,
}) => {
  const [sectionTab, setSectionTab] = useState<CreatorSectionTab>('cobranza');
  const [accountFilter, setAccountFilter] = useState<UnifiedAccountFilter>('ALL');
  const [previewCompanyId, setPreviewCompanyId] = useState<string | null>(null);
  const [clockTick, setClockTick] = useState(() => Date.now());

  const [showContactCard, setShowContactCard] = useState(false);
  const [showPaymentsPanel, setShowPaymentsPanel] = useState(true);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<
    'por_aprobar' | 'pendiente' | 'pendiente_revision' | 'aprobado' | 'rechazado' | 'todos'
  >('por_aprobar');
  const [paymentTypeFilter, setPaymentTypeFilter] = useState<'todos' | 'chofer' | 'empresa'>(
    'todos'
  );
  const [paymentSearch, setPaymentSearch] = useState('');
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [pendingApprovalPago, setPendingApprovalPago] = useState<PaymentRequest | null>(null);
  const [rejectingPagoId, setRejectingPagoId] = useState<string | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [previewComprobante, setPreviewComprobante] = useState<{
    title: string;
    value: string;
  } | null>(null);

  const [showAuditPanel, setShowAuditPanel] = useState(false);
  const [showHistoryArchive, setShowHistoryArchive] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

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
    const timer = window.setInterval(() => setClockTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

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
  const [finFirebasePen, setFinFirebasePen] = useState(
    String(platformSettings.financeFirebasePen ?? 0)
  );
  const [finApisPeruPen, setFinApisPeruPen] = useState(
    String(platformSettings.financeApisPeruPen ?? 0)
  );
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

  // Cuentas unificadas con getBillingState() como fuente única de verdad
  const unifiedAccounts = useMemo(
    () =>
      buildUnifiedBillingAccounts({
        companies,
        driverLicenses,
        buses,
        records,
        payments,
        pricingPackages,
        platformSettings,
        todayStr,
        nowMs: clockTick,
      }),
    [
      companies,
      driverLicenses,
      buses,
      records,
      payments,
      pricingPackages,
      platformSettings,
      todayStr,
      clockTick,
    ]
  );

  const billingKpis = useMemo(() => {
    let toCollect = 0;
    let graceCount = 0;
    let exportLockedCount = 0;
    let warningCount = 0;
    let activeCount = 0;
    let trialCount = 0;
    let paidActiveCount = 0;
    let suspendedCount = 0;

    for (const acc of unifiedAccounts) {
      switch (acc.billing.state) {
        case 'SUSPENDED':
          suspendedCount += 1;
          break;
        case 'EXPORT_LOCKED':
          toCollect += 1;
          exportLockedCount += 1;
          break;
        case 'GRACE':
          toCollect += 1;
          graceCount += 1;
          break;
        case 'WARNING':
          warningCount += 1;
          break;
        default:
          activeCount += 1;
          if (acc.billing.inTrial) trialCount += 1;
          else paidActiveCount += 1;
          break;
      }
    }

    return {
      total: unifiedAccounts.length,
      toCollect,
      graceCount,
      exportLockedCount,
      warningCount,
      activeCount,
      trialCount,
      paidActiveCount,
      suspendedCount,
    };
  }, [unifiedAccounts]);

  const previewCompany = useMemo(
    () => companies.find((c) => c.id === previewCompanyId) || null,
    [companies, previewCompanyId]
  );

  const sealedCount = useMemo(
    () => garitaSignatures.filter((s) => Boolean(s.driver || s.garita || s.returnReceipt)).length,
    [garitaSignatures]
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

  const duplicateBlockedAccounts = useMemo(() => {
    const blockedComps = companies.filter((c) => c.trialBlockedDuplicate);
    const blockedDrvs = driverLicenses.filter((d) => d.trialBlockedDuplicate);
    return {blockedComps, blockedDrvs, total: blockedComps.length + blockedDrvs.length};
  }, [companies, driverLicenses]);

  // Cálculos de Finanzas y Rentabilidad
  const financeMetrics = useMemo(() => {
    const now = new Date(clockTick);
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

    const activePaidAccounts = unifiedAccounts.filter(
      (acc) => !acc.billing.isSuspended && !acc.billing.inTrial && acc.billing.canExport
    );

    const catalog = pricingPackages.length > 0 ? pricingPackages : DEFAULT_PRICING_PACKAGES;
    const planBreakdownMap = new Map<
      string,
      {name: string; clients: number; monthlyRevenue: number}
    >();

    let projectedNextMonth = 0;
    for (const acc of activePaidAccounts) {
      const fee = Math.max(0, acc.monthlyFeePen);
      projectedNextMonth += fee;
      const pName = acc.planName || (acc.kind === 'empresa' ? 'Plan Empresa' : 'Plan Conductor');
      const prev = planBreakdownMap.get(pName) || {name: pName, clients: 0, monthlyRevenue: 0};
      prev.clients += 1;
      prev.monthlyRevenue = roundMoney(prev.monthlyRevenue + fee);
      planBreakdownMap.set(pName, prev);
    }
    projectedNextMonth = roundMoney(projectedNextMonth);

    const planBreakdown = [...planBreakdownMap.values()].sort(
      (a, b) => b.monthlyRevenue - a.monthlyRevenue
    );

    const paidCompanies = activePaidAccounts.filter((a) => a.kind === 'empresa');
    const avgCompanyFee =
      paidCompanies.length > 0
        ? paidCompanies.reduce((sum, a) => sum + a.monthlyFeePen, 0) / paidCompanies.length
        : Number(catalog.find((p) => p.target === 'empresa')?.pricePen || 30);
    const breakEvenCompanies =
      avgCompanyFee > 0 ? Math.max(1, Math.ceil(totalCosts / avgCompanyFee)) : 0;

    const totalAccounts = Math.max(unifiedAccounts.length, 1);
    const paidAccountsCount = activePaidAccounts.length;
    const trialConversionPct = roundMoney((paidAccountsCount / totalAccounts) * 100);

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
    clockTick,
    payments,
    finCommPct,
    finServerPen,
    finFirebasePen,
    finApisPeruPen,
    finDomainPen,
    finOtherPen,
    finVarBusPen,
    buses.length,
    unifiedAccounts,
    pricingPackages,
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
      ['Comisiones / Descuentos (S/)', financeMetrics.commissionMonth.toFixed(2)],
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
      [
        'Fecha',
        'Cliente',
        'Correo',
        'Tipo',
        'Operacion',
        'Plan',
        'Ciclo',
        'Metodo',
        'Codigo',
        'Bruto (S/)',
        'Descuento (S/)',
        'Neto (S/)',
      ],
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
          cols.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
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
      onNotify?.('Datos de cobro y contacto guardados correctamente.', 'ok');
      setShowContactCard(false);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo guardar.', 'err');
    } finally {
      setSavingContact(false);
    }
  };

  const focusAccountsWithFilter = (filter: UnifiedAccountFilter) => {
    setSectionTab('cobranza');
    setAccountFilter(filter);
  };

  return (
    <div className="space-y-4">
      {/* Cabecera de Cobranza del Creador */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 text-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 shrink-0">
              <CreditCard className="h-5 w-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
                Cobranza y Cuentas KRONOS
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400">
                Yape, Plin y Transferencia · Corte 23:59 Lima · Solo suspensión manual corta escaneo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowContactCard((v) => !v)}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
          >
            <PhoneCall className="h-4 w-4 shrink-0" />
            <span>{showContactCard ? 'Ocultar mi Yape' : 'Mi Yape / Contacto'}</span>
          </button>
        </div>

        {/* 5 Indicadores Reales basados en getBillingState */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-left">
          <button
            type="button"
            onClick={() => {
              setSectionTab('cobranza');
              setShowPaymentsPanel(true);
            }}
            className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 hover:border-zinc-700 transition-colors text-left"
          >
            <div className="text-xs font-medium text-zinc-400">Pagos por aprobar</div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-amber-400">
              {pendingPayments.length}
            </div>
          </button>

          <button
            type="button"
            onClick={() => focusAccountsWithFilter('COLLECT')}
            className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 hover:border-zinc-700 transition-colors text-left"
          >
            <div className="text-xs font-medium text-zinc-400">Por cobrar</div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-amber-300">
              {billingKpis.toCollect}
            </div>
            <div className="text-[11px] text-zinc-400 tabular-nums">
              {billingKpis.graceCount} gracia · {billingKpis.exportLockedCount} exp. pausada
            </div>
          </button>

          <button
            type="button"
            onClick={() => focusAccountsWithFilter('WARNING')}
            className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 hover:border-zinc-700 transition-colors text-left"
          >
            <div className="text-xs font-medium text-zinc-400">Por vencer (≤3d)</div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-white">
              {billingKpis.warningCount}
            </div>
          </button>

          <button
            type="button"
            onClick={() => focusAccountsWithFilter('ACTIVE')}
            className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 hover:border-zinc-700 transition-colors text-left"
          >
            <div className="text-xs font-medium text-zinc-400">Al día</div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-emerald-400">
              {billingKpis.activeCount}
            </div>
            <div className="text-[11px] text-zinc-400 tabular-nums">
              {billingKpis.trialCount} prueba · {billingKpis.paidActiveCount} pagas
            </div>
          </button>

          <button
            type="button"
            onClick={() => focusAccountsWithFilter('SUSPENDED')}
            className="col-span-2 sm:col-span-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 hover:border-zinc-700 transition-colors text-left"
          >
            <div className="text-xs font-medium text-zinc-400">Suspendidas</div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-red-400">
              {billingKpis.suspendedCount}
            </div>
          </button>
        </div>

        {/* Alerta visible si hay pagos por aprobar */}
        {pendingPayments.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSectionTab('cobranza');
              setShowPaymentsPanel(true);
            }}
            className="w-full min-h-[48px] flex items-center justify-between gap-3 rounded-xl border border-emerald-400/70 bg-emerald-500/20 px-4 py-2.5 text-left text-emerald-100 hover:bg-emerald-500/30 transition-colors"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <CreditCard className="h-4 w-4 text-emerald-300 shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold truncate">
                {pendingPayments.length}{' '}
                {pendingPayments.length === 1
                  ? 'pago reportado esperando tu aprobación'
                  : 'pagos reportados esperando tu aprobación'}
              </span>
            </span>
            <span className="rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-zinc-950 shrink-0 whitespace-nowrap">
              Revisar cola
            </span>
          </button>
        )}
      </section>

      {/* Formulario rápido de Mi Yape / Contacto */}
      {showContactCard && (
        <form
          onSubmit={handleSaveContact}
          className="rounded-2xl border border-zinc-300 bg-white p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                Datos de cobro Yape / Plin y contacto del proveedor
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600">
                Las empresas y conductores verán este número en su pantalla «Mi plan» y en tus recordatorios por WhatsApp.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Nombre titular</span>
              <input
                type="text"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                placeholder="Ej. Percy Acuña"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Número Yape / Plin / WhatsApp</span>
              <input
                type="tel"
                value={providerWhatsapp}
                onChange={(e) => setProviderWhatsapp(e.target.value)}
                placeholder="Ej. 987654321"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Correo Gmail</span>
              <input
                type="email"
                value={providerEmail}
                onChange={(e) => setProviderEmail(e.target.value)}
                placeholder={creatorEmail}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Días gratis iniciales</span>
              <input
                type="number"
                min={1}
                max={30}
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingContact || !isOnline}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs sm:text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{savingContact ? 'Guardando...' : 'Guardar contacto'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Selector principal de áreas del Creador */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5">
        <button
          type="button"
          onClick={() => setSectionTab('cobranza')}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap ${
            sectionTab === 'cobranza'
              ? 'bg-white text-zinc-950 shadow-xs'
              : 'text-zinc-600 hover:text-zinc-950'
          }`}
        >
          <CreditCard className="h-4 w-4 shrink-0" />
          <span>Cobranza ({unifiedAccounts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('alta')}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap ${
            sectionTab === 'alta'
              ? 'bg-white text-zinc-950 shadow-xs'
              : 'text-zinc-600 hover:text-zinc-950'
          }`}
        >
          <Building2 className="h-4 w-4 shrink-0" />
          <span>Nueva empresa y dominio</span>
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('sistema')}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap ${
            sectionTab === 'sistema'
              ? 'bg-white text-zinc-950 shadow-xs'
              : 'text-zinc-600 hover:text-zinc-950'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0" />
          <span>Finanzas y sistema</span>
        </button>
      </div>

      {sectionTab === 'cobranza' && (
        <div className="space-y-5">
          {/* 1. Cola Centralizada de Pagos Reportados */}
          <div className="rounded-2xl border border-zinc-200 overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setShowPaymentsPanel((v) => !v)}
              className="min-h-[56px] w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 shrink-0">
                  <CreditCard className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold text-zinc-950 truncate">
                    Cola de pagos reportados (Yape, Plin, Transferencia)
                  </span>
                  <span className="block text-xs text-zinc-600 tabular-nums">
                    {pendingPayments.length} por aprobar · {payments.length} registrados en total
                  </span>
                </span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                {pendingPayments.length > 0 && (
                  <span className="font-mono text-xs font-extrabold text-amber-800 tabular-nums">
                    {pendingPayments.length} pendiente(s)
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
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="text"
                      value={paymentSearch}
                      onChange={(e) => setPaymentSearch(e.target.value)}
                      placeholder="Buscar por cliente, correo, plan o código de operación..."
                      className="min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 text-xs sm:text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <select
                    value={paymentStatusFilter}
                    onChange={(e) =>
                      setPaymentStatusFilter(e.target.value as typeof paymentStatusFilter)
                    }
                    className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-3 text-xs sm:text-sm font-semibold text-zinc-800"
                  >
                    <option value="por_aprobar">Por aprobar ({pendingPayments.length})</option>
                    <option value="pendiente">
                      Pendientes ({payments.filter((p) => p.estado === 'pendiente').length})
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
                    onChange={(e) =>
                      setPaymentTypeFilter(e.target.value as typeof paymentTypeFilter)
                    }
                    className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-3 text-xs sm:text-sm font-semibold text-zinc-800"
                  >
                    <option value="todos">Todos los roles</option>
                    <option value="empresa">Empresas</option>
                    <option value="chofer">Choferes</option>
                  </select>
                </div>

                {filteredPayments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-6 text-center text-xs sm:text-sm text-zinc-500">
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

                      const stateLabel =
                        pago.estado === 'aprobado'
                          ? 'Aprobado'
                          : pago.estado === 'rechazado'
                          ? 'Rechazado'
                          : pago.estado === 'pendiente_revision'
                          ? 'En revisión'
                          : 'Pendiente';
                      const stateClass =
                        pago.estado === 'aprobado'
                          ? 'text-emerald-700'
                          : pago.estado === 'rechazado'
                          ? 'text-red-700'
                          : 'text-amber-800';

                      return (
                        <div
                          key={pago.id}
                          className={`rounded-2xl border p-4 space-y-3 bg-white ${
                            isActionable ? 'border-amber-300' : 'border-zinc-200'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="text-sm sm:text-base font-extrabold text-zinc-950">
                                  {pago.usuario_nombre}
                                </span>
                                <span className="text-xs font-semibold text-zinc-500">
                                  {pago.tipo === 'empresa' ? 'Empresa' : 'Chofer'}
                                </span>
                                <span aria-hidden="true" className="text-zinc-300">
                                  ·
                                </span>
                                <span className={`text-xs font-extrabold ${stateClass}`}>
                                  {stateLabel}
                                </span>
                                {pago.tipo_operacion && (
                                  <>
                                    <span aria-hidden="true" className="text-zinc-300">
                                      ·
                                    </span>
                                    <span className="text-xs font-medium text-zinc-600">
                                      {pago.tipo_operacion.replace('_', ' ')} ({pago.ciclo || 'mensual'})
                                    </span>
                                  </>
                                )}
                              </div>

                              {isDuplicateCode && (
                                <div className="inline-flex items-center gap-1 text-xs font-extrabold text-red-700">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  <span>Código de operación repetido en otro reporte</span>
                                </div>
                              )}

                              <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-mono">{pago.usuario_email}</span>
                                <span aria-hidden="true">·</span>
                                <span>Reportado: {reportDate}</span>
                              </div>

                              <div className="text-xs sm:text-sm text-zinc-800 pt-0.5">
                                Plan: <strong>{pago.plan_solicitado_nombre}</strong> ·{' '}
                                <span className="font-semibold">
                                  {pago.tipo === 'chofer'
                                    ? '1 bus · 1 usuario'
                                    : `${pago.buses_plan} + ${pago.buses_adicionales} extra = ${
                                        pago.buses_plan + pago.buses_adicionales
                                      } buses (${totalAllowedUsers} usuarios)`}
                                </span>
                                {pago.inicio_periodo_ms && pago.fin_periodo_ms ? (
                                  <span className="block text-xs text-zinc-500 mt-0.5 font-mono">
                                    Vigencia (Lima):{' '}
                                    {formatLimaCutoffDateFull(getLimaYmd(pago.inicio_periodo_ms))} al{' '}
                                    {formatLimaCutoffDateFull(getLimaYmd(pago.fin_periodo_ms))}
                                  </span>
                                ) : null}
                              </div>

                              <div className="flex flex-wrap items-center gap-3 text-xs pt-1 text-zinc-700">
                                <span>
                                  Método: <strong className="text-zinc-950">{pago.metodo_pago}</strong>
                                  {pago.proveedor ? ` (${pago.proveedor})` : ''}
                                </span>
                                <span className="font-mono font-bold text-zinc-950">
                                  Op: {pago.codigo_operacion}
                                </span>
                                {pago.comprobante && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewComprobante({
                                        title: `Comprobante · ${pago.usuario_nombre} (Op: ${pago.codigo_operacion})`,
                                        value: pago.comprobante || '',
                                      })
                                    }
                                    className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    <span>{isImageProof ? 'Ver captura' : 'Ver nota'}</span>
                                  </button>
                                )}
                              </div>

                              {pago.estado === 'rechazado' && pago.motivo_rechazo && (
                                <div className="mt-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-900">
                                  Motivo: {pago.motivo_rechazo}
                                </div>
                              )}
                            </div>

                            <div className="text-right shrink-0">
                              <div className="text-[11px] font-semibold text-zinc-500">
                                Monto reportado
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
                                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <ShieldCheck className="h-4 w-4" />
                                  <span>{isBusy ? 'Activando...' : 'Revisar y aprobar'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || !isOnline}
                                  onClick={() => {
                                    setRejectingPagoId(isRejecting ? null : pago.id);
                                    setRejectReasonInput('');
                                  }}
                                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs sm:text-sm font-extrabold text-red-800 hover:bg-red-100 disabled:opacity-50"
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
                                    placeholder="Motivo del rechazo (ej. código no encontrado o monto incompleto)..."
                                    className="min-h-[44px] flex-1 rounded-xl border border-red-300 bg-white px-3 text-xs sm:text-sm text-zinc-900 focus:border-red-500 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleConfirmRejectPayment(pago)}
                                    className="min-h-[44px] rounded-xl bg-red-600 px-4 text-xs sm:text-sm font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                                  >
                                    Confirmar rechazo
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

          {/* 2. Directorio Unificado de Cobranza (Empresas + Choferes independientes) */}
          <CreatorBillingAccountsList
            accounts={unifiedAccounts}
            creatorEmail={creatorEmail}
            platformSettings={platformSettings}
            sharedAppUrl={sharedAppUrl}
            isOnline={isOnline}
            filterState={accountFilter}
            onChangeFilterState={setAccountFilter}
            onPreviewCompany={(company) => setPreviewCompanyId(company.id)}
            onRequestConfirm={onRequestConfirm}
            onNotify={onNotify}
          />
        </div>
      )}

      {sectionTab === 'alta' && (
        <CompanyLicensesPanel
          creatorEmail={creatorEmail}
          platformSettings={platformSettings}
          sharedAppUrl={sharedAppUrl}
          onNotify={onNotify}
        />
      )}

      {sectionTab === 'sistema' && (
        <div className="space-y-4">
          <CreatorFinanceDrawer
            open={showFinancePanel}
            onToggle={() => setShowFinancePanel((v) => !v)}
            financeMetrics={financeMetrics}
            apisperuTelemetry={apisperuTelemetry}
            isOnline={isOnline}
            finServerPen={finServerPen}
            finFirebasePen={finFirebasePen}
            finApisPeruPen={finApisPeruPen}
            finDomainPen={finDomainPen}
            finOtherPen={finOtherPen}
            finVarBusPen={finVarBusPen}
            finCommPct={finCommPct}
            finExRate={finExRate}
            savingFinanceCfg={savingFinanceCfg}
            onChangeFinServerPen={setFinServerPen}
            onChangeFinFirebasePen={setFinFirebasePen}
            onChangeFinApisPeruPen={setFinApisPeruPen}
            onChangeFinDomainPen={setFinDomainPen}
            onChangeFinOtherPen={setFinOtherPen}
            onChangeFinVarBusPen={setFinVarBusPen}
            onChangeFinCommPct={setFinCommPct}
            onChangeFinExRate={setFinExRate}
            onSaveFinanceSettings={handleSaveFinanceSettings}
            onExportFinanceCsv={handleExportFinanceCsv}
          />

          <CreatorApisPeruCenter
            open={showApisPeruPanel}
            onToggle={() => setShowApisPeruPanel((v) => !v)}
            apisperuTelemetry={apisperuTelemetry}
            onSetTelemetry={setApisPeruTelemetry}
            devicesSync={devicesSync}
            loadingApisAdmin={loadingApisAdmin}
            isOnline={isOnline}
            newApisToken={newApisToken}
            onChangeNewApisToken={setNewApisToken}
            editMonthlyLimit={editMonthlyLimit}
            onChangeEditMonthlyLimit={setEditMonthlyLimit}
            editTrialUserLimit={editTrialUserLimit}
            onChangeEditTrialUserLimit={setEditTrialUserLimit}
            editPaidUserLimit={editPaidUserLimit}
            onChangeEditPaidUserLimit={setEditPaidUserLimit}
            editPerMinLimit={editPerMinLimit}
            onChangeEditPerMinLimit={setEditPerMinLimit}
            savingApisAdmin={savingApisAdmin}
            onSetSavingApisAdmin={setSavingApisAdmin}
            testRucInput={testRucInput}
            onChangeTestRucInput={setTestRucInput}
            testingRuc={testingRuc}
            onSetTestingRuc={setTestingRuc}
            testRucMsg={testRucMsg}
            onSetTestRucMsg={setTestRucMsg}
            forcingSyncId={forcingSyncId}
            onSetForcingSyncId={setForcingSyncId}
            onReload={loadApisAndSyncData}
            onNotify={onNotify}
          />

          {/* Alertas de Pruebas Duplicadas (Anti-Abuso) */}
          <div className="rounded-2xl border border-zinc-200 overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setShowAbusePanel((v) => !v)}
              className="min-h-[56px] w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-800 shrink-0">
                  <ShieldAlert className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold text-zinc-950 truncate">
                    Alertas de pruebas duplicadas (Anti-Abuso)
                  </span>
                  <span className="block text-xs text-zinc-600">
                    Bloqueo de prueba repetida por mismo RUC, DNI o teléfono
                  </span>
                </span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                <span className="font-mono text-xs font-bold text-amber-900 tabular-nums">
                  {abuseLogs.length + duplicateBlockedAccounts.total}
                </span>
                {showAbusePanel ? (
                  <ChevronUp className="h-4 w-4 text-zinc-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-500" />
                )}
              </span>
            </button>

            {showAbusePanel && (
              <div className="border-t border-zinc-200 p-4 space-y-3 bg-zinc-50/70 text-xs sm:text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-zinc-700">
                    Intentos interceptados ({abuseLogs.length})
                  </span>
                  <button
                    type="button"
                    disabled={loadingAbuseLogs || !isOnline}
                    onClick={() => void loadAbuseLogs()}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loadingAbuseLogs ? 'animate-spin' : ''}`}
                    />
                    <span>{loadingAbuseLogs ? 'Actualizando...' : 'Actualizar'}</span>
                  </button>
                </div>
                {abuseLogs.length === 0 && duplicateBlockedAccounts.total === 0 ? (
                  <p className="text-zinc-600 py-2">
                    No se han detectado intentos de pruebas duplicadas.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {abuseLogs.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-amber-200 bg-white px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-mono font-bold uppercase text-amber-900">
                            {item.matchedField}: {item.matchedValue}
                          </span>{' '}
                          <span className="text-zinc-700">
                            · Intento de {item.attemptedEmail} ({item.accountType})
                          </span>
                        </div>
                        <span className="text-xs text-zinc-500">
                          {new Date(item.at).toLocaleString('es-PE')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Archivos Históricos de Garita */}
          <div className="rounded-2xl border border-zinc-200 overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setShowHistoryArchive((v) => !v)}
              className="min-h-[56px] w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-800 shrink-0">
                  <Stamp className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold text-zinc-950 truncate">
                    Archivos históricos de Garita (PDF y Excel sellados)
                  </span>
                  <span className="block text-xs text-zinc-600">
                    Manifiestos firmados y sellados de toda la flota
                  </span>
                </span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                <span className="font-mono text-xs font-bold text-amber-900 tabular-nums">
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
                  subtitle="Repositorio completo de manifiestos de garita firmados y sellados de todas las empresas."
                />
              </div>
            )}
          </div>

          {/* Registro de Auditoría */}
          <div className="rounded-2xl border border-zinc-200 overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setShowAuditPanel((v) => !v)}
              className="min-h-[56px] w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-800 shrink-0">
                  <History className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold text-zinc-950 truncate">
                    Registro de auditoría
                  </span>
                  <span className="block text-xs text-zinc-600">
                    Bitácora de aprobaciones, cambios de cupo y suspensiones
                  </span>
                </span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                <span className="font-mono text-xs font-bold text-zinc-700 tabular-nums">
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
                  <p className="text-sm text-zinc-600 text-center py-4">
                    Aún no hay eventos de auditoría registrados.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm space-y-0.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-extrabold text-zinc-900">
                            {log.accion}
                          </span>
                          <span className="text-xs text-zinc-500">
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
                          Objetivo: {log.objetivo} · Por:{' '}
                          <span className="font-mono">{log.quien}</span>
                        </div>
                        {log.detalle && <p className="text-zinc-600">{log.detalle}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Accesos a Ajustes y Automatización */}
          {onOpenTab && (
            <div className="rounded-2xl border border-zinc-200 overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="min-h-[52px] w-full px-4 py-3 flex items-center justify-between text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-50 transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Users className="h-4 w-4 text-zinc-600 shrink-0" />
                  <span>Accesos rápidos de plataforma (Ajustes y Make)</span>
                </span>
                {showAdvanced ? (
                  <ChevronUp className="h-4 w-4 text-zinc-500 shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-500 shrink-0" />
                )}
              </button>

              {showAdvanced && (
                <div className="border-t border-zinc-200 p-4 flex flex-wrap gap-2 bg-zinc-50/70">
                  <button
                    type="button"
                    onClick={() => onOpenTab('config')}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    <Settings className="h-4 w-4" />
                    <span>Ir a Ajustes y Planes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTab('make')}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    <Webhook className="h-4 w-4" />
                    <span>Automatización (Make / Webhook)</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <CreatorPaymentReviewModal
        pendingApprovalPago={pendingApprovalPago}
        previewComprobante={previewComprobante}
        companies={companies}
        driverLicenses={driverLicenses}
        platformSettings={platformSettings}
        busyPaymentId={busyPaymentId}
        isOnline={isOnline}
        onCloseApproval={() => setPendingApprovalPago(null)}
        onExecuteApprovePayment={handleExecuteApprovePayment}
        onClosePreview={() => setPreviewComprobante(null)}
      />

      <CreatorCompanyPreviewModal
        company={previewCompany}
        driverLicenses={driverLicenses}
        platformSettings={platformSettings}
        pricingPackages={pricingPackages}
        buses={buses}
        records={records}
        garitaSignatures={garitaSignatures}
        driverInvites={driverInvites}
        accessGrants={accessGrants}
        payments={payments}
        todayStr={todayStr}
        isOnline={isOnline}
        onClose={() => setPreviewCompanyId(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
