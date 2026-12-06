import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  Calculator,
  CalendarClock,
  Check,
  Copy,
  CreditCard,
  ImagePlus,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  TrendingDown,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  BillingCalculationResult,
  BillingCycle,
  PaymentMethod,
  PaymentOperationType,
  PaymentRequest,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';
import {
  calcularCambioDePlan,
  calcularCobroBusesAdicionales,
  getCycleDiscountPct,
  getCycleLabel,
  sugerirMejorPlan,
} from '../services/billingMath';
import {formatLimaCutoffDateFull, getLimaYmd} from '../services/billingState';
import {createPaymentReport, DEFAULT_PRICING_PACKAGES} from '../services/firebaseDb';
import {apiUrl} from '../utils/appUrls';

export {PaymentHistoryList} from './PaymentHistoryList';

interface PaymentReportModalProps {
  open: boolean;
  user: User;
  usuarioNombre: string;
  empresaId?: string;
  tipo: 'chofer' | 'empresa';
  packages: PricingPackage[];
  initialPackage?: PricingPackage | null;
  currentPackage?: PricingPackage | null;
  initialExtraBuses?: number;
  initialOperationType?: PaymentOperationType;
  initialCycle?: BillingCycle;
  effectiveEndsAtMs?: number;
  inTrial?: boolean;
  activeBusesCount?: number;
  currentExtraBuses?: number;
  platformSettings: PlatformSettingsConfig;
  isOnline?: boolean;
  onClose: () => void;
  onSubmitted: (pago: PaymentRequest) => void;
  onNotify: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen inválido.'));
      img.onload = () => {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la captura.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        resolve(dataUrl.slice(0, 330000));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const PaymentReportModal: React.FC<PaymentReportModalProps> = ({
  open,
  user,
  usuarioNombre,
  empresaId,
  tipo,
  packages,
  initialPackage,
  currentPackage,
  initialExtraBuses = 0,
  initialOperationType = 'renovacion',
  initialCycle = 'mensual',
  effectiveEndsAtMs = 0,
  inTrial = false,
  activeBusesCount = 1,
  currentExtraBuses = 0,
  platformSettings,
  isOnline: externalIsOnline,
  onClose,
  onSubmitted,
  onNotify,
}) => {
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const goOnline = () => setBrowserOnline(true);
    const goOffline = () => setBrowserOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);
  const effectiveOnline = externalIsOnline ?? browserOnline;

  const roleTarget = tipo === 'empresa' ? 'empresa' : 'conductor';
  const availablePackages = useMemo(() => {
    const source = packages.length > 0 ? packages : DEFAULT_PRICING_PACKAGES;
    const filtered = source.filter((p) => p.active && p.target === roleTarget);
    return filtered.length > 0
      ? filtered
      : DEFAULT_PRICING_PACKAGES.filter((p) => p.target === roleTarget);
  }, [packages, roleTarget]);

  const [operationType, setOperationType] = useState<PaymentOperationType>(initialOperationType);
  const [cycle, setCycle] = useState<BillingCycle>(initialCycle);
  const [selectedPkgId, setSelectedPkgId] = useState<string>(
    initialPackage?.id || availablePackages[0]?.id || ''
  );
  const [extraBuses, setExtraBuses] = useState<number>(
    tipo === 'empresa' ? Math.max(0, initialExtraBuses) : 0
  );
  const [addBusesCount, setAddBusesCount] = useState<number>(1);
  const [metodoPago, setMetodoPago] = useState<PaymentMethod>('Yape');
  const [codigoOperacion, setCodigoOperacion] = useState('');
  const [comprobanteText, setComprobanteText] = useState('');
  const [comprobanteImage, setComprobanteImage] = useState('');
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverCalculation, setServerCalculation] = useState<BillingCalculationResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setOperationType(tipo === 'chofer' ? 'renovacion' : initialOperationType);
    setCycle(platformSettings.longPeriodsEnabled === false ? 'mensual' : initialCycle);
    setSelectedPkgId(initialPackage?.id || currentPackage?.id || availablePackages[0]?.id || '');
    setExtraBuses(tipo === 'empresa' ? Math.max(0, initialExtraBuses) : 0);
    setAddBusesCount(1);
    setCodigoOperacion('');
    setComprobanteText('');
    setComprobanteImage('');
    setServerCalculation(null);
  }, [
    open,
    tipo,
    initialOperationType,
    initialCycle,
    initialPackage?.id,
    currentPackage?.id,
    availablePackages,
    initialExtraBuses,
    platformSettings.longPeriodsEnabled,
  ]);

  const selectedPlan =
    availablePackages.find((p) => p.id === selectedPkgId) || availablePackages[0] || null;
  const activeCurrentPlan =
    currentPackage ||
    availablePackages.find((p) => p.id === selectedPkgId) ||
    availablePackages[0] ||
    null;

  const effectiveCycle: BillingCycle =
    platformSettings.longPeriodsEnabled === false ? 'mensual' : cycle;

  const localCalculation = useMemo<BillingCalculationResult | null>(() => {
    if (!selectedPlan) return null;
    if (tipo === 'empresa' && operationType === 'buses_extra') {
      const basePlan = activeCurrentPlan || selectedPlan;
      return calcularCobroBusesAdicionales({
        effectiveEndsAtMs: effectiveEndsAtMs || Date.now(),
        inTrial,
        addBusesCount: Math.max(1, addBusesCount),
        currentTotalBuses: Math.max(1, activeBusesCount || basePlan.includedBuses),
        currentExtraBuses: Math.max(0, currentExtraBuses),
        basePlanPricePen: basePlan.pricePen,
        extraBusFeePen: Number(
          platformSettings.extraBusFeePen ?? basePlan.extraBusFeePen ?? 5
        ),
        minOperationFeePen: Number(platformSettings.minOperationFeePen ?? 2),
        billingPeriodDays: Number(platformSettings.billingPeriodDays ?? 30),
        cycle: effectiveCycle,
        settings: platformSettings,
      });
    }
    return calcularCambioDePlan({
      currentEndsAtMs: effectiveEndsAtMs || Date.now(),
      inTrial,
      operationType,
      targetPkg: selectedPlan,
      currentPkg: activeCurrentPlan,
      extraBusesCount: tipo === 'empresa' ? extraBuses : 0,
      billingPeriodDays: Number(
        platformSettings.billingPeriodDays ?? selectedPlan.billingDays ?? 30
      ),
      cycle: effectiveCycle,
      settings: platformSettings,
    });
  }, [
    selectedPlan,
    activeCurrentPlan,
    tipo,
    operationType,
    effectiveEndsAtMs,
    inTrial,
    addBusesCount,
    activeBusesCount,
    currentExtraBuses,
    extraBuses,
    effectiveCycle,
    platformSettings,
  ]);

  // Validación autoritativa opcional contra el backend
  useEffect(() => {
    if (!open || !selectedPlan) return;
    let cancelled = false;
    const syncCalc = async () => {
      try {
        const idToken = await user.getIdToken().catch(() => '');
        if (!idToken || cancelled) return;
        const res = await fetch(apiUrl('/api/pagos/calcular'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            operationType,
            cycle: effectiveCycle,
            effectiveEndsAtMs: effectiveEndsAtMs || Date.now(),
            inTrial,
            addBusesCount,
            currentTotalBuses: activeBusesCount,
            currentExtraBuses,
            extraBusesCount: tipo === 'empresa' ? extraBuses : 0,
            targetPkg: selectedPlan,
            currentPkg: activeCurrentPlan,
            packages: availablePackages,
            settings: platformSettings,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          calculation?: BillingCalculationResult;
        };
        if (!cancelled && data.ok && data.calculation) {
          setServerCalculation(data.calculation);
        }
      } catch {
        // Offline o sin respuesta: se usa localCalculation
      }
    };
    void syncCalc();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    user,
    selectedPlan,
    activeCurrentPlan,
    operationType,
    effectiveCycle,
    effectiveEndsAtMs,
    inTrial,
    addBusesCount,
    activeBusesCount,
    currentExtraBuses,
    extraBuses,
    tipo,
    availablePackages,
    platformSettings,
  ]);

  const effectiveCalc = serverCalculation || localCalculation;

  const suggestion = useMemo(() => {
    if (tipo !== 'empresa' || !selectedPlan) return null;
    const targetBuses =
      operationType === 'buses_extra'
        ? (activeCurrentPlan?.includedBuses || selectedPlan.includedBuses) +
          currentExtraBuses +
          addBusesCount
        : selectedPlan.includedBuses + extraBuses;
    const res = sugerirMejorPlan({
      target: 'empresa',
      currentPackageId:
        operationType === 'buses_extra' ? activeCurrentPlan?.id : selectedPlan.id,
      desiredTotalBuses: targetBuses,
      packages: availablePackages,
      extraBusFeePen: Number(platformSettings.extraBusFeePen ?? 5),
    });
    return res.recommendedPackage ? res : null;
  }, [
    tipo,
    selectedPlan,
    activeCurrentPlan,
    operationType,
    currentExtraBuses,
    addBusesCount,
    extraBuses,
    availablePackages,
    platformSettings.extraBusFeePen,
  ]);

  if (!open || !selectedPlan || !effectiveCalc) return null;

  const extraFee =
    tipo === 'empresa'
      ? Number(platformSettings.extraBusFeePen ?? selectedPlan.extraBusFeePen ?? 5)
      : 0;
  const displayPlan =
    tipo === 'empresa' && operationType === 'buses_extra' && activeCurrentPlan
      ? activeCurrentPlan
      : selectedPlan;

  const totalBuses =
    tipo === 'empresa'
      ? operationType === 'buses_extra'
        ? displayPlan.includedBuses + currentExtraBuses + addBusesCount
        : displayPlan.includedBuses + extraBuses
      : 1;
  const totalUsers = tipo === 'empresa' ? totalBuses + 1 : 1;
  const monto = effectiveCalc.totalToPayNowPen;

  const whatsappDigits = (platformSettings.providerWhatsapp || '').replace(/\D/g, '');
  const waHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits.startsWith('51') ? whatsappDigits : `51${whatsappDigits}`}?text=${encodeURIComponent(
        `Hola ${platformSettings.providerName || 'KRONOS'}, acabo de reportar mi pago de S/ ${monto.toFixed(
          2
        )} (${metodoPago} · ${operationType}) por ${displayPlan.name}. Cuenta: ${user.email || usuarioNombre}.`
      )}`
    : undefined;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressReceiptImage(file);
      setComprobanteImage(dataUrl);
      onNotify('Captura del comprobante adjuntada.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo cargar la imagen.', 'err');
    }
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveOnline) {
      onNotify(
        'Sin señal de internet: guarda tu código de operación y envía el reporte cuando vuelva la conexión.',
        'err'
      );
      return;
    }
    if (monto > 0 && !codigoOperacion.trim()) {
      onNotify('Ingresa el código o número de operación del pago.', 'err');
      return;
    }
    const finalOpCode =
      codigoOperacion.trim() || `TRIAL-${Date.now().toString(36).toUpperCase()}`;
    setSubmitting(true);
    try {
      const created = await createPaymentReport({
        user,
        usuarioNombre,
        empresaId: tipo === 'empresa' ? empresaId : undefined,
        tipo,
        tipoOperacion: operationType,
        ciclo: effectiveCycle,
        diasProrrateados: effectiveCalc.proratedDays,
        plan: displayPlan,
        busesAdicionales:
          tipo === 'empresa'
            ? operationType === 'buses_extra'
              ? addBusesCount
              : extraBuses
            : 0,
        monto,
        metodoPago,
        proveedor: 'manual',
        codigoOperacion: finalOpCode,
        comprobante: comprobanteImage || comprobanteText.trim() || undefined,
        inicioPeriodoMs: effectiveCalc.inicioPeriodoMs,
        finPeriodoMs: effectiveCalc.finPeriodoMs,
      });
      onSubmitted(created);
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar el reporte de pago. Revisa tu conexión e inténtalo nuevamente.',
        'err'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const quarterlyPct = getCycleDiscountPct('trimestral', platformSettings);
  const annualPct = getCycleDiscountPct('anual', platformSettings);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black">Ya pagué · Reportar Pago</h3>
              <p className="text-xs text-slate-300">
                Renovación anticipada conserva tus días pagados · buses extra prorrateados.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmitManual} className="p-5 space-y-4 max-h-[84vh] overflow-y-auto">
          {!effectiveOnline && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm text-amber-950">
              <WifiOff className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">Sin señal de internet</p>
                <p className="text-xs sm:text-sm text-amber-900">
                  Necesitas conexión para enviar el reporte de pago. Guarda tu captura y código, y envíalo apenas tengas señal.
                </p>
              </div>
            </div>
          )}

          {/* Selector de operación para Empresa */}
          {tipo === 'empresa' && (
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1">
              {(
                [
                  {id: 'renovacion', label: 'Renovar plan'},
                  {id: 'buses_extra', label: 'Agregar buses'},
                  {id: 'mejora_plan', label: 'Mejorar plan'},
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOperationType(tab.id)}
                  className={`min-h-[44px] rounded-lg px-2 py-2 text-xs sm:text-sm font-extrabold transition-colors ${
                    operationType === tab.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {/* Selector de Ciclo si aplica */}
          {operationType !== 'buses_extra' && platformSettings.longPeriodsEnabled !== false && (
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  {id: 'mensual', label: 'Mensual', note: '1 mes'},
                  {
                    id: 'trimestral',
                    label: 'Trimestral',
                    note: quarterlyPct > 0 ? `-${quarterlyPct}%` : '3 meses',
                  },
                  {
                    id: 'anual',
                    label: 'Anual',
                    note: annualPct > 0 ? `-${annualPct}%` : '12 meses',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCycle(opt.id)}
                  className={`min-h-[54px] rounded-xl border px-3 py-2 text-left transition-colors ${
                    effectiveCycle === opt.id
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-extrabold">{opt.label}</div>
                  <div className="text-xs font-bold text-emerald-700">{opt.note}</div>
                </button>
              ))}
            </div>
          )}

          {/* Selección de Plan o Buses Adicionales */}
          {tipo === 'empresa' && operationType === 'buses_extra' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1">
                  Plan actual base
                </label>
                <div className="min-h-[48px] flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-extrabold text-slate-900">
                  {displayPlan.name} ({displayPlan.includedBuses} buses incl.)
                </div>
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1">
                  Cantidad de buses a agregar (+S/ {extraFee.toFixed(2)}/mes c/u)
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={addBusesCount}
                  onChange={(e) =>
                    setAddBusesCount(Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1))))
                  }
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-black text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1">
                  Plan solicitado
                </label>
                <select
                  value={selectedPlan.id}
                  onChange={(e) => setSelectedPkgId(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  {availablePackages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.name} · {pkg.includedBuses}b (S/ {pkg.pricePen.toFixed(2)}/mes)
                    </option>
                  ))}
                </select>
              </div>

              {tipo === 'empresa' ? (
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1">
                    Buses adicionales (S/ {extraFee.toFixed(2)}/mes c/u)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={extraBuses}
                    onChange={(e) =>
                      setExtraBuses(Math.max(0, Math.round(Number(e.target.value) || 0)))
                    }
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1">
                    Cupo incluido
                  </label>
                  <div className="min-h-[48px] flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-800">
                    1 usuario (1 bus único)
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sugerencia de mejor plan si suma muchos extra */}
          {suggestion?.recommendedPackage && suggestion.monthlySavingsPen > 0 && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-950">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <TrendingDown className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="font-semibold">{suggestion.reason}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const rec = suggestion.recommendedPackage!;
                  setOperationType('mejora_plan');
                  setSelectedPkgId(rec.id);
                  setExtraBuses(0);
                }}
                className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-white whitespace-nowrap"
              >
                Cambiar a {suggestion.recommendedPackage.name}
              </button>
            </div>
          )}

          {/* Resumen de cálculo transparente */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs sm:text-sm text-slate-700">
                <p className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-emerald-700" />
                  <span>
                    {totalBuses} {totalBuses === 1 ? 'bus' : 'buses'} · {totalUsers}{' '}
                    {totalUsers === 1 ? 'usuario total' : 'usuarios totales'}
                  </span>
                </p>
                <p className="text-xs text-slate-600 mt-0.5">{effectiveCalc.summaryText}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs font-bold uppercase text-slate-500">A pagar hoy</p>
                <p className="text-xl font-black text-slate-900 tabular-nums">
                  S/ {monto.toFixed(2)}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                <CalendarClock className="w-4 h-4 text-slate-500" />
                <span>
                  Vigencia: {formatLimaCutoffDateFull(getLimaYmd(effectiveCalc.inicioPeriodoMs))} →{' '}
                  {formatLimaCutoffDateFull(getLimaYmd(effectiveCalc.finPeriodoMs))}
                </span>
              </span>
              <span className="font-bold text-slate-800 tabular-nums">
                Tu próxima renovación será S/ {effectiveCalc.nextRenewalCyclePen.toFixed(2)} (
                {getCycleLabel(effectiveCycle)})
              </span>
            </div>
          </div>

          {/* Sección Pago Manual (Yape / Plin / Transferencia) */}
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs sm:text-sm text-emerald-950 space-y-2">
                <p className="font-extrabold">
                  Datos del proveedor: {platformSettings.providerName || 'Proveedor KRONOS'}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {platformSettings.providerWhatsapp && (
                      <span>
                        Yape / Plin:{' '}
                        <strong className="font-mono text-sm">
                          {platformSettings.providerWhatsapp}
                        </strong>
                      </span>
                    )}
                    {platformSettings.providerEmail && (
                      <span>
                        Correo: <strong className="font-mono">{platformSettings.providerEmail}</strong>
                      </span>
                    )}
                  </div>
                  {platformSettings.providerWhatsapp && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            platformSettings.providerWhatsapp || ''
                          );
                          setCopiedPhone(true);
                          setTimeout(() => setCopiedPhone(false), 2000);
                        } catch {
                          // ignore clipboard errors
                        }
                      }}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100 shrink-0"
                    >
                      {copiedPhone ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedPhone ? 'Copiado' : 'Copiar número'}</span>
                    </button>
                  )}
                </div>
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-1.5 font-extrabold text-emerald-800 underline underline-offset-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Avisar o pedir cuenta CCI por WhatsApp</span>
                  </a>
                )}
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">
                  Método de pago utilizado
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Yape', 'Plin', 'Transferencia'] as PaymentMethod[]).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setMetodoPago(method)}
                      className={`min-h-[44px] rounded-xl px-3 py-2 text-xs sm:text-sm font-extrabold border transition-colors ${
                        metodoPago === method
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1">
                  Código de operación {monto > 0 ? '*' : '(opcional en prueba gratis)'}
                </label>
                <input
                  type="text"
                  required={monto > 0}
                  value={codigoOperacion}
                  onChange={(e) => setCodigoOperacion(e.target.value.toUpperCase())}
                  placeholder="Ej. 08451234 o OP-9921"
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-extrabold tracking-wider text-slate-900 uppercase focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs sm:text-sm font-bold text-slate-700">
                  Comprobante (captura opcional o referencia)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-sm font-bold text-slate-700 cursor-pointer">
                    <ImagePlus className="w-4 h-4 text-emerald-600" />
                    Adjuntar captura
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                  {comprobanteImage && (
                    <button
                      type="button"
                      onClick={() => setComprobanteImage('')}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-bold text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="w-4 h-4" />
                      Quitar imagen
                    </button>
                  )}
                </div>
                {comprobanteImage ? (
                  <img
                    src={comprobanteImage}
                    alt="Vista previa del comprobante"
                    className="max-h-36 rounded-xl border border-slate-200 object-contain bg-slate-50"
                  />
                ) : (
                  <input
                    type="text"
                    value={comprobanteText}
                    onChange={(e) => setComprobanteText(e.target.value)}
                    placeholder="Opcional: titular de cuenta o nota del pago"
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-emerald-600 focus:outline-none"
                  />
                )}
              </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !effectiveOnline}
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-5 py-2 text-sm font-extrabold text-white shadow-sm"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {submitting ? 'Enviando...' : 'Enviar reporte de pago'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
