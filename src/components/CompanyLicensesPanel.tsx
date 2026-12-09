import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  KeyRound,
  MessageCircle,
  Plus,
  Search,
} from 'lucide-react';
import {
  createEmpresaAccount,
  resetEmpresaOwnerPassword,
  type CreateEmpresaResult,
} from '../services/accountsApi';
import {
  formatLimaCutoffDateFull,
  getBillingState,
  getLimaYmd,
} from '../services/billingState';
import {updateCompanyBillingByCreator} from '../services/firebaseDb';
import type {
  BusUnit,
  CompanyLicense,
  PendingConfirmation,
  PlatformSettingsConfig,
} from '../types';
import {buildWhatsappUrl} from '../utils/appUrls';

interface CompanyLicensesPanelProps {
  creatorEmail: string;
  companies: CompanyLicense[];
  buses: BusUnit[];
  platformSettings: PlatformSettingsConfig;
  isOnline: boolean;
  sharedAppUrl?: string;
  onPreviewCompany: (company: CompanyLicense) => void;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const CompanyLicensesPanel: React.FC<CompanyLicensesPanelProps> = ({
  creatorEmail,
  companies,
  buses,
  platformSettings,
  isOnline,
  sharedAppUrl,
  onPreviewCompany,
  onRequestConfirm,
  onNotify,
}) => {
  const defaultDueYmd = getLimaYmd(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyRuc, setNewCompanyRuc] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newOwnerWhatsapp, setNewOwnerWhatsapp] = useState('');
  const [newTarifaPen, setNewTarifaPen] = useState('150');
  const [newFechaVencimiento, setNewFechaVencimiento] = useState(defaultDueYmd);
  const [creatingCompany, setCreatingCompany] = useState(false);
  const [lastCreatedEmpresa, setLastCreatedEmpresa] = useState<
    (CreateEmpresaResult & {companyName: string}) | null
  >(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Editable directory state
  const [searchTerm, setSearchTerm] = useState('');
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [editTarifa, setEditTarifa] = useState('');
  const [editVencimiento, setEditVencimiento] = useState('');
  const [editBusesBase, setEditBusesBase] = useState('');
  const [editNote, setEditNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{
    companyName: string;
    ownerEmail: string;
    ownerPhone?: string;
    tempPassword: string;
    whatsappMessage: string;
  } | null>(null);

  const busCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of buses) {
      if (!b.companyId || b.archived) continue;
      map.set(b.companyId, (map.get(b.companyId) || 0) + 1);
    }
    return map;
  }, [buses]);

  const filteredCompanies = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.companyName.toLowerCase().includes(q) ||
        (c.ruc || '').toLowerCase().includes(q) ||
        c.ownerEmail.toLowerCase().includes(q) ||
        c.ownerName.toLowerCase().includes(q)
    );
  }, [companies, searchTerm]);

  const handleGoStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    const companyName = newCompanyName.trim();
    const ownerEmail = newOwnerEmail.trim().toLowerCase();
    const ownerWhatsapp = newOwnerWhatsapp.trim();
    if (!companyName || !ownerEmail || !ownerWhatsapp) {
      onNotify?.('Completa nombre de empresa, correo del dueño y WhatsApp.', 'err');
      return;
    }
    setWizardStep(2);
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      onNotify?.('Necesitas internet para crear la empresa.', 'err');
      return;
    }
    const companyName = newCompanyName.trim();
    const ownerEmail = newOwnerEmail.trim().toLowerCase();
    const ownerWhatsapp = newOwnerWhatsapp.trim();
    setCreatingCompany(true);
    try {
      const created = await createEmpresaAccount({
        companyName,
        ruc: newCompanyRuc.trim() || undefined,
        ownerName: newOwnerName.trim() || companyName,
        ownerEmail,
        ownerWhatsapp,
        tarifaMensualPen: Number(newTarifaPen) || 0,
        fechaVencimiento: newFechaVencimiento,
      });

      setLastCreatedEmpresa({...created, companyName});
      setWizardStep(3);
      onNotify?.(`Empresa "${companyName}" creada y cuenta de dueño habilitada.`, 'ok');
      setNewCompanyName('');
      setNewCompanyRuc('');
      setNewOwnerName('');
      setNewOwnerEmail('');
      setNewOwnerWhatsapp('');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo crear la empresa.',
        'err'
      );
    } finally {
      setCreatingCompany(false);
    }
  };

  const openEditor = (company: CompanyLicense) => {
    setEditingCompanyId(company.id);
    setEditTarifa(String(company.tarifaMensualPen || 0));
    setEditVencimiento(company.fechaVencimiento || '');
    setEditBusesBase(String(company.busesAlFijarTarifa || 0));
    setEditNote(company.internalNote || '');
  };

  const handleSaveFicha = async (company: CompanyLicense) => {
    const tarifaNum = Number(editTarifa);
    if (!Number.isFinite(tarifaNum) || tarifaNum < 0) {
      onNotify?.('Ingresa una tarifa mensual válida.', 'err');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editVencimiento.trim())) {
      onNotify?.('La fecha de vencimiento debe tener formato AAAA-MM-DD.', 'err');
      return;
    }
    setBusyId(company.id);
    try {
      await updateCompanyBillingByCreator(
        company.id,
        {
          tarifaMensualPen: tarifaNum,
          fechaVencimiento: editVencimiento.trim(),
          busesAlFijarTarifa: Math.max(0, Math.round(Number(editBusesBase || 0))),
          internalNote: editNote.trim(),
        },
        creatorEmail
      );
      setEditingCompanyId(null);
      onNotify?.(`Ficha de "${company.companyName}" actualizada.`, 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo guardar la ficha.',
        'err'
      );
    } finally {
      setBusyId(null);
    }
  };

  const runResetOwnerPassword = async (company: CompanyLicense) => {
    setBusyId(company.id);
    try {
      const res = await resetEmpresaOwnerPassword(company.id);
      const appUrl = platformSettings.publicAppUrl || sharedAppUrl || window.location.origin;
      const whatsappMessage = [
        `Hola ${company.ownerName || company.companyName}, te comparto tu nueva contraseña temporal para KRONOS:`,
        `Correo: ${res.ownerEmail}`,
        `Contraseña temporal: ${res.tempPassword}`,
        `Acceso: ${appUrl}`,
        `Al ingresar te pedirá crear una contraseña nueva.`,
      ].join('\n');
      setResetResult({
        companyName: company.companyName,
        ownerEmail: res.ownerEmail,
        ownerPhone: company.ownerPhone,
        tempPassword: res.tempPassword,
        whatsappMessage,
      });
      onNotify?.(`Contraseña temporal generada para ${res.ownerEmail}.`, 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo restablecer la contraseña.',
        'err'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleResetOwnerPassword = (company: CompanyLicense) => {
    if (!isOnline) {
      onNotify?.('Necesitas conexión para restablecer la contraseña.', 'err');
      return;
    }
    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Restablecer clave de dueño · ${company.companyName}`,
        description: `Se generará una nueva contraseña temporal para ${company.ownerEmail} y deberá cambiarla en su próximo ingreso.`,
        confirmLabel: 'Restablecer clave',
        destructive: true,
        onConfirm: () => runResetOwnerPassword(company),
      });
      return;
    }
    void runResetOwnerPassword(company);
  };

  const waDigits = (lastCreatedEmpresa?.whatsappPhone || '').replace(/\D/g, '');
  const waNormalized =
    waDigits.length === 9 && waDigits.startsWith('9') ? `51${waDigits}` : waDigits;

  return (
    <div className="space-y-5">
      {/* Asistente de 3 pasos para crear nueva empresa */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-zinc-950">
                Alta de nueva empresa (3 pasos)
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600">
                Crea el espacio aislado por empresa y entrega la contraseña temporal de su dueño una sola vez. El Creador no crea ni edita buses o choferes.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            {(
              [
                {step: 1, label: '1. Empresa'},
                {step: 2, label: '2. Tarifa'},
                {step: 3, label: '3. Credenciales'},
              ] as const
            ).map((s) => (
              <span
                key={s.step}
                className={`rounded-lg px-2.5 py-1 border ${
                  wizardStep === s.step
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : wizardStep > s.step
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-500'
                }`}
              >
                {s.label}
              </span>
            ))}
          </div>
        </div>

        {wizardStep === 1 && (
          <form onSubmit={handleGoStep2} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">Nombre de empresa *</span>
                <input
                  type="text"
                  required
                  value={newCompanyName}
                  onChange={(e) => setNewCompanyName(e.target.value)}
                  placeholder="Ej. Transportes Sol"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">RUC (opcional, 11 dígitos)</span>
                <input
                  type="text"
                  maxLength={11}
                  value={newCompanyRuc}
                  onChange={(e) => setNewCompanyRuc(e.target.value.replace(/\D/g, ''))}
                  placeholder="20XXXXXXXXX"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">Nombre del dueño</span>
                <input
                  type="text"
                  value={newOwnerName}
                  onChange={(e) => setNewOwnerName(e.target.value)}
                  placeholder="Nombre y apellido"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">Correo del dueño *</span>
                <input
                  type="email"
                  required
                  value={newOwnerEmail}
                  onChange={(e) => setNewOwnerEmail(e.target.value)}
                  placeholder="dueno@empresa.com"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">WhatsApp *</span>
                <input
                  type="tel"
                  required
                  value={newOwnerWhatsapp}
                  onChange={(e) => setNewOwnerWhatsapp(e.target.value)}
                  placeholder="987654321"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-5 text-sm font-extrabold text-white hover:bg-zinc-800"
              >
                <span>Siguiente: Tarifa y vencimiento</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>
        )}

        {wizardStep === 2 && (
          <form onSubmit={handleCreateCompany} className="space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>{newCompanyName}</strong>
                {newCompanyRuc ? ` · RUC ${newCompanyRuc}` : ''} · Dueño:{' '}
                <strong>{newOwnerName || newCompanyName}</strong> ({newOwnerEmail}) · WhatsApp{' '}
                <span className="font-mono">{newOwnerWhatsapp}</span>
              </div>
              <button
                type="button"
                onClick={() => setWizardStep(1)}
                className="font-bold text-zinc-900 underline"
              >
                Editar datos
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">Tarifa mensual inicial (S/)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={newTarifaPen}
                  onChange={(e) => setNewTarifaPen(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm font-bold text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">
                  Fecha de vencimiento inicial (Lima)
                </span>
                <input
                  type="date"
                  required
                  value={newFechaVencimiento}
                  onChange={(e) => setNewFechaVencimiento(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm font-bold text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setWizardStep(1)}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Atrás</span>
              </button>
              <button
                type="submit"
                disabled={creatingCompany}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>{creatingCompany ? 'Creando empresa...' : 'Crear empresa y generar clave'}</span>
              </button>
            </div>
          </form>
        )}

        {wizardStep === 3 && lastCreatedEmpresa && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-3 text-xs sm:text-sm text-emerald-950">
            <div className="flex items-center gap-2 font-extrabold">
              <KeyRound className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>
                Empresa creada · Credenciales (visibles una sola vez) ·{' '}
                {lastCreatedEmpresa.companyName}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-emerald-200 bg-white p-3 font-mono text-xs">
              <div>
                <span className="text-zinc-500">Correo dueño: </span>
                <strong className="text-zinc-950">{lastCreatedEmpresa.ownerEmail}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Clave temporal: </span>
                <strong className="text-emerald-700 select-all">
                  {lastCreatedEmpresa.tempPassword}
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={
                  waNormalized
                    ? `https://wa.me/${waNormalized}?text=${encodeURIComponent(
                        lastCreatedEmpresa.whatsappMessage
                      )}`
                    : `https://wa.me/?text=${encodeURIComponent(lastCreatedEmpresa.whatsappMessage)}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Enviar por WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(lastCreatedEmpresa.whatsappMessage);
                    setCopiedCreds(true);
                    window.setTimeout(() => setCopiedCreds(false), 1800);
                    onNotify?.('Mensaje de acceso copiado.', 'ok');
                  } catch {
                    // ignore
                  }
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-4 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                {copiedCreds ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedCreds ? 'Copiado' : 'Copiar credenciales'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLastCreatedEmpresa(null);
                  setWizardStep(1);
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-bold text-white hover:bg-zinc-800"
              >
                <Plus className="h-4 w-4" />
                <span>Crear otra empresa</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* One-time Reset Owner Password Credential Box */}
      {resetResult && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 space-y-3 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-amber-950">
                Clave temporal generada — {resetResult.companyName}
              </h4>
              <p className="text-xs text-amber-900">
                Visible una sola vez. El dueño deberá cambiarla en su próximo inicio de sesión.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setResetResult(null)}
              className="text-xs font-bold text-amber-900 underline"
            >
              Cerrar
            </button>
          </div>
          <div className="rounded-xl border border-amber-300 bg-white p-3 font-mono text-xs text-zinc-900 space-y-1">
            <div>
              <span className="text-zinc-500">Correo:</span> <strong>{resetResult.ownerEmail}</strong>
            </div>
            <div>
              <span className="text-zinc-500">Clave temporal:</span>{' '}
              <strong className="text-emerald-700 select-all">{resetResult.tempPassword}</strong>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(resetResult.whatsappMessage).catch(() => {});
                onNotify?.('Mensaje copiado.', 'ok');
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 text-xs font-bold text-white"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copiar mensaje</span>
            </button>
            {resetResult.ownerPhone && (
              <a
                href={buildWhatsappUrl(resetResult.ownerPhone, resetResult.whatsappMessage)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Enviar por WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Directorio editable de empresas y notas internas */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div>
            <h3 className="text-base font-extrabold text-zinc-950">
              Directorio de empresas ({companies.length})
            </h3>
            <p className="text-xs text-zinc-500">
              Ficha comercial, tarifa, nota interna y acceso en solo lectura.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar empresa, RUC o dueño..."
              className="min-h-[42px] w-full rounded-xl border border-zinc-300 bg-zinc-50 pl-9 pr-3 text-xs text-zinc-900 focus:border-zinc-900 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {filteredCompanies.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-xs text-zinc-500">
            No hay empresas registradas que coincidan con la búsqueda.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCompanies.map((comp) => {
              const billing = getBillingState({
                manualSuspended: comp.manualSuspended,
                subscriptionEndsAtMs: comp.subscriptionEndsAtMs,
                alertDaysBefore: platformSettings.alertDaysBefore || 3,
              });
              const activeBuses = busCounts.get(comp.id) || 0;
              const isEditing = editingCompanyId === comp.id;
              const isBusy = busyId === comp.id;

              return (
                <div
                  key={comp.id}
                  className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-zinc-950">
                          {comp.companyName}
                        </span>
                        {comp.ruc && (
                          <span className="font-mono text-[11px] text-zinc-600">
                            RUC {comp.ruc}
                          </span>
                        )}
                        <span className="rounded border border-zinc-300 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-700">
                          {activeBuses} bus(es) · S/ {Number(comp.tarifaMensualPen || 0).toFixed(2)}
                          /mes
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          Vence: {formatLimaCutoffDateFull(billing.cutoffDateYmd)}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-600 mt-0.5">
                        Dueño: <strong>{comp.ownerName}</strong> ({comp.ownerEmail})
                        {comp.ownerPhone ? ` · WhatsApp ${comp.ownerPhone}` : ''}
                      </div>
                      {comp.internalNote && (
                        <div className="mt-1 text-xs text-zinc-700 bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5">
                          <strong>Nota interna:</strong> {comp.internalNote}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPreviewCompany(comp)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3 text-xs font-bold text-white hover:bg-zinc-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Ver como empresa</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => (isEditing ? setEditingCompanyId(null) : openEditor(comp))}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>{isEditing ? 'Cerrar' : 'Editar ficha'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResetOwnerPassword(comp)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Reset clave</span>
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="rounded-xl border border-zinc-300 bg-white p-3 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <label className="block">
                          <span className="text-[11px] font-bold text-zinc-600">Tarifa (S/)</span>
                          <input
                            type="number"
                            min={0}
                            value={editTarifa}
                            onChange={(e) => setEditTarifa(e.target.value)}
                            className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-3 text-xs font-bold"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] font-bold text-zinc-600">
                            Vencimiento (Lima)
                          </span>
                          <input
                            type="date"
                            value={editVencimiento}
                            onChange={(e) => setEditVencimiento(e.target.value)}
                            className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-3 text-xs font-bold"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] font-bold text-zinc-600">
                            Buses base tarifa
                          </span>
                          <input
                            type="number"
                            min={0}
                            value={editBusesBase}
                            onChange={(e) => setEditBusesBase(e.target.value)}
                            className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-3 text-xs font-bold"
                          />
                        </label>
                      </div>
                      <label className="block">
                        <span className="text-[11px] font-bold text-zinc-600">Nota interna</span>
                        <input
                          type="text"
                          maxLength={300}
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="Acuerdo comercial, día de cobro, observaciones..."
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-3 text-xs"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveFicha(comp)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-extrabold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Guardar ficha</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCompanyId(null)}
                          className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-700"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
