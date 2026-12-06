import React, {useMemo} from 'react';
import type {User} from 'firebase/auth';
import {Eye, X} from 'lucide-react';
import {computeCompanyLicenseStatus} from '../services/firebaseDb';
import type {
  AccessGrant,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  DriverInvite,
  DriverLicense,
  GaritaSignatures,
  PaymentRequest,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';
import {EmpresaDashboardTab} from './EmpresaDashboardTab';

interface CreatorCompanyPreviewModalProps {
  company: CompanyLicense | null;
  driverLicenses: DriverLicense[];
  platformSettings: PlatformSettingsConfig;
  pricingPackages: PricingPackage[];
  buses: BusUnit[];
  records: DailyRecord[];
  garitaSignatures: GaritaSignatures[];
  driverInvites: DriverInvite[];
  accessGrants: AccessGrant[];
  payments: PaymentRequest[];
  todayStr: string;
  isOnline: boolean;
  onClose: () => void;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const CreatorCompanyPreviewModal: React.FC<CreatorCompanyPreviewModalProps> = ({
  company,
  driverLicenses,
  platformSettings,
  pricingPackages,
  buses,
  records,
  garitaSignatures,
  driverInvites,
  accessGrants,
  payments,
  todayStr,
  isOnline,
  onClose,
  onNotify,
}) => {
  const previewData = useMemo(() => {
    if (!company) return null;

    const ownerEmailLower = (company.ownerEmail || '').trim().toLowerCase();
    const ownerLic =
      driverLicenses.find(
        (d) =>
          (ownerEmailLower && d.email.toLowerCase() === ownerEmailLower) ||
          d.companyId === company.id
      ) || null;

    const companyBuses = buses.filter((b) => {
      if (b.companyId && b.companyId === company.id) return true;
      if (!ownerEmailLower) return false;
      return (
        (b.companyOwnerEmail || '').toLowerCase() === ownerEmailLower ||
        (b.creatorEmail || '').toLowerCase() === ownerEmailLower ||
        (b.driverEmail || '').toLowerCase() === ownerEmailLower
      );
    });

    const busIdSet = new Set(companyBuses.map((b) => b.id));
    const plateSet = new Set(
      companyBuses.map((b) => b.plate.trim().toUpperCase()).filter(Boolean)
    );

    const companyRecords = records.filter((r) => {
      if (r.companyId && r.companyId === company.id) return true;
      if (r.busId && busIdSet.has(r.busId)) return true;
      if (ownerEmailLower && (r.companyOwnerEmail || '').toLowerCase() === ownerEmailLower) {
        return true;
      }
      return plateSet.has(r.plate.trim().toUpperCase());
    });

    const companySignatures = garitaSignatures.filter((s) => {
      if (s.companyId && s.companyId === company.id) return true;
      if (s.busId && busIdSet.has(s.busId)) return true;
      return Boolean(s.plate && plateSet.has(s.plate.trim().toUpperCase()));
    });

    const companyInvites = driverInvites.filter(
      (inv) =>
        inv.companyId === company.id ||
        (ownerEmailLower && (inv.companyOwnerEmail || '').toLowerCase() === ownerEmailLower)
    );

    const companyGrants = accessGrants.filter(
      (g) =>
        g.companyId === company.id ||
        (ownerEmailLower && (g.companyOwnerEmail || '').toLowerCase() === ownerEmailLower)
    );

    const companyPayments = payments.filter(
      (p) =>
        p.empresa_id === company.id ||
        (ownerEmailLower && p.usuario_email.toLowerCase() === ownerEmailLower)
    );

    const fallbackBus: BusUnit = companyBuses[0] || {
      id: `preview_bus_${company.id}`,
      clientCompany: company.companyName,
      companyRuc: company.ruc || '',
      companyId: company.id,
      companyOwnerEmail: ownerEmailLower || undefined,
      plate: '---',
      route: 'Sin ruta asignada',
      shift: 'Mañana',
      driverName: company.ownerName || 'Por asignar',
      driverDni: '',
      driverLicenseNumber: '',
      driverPhone: company.ownerPhone || '',
      updatedAtMs: Date.now(),
    };

    const syntheticUser = {
      uid: ownerLic?.uid || `preview_${company.id}`,
      email: company.ownerEmail || ownerLic?.email || null,
      displayName: company.ownerName || company.companyName,
    } as User;

    const licenseStatus = computeCompanyLicenseStatus(company);

    return {
      ownerLic,
      companyBuses,
      fallbackBus,
      companyRecords,
      companySignatures,
      companyInvites,
      companyGrants,
      companyPayments,
      syntheticUser,
      licenseStatus,
    };
  }, [
    company,
    driverLicenses,
    buses,
    records,
    garitaSignatures,
    driverInvites,
    accessGrants,
    payments,
  ]);

  if (!company || !previewData) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Vista previa de ${company.companyName}`}
      className="fixed inset-0 z-50 bg-zinc-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
    >
      <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl border border-zinc-300 bg-zinc-100 shadow-2xl flex flex-col overflow-hidden">
        <div className="bg-zinc-950 px-4 sm:px-5 py-3.5 text-white flex items-center justify-between gap-3 shrink-0 border-b border-zinc-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Eye className="h-4 w-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold truncate">
                Resumen de {company.companyName}
              </div>
              <div className="text-xs text-zinc-400 truncate">
                Vista previa en vivo (solo lectura)
                {company.ownerEmail ? ` · ${company.ownerEmail}` : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-xs sm:text-sm font-bold text-white hover:bg-zinc-800 shrink-0"
          >
            <X className="h-4 w-4" />
            <span>Cerrar</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-5">
          <EmpresaDashboardTab
            user={previewData.syntheticUser}
            company={company}
            driverLicense={previewData.ownerLic}
            licenseStatus={previewData.licenseStatus}
            platformSettings={platformSettings}
            buses={previewData.companyBuses}
            activeBus={previewData.fallbackBus}
            records={previewData.companyRecords}
            signatures={previewData.companySignatures}
            driverInvites={previewData.companyInvites}
            accessGrants={previewData.companyGrants}
            myPayments={previewData.companyPayments}
            todayStr={todayStr}
            isOnline={isOnline}
            pricingPackages={pricingPackages}
            readOnlyPreview={true}
            onNotify={onNotify}
          />
        </div>
      </div>
    </div>
  );
};
