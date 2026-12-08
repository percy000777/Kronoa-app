import React, {useEffect, useMemo, useRef} from 'react';
import {Building2, Eye, X} from 'lucide-react';
import {recordCreatorViewAudit} from '../services/accountsApi';
import {auth} from '../services/googleAuth';
import type {
  AccessGrant,
  AuditLogEntry,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  GaritaSignatures,
  PaymentRequest,
  PlatformSettingsConfig,
} from '../types';
import {EmpresaDashboardTab} from './EmpresaDashboardTab';

interface CreatorCompanyPreviewModalProps {
  company: CompanyLicense;
  platformSettings: PlatformSettingsConfig;
  buses: BusUnit[];
  records: DailyRecord[];
  signatures: GaritaSignatures[];
  accessGrants: AccessGrant[];
  auditLogs: AuditLogEntry[];
  payments: PaymentRequest[];
  todayStr: string;
  isOnline: boolean;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const CreatorCompanyPreviewModal: React.FC<CreatorCompanyPreviewModalProps> = ({
  company,
  platformSettings,
  buses,
  records,
  signatures,
  accessGrants,
  auditLogs,
  payments,
  todayStr,
  isOnline,
  onClose,
  onNotify,
}) => {
  const loggedCompanyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOnline || loggedCompanyRef.current === company.id) return;
    loggedCompanyRef.current = company.id;
    void recordCreatorViewAudit(company.id, 'Resumen Empresa').catch(() => {});
  }, [company.id, isOnline]);

  const ownerEmailLower = (company.ownerEmail || '').trim().toLowerCase();

  const companyBuses = useMemo(
    () =>
      buses.filter(
        (b) =>
          b.companyId === company.id ||
          (ownerEmailLower && (b.companyOwnerEmail || '').toLowerCase() === ownerEmailLower)
      ),
    [buses, company.id, ownerEmailLower]
  );

  const busIds = useMemo(() => new Set(companyBuses.map((b) => b.id)), [companyBuses]);

  const companyRecords = useMemo(
    () =>
      records.filter(
        (r) =>
          r.companyId === company.id ||
          (r.busId && busIds.has(r.busId)) ||
          (ownerEmailLower && (r.companyOwnerEmail || '').toLowerCase() === ownerEmailLower)
      ),
    [records, company.id, busIds, ownerEmailLower]
  );

  const companySignatures = useMemo(
    () =>
      signatures.filter(
        (s) =>
          s.companyId === company.id ||
          busIds.has(s.busId) ||
          (ownerEmailLower && (s.companyOwnerEmail || '').toLowerCase() === ownerEmailLower)
      ),
    [signatures, company.id, busIds, ownerEmailLower]
  );

  const companyGrants = useMemo(
    () =>
      accessGrants.filter(
        (g) =>
          g.companyId === company.id ||
          (ownerEmailLower && (g.companyOwnerEmail || '').toLowerCase() === ownerEmailLower)
      ),
    [accessGrants, company.id, ownerEmailLower]
  );

  const companyPayments = useMemo(
    () =>
      payments.filter(
        (p) =>
          p.empresa_id === company.id ||
          (ownerEmailLower && (p.usuario_email || '').toLowerCase() === ownerEmailLower)
      ),
    [payments, company.id, ownerEmailLower]
  );

  const activeBus = companyBuses[0] || {
    id: 'preview_empty',
    plate: 'SIN-BUS',
    driverName: company.ownerName || 'Empresa',
    route: 'Flota',
    clientCompany: company.companyName,
    shift: 'MAÑANA' as const,
    spreadsheetId: '',
    spreadsheetTitle: '',
    createdAt: new Date().toISOString(),
  };

  if (!auth.currentUser) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-2 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Vista previa de ${company.companyName}`}
    >
      <div className="w-full max-w-5xl rounded-2xl border border-zinc-700 bg-zinc-100 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 bg-zinc-950 px-4 sm:px-5 py-3.5 text-white shrink-0 border-b border-zinc-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-lg bg-sky-400 px-2 py-0.5 text-[11px] font-extrabold text-zinc-950 shrink-0">
              <Eye className="h-3.5 w-3.5" />
              <span>Solo lectura</span>
            </span>
            <Building2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">{company.companyName}</h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Dueño: {company.ownerName} ({company.ownerEmail})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-800 hover:text-white shrink-0"
            aria-label="Cerrar vista previa"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-3 sm:p-5 overflow-y-auto">
          <EmpresaDashboardTab
            user={auth.currentUser}
            company={company}
            platformSettings={platformSettings}
            buses={companyBuses}
            activeBus={activeBus}
            records={companyRecords}
            signatures={companySignatures}
            accessGrants={companyGrants}
            auditLogs={auditLogs}
            myPayments={companyPayments}
            todayStr={todayStr}
            isOnline={isOnline}
            readOnlyPreview
            onSelectBus={() => {}}
            onNotify={onNotify}
          />
        </div>
      </div>
    </div>
  );
};
