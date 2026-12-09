import React, {useRef} from 'react';
import {
  Cloud,
  Copy,
  Database,
  Download,
  RefreshCw,
  Share2,
  Smartphone,
  Upload,
} from 'lucide-react';
import type {SheetConfig} from '../types';
import {PWAInstallButton} from './PWAInstallButton';

interface ConfigSystemSectionProps {
  isOnline: boolean;
  sheetConfig: SheetConfig;
  cachedDniCount: number;
  pendingSyncCount: number;
  totalRecordsCount: number;
  sharedAppUrl?: string;
  customPublicUrl?: string;
  onUpdateSheetConfig: (next: SheetConfig) => Promise<void>;
  onActivateOnlineTransfer: () => Promise<void>;
  onExportOfflineBackup: () => Promise<void>;
  onImportOfflineBackup: (file: File) => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigSystemSection: React.FC<ConfigSystemSectionProps> = ({
  isOnline,
  sheetConfig,
  cachedDniCount,
  pendingSyncCount,
  totalRecordsCount,
  sharedAppUrl,
  customPublicUrl,
  onUpdateSheetConfig,
  onActivateOnlineTransfer,
  onExportOfflineBackup,
  onImportOfflineBackup,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const effectiveShareUrl = customPublicUrl || sharedAppUrl || window.location.origin;

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(effectiveShareUrl);
      onNotify('Enlace oficial copiado.', 'ok');
    } catch {
      onNotify('No se pudo copiar el enlace.', 'err');
    }
  };

  return (
    <div className="space-y-4">
      {/* PWA Install & Share URL */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3.5">
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-950 text-white shrink-0">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-zinc-950">App Instalable (PWA) y Enlace</h3>
            <p className="text-xs text-zinc-500">
              Instala KRONOS directo en la pantalla de inicio del celular o comparte el enlace con tu flota.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton
            alwaysShowInBrowser
            label="Instalar App KRONOS"
            sharedAppUrl={sharedAppUrl}
            customPublicUrl={customPublicUrl}
          />
          <PWAInstallButton
            alwaysOpenGuide
            buttonTone="light"
            label="Ver QR y pasos (Android / iPhone)"
            sharedAppUrl={sharedAppUrl}
            customPublicUrl={customPublicUrl}
          />
          <button
            type="button"
            onClick={() => void handleCopyShareUrl()}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
          >
            <Share2 className="h-4 w-4" />
            <span>Copiar enlace de acceso</span>
          </button>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="font-mono text-zinc-700 truncate">{effectiveShareUrl}</span>
          <button
            type="button"
            onClick={() => void handleCopyShareUrl()}
            className="text-zinc-600 hover:text-zinc-950 shrink-0"
            aria-label="Copiar URL"
          >
            <Copy className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* Cloud Sync & Offline Cache */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
            <Cloud className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-zinc-950">Sincronización y Caché Offline</h3>
            <p className="text-xs text-zinc-500">
              Todos los escaneos sin señal se guardan en el teléfono y suben automáticamente al reconectar.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-center">
            <div className="text-[11px] font-bold text-zinc-500">Pendientes subir</div>
            <div className="mt-0.5 text-xl font-black text-amber-600 tabular-nums">
              {pendingSyncCount}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-center">
            <div className="text-[11px] font-bold text-zinc-500">Registros totales</div>
            <div className="mt-0.5 text-xl font-black text-zinc-950 tabular-nums">
              {totalRecordsCount}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-center">
            <div className="text-[11px] font-bold text-zinc-500">DNIs en caché</div>
            <div className="mt-0.5 text-xl font-black text-emerald-700 tabular-nums">
              {cachedDniCount}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
          <div className="text-xs">
            <div className="font-extrabold text-zinc-900">Subida automática al escanear</div>
            <p className="text-zinc-500">
              {sheetConfig.autoSyncOnScan
                ? 'Activa: sube apenas haya conexión.'
                : 'En espera local: puedes subir manualmente cuando quieras.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              void onUpdateSheetConfig({
                ...sheetConfig,
                autoSyncOnScan: !sheetConfig.autoSyncOnScan,
              })
            }
            className={`min-h-[40px] rounded-xl px-4 text-xs font-extrabold transition-colors ${
              sheetConfig.autoSyncOnScan
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100'
            }`}
          >
            {sheetConfig.autoSyncOnScan ? 'Auto-sync Activo' : 'Activar Auto-sync'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!isOnline}
            onClick={() => void onActivateOnlineTransfer()}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Sincronizar ahora</span>
          </button>

          <button
            type="button"
            onClick={() => void onExportOfflineBackup()}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
          >
            <Download className="h-4 w-4" />
            <span>Descargar respaldo (.kronos.json)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
          >
            <Upload className="h-4 w-4" />
            <span>Restaurar respaldo</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.kronos.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImportOfflineBackup(file);
              e.target.value = '';
            }}
          />
        </div>
      </section>

      <div className="rounded-xl border border-zinc-200 bg-white p-3.5 text-xs text-zinc-500 flex items-center gap-2">
        <Database className="h-4 w-4 shrink-0 text-zinc-400" />
        <span>
          Tus datos locales permanecen cifrados en la memoria del navegador hasta que cierres sesión.
        </span>
      </div>
    </div>
  );
};
