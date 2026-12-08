import React, {useEffect, useState} from 'react';
import {Bluetooth, Camera, Sliders, Users} from 'lucide-react';
import {getOrCreateDeviceIdSync} from '../services/offlineDb';
import type {ScannerPreferenceMode} from '../types';

interface ConfigFleetSecuritySectionProps {
  isEmpresaOwner: boolean;
  maxChoferesPorBus?: number;
  onUpdateMaxChoferesPorBus?: (nextMax: number) => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigFleetSecuritySection: React.FC<ConfigFleetSecuritySectionProps> = ({
  isEmpresaOwner,
  maxChoferesPorBus = 2,
  onUpdateMaxChoferesPorBus,
  onNotify,
}) => {
  const [scannerMode, setScannerMode] = useState<ScannerPreferenceMode>(() => {
    if (typeof window === 'undefined') return 'auto';
    try {
      const saved = window.localStorage.getItem(
        `kronos_scanner_mode_${getOrCreateDeviceIdSync()}`
      );
      if (saved === 'camera' || saved === 'bluetooth' || saved === 'auto') return saved;
    } catch {
      // ignore
    }
    return 'auto';
  });
  const [savingMaxDrivers, setSavingMaxDrivers] = useState(false);

  useEffect(() => {
    const sync = () => {
      try {
        const saved = window.localStorage.getItem(
          `kronos_scanner_mode_${getOrCreateDeviceIdSync()}`
        );
        if (saved === 'camera' || saved === 'bluetooth' || saved === 'auto') {
          setScannerMode(saved);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('kronos:scanner-mode-changed', sync);
    return () => window.removeEventListener('kronos:scanner-mode-changed', sync);
  }, []);

  const handleSelectScannerMode = (mode: ScannerPreferenceMode) => {
    setScannerMode(mode);
    try {
      window.localStorage.setItem(`kronos_scanner_mode_${getOrCreateDeviceIdSync()}`, mode);
      window.dispatchEvent(new Event('kronos:scanner-mode-changed'));
    } catch {
      // ignore
    }
    onNotify(
      mode === 'bluetooth'
        ? 'Escáner configurado para Lector Bluetooth HID.'
        : mode === 'camera'
        ? 'Escáner configurado para Cámara del teléfono.'
        : 'Modo automático: Cámara + Lector Bluetooth activos.',
      'ok'
    );
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
      <div className="flex items-start gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-white shrink-0">
          <Sliders className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold text-zinc-950">
            Escáner y Reglas de Operación
          </h3>
          <p className="text-xs text-zinc-500">
            Elige el lector de DNI en este dispositivo y el tope de choferes por unidad.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-xs font-bold text-zinc-700 block">
          Modo de lectura de DNI en este equipo
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              {
                id: 'auto',
                label: 'Automático (Cámara + BT)',
                desc: 'Usa ambos al mismo tiempo',
                icon: <Camera className="h-4 w-4" />,
              },
              {
                id: 'camera',
                label: 'Solo Cámara PDF417',
                desc: 'Ideal con el celular en mano',
                icon: <Camera className="h-4 w-4" />,
              },
              {
                id: 'bluetooth',
                label: 'Lector Bluetooth HID',
                desc: 'Pistola 2D conectada por BT/USB',
                icon: <Bluetooth className="h-4 w-4" />,
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectScannerMode(opt.id)}
              className={`rounded-xl border p-3 text-left transition-colors ${
                scannerMode === opt.id
                  ? 'border-zinc-950 bg-zinc-950 text-white'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:bg-zinc-100'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold">
                {opt.icon}
                <span>{opt.label}</span>
              </div>
              <div
                className={`mt-0.5 text-[11px] ${
                  scannerMode === opt.id ? 'text-zinc-300' : 'text-zinc-500'
                }`}
              >
                {opt.desc}
              </div>
            </button>
          ))}
        </div>
      </div>

      {isEmpresaOwner && onUpdateMaxChoferesPorBus && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Users className="h-4 w-4 text-zinc-700 shrink-0 mt-0.5" />
            <div className="text-xs">
              <div className="font-extrabold text-zinc-900">
                Máximo de choferes activos por bus
              </div>
              <p className="text-zinc-500">
                Evita duplicar cuentas innecesarias en un mismo vehículo (ej. turno día y noche = 2).
              </p>
            </div>
          </div>

          <select
            disabled={savingMaxDrivers}
            value={maxChoferesPorBus}
            onChange={async (e) => {
              const next = Number(e.target.value);
              setSavingMaxDrivers(true);
              try {
                await onUpdateMaxChoferesPorBus(next);
                onNotify(`Máximo actualizado a ${next} choferes por bus.`, 'ok');
              } finally {
                setSavingMaxDrivers(false);
              }
            }}
            className="min-h-[42px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-extrabold text-zinc-900 shrink-0"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'chofer' : 'choferes'} por bus
              </option>
            ))}
          </select>
        </div>
      )}
    </section>
  );
};
