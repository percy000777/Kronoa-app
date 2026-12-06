import React, {useRef, useState} from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Copy,
  HardDriveDownload,
  MessageCircle,
  RefreshCw,
  Smartphone,
  Upload,
  WifiOff,
} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {
  CURRENT_APP_VERSION,
  applyPendingPwaUpdate,
  checkForAppUpdate,
} from '../services/appUpdater';
import type {SheetConfig} from '../types';
import {KronosLogoMark} from './KronosLogoMark';
import {PWAInstallButton} from './PWAInstallButton';

interface ConfigSystemSectionProps {
  isCreator: boolean;
  isEmpresaOwner: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  totalRecordsCount: number;
  cachedDniCount: number;
  appOriginUrl: string;
  customPublicUrl?: string;
  choferShareUrl: string;
  empresaShareUrl: string;
  onPrivatePreview: boolean;
  twaConfigured: boolean | null;
  twaPackage: string;
  sheetConfig: SheetConfig;
  onUpdateSheetConfig: (next: SheetConfig) => void;
  onActivateOnlineTransfer: () => Promise<void>;
  onExportOfflineBackup: () => Promise<void>;
  onImportOfflineBackup: (file: File) => Promise<void>;
}

export const ConfigSystemSection: React.FC<ConfigSystemSectionProps> = ({
  isCreator,
  isEmpresaOwner,
  isOnline,
  pendingSyncCount,
  totalRecordsCount,
  cachedDniCount,
  appOriginUrl,
  customPublicUrl,
  choferShareUrl,
  empresaShareUrl,
  onPrivatePreview,
  twaConfigured,
  twaPackage,
  sheetConfig,
  onUpdateSheetConfig,
  onActivateOnlineTransfer,
  onExportOfflineBackup,
  onImportOfflineBackup,
}) => {
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const {isStandalone, isNativeApp, isIOS} = usePWAInstall();

  const [checkingAppUpdate, setCheckingAppUpdate] = useState(false);
  const [transferringData, setTransferringData] = useState(false);
  const [updateFeedback, setUpdateFeedback] = useState<{ok: boolean; text: string} | null>(null);
  const [showMoreSistemaBackup, setShowMoreSistemaBackup] = useState(false);
  const [copiedAppUrl, setCopiedAppUrl] = useState(false);
  const [copiedEmpresaUrl, setCopiedEmpresaUrl] = useState(false);

  const handleCopyAppUrl = async () => {
    try {
      await navigator.clipboard.writeText(choferShareUrl);
      setCopiedAppUrl(true);
      setTimeout(() => setCopiedAppUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyEmpresaUrl = async () => {
    try {
      await navigator.clipboard.writeText(empresaShareUrl);
      setCopiedEmpresaUrl(true);
      setTimeout(() => setCopiedEmpresaUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <KronosLogoMark className="h-12 w-12 shrink-0 rounded-xl border border-zinc-200" />
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-zinc-950">
              Sincronización y App en Celular
            </h2>
            <p className="text-sm text-zinc-700">
              {isNativeApp
                ? `App Android instalada · Versión ${CURRENT_APP_VERSION}`
                : isStandalone
                ? `App KRONOS instalada (ícono único) · Versión ${CURRENT_APP_VERSION}`
                : isIOS
                ? 'En iPhone: Safari → Compartir → Agregar a inicio.'
                : 'Funciona sin señal de internet y sube los datos al volver.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={checkingAppUpdate || !isOnline}
            onClick={async () => {
              setCheckingAppUpdate(true);
              setUpdateFeedback(null);
              try {
                const hasUpdate = await checkForAppUpdate({forceReloadIfNew: false});
                if (hasUpdate) {
                  setUpdateFeedback({
                    ok: true,
                    text: 'Nueva versión encontrada. Aplicando actualización...',
                  });
                  await applyPendingPwaUpdate(undefined, {manual: true});
                } else {
                  setUpdateFeedback({
                    ok: true,
                    text: `Ya tienes la última versión (v${CURRENT_APP_VERSION}).`,
                  });
                }
              } catch {
                setUpdateFeedback({
                  ok: false,
                  text: 'No se pudo verificar actualizaciones. Revisa tu señal e intenta nuevamente.',
                });
              } finally {
                setCheckingAppUpdate(false);
              }
            }}
            className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-bold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${checkingAppUpdate ? 'animate-spin' : ''}`} />
            <span>{checkingAppUpdate ? 'Buscando...' : 'Buscar actualización'}</span>
          </button>
          <button
            type="button"
            disabled={transferringData}
            onClick={async () => {
              setTransferringData(true);
              try {
                await onActivateOnlineTransfer();
              } finally {
                setTransferringData(false);
              }
            }}
            className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <CloudUpload className="h-4 w-4" />
            <span>
              {transferringData ? 'Sincronizando...' : `Sincronizar (${pendingSyncCount})`}
            </span>
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs sm:text-sm text-amber-950">
          <WifiOff className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong>Sin señal de internet:</strong> tus registros se siguen guardando en el celular (
            {pendingSyncCount} pendiente{pendingSyncCount === 1 ? '' : 's'}). «Buscar
            actualización» se habilitará y la nube subirá los datos al recuperar conexión.
          </span>
        </div>
      )}

      {updateFeedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
            updateFeedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-rose-200 bg-rose-50 text-rose-950'
          }`}
        >
          {updateFeedback.text}
        </div>
      )}

      {!isStandalone && !isNativeApp && (
        <PWAInstallButton
          variant="card"
          alwaysShowInBrowser
          sharedAppUrl={appOriginUrl}
          customPublicUrl={customPublicUrl}
        />
      )}

      {/* Estado de Transferencia */}
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 px-2">
          <div className="text-xs font-semibold text-zinc-600">Pendientes</div>
          <div
            className={`font-mono text-base font-extrabold tabular-nums ${
              pendingSyncCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {pendingSyncCount}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 px-2">
          <div className="text-xs font-semibold text-zinc-600">Registros</div>
          <div className="font-mono text-base font-extrabold tabular-nums text-zinc-950">
            {totalRecordsCount}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 px-2">
          <div className="text-xs font-semibold text-zinc-600">DNIs Offline</div>
          <div className="font-mono text-base font-extrabold tabular-nums text-zinc-950">
            {cachedDniCount}
          </div>
        </div>
      </div>

      {/* Más opciones: Enlaces compartibles, Modo offline y Respaldo JSON */}
      <div className="rounded-xl border border-zinc-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMoreSistemaBackup((v) => !v)}
          className="min-h-[48px] w-full px-3.5 py-2.5 bg-zinc-50 flex items-center justify-between text-left hover:bg-zinc-100"
        >
          <span className="text-sm font-bold text-zinc-800">
            Más opciones (Enlaces PWA, modo solo offline y respaldo .json)
          </span>
          {showMoreSistemaBackup ? (
            <ChevronUp className="h-4 w-4 text-zinc-600 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-600 shrink-0" />
          )}
        </button>

        {showMoreSistemaBackup && (
          <div className="p-3.5 space-y-3 border-t border-zinc-200 bg-white">
            {(isCreator || isEmpresaOwner) && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-zinc-800">Enlace Conductores:</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="break-all rounded bg-white border border-zinc-200 px-2.5 py-1.5 font-mono text-xs text-zinc-900">
                      {choferShareUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyAppUrl}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      {copiedAppUrl ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                      <span>{copiedAppUrl ? 'Copiado' : 'Copiar'}</span>
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `Instala KRONOS Conductores:\n${choferShareUrl}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                </div>

                {isCreator && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200">
                    <span className="font-bold text-zinc-800">Enlace Empresas:</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="break-all rounded bg-white border border-zinc-200 px-2.5 py-1.5 font-mono text-xs text-zinc-900">
                        {empresaShareUrl}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyEmpresaUrl}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                      >
                        {copiedEmpresaUrl ? (
                          <Check className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        <span>{copiedEmpresaUrl ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {isCreator && onPrivatePreview && (
                  <p className="text-sm text-amber-900 pt-1">
                    Configura arriba tu Dominio Público para compartir la app sin restricciones.
                  </p>
                )}

                {isCreator && (
                  <div className="pt-2.5 border-t border-zinc-200 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-zinc-900">
                        Play Store (TWA) y Paquete Android:
                      </span>
                      <span
                        className={`rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                          twaConfigured
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-amber-100 text-amber-950'
                        }`}
                      >
                        {twaConfigured
                          ? 'Huella SHA-256 lista'
                          : 'Falta ANDROID_TWA_SHA256_FINGERPRINTS'}
                      </span>
                    </div>
                    <div className="text-xs sm:text-sm text-zinc-700">
                      Paquete: <code className="font-mono font-bold">{twaPackage}</code> ·
                      Verificación:{' '}
                      <code className="font-mono">/.well-known/assetlinks.json</code>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSheetConfig({
                      ...sheetConfig,
                      autoSyncOnScan: !sheetConfig.autoSyncOnScan,
                    })
                  }
                  className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-sm font-bold ${
                    sheetConfig.autoSyncOnScan
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : 'border-amber-300 bg-amber-50 text-amber-950'
                  }`}
                >
                  {sheetConfig.autoSyncOnScan ? 'Sync Auto: ACTIVADO' : 'Solo Offline'}
                </button>
                <a
                  href={appOriginUrl || '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                >
                  <Smartphone className="h-4 w-4 text-emerald-600" />
                  <span>Abrir PWA</span>
                </a>
              </div>

              {(isCreator || isEmpresaOwner) && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onExportOfflineBackup}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    <HardDriveDownload className="h-4 w-4" />
                    <span>Respaldo .json</span>
                  </button>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept=".json,.kronos.json"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) await onImportOfflineBackup(f);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => backupInputRef.current?.click()}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Cargar</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
