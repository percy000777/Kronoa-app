import React, {useEffect, useState} from 'react';
import {ChevronDown, ChevronUp, Edit3, Plus, RefreshCw, Trash2} from 'lucide-react';
import {
  assignPackageToCompany,
  assignPackageToDriver,
  computePackageBillingSummary,
  deletePricingPackage,
  savePlatformSettings,
  seedDefaultPricingPackages,
  upsertPricingPackage,
} from '../services/firebaseDb';
import type {
  BusUnit,
  CompanyLicense,
  DriverLicense,
  PackageTarget,
  PaymentGatewayProvider,
  PendingConfirmation,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';

interface ConfigPricingCatalogSectionProps {
  adminEmail: string;
  isOnline: boolean;
  activeCatalog: PricingPackage[];
  platformSettings: PlatformSettingsConfig;
  companies: CompanyLicense[];
  directDriverLicenses: DriverLicense[];
  buses: BusUnit[];
  onDispatchAutomation?: (
    event: string,
    payload: Record<string, unknown>,
    silentIfUnconfigured?: boolean
  ) => Promise<{delivered: boolean; error?: string; httpStatus?: number}>;
  onRequestConfirm?: (confirm: PendingConfirmation) => void;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigPricingCatalogSection: React.FC<ConfigPricingCatalogSectionProps> = ({
  adminEmail,
  isOnline,
  activeCatalog,
  platformSettings,
  companies,
  directDriverLicenses,
  buses,
  onDispatchAutomation,
  onRequestConfirm,
  onNotify,
}) => {
  const [driverFeeInput, setDriverFeeInput] = useState(
    String(platformSettings.driverMonthlyFeePen ?? 10)
  );
  const [extraBusFeeInput, setExtraBusFeeInput] = useState(
    String(platformSettings.extraBusFeePen ?? 5)
  );
  const [minOpFeeInput, setMinOpFeeInput] = useState(
    String(platformSettings.minOperationFeePen ?? 2)
  );
  const [billingPeriodDaysInput, setBillingPeriodDaysInput] = useState(
    String(platformSettings.billingPeriodDays ?? 30)
  );
  const [trialDaysInput, setTrialDaysInput] = useState(String(platformSettings.trialDays ?? 7));
  const [alertDaysInput, setAlertDaysInput] = useState(
    String(platformSettings.alertDaysBefore ?? 3)
  );
  const [longPeriodsEnabledInput, setLongPeriodsEnabledInput] = useState(
    platformSettings.longPeriodsEnabled !== false
  );
  const [quarterlyDiscountInput, setQuarterlyDiscountInput] = useState(
    String(platformSettings.quarterlyDiscountPct ?? 10)
  );
  const [annualDiscountInput, setAnnualDiscountInput] = useState(
    String(platformSettings.annualDiscountPct ?? 20)
  );
  const [autoBillOnBusAdd, setAutoBillOnBusAdd] = useState(
    platformSettings.autoBillOnBusAdd !== false
  );
  const [autoGatewayEnabledInput, setAutoGatewayEnabledInput] = useState(
    Boolean(platformSettings.automaticGatewayEnabled)
  );
  const [manualPaymentEnabledInput, setManualPaymentEnabledInput] = useState(
    platformSettings.manualPaymentEnabled !== false
  );
  const [autoActivationEnabledInput, setAutoActivationEnabledInput] = useState(
    Boolean(platformSettings.autoActivationEnabled)
  );
  const [gatewayProviderInput, setGatewayProviderInput] = useState<PaymentGatewayProvider>(
    platformSettings.gatewayProvider || 'yape_directo'
  );
  const [savingGlobalRates, setSavingGlobalRates] = useState(false);

  const [showAdvancedGateways, setShowAdvancedGateways] = useState(false);
  const [showLiveAssignments, setShowLiveAssignments] = useState(false);

  // Formulario Crear / Editar Paquete
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgName, setPkgName] = useState('');
  const [pkgTarget, setPkgTarget] = useState<PackageTarget>('empresa');
  const [pkgPricePen, setPkgPricePen] = useState('30');
  const [pkgIncludedBuses, setPkgIncludedBuses] = useState('3');
  const [pkgExtraBusFeePen, setPkgExtraBusFeePen] = useState('5');
  const [pkgBillingDays, setPkgBillingDays] = useState('30');
  const [pkgAutomationCode, setPkgAutomationCode] = useState('');
  const [pkgDescription, setPkgDescription] = useState('');
  const [pkgActive, setPkgActive] = useState(true);
  const [pkgIsPopular, setPkgIsPopular] = useState(false);
  const [savingPkg, setSavingPkg] = useState(false);
  const [seedingPkgs, setSeedingPkgs] = useState(false);

  // Asignación rápida de paquetes
  const [companyPkgSelection, setCompanyPkgSelection] = useState<Record<string, string>>({});
  const [driverPkgSelection, setDriverPkgSelection] = useState<Record<string, string>>({});
  const [assigningId, setAssigningId] = useState<string | null>(null);

  useEffect(() => {
    setDriverFeeInput(String(platformSettings.driverMonthlyFeePen ?? 10));
    setExtraBusFeeInput(String(platformSettings.extraBusFeePen ?? 5));
    setMinOpFeeInput(String(platformSettings.minOperationFeePen ?? 2));
    setBillingPeriodDaysInput(String(platformSettings.billingPeriodDays ?? 30));
    setTrialDaysInput(String(platformSettings.trialDays ?? 7));
    setAlertDaysInput(String(platformSettings.alertDaysBefore ?? 3));
    setLongPeriodsEnabledInput(platformSettings.longPeriodsEnabled !== false);
    setQuarterlyDiscountInput(String(platformSettings.quarterlyDiscountPct ?? 10));
    setAnnualDiscountInput(String(platformSettings.annualDiscountPct ?? 20));
    setAutoBillOnBusAdd(platformSettings.autoBillOnBusAdd !== false);
    setAutoGatewayEnabledInput(Boolean(platformSettings.automaticGatewayEnabled));
    setManualPaymentEnabledInput(platformSettings.manualPaymentEnabled !== false);
    setAutoActivationEnabledInput(Boolean(platformSettings.autoActivationEnabled));
    setGatewayProviderInput(platformSettings.gatewayProvider || 'yape_directo');
  }, [platformSettings]);

  const handleSaveGlobalRates = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGlobalRates(true);
    try {
      const nextDriverFee = Math.max(0, Number(driverFeeInput) || 10);
      const nextExtraBusFee = Math.max(0, Number(extraBusFeeInput) || 5);
      const nextMinOpFee = Math.max(0, Number(minOpFeeInput) || 2);
      const nextBillingPeriodDays = Math.max(
        1,
        Math.min(365, Math.round(Number(billingPeriodDaysInput) || 30))
      );
      const nextTrialDays = Math.max(1, Math.min(365, Math.round(Number(trialDaysInput) || 7)));
      const nextAlertDays = Math.max(1, Math.min(29, Math.round(Number(alertDaysInput) || 3)));
      const nextQuarterlyDiscount = Math.max(0, Math.min(80, Number(quarterlyDiscountInput) || 0));
      const nextAnnualDiscount = Math.max(0, Math.min(80, Number(annualDiscountInput) || 0));

      if (!autoGatewayEnabledInput && !manualPaymentEnabledInput) {
        onNotify?.('Debes mantener al menos un método de pago activo (manual o pasarela).', 'err');
        setSavingGlobalRates(false);
        return;
      }

      await savePlatformSettings(adminEmail, {
        ...platformSettings,
        trialDays: nextTrialDays,
        alertDaysBefore: nextAlertDays,
        driverMonthlyFeePen: nextDriverFee,
        extraBusFeePen: nextExtraBusFee,
        minOperationFeePen: nextMinOpFee,
        billingPeriodDays: nextBillingPeriodDays,
        longPeriodsEnabled: longPeriodsEnabledInput,
        quarterlyDiscountPct: nextQuarterlyDiscount,
        annualDiscountPct: nextAnnualDiscount,
        autoBillOnBusAdd,
        automaticGatewayEnabled: autoGatewayEnabledInput,
        manualPaymentEnabled: manualPaymentEnabledInput,
        autoActivationEnabled: autoActivationEnabledInput,
        gatewayProvider: gatewayProviderInput,
      });
      onNotify?.('Tarifas globales, descuentos y pasarela guardados.', 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudieron guardar las tarifas.',
        'err'
      );
    } finally {
      setSavingGlobalRates(false);
    }
  };

  const handleSeedDefaultPackages = async () => {
    setSeedingPkgs(true);
    try {
      await seedDefaultPricingPackages(adminEmail);
      onNotify?.(
        'Paquetes base cargados: Conductor S/ 10 · Planes Empresa S/ 30 a S/ 180 (+S/ 5 adicional).',
        'ok'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudieron cargar los paquetes base.',
        'err'
      );
    } finally {
      setSeedingPkgs(false);
    }
  };

  const handleEditPackage = (pkg: PricingPackage) => {
    setEditingPkgId(pkg.id);
    setPkgName(pkg.name);
    setPkgTarget(pkg.target);
    setPkgPricePen(String(pkg.pricePen));
    setPkgIncludedBuses(String(pkg.includedBuses));
    setPkgExtraBusFeePen(String(pkg.extraBusFeePen));
    setPkgBillingDays(String(pkg.billingDays || 30));
    setPkgAutomationCode(pkg.automationCode || pkg.id.toUpperCase());
    setPkgDescription(pkg.description || '');
    setPkgActive(pkg.active);
    setPkgIsPopular(Boolean(pkg.isPopular));
  };

  const resetPackageForm = () => {
    setEditingPkgId(null);
    setPkgName('');
    setPkgTarget('empresa');
    setPkgPricePen('30');
    setPkgIncludedBuses('3');
    setPkgExtraBusFeePen(String(platformSettings.extraBusFeePen ?? 5));
    setPkgBillingDays(String(platformSettings.billingPeriodDays ?? 30));
    setPkgAutomationCode('');
    setPkgDescription('');
    setPkgActive(true);
    setPkgIsPopular(false);
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgName.trim()) {
      onNotify?.('Ingresa el nombre del paquete.', 'err');
      return;
    }
    setSavingPkg(true);
    try {
      const targetId =
        editingPkgId ||
        `pkg_${pkgTarget}_${pkgName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .slice(0, 24)}_${Date.now().toString(36).slice(-4)}`;

      await upsertPricingPackage(adminEmail, {
        id: targetId,
        name: pkgName.trim(),
        target: pkgTarget,
        pricePen: Math.max(0, Number(pkgPricePen) || 0),
        includedBuses:
          pkgTarget === 'conductor' ? 1 : Math.max(1, Math.round(Number(pkgIncludedBuses) || 1)),
        extraBusFeePen:
          pkgTarget === 'conductor' ? 0 : Math.max(0, Number(pkgExtraBusFeePen) || 0),
        billingDays: Math.max(1, Math.round(Number(pkgBillingDays) || 30)),
        active: pkgActive,
        isPopular: pkgTarget === 'empresa' ? pkgIsPopular : false,
        automationCode: pkgAutomationCode.trim() || undefined,
        description: pkgDescription.trim() || undefined,
        sortOrder: editingPkgId
          ? activeCatalog.find((p) => p.id === editingPkgId)?.sortOrder ?? 10
          : activeCatalog.length + 1,
      });
      onNotify?.(
        editingPkgId ? `Paquete "${pkgName.trim()}" actualizado.` : `Paquete "${pkgName.trim()}" creado.`,
        'ok'
      );
      resetPackageForm();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo guardar el paquete.', 'err');
    } finally {
      setSavingPkg(false);
    }
  };

  const handleDeletePackage = (pkg: PricingPackage) => {
    const executeDelete = async () => {
      try {
        await deletePricingPackage(pkg.id);
        if (editingPkgId === pkg.id) resetPackageForm();
        onNotify?.(`Paquete "${pkg.name}" eliminado.`, 'info');
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'No se pudo eliminar el paquete.', 'err');
      }
    };
    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Eliminar paquete ${pkg.name}`,
        description:
          'Los clientes actuales conservarán su tarifa asignada hasta que les asignes otro paquete.',
        confirmLabel: 'Eliminar Paquete',
        destructive: true,
        onConfirm: executeDelete,
      });
    } else {
      void executeDelete();
    }
  };

  const handleAssignCompanyPkg = async (company: CompanyLicense) => {
    const selectedId =
      companyPkgSelection[company.id] ||
      company.packageId ||
      activeCatalog.find((p) => p.target === 'empresa' && p.active)?.id ||
      'pkg_empresa_basico';
    const pkg = activeCatalog.find((p) => p.id === selectedId);
    if (!pkg) return;

    setAssigningId(company.id);
    try {
      await assignPackageToCompany(company.id, pkg);
      onNotify?.(`Paquete "${pkg.name}" asignado a ${company.companyName}.`, 'ok');
      if (onDispatchAutomation && isOnline) {
        onDispatchAutomation(
          'package_assigned',
          {
            targetType: 'empresa',
            targetId: company.id,
            targetName: company.companyName,
            ownerEmail: company.ownerEmail,
            packageId: pkg.id,
            packageName: pkg.name,
            automationCode: pkg.automationCode || pkg.id.toUpperCase(),
            pricePen: pkg.pricePen,
            includedBuses: pkg.includedBuses,
            extraBusFeePen: pkg.extraBusFeePen,
          },
          true
        ).catch(() => {});
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo asignar el paquete.', 'err');
    } finally {
      setAssigningId(null);
    }
  };

  const handleAssignDriverPkg = async (driver: DriverLicense) => {
    const selectedId =
      driverPkgSelection[driver.uid] ||
      driver.packageId ||
      activeCatalog.find((p) => p.target === 'conductor' && p.active)?.id ||
      'pkg_conductor_1';
    const pkg = activeCatalog.find((p) => p.id === selectedId);
    if (!pkg) return;

    setAssigningId(driver.uid);
    try {
      await assignPackageToDriver(driver.uid, pkg);
      onNotify?.(`Paquete "${pkg.name}" asignado a ${driver.displayName}.`, 'ok');
      if (onDispatchAutomation && isOnline) {
        onDispatchAutomation(
          'package_assigned',
          {
            targetType: 'conductor',
            targetId: driver.uid,
            targetName: driver.displayName,
            email: driver.email,
            packageId: pkg.id,
            packageName: pkg.name,
            automationCode: pkg.automationCode || pkg.id.toUpperCase(),
            pricePen: pkg.pricePen,
            includedBuses: pkg.includedBuses,
            extraBusFeePen: 0,
          },
          true
        ).catch(() => {});
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo asignar el paquete.', 'err');
    } finally {
      setAssigningId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Tarifas Base y Reglas Globales */}
      <form
        onSubmit={handleSaveGlobalRates}
        className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-zinc-950">
              Tarifas Base y Días de Prueba
            </h2>
            <p className="text-sm text-zinc-600">
              Todos los precios y días de vigencia se actualizan al instante para tus clientes.
            </p>
          </div>
          <button
            type="button"
            disabled={seedingPkgs || !isOnline}
            onClick={handleSeedDefaultPackages}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-zinc-50 px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${seedingPkgs ? 'animate-spin' : ''}`} />
            <span>Cargar Paquetes Base</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Conductor (S/)</span>
            <input
              type="number"
              step="0.50"
              min="0"
              value={driverFeeInput}
              onChange={(e) => setDriverFeeInput(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Bus Extra (S/)</span>
            <input
              type="number"
              step="0.50"
              min="0"
              value={extraBusFeeInput}
              onChange={(e) => setExtraBusFeeInput(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Mínimo Op. (S/)</span>
            <input
              type="number"
              step="0.50"
              min="0"
              value={minOpFeeInput}
              onChange={(e) => setMinOpFeeInput(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Período (Días)</span>
            <input
              type="number"
              min="1"
              max="365"
              value={billingPeriodDaysInput}
              onChange={(e) => setBillingPeriodDaysInput(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Prueba (Días)</span>
            <input
              type="number"
              min="1"
              max="365"
              value={trialDaysInput}
              onChange={(e) => setTrialDaysInput(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Aviso Venc. (d)</span>
            <input
              type="number"
              min="1"
              max="29"
              value={alertDaysInput}
              onChange={(e) => setAlertDaysInput(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvancedGateways((v) => !v)}
          className="min-h-[44px] w-full flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
        >
          <span>Más opciones (Descuentos Trimestral/Anual y Pasarela)</span>
          {showAdvancedGateways ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>

        {showAdvancedGateways && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-zinc-900">
                    Ciclos Largos y Descuentos
                  </span>
                  <label className="inline-flex items-center gap-2 text-sm font-bold text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={longPeriodsEnabledInput}
                      onChange={(e) => setLongPeriodsEnabledInput(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <span>Habilitar Trimestral / Anual</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="text-sm font-bold text-zinc-700">Dcto Trimestral (%)</span>
                    <input
                      type="number"
                      min="0"
                      max="80"
                      step="1"
                      value={quarterlyDiscountInput}
                      onChange={(e) => setQuarterlyDiscountInput(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-sm font-bold text-zinc-700">Dcto Anual (%)</span>
                    <input
                      type="number"
                      min="0"
                      max="80"
                      step="1"
                      value={annualDiscountInput}
                      onChange={(e) => setAnnualDiscountInput(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm font-bold text-zinc-950"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2.5">
                <div className="text-sm font-extrabold text-zinc-900">
                  Pasarela y Activación
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  <label className="inline-flex items-center gap-2 font-semibold text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoGatewayEnabledInput}
                      onChange={(e) => setAutoGatewayEnabledInput(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <span>Pago automático</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manualPaymentEnabledInput}
                      onChange={(e) => setManualPaymentEnabledInput(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <span>Pago manual (Yape/Plin)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoActivationEnabledInput}
                      onChange={(e) => setAutoActivationEnabledInput(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <span>Activación automática</span>
                  </label>
                  <select
                    value={gatewayProviderInput}
                    onChange={(e) =>
                      setGatewayProviderInput(e.target.value as PaymentGatewayProvider)
                    }
                    className="min-h-[40px] w-full rounded-lg border border-zinc-300 bg-white px-2.5 text-sm font-bold text-zinc-900"
                  >
                    <option value="yape_directo">Proveedor: Yape Directo</option>
                    <option value="culqi">Proveedor: Culqi</option>
                    <option value="niubiz">Proveedor: Niubiz</option>
                    <option value="kushki">Proveedor: Kushki</option>
                  </select>
                </div>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-800 cursor-pointer">
              <input
                type="checkbox"
                checked={autoBillOnBusAdd}
                onChange={(e) => setAutoBillOnBusAdd(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300"
              />
              <span>Emitir aviso automático al agregar un bus adicional en una empresa</span>
            </label>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={savingGlobalRates || !isOnline}
            className="min-h-[48px] w-full sm:w-auto rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {savingGlobalRates ? 'Guardando...' : 'Guardar Reglas Globales'}
          </button>
        </div>
      </form>

      {/* Catálogo + Editor de Paquetes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-base font-extrabold text-zinc-950">
              Paquetes Configurados ({activeCatalog.length})
            </h2>
            <p className="text-sm text-zinc-600">
              Planes visibles para Conductores independientes y Empresas.
            </p>
          </div>

          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 overflow-hidden">
            {activeCatalog.map((pkg) => (
              <div
                key={pkg.id}
                className={`p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                  !pkg.active ? 'bg-zinc-50 opacity-75' : 'bg-white'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-zinc-950">{pkg.name}</span>
                    <span className="text-xs font-bold uppercase text-zinc-500">
                      · {pkg.target === 'conductor' ? 'Conductor' : `Empresa (${pkg.includedBuses + 1} usuarios)`}
                    </span>
                    {pkg.isPopular && (
                      <span className="rounded bg-amber-300 px-1.5 py-0.5 text-[11px] font-extrabold uppercase text-zinc-950">
                        Más popular
                      </span>
                    )}
                    {!pkg.active && (
                      <span className="text-xs font-bold text-amber-700">· Pausado</span>
                    )}
                  </div>
                  <div className="text-sm text-zinc-600 font-mono tabular-nums">
                    <strong className="text-emerald-700">S/ {pkg.pricePen.toFixed(2)}</strong>
                    {' · '}
                    {pkg.includedBuses} {pkg.includedBuses === 1 ? 'bus' : 'buses'}
                    {pkg.target === 'empresa' &&
                      ` · +S/ ${pkg.extraBusFeePen.toFixed(2)} bus extra`}
                    {' · '}
                    {pkg.billingDays}d
                  </div>
                  {pkg.description && (
                    <div className="text-xs text-zinc-500">{pkg.description}</div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEditPackage(pkg)}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    <Edit3 className="h-4 w-4" />
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => handleDeletePackage(pkg)}
                    className="min-h-[42px] inline-flex items-center justify-center rounded-xl border border-red-200 bg-red-50 px-3 text-red-700 hover:bg-red-100 disabled:opacity-50"
                    title="Eliminar paquete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Formulario Crear / Editar Paquete */}
        <form
          onSubmit={handleSavePackage}
          className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-zinc-950">
              {editingPkgId ? 'Editar Paquete' : 'Crear Nuevo Paquete'}
            </h3>
            {editingPkgId && (
              <button
                type="button"
                onClick={resetPackageForm}
                className="min-h-[36px] inline-flex items-center gap-1 text-sm font-bold text-zinc-700 hover:text-zinc-950 underline"
              >
                <Plus className="h-4 w-4" />
                <span>Nuevo</span>
              </button>
            )}
          </div>

          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Nombre del Paquete *</span>
            <input
              type="text"
              required
              value={pkgName}
              onChange={(e) => setPkgName(e.target.value)}
              placeholder="Ej. Plan Estándar"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm text-zinc-900"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-sm font-bold text-zinc-800">Dirigido a</span>
              <select
                value={pkgTarget}
                onChange={(e) => setPkgTarget(e.target.value as PackageTarget)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-sm font-bold text-zinc-900"
              >
                <option value="empresa">Empresa (Flota)</option>
                <option value="conductor">Conductor Directo</option>
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-bold text-zinc-800">Precio (S/)</span>
              <input
                type="number"
                step="0.10"
                min="0"
                required
                value={pkgPricePen}
                onChange={(e) => setPkgPricePen(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="text-sm font-bold text-zinc-800">Buses Incl.</span>
              <input
                type="number"
                min="1"
                max="500"
                disabled={pkgTarget === 'conductor'}
                value={pkgTarget === 'conductor' ? '1' : pkgIncludedBuses}
                onChange={(e) => setPkgIncludedBuses(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-zinc-300 px-2.5 font-mono text-sm font-bold text-zinc-950 disabled:bg-zinc-100"
              />
            </label>
            <label className="block">
              <span className="text-sm font-bold text-zinc-800">Extra (S/)</span>
              <input
                type="number"
                step="0.50"
                min="0"
                disabled={pkgTarget === 'conductor'}
                value={pkgTarget === 'conductor' ? '0' : pkgExtraBusFeePen}
                onChange={(e) => setPkgExtraBusFeePen(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-zinc-300 px-2.5 font-mono text-sm font-bold text-zinc-950 disabled:bg-zinc-100"
              />
            </label>
            <label className="block">
              <span className="text-sm font-bold text-zinc-800">Días</span>
              <input
                type="number"
                min="1"
                max="365"
                value={pkgBillingDays}
                onChange={(e) => setPkgBillingDays(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-zinc-300 px-2.5 font-mono text-sm font-bold text-zinc-950"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Descripción breve</span>
            <input
              type="text"
              value={pkgDescription}
              onChange={(e) => setPkgDescription(e.target.value)}
              placeholder="Ej. 7 usuarios totales (1 dueño + 6 buses)."
              className="mt-1 min-h-[42px] w-full rounded-xl border border-zinc-300 px-3 text-sm text-zinc-900"
            />
          </label>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-sm font-bold text-zinc-800 cursor-pointer">
              <input
                type="checkbox"
                checked={pkgActive}
                onChange={(e) => setPkgActive(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300"
              />
              <span>Paquete visible y activo</span>
            </label>
            {pkgTarget === 'empresa' && (
              <label className="flex items-center gap-2 text-sm font-bold text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pkgIsPopular}
                  onChange={(e) => setPkgIsPopular(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300"
                />
                <span>Destacar como &ldquo;Más popular&rdquo;</span>
              </label>
            )}
            <label className="block">
              <span className="text-xs font-bold text-zinc-600">Código interno (opcional)</span>
              <input
                type="text"
                value={pkgAutomationCode}
                onChange={(e) => setPkgAutomationCode(e.target.value.toUpperCase())}
                placeholder="KRONOS_EMP_ESTANDAR"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm uppercase text-zinc-900"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={savingPkg || !isOnline}
            className="min-h-[48px] w-full rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {savingPkg ? 'Guardando...' : editingPkgId ? 'Actualizar Paquete' : 'Crear Paquete'}
          </button>
        </form>
      </div>

      {/* Asignación manual en vivo (Más opciones) */}
      <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setShowLiveAssignments((v) => !v)}
          className="min-h-[48px] w-full px-4 sm:px-5 py-3 flex items-center justify-between text-left hover:bg-zinc-50"
        >
          <div>
            <div className="text-sm font-extrabold text-zinc-950">
              Más opciones: Asignar paquete directo a Empresa o Conductor
            </div>
            <div className="text-xs text-zinc-600">
              {companies.length} empresa(s) · {directDriverLicenses.length} conductor(es) directo(s)
            </div>
          </div>
          {showLiveAssignments ? (
            <ChevronUp className="h-5 w-5 text-zinc-600" />
          ) : (
            <ChevronDown className="h-5 w-5 text-zinc-600" />
          )}
        </button>

        {showLiveAssignments && (
          <div className="p-4 sm:p-5 pt-2 border-t border-zinc-200 space-y-4">
            {/* Empresas */}
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
                Empresas ({companies.length})
              </div>
              {companies.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-sm text-zinc-500">
                  Aún no hay empresas registradas.
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 overflow-hidden">
                  {companies.map((comp) => {
                    const compBusCount = buses.filter(
                      (b) =>
                        b.companyId === comp.id ||
                        (b.companyOwnerEmail &&
                          comp.ownerEmail &&
                          b.companyOwnerEmail.toLowerCase() === comp.ownerEmail.toLowerCase())
                    ).length;
                    const summary = computePackageBillingSummary({
                      company: comp,
                      packages: activeCatalog,
                      platformSettings,
                      activeBusesCount: compBusCount,
                      target: 'empresa',
                    });
                    const selectedPkgId =
                      companyPkgSelection[comp.id] ||
                      comp.packageId ||
                      summary.packageId ||
                      'pkg_empresa_basico';

                    return (
                      <div
                        key={comp.id}
                        className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-sm font-extrabold text-zinc-950 truncate">
                            {comp.companyName}
                          </div>
                          <div className="text-sm text-zinc-600 font-mono tabular-nums">
                            Flota: <strong>{summary.activeBuses}</strong> · Incluidos:{' '}
                            <strong>{summary.includedBuses}</strong> ·{' '}
                            <strong className="text-emerald-700">
                              S/ {summary.totalMonthlyPen.toFixed(2)}/mes
                            </strong>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            value={selectedPkgId}
                            onChange={(e) =>
                              setCompanyPkgSelection((prev) => ({
                                ...prev,
                                [comp.id]: e.target.value,
                              }))
                            }
                            className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-2.5 text-sm font-bold text-zinc-900"
                          >
                            {activeCatalog
                              .filter((p) => p.target === 'empresa')
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} · S/ {p.pricePen.toFixed(2)} ({p.includedBuses}b)
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            disabled={assigningId === comp.id || !isOnline}
                            onClick={() => void handleAssignCompanyPkg(comp)}
                            className="min-h-[44px] rounded-xl bg-zinc-900 px-3.5 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                          >
                            {assigningId === comp.id ? '...' : 'Asignar'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Conductores Directos */}
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
                Conductores Directos ({directDriverLicenses.length})
              </div>
              {directDriverLicenses.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-sm text-zinc-500">
                  No hay conductores directos registrados todavía.
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 overflow-hidden">
                  {directDriverLicenses.map((drv) => {
                    const drvSummary = computePackageBillingSummary({
                      driverLicense: drv,
                      packages: activeCatalog,
                      platformSettings,
                      activeBusesCount: 1,
                      target: 'conductor',
                    });
                    const selectedPkgId =
                      driverPkgSelection[drv.uid] ||
                      drv.packageId ||
                      drvSummary.packageId ||
                      'pkg_conductor_1';

                    return (
                      <div
                        key={drv.uid}
                        className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-sm font-extrabold text-zinc-950 truncate">
                            {drv.displayName}
                          </div>
                          <div className="text-sm text-zinc-600 font-mono tabular-nums truncate">
                            {drv.email} ·{' '}
                            <strong className="text-emerald-700">
                              S/ {drvSummary.totalMonthlyPen.toFixed(2)}/mes
                            </strong>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            value={selectedPkgId}
                            onChange={(e) =>
                              setDriverPkgSelection((prev) => ({
                                ...prev,
                                [drv.uid]: e.target.value,
                              }))
                            }
                            className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-2.5 text-sm font-bold text-zinc-900"
                          >
                            {activeCatalog
                              .filter((p) => p.target === 'conductor')
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} · S/ {p.pricePen.toFixed(2)}
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            disabled={assigningId === drv.uid || !isOnline}
                            onClick={() => void handleAssignDriverPkg(drv)}
                            className="min-h-[44px] rounded-xl bg-zinc-900 px-3.5 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                          >
                            {assigningId === drv.uid ? '...' : 'Asignar'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
