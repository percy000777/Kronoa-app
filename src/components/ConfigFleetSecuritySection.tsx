import React, {useEffect, useMemo, useState} from 'react';
import {
  Bluetooth,
  Camera,
  ChevronDown,
  ChevronUp,
  KeyRound,
  ScanBarcode,
} from 'lucide-react';
import {auth} from '../services/googleAuth';
import {getOrCreateDeviceIdSync} from '../services/offlineDb';
import type {BusUnit, ScannerPreferenceMode, UserRole} from '../types';
import {apiUrl} from '../utils/appUrls';

interface ConfigFleetSecuritySectionProps {
  role: UserRole;
  canSwitchRole: boolean;
  onChangeRole: (role: UserRole) => void;
  isAdmin: boolean;
  isCreator: boolean;
  isCreatorOrOwner: boolean;
  isOnline: boolean;
  unlockedPinLevel?: 'none' | 'chofer' | 'admin';
  onPinUnlockChange?: (level: 'none' | 'chofer' | 'admin') => void;
  buses: BusUnit[];
  activeBus: BusUnit;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigFleetSecuritySection: React.FC<ConfigFleetSecuritySectionProps> = ({
  role,
  canSwitchRole,
  onChangeRole,
  isAdmin,
  isCreator,
  isCreatorOrOwner,
  isOnline,
  unlockedPinLevel = 'none',
  onPinUnlockChange,
  buses,
  activeBus,
  onNotify,
}) => {
  const [showMoreFlotaSecurity, setShowMoreFlotaSecurity] = useState(false);

  const deviceId = useMemo(() => getOrCreateDeviceIdSync(), []);
  const scannerStorageKey = `kronos_scanner_mode_${deviceId}`;
  const [scannerMode, setScannerMode] = useState<ScannerPreferenceMode>(() => {
    try {
      const saved = localStorage.getItem(`kronos_scanner_mode_${getOrCreateDeviceIdSync()}`);
      if (saved === 'camera' || saved === 'bluetooth' || saved === 'auto') return saved;
    } catch {
      // ignore
    }
    return 'auto';
  });
  const [showBluetoothGuide, setShowBluetoothGuide] = useState(false);

  // PINs y desbloqueo
  const [pinTarget, setPinTarget] = useState<'admin' | 'chofer' | 'bus'>('admin');
  const [targetBusId, setTargetBusId] = useState<string>(activeBus.id);
  const [configuredBusPinIds, setConfiguredBusPinIds] = useState<string[]>([]);
  const [adminPinConfigured, setAdminPinConfigured] = useState<boolean | null>(null);
  const [choferPinConfigured, setChoferPinConfigured] = useState<boolean | null>(null);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [pinMsg, setPinMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [pendingRoleTarget, setPendingRoleTarget] = useState<'supervisor' | 'duena' | null>(null);
  const [roleUnlockPin, setRoleUnlockPin] = useState('');
  const [roleUnlockErr, setRoleUnlockErr] = useState<string | null>(null);
  const [verifyingRolePin, setVerifyingRolePin] = useState(false);

  useEffect(() => {
    setTargetBusId((prev) => (buses.some((b) => b.id === prev) ? prev : activeBus.id));
  }, [buses, activeBus.id]);

  useEffect(() => {
    if (!isCreatorOrOwner || !isOnline) return;
    fetch(apiUrl('/api/pin/meta'))
      .then((r) => r.json())
      .then(
        (d: {
          configuredBusPinIds?: string[];
          adminPinConfigured?: boolean;
          choferPinConfigured?: boolean;
        }) => {
          if (Array.isArray(d.configuredBusPinIds)) {
            setConfiguredBusPinIds(d.configuredBusPinIds);
          }
          if (typeof d.adminPinConfigured === 'boolean') {
            setAdminPinConfigured(d.adminPinConfigured);
          }
          if (typeof d.choferPinConfigured === 'boolean') {
            setChoferPinConfigured(d.choferPinConfigured);
          }
        }
      )
      .catch(() => {});
  }, [isCreatorOrOwner, isOnline]);

  const handleChangeScannerMode = (nextMode: ScannerPreferenceMode) => {
    setScannerMode(nextMode);
    try {
      localStorage.setItem(scannerStorageKey, nextMode);
      window.dispatchEvent(new Event('kronos:scanner-mode-changed'));
    } catch {
      // ignore
    }
    onNotify?.(
      nextMode === 'bluetooth'
        ? 'Método de escaneo fijado en Escáner Bluetooth 2D.'
        : nextMode === 'camera'
        ? 'Método de escaneo fijado en Cámara.'
        : 'Método de escaneo en modo Automático (Cámara + Bluetooth).',
      'info'
    );
  };

  const handleSelectRoleClick = (nextRole: UserRole) => {
    if (!canSwitchRole) return;
    if (nextRole === 'chofer') {
      setPendingRoleTarget(null);
      setRoleUnlockErr(null);
      setRoleUnlockPin('');
      onPinUnlockChange?.('none');
      onChangeRole('chofer');
      return;
    }
    if (role === 'chofer' && !isAdmin && unlockedPinLevel !== 'admin') {
      setPendingRoleTarget(nextRole);
      setRoleUnlockErr(null);
      setRoleUnlockPin('');
      return;
    }
    setPendingRoleTarget(null);
    onChangeRole(nextRole);
  };

  const handleVerifyRoleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRoleTarget) return;
    if (!isOnline) {
      setRoleUnlockErr('Sin señal de internet para validar la clave maestra en servidor.');
      return;
    }
    setRoleUnlockErr(null);
    setVerifyingRolePin(true);
    try {
      const res = await fetch(apiUrl('/api/pin/verify'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({pin: roleUnlockPin, requiredLevel: 'admin'}),
      });
      const data = (await res.json()) as {valid?: boolean; accessLevel?: string};
      if (data.valid && data.accessLevel === 'admin') {
        onPinUnlockChange?.('admin');
        onChangeRole(pendingRoleTarget);
        setPendingRoleTarget(null);
        setRoleUnlockPin('');
      } else {
        setRoleUnlockErr('Clave Maestra incorrecta.');
      }
    } catch {
      setRoleUnlockErr('Sin conexión para validar clave en servidor.');
    } finally {
      setVerifyingRolePin(false);
    }
  };

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setPinMsg({
        ok: false,
        text: 'Sin señal de internet: conecta el equipo para actualizar las claves PIN en el servidor.',
      });
      return;
    }
    setPinMsg(null);
    setSavingPin(true);
    try {
      const headers: Record<string, string> = {'Content-Type': 'application/json'};
      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
      const res = await fetch(apiUrl('/api/pin/update'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          currentAdminPin: currentPin,
          target: pinTarget,
          busId: pinTarget === 'bus' ? targetBusId : undefined,
          newPin,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        configuredBusPinIds?: string[];
        adminPinConfigured?: boolean;
        choferPinConfigured?: boolean;
      };
      if (res.ok && data.ok) {
        if (Array.isArray(data.configuredBusPinIds)) {
          setConfiguredBusPinIds(data.configuredBusPinIds);
        }
        if (typeof data.adminPinConfigured === 'boolean') {
          setAdminPinConfigured(data.adminPinConfigured);
        }
        if (typeof data.choferPinConfigured === 'boolean') {
          setChoferPinConfigured(data.choferPinConfigured);
        }
        setPinMsg({
          ok: true,
          text:
            pinTarget === 'admin'
              ? 'Clave Maestra actualizada.'
              : pinTarget === 'chofer'
              ? 'Clave General de Conductores actualizada.'
              : newPin.trim()
              ? 'Clave exclusiva del bus actualizada.'
              : 'Bus revertido a la clave general.',
        });
        setCurrentPin('');
        setNewPin('');
      } else {
        setPinMsg({ok: false, text: data.error || 'No se pudo actualizar la clave.'});
      }
    } catch {
      setPinMsg({ok: false, text: 'Error de conexión al actualizar la clave.'});
    } finally {
      setSavingPin(false);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setShowMoreFlotaSecurity((v) => !v)}
        className="min-h-[48px] w-full px-4 sm:px-5 py-3 flex items-center justify-between text-left hover:bg-zinc-50"
      >
        <div>
          <div className="text-sm font-extrabold text-zinc-950">
            Más opciones (Escáner Bluetooth y Claves PIN)
          </div>
          <div className="text-xs text-zinc-600">
            Modo actual:{' '}
            {scannerMode === 'bluetooth'
              ? 'Escáner Bluetooth 2D'
              : scannerMode === 'camera'
              ? 'Solo Cámara'
              : 'Automático (Cámara + Bluetooth)'}
          </div>
        </div>
        {showMoreFlotaSecurity ? (
          <ChevronUp className="h-5 w-5 text-zinc-600 shrink-0" />
        ) : (
          <ChevronDown className="h-5 w-5 text-zinc-600 shrink-0" />
        )}
      </button>

      {showMoreFlotaSecurity && (
        <div className="p-4 sm:p-5 pt-2 border-t border-zinc-200 space-y-4">
          {/* Método de Escaneo */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-amber-400 shrink-0">
                  <ScanBarcode className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-950">
                    Método de Escaneo en este Equipo
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-600">
                    Elige Cámara, Escáner Bluetooth 2D o ambos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBluetoothGuide((v) => !v)}
                className="min-h-[44px] rounded-xl border border-zinc-300 bg-zinc-50 px-3.5 py-2 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100"
              >
                {showBluetoothGuide ? 'Ocultar guía' : 'Cómo conectar escáner'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    id: 'auto',
                    label: 'Automático',
                    desc: 'Cámara + Bluetooth activos',
                    Icon: ScanBarcode,
                  },
                  {
                    id: 'camera',
                    label: 'Solo Cámara',
                    desc: 'Lectura PDF417 con cámara',
                    Icon: Camera,
                  },
                  {
                    id: 'bluetooth',
                    label: 'Escáner Bluetooth',
                    desc: 'Lector físico 2D',
                    Icon: Bluetooth,
                  },
                ] as const
              ).map(({id, label, desc, Icon}) => {
                const active = scannerMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleChangeScannerMode(id)}
                    className={`min-h-[56px] rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:bg-zinc-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-sm font-extrabold">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{label}</span>
                      </span>
                      {active && (
                        <span className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] uppercase text-white">
                          Activo
                        </span>
                      )}
                    </div>
                    <div className="text-xs opacity-80 mt-0.5">{desc}</div>
                  </button>
                );
              })}
            </div>

            {showBluetoothGuide && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-sm text-zinc-700 space-y-1">
                <div className="font-extrabold text-zinc-950">
                  Cómo usar lector 2D Bluetooth:
                </div>
                <p>1. Emparéjalo desde el Bluetooth de tu celular en modo teclado (HID).</p>
                <p>2. Asegúrate de que envíe Enter automático al terminar de leer el DNI.</p>
                <p>3. En Registro verás &ldquo;Escáner listo&rdquo; y podrás disparar directo.</p>
              </div>
            )}
          </div>

          {/* Claves PIN y Vista Previa de Rol */}
          {isCreatorOrOwner && (
            <div className="pt-4 border-t border-zinc-200 space-y-3">
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-5 w-5 text-zinc-900 shrink-0" />
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-950">
                    {isCreator ? 'Modo de Vista y Claves PIN' : 'Claves PIN de Flota'}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-600">
                    {!isOnline
                      ? 'Sin conexión: conecta el equipo para consultar o modificar claves PIN.'
                      : adminPinConfigured === false
                      ? 'Sin PIN maestro en entorno. Define uno abajo o usa variables de servidor.'
                      : `Maestra: ${adminPinConfigured ? 'Activa' : 'Verificando...'} · Conductores: ${
                          choferPinConfigured ? 'Activa' : 'Sin clave general'
                        }`}
                  </p>
                </div>
              </div>

              {canSwitchRole && (
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      {id: 'chofer', label: 'Conductor', sub: '1 bus'},
                      {id: 'supervisor', label: 'Supervisor', sub: 'Operativo'},
                      {id: 'duena', label: 'Creador', sub: 'Total'},
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => handleSelectRoleClick(r.id)}
                      className={`min-h-[48px] rounded-xl border px-2 py-1.5 text-center transition-colors ${
                        role === r.id
                          ? 'border-zinc-900 bg-zinc-900 text-white'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                      }`}
                    >
                      <div className="text-sm font-bold leading-tight">{r.label}</div>
                      <div className="text-xs opacity-80">{r.sub}</div>
                    </button>
                  ))}
                </div>
              )}

              {pendingRoleTarget && (
                <form
                  onSubmit={handleVerifyRoleUnlock}
                  className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2"
                >
                  <p className="text-sm font-bold text-amber-950">
                    Ingresa Clave Maestra para activar vista {pendingRoleTarget}:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="password"
                      value={roleUnlockPin}
                      onChange={(e) => setRoleUnlockPin(e.target.value)}
                      placeholder="Clave maestra"
                      className="min-h-[48px] flex-1 min-w-[160px] rounded-xl border border-amber-300 bg-white px-3 font-mono text-sm"
                    />
                    <button
                      type="submit"
                      disabled={verifyingRolePin || !roleUnlockPin.trim() || !isOnline}
                      className="min-h-[48px] rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white disabled:opacity-50"
                    >
                      {verifyingRolePin ? 'Validando...' : 'Activar'}
                    </button>
                  </div>
                  {roleUnlockErr && (
                    <p className="text-xs sm:text-sm font-semibold text-red-600">
                      {roleUnlockErr}
                    </p>
                  )}
                </form>
              )}

              <form onSubmit={handleUpdatePin} className="space-y-2.5 pt-1">
                <select
                  value={pinTarget}
                  onChange={(e) => {
                    setPinTarget(e.target.value as 'admin' | 'chofer' | 'bus');
                    setPinMsg(null);
                  }}
                  className="w-full min-h-[48px] rounded-xl border border-zinc-300 bg-white px-3 text-sm font-bold text-zinc-900"
                >
                  <option value="admin">Clave Maestra (Administración)</option>
                  <option value="chofer">Clave General de Conductores</option>
                  <option value="bus">Clave Exclusiva para un Bus</option>
                </select>

                {pinTarget === 'bus' && (
                  <select
                    value={targetBusId}
                    onChange={(e) => setTargetBusId(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-zinc-300 bg-zinc-50 px-3 text-sm font-semibold text-zinc-900"
                  >
                    {buses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.plate} · {b.clientCompany}{' '}
                        {configuredBusPinIds.includes(b.id) ? '(Propia)' : '(General)'}
                      </option>
                    ))}
                  </select>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="password"
                    placeholder="Clave actual"
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    className="min-h-[48px] rounded-xl border border-zinc-300 px-3 font-mono text-sm"
                  />
                  <input
                    type="password"
                    placeholder={pinTarget === 'bus' ? 'Nueva (o vacío)' : 'Nueva (mín. 4)'}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    className="min-h-[48px] rounded-xl border border-zinc-300 px-3 font-mono text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={
                    savingPin ||
                    !isOnline ||
                    !currentPin ||
                    (pinTarget !== 'bus' && newPin.length < 4)
                  }
                  className="min-h-[48px] w-full rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {savingPin ? 'Guardando...' : 'Guardar Clave PIN'}
                </button>
                {pinMsg && (
                  <p
                    className={`text-sm font-semibold ${
                      pinMsg.ok ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {pinMsg.text}
                  </p>
                )}
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
