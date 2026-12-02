import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  Bus,
  Calculator,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  ImagePlus,
  Loader2,
  MessageCircle,
  Send,
  ShieldCheck,
  Trash2,
  TrendingDown,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BillingCalculationResult,
  BillingCycle,
  GatewayChargeResponse,
  PaymentGatewayProvider,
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
import {createPaymentReport, DEFAULT_PRICING_PACKAGES} from '../services/firebaseDb';
import {apiUrl} from '../utils/appUrls';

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
  onClose: () => void;
  onSubmitted: (pago: PaymentRequest) => void;
  onNotify: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

const PROVIDER_LABELS: Record<PaymentGatewayProvider, string> = {
  yape_directo: 'Yape Directo Automático',
  culqi: 'Culqi (Tarjetas / Yape)',
  niubiz: 'Niubiz (Visa / Mastercard)',
  kushki: 'Kushki Pagos',
};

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
  onClose,
  onSubmitted,
  onNotify,
}) => {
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
  const [submitting, setSubmitting] = useState(false);

  // Pasarela automática
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [gatewayCharge, setGatewayCharge] = useState<GatewayChargeResponse | null>(null);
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
    setGatewayCharge(null);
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
        err instanceof Error ? err.message : 'No se pudo enviar el reporte de pago.',
        'err'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartGatewayCheckout = async () => {
    if (monto <= 0) {
      onNotify('El monto actual es S/ 0.00 durante prueba gratis. Usa el botón de reporte manual.', 'info');
      return;
    }
    setGatewayBusy(true);
    try {
      const idToken = await user.getIdToken();
      const provider: PaymentGatewayProvider = platformSettings.gatewayProvider || 'yape_directo';
      const draftPagoId = `pago_${Date.now().toString(36)}`;
      const res = await fetch(apiUrl('/api/pagos/gateway/create'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          provider,
          pagoId: draftPagoId,
          operationType,
          cycle: effectiveCycle,
          effectiveEndsAtMs: effectiveEndsAtMs || Date.now(),
          inTrial,
          addBusesCount,
          currentTotalBuses: activeBusesCount,
          currentExtraBuses,
          extraBusesCount: tipo === 'empresa' ? extraBuses : 0,
          targetPkg: displayPlan,
          currentPkg: activeCurrentPlan,
          settings: platformSettings,
          customerName: usuarioNombre,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        charge?: GatewayChargeResponse;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.charge) {
        onNotify(data.error || 'No se pudo iniciar el cobro con la pasarela.', 'err');
        return;
      }
      setGatewayCharge(data.charge);
      onNotify(
        data.charge.message ||
          `Orden creada en ${PROVIDER_LABELS[provider]} (${data.charge.transactionId}).`,
        'info'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Sin conexión con la pasarela automática.',
        'err'
      );
    } finally {
      setGatewayBusy(false);
    }
  };

  const handleConfirmGatewayStatus = async () => {
    if (!gatewayCharge) return;
    setGatewayBusy(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(
        apiUrl(`/api/pagos/gateway/status/${encodeURIComponent(gatewayCharge.transactionId)}`),
        {headers: {Authorization: `Bearer ${idToken}`}}
      );
      const data = (await res.json()) as {
        ok?: boolean;
        status?: 'PENDING' | 'PAID' | 'FAILED' | 'REQUIRES_REVIEW';
        message?: string;
      };
      if (!res.ok) {
        onNotify(data.message || 'No se pudo consultar el estado del pago.', 'err');
        return;
      }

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
        monto: gatewayCharge.amountPen,
        comision: gatewayCharge.commissionPen,
        montoNeto: gatewayCharge.netPen,
        metodoPago: 'Pasarela',
        proveedor: gatewayCharge.provider,
        codigoOperacion: gatewayCharge.transactionId,
        codigoTransaccionExterna: gatewayCharge.transactionId,
        estadoInicial: data.status === 'REQUIRES_REVIEW' ? 'pendiente_revision' : 'pendiente',
        comprobante: `Pasarela ${PROVIDER_LABELS[gatewayCharge.provider]} · Estado: ${data.status || gatewayCharge.status}`,
        inicioPeriodoMs: effectiveCalc.inicioPeriodoMs,
        finPeriodoMs: effectiveCalc.finPeriodoMs,
      });
      onSubmitted(created);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error validando pago en pasarela.', 'err');
    } finally {
      setGatewayBusy(false);
    }
  };

  const showManualForm = platformSettings.manualPaymentEnabled !== false;
  const showGateway = Boolean(platformSettings.automaticGatewayEnabled);
  const quarterlyPct = getCycleDiscountPct('trimestral', platformSettings);
  const annualPct = getCycleDiscountPct('anual', platformSettings);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black">Ya pagué · Reportar o Pagar Plan</h3>
              <p className="text-[11px] text-slate-300">
                Renovación anticipada conserva tus días pagados · buses extra prorrateados.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmitManual} className="p-5 space-y-4 max-h-[84vh] overflow-y-auto">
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
                  className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-extrabold transition-colors ${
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
                  className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                    effectiveCycle === opt.id
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-extrabold">{opt.label}</div>
                  <div className="text-[11px] font-bold text-emerald-700">{opt.note}</div>
                </button>
              ))}
            </div>
          )}

          {/* Selección de Plan o Buses Adicionales */}
          {tipo === 'empresa' && operationType === 'buses_extra' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Plan actual base
                </label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-extrabold text-slate-900">
                  {displayPlan.name} ({displayPlan.includedBuses} buses incl.)
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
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
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-900 tabular-nums"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Plan solicitado
                </label>
                <select
                  value={selectedPlan.id}
                  onChange={(e) => setSelectedPkgId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900"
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
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 tabular-nums"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Cupo incluido
                  </label>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-800">
                    1 usuario (1 bus único)
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sugerencia de mejor plan si suma muchos extra */}
          {suggestion?.recommendedPackage && suggestion.monthlySavingsPen > 0 && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <TrendingDown className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="text-[11px] font-semibold">{suggestion.reason}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const rec = suggestion.recommendedPackage!;
                  setOperationType('mejora_plan');
                  setSelectedPkgId(rec.id);
                  setExtraBuses(0);
                }}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-[11px] font-extrabold text-white whitespace-nowrap"
              >
                Cambiar a {suggestion.recommendedPackage.name}
              </button>
            </div>
          )}

          {/* Resumen de cálculo transparente */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-slate-700">
                <p className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    {totalBuses} {totalBuses === 1 ? 'bus' : 'buses'} · {totalUsers}{' '}
                    {totalUsers === 1 ? 'usuario total' : 'usuarios totales'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">{effectiveCalc.summaryText}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] font-bold uppercase text-slate-500">A pagar hoy</p>
                <p className="text-xl font-black text-slate-900 tabular-nums">
                  S/ {monto.toFixed(2)}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1 font-semibold">
                <CalendarClock className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  Vigencia: {new Date(effectiveCalc.inicioPeriodoMs).toLocaleDateString('es-PE')} →{' '}
                  {new Date(effectiveCalc.finPeriodoMs).toLocaleDateString('es-PE')}
                </span>
              </span>
              <span className="font-bold text-slate-800 tabular-nums">
                Tu próxima renovación será S/ {effectiveCalc.nextRenewalCyclePen.toFixed(2)} (
                {getCycleLabel(effectiveCycle)})
              </span>
            </div>
          </div>

          {/* Sección Pasarela Automática si está habilitada */}
          {showGateway && monto > 0 && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-blue-950">
                  <ShieldCheck className="w-4 h-4 text-blue-700" />
                  <span>
                    Pago automático ({PROVIDER_LABELS[platformSettings.gatewayProvider || 'yape_directo']})
                  </span>
                </div>
                {gatewayCharge && (
                  <span className="rounded bg-blue-100 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-900">
                    {gatewayCharge.transactionId}
                  </span>
                )}
              </div>

              {!gatewayCharge ? (
                <button
                  type="button"
                  disabled={gatewayBusy}
                  onClick={() => void handleStartGatewayCheckout()}
                  className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-4 py-2 text-xs font-extrabold text-white shadow-xs"
                >
                  {gatewayBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CreditCard className="w-4 h-4" />
                  )}
                  <span>Pagar S/ {monto.toFixed(2)} con Pasarela</span>
                </button>
              ) : (
                <div className="space-y-2 text-xs text-blue-950">
                  <p className="text-[11px]">
                    Orden generada ({gatewayCharge.status}). Comisión:{' '}
                    <strong>S/ {gatewayCharge.commissionPen.toFixed(2)}</strong> · Neto:{' '}
                    <strong>S/ {gatewayCharge.netPen.toFixed(2)}</strong>.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {gatewayCharge.checkoutUrl && (
                      <a
                        href={gatewayCharge.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-blue-300 bg-white px-3 py-1.5 text-xs font-extrabold text-blue-900 hover:bg-blue-100"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir checkout</span>
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={gatewayBusy}
                      onClick={() => void handleConfirmGatewayStatus()}
                      className="min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-extrabold text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verificar y registrar pago</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sección Pago Manual (Yape / Plin / Transferencia) */}
          {showManualForm && (
            <>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-950 space-y-1">
                <p className="font-extrabold">
                  Datos del proveedor: {platformSettings.providerName || 'Proveedor KRONOS'}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                  {platformSettings.providerWhatsapp && (
                    <span>
                      Yape / Plin / WhatsApp: <strong>{platformSettings.providerWhatsapp}</strong>
                    </span>
                  )}
                  {platformSettings.providerEmail && (
                    <span>
                      Correo: <strong>{platformSettings.providerEmail}</strong>
                    </span>
                  )}
                </div>
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 mt-1 font-extrabold text-emerald-800 underline underline-offset-2"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Avisar también por WhatsApp
                  </a>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                  Método de pago utilizado
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Yape', 'Plin', 'Transferencia'] as PaymentMethod[]).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setMetodoPago(method)}
                      className={`rounded-xl px-3 py-2 text-xs font-extrabold border transition-colors ${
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
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Código de operación {monto > 0 ? '*' : '(opcional en prueba gratis)'}
                </label>
                <input
                  type="text"
                  required={monto > 0}
                  value={codigoOperacion}
                  onChange={(e) => setCodigoOperacion(e.target.value.toUpperCase())}
                  placeholder="Ej. 08451234 o OP-9921"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-extrabold tracking-wider text-slate-900 uppercase"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-slate-600">
                  Comprobante (captura opcional o referencia)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer">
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
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] font-bold text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                  />
                )}
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            {showManualForm && (
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {submitting ? 'Enviando...' : 'Enviar reporte de pago'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

export const PaymentHistoryList: React.FC<{payments: PaymentRequest[]}> = ({payments}) => {
  if (payments.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-xs font-extrabold text-slate-800">Historial de pagos reportados</p>
      <div className="space-y-2">
        {payments.slice(0, 8).map((p) => {
          const isApproved = p.estado === 'aprobado';
          const isRejected = p.estado === 'rechazado';
          const isReview = p.estado === 'pendiente_revision';
          return (
            <div
              key={p.id}
              className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                isApproved
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : isRejected
                  ? 'border-red-200 bg-red-50/70'
                  : isReview
                  ? 'border-orange-200 bg-orange-50/70'
                  : 'border-amber-200 bg-amber-50/70'
              }`}
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-slate-900">{p.plan_solicitado_nombre}</span>
                  <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                    S/ {p.monto.toFixed(2)} · {p.metodo_pago}
                  </span>
                  {p.ciclo && p.ciclo !== 'mensual' && (
                    <span className="text-[10px] font-extrabold uppercase bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-700">
                      {p.ciclo}
                    </span>
                  )}
                  <span className="text-[10px] font-mono bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 text-slate-700">
                    Op: {p.codigo_operacion}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  {p.fecha_reporte_ms
                    ? new Date(p.fecha_reporte_ms).toLocaleString('es-PE')
                    : 'Reciente'}
                  {p.tipo_operacion === 'buses_extra'
                    ? ` · +${p.buses_adicionales} bus(es) extra`
                    : p.buses_adicionales > 0
                    ? ` · +${p.buses_adicionales} bus(es) extra`
                    : ''}
                  {p.inicio_periodo_ms && p.fin_periodo_ms
                    ? ` · Periodo: ${new Date(p.inicio_periodo_ms).toLocaleDateString('es-PE')} - ${new Date(p.fin_periodo_ms).toLocaleDateString('es-PE')}`
                    : ''}
                  {p.comision !== undefined && p.comision > 0
                    ? ` · Comisión S/ ${p.comision.toFixed(2)}`
                    : ''}
                </p>
                {isRejected && p.motivo_rechazo && (
                  <p className="text-[11px] font-bold text-red-700">
                    Motivo de rechazo: {p.motivo_rechazo}
                  </p>
                )}
              </div>
              <span
                className={`inline-flex items-center gap-1 self-start sm:self-center px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase whitespace-nowrap ${
                  isApproved
                    ? 'bg-emerald-600 text-white'
                    : isRejected
                    ? 'bg-red-600 text-white'
                    : isReview
                    ? 'bg-orange-600 text-white'
                    : 'bg-amber-500 text-white'
                }`}
              >
                {isApproved ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : isRejected ? (
                  <XCircle className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                {p.estado === 'aprobado'
                  ? `Aprobado (${p.aprobado_por || 'manual'})`
                  : p.estado === 'rechazado'
                  ? 'Rechazado'
                  : isReview
                  ? 'En revisión'
                  : 'Pendiente'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
