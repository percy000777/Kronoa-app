import React, {useCallback, useEffect, useId, useRef, useState} from 'react';
import {Html5Qrcode, Html5QrcodeSupportedFormats} from 'html5-qrcode';
import {Camera, CameraOff, Flashlight, FlashlightOff, RefreshCw} from 'lucide-react';
import {extractDniWithConfidence} from '../services/dniResolver';
import {unlockAudioContext} from '../services/sound';
import {CameraPermissionGuide} from './CameraPermissionGuide';

interface BarcodeScannerProps {
  onDniDetected: (dni: string, rawText: string) => void;
  onOpenOtherModes?: () => void;
  disabled?: boolean;
}

type TorchTrackCapabilities = MediaTrackCapabilities & {torch?: boolean};
type PermissionViewState = 'ready' | 'pre_prompt' | 'denied' | 'unavailable';

const CAMERA_CONSENT_KEY = 'kronos_camera_consented_v1';

export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({
  onDniDetected,
  onOpenOtherModes,
  disabled,
}) => {
  const scannerId = useId().replace(/:/g, '_');
  const containerId = `kronos_scanner_${scannerId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{dni: string; time: number}>({dni: '', time: 0});
  const confirmBufferRef = useRef<{dni: string; time: number; count: number}>({
    dni: '',
    time: 0,
    count: 0,
  });
  const onDetectedRef = useRef(onDniDetected);
  onDetectedRef.current = onDniDetected;
  const startingRef = useRef(false);
  const autoStartAttemptedRef = useRef(false);

  const [isActive, setIsActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [permissionView, setPermissionView] = useState<PermissionViewState>('pre_prompt');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [togglingTorch, setTogglingTorch] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastScanDisplay, setLastScanDisplay] = useState<{
    recognized: boolean;
    label: string;
  } | null>(null);

  const getActiveVideoTrack = useCallback((): MediaStreamTrack | null => {
    const container = document.getElementById(containerId);
    const video = container?.querySelector('video') as HTMLVideoElement | null;
    const stream = video?.srcObject as MediaStream | null;
    const tracks = stream?.getVideoTracks() || [];
    return tracks[0] || null;
  }, [containerId]);

  const detectTorchSupport = useCallback((): boolean => {
    const instance = scannerRef.current;
    try {
      if (instance && instance.isScanning) {
        const caps = instance.getRunningTrackCameraCapabilities();
        if (caps?.torchFeature?.()?.isSupported()) {
          return true;
        }
      }
    } catch {
      // fallback to video track capabilities
    }

    try {
      const track = getActiveVideoTrack();
      if (track && typeof track.getCapabilities === 'function') {
        const caps = track.getCapabilities() as TorchTrackCapabilities;
        if (caps?.torch) return true;
      }
    } catch {
      // ignore
    }
    return false;
  }, [getActiveVideoTrack]);

  const applyTorchState = useCallback(
    async (nextState: boolean): Promise<boolean> => {
      const instance = scannerRef.current;
      try {
        if (instance && instance.isScanning) {
          const torchFeature = instance.getRunningTrackCameraCapabilities()?.torchFeature?.();
          if (torchFeature?.isSupported()) {
            await torchFeature.apply(nextState);
            setTorchOn(nextState);
            return true;
          }
        }
      } catch {
        // try direct MediaStreamTrack fallback below
      }

      try {
        const track = getActiveVideoTrack();
        if (track) {
          await track.applyConstraints({
            advanced: [{torch: nextState} as MediaTrackConstraintSet],
          });
          setTorchOn(nextState);
          return true;
        }
      } catch {
        // hardware does not expose torch
      }
      return false;
    },
    [getActiveVideoTrack]
  );

  const handleToggleTorch = async () => {
    if (!isActive || togglingTorch) return;
    unlockAudioContext();
    setTogglingTorch(true);
    setErrorMsg(null);
    try {
      const next = !torchOn;
      const ok = await applyTorchState(next);
      if (!ok) {
        setTorchSupported(false);
        setErrorMsg(
          'Este celular no permite encender la linterna desde el navegador. Usa Google Chrome en Android.'
        );
      } else {
        setTorchSupported(true);
      }
    } finally {
      setTogglingTorch(false);
    }
  };

  const stopScanner = useCallback(async () => {
    if (torchOn) {
      await applyTorchState(false).catch(() => {});
    }
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // ignore cleanup errors
      }
    }
    setTorchOn(false);
    setTorchSupported(false);
    setIsActive(false);
    setLastScanDisplay(null);
  }, [torchOn, applyTorchState]);

  const startScanner = useCallback(async () => {
    if (startingRef.current || disabled) return;
    unlockAudioContext();
    startingRef.current = true;
    setErrorMsg(null);
    setLastScanDisplay(null);
    setStarting(true);

    try {
      await stopScanner();
      const instance = new Html5Qrcode(containerId, {
        verbose: false,
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: true,
        },
        formatsToSupport: [
          Html5QrcodeSupportedFormats.PDF_417,
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.ITF,
        ],
      });
      scannerRef.current = instance;

      await instance.start(
        {facingMode: 'environment'},
        {
          fps: 20,
          qrbox: (viewfinderWidth, viewfinderHeight) => ({
            width: Math.max(200, Math.min(Math.round(viewfinderWidth * 0.88), 340)),
            height: Math.max(110, Math.min(Math.round(viewfinderHeight * 0.56), 175)),
          }),
          aspectRatio: 1.5,
        },
        (decodedText) => {
          const {dni, highConfidence} = extractDniWithConfidence(decodedText);
          if (!dni) {
            setLastScanDisplay({recognized: false, label: 'Código no reconocido'});
            return;
          }

          const now = Date.now();
          if (lastScanRef.current.dni === dni && now - lastScanRef.current.time < 1500) {
            return;
          }

          // Doble confirmación en lecturas heurísticas de baja confianza para evitar errores por reflejo
          if (!highConfidence) {
            const prev = confirmBufferRef.current;
            if (prev.dni === dni && now - prev.time < 1200) {
              confirmBufferRef.current = {dni, time: now, count: prev.count + 1};
            } else {
              confirmBufferRef.current = {dni, time: now, count: 1};
              setLastScanDisplay({recognized: true, label: 'Confirmando lectura...'});
              return;
            }
            if (confirmBufferRef.current.count < 2) {
              return;
            }
          }

          confirmBufferRef.current = {dni: '', time: 0, count: 0};
          lastScanRef.current = {dni, time: now};
          setLastScanDisplay({recognized: true, label: `DNI ${dni}`});
          onDetectedRef.current(dni, decodedText);
        },
        () => {
          // frame without barcode - ignore
        }
      );

      try {
        window.localStorage.setItem(CAMERA_CONSENT_KEY, '1');
      } catch {
        // ignore storage errors
      }
      setPermissionView('ready');
      setIsActive(true);
      setTorchOn(false);
      setTorchSupported(detectTorchSupport());
      setTimeout(() => {
        if (scannerRef.current?.isScanning) {
          setTorchSupported(detectTorchSupport());
        }
      }, 350);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isPermissionDenied =
        msg.includes('NotAllowedError') ||
        msg.includes('Permission') ||
        msg.toLowerCase().includes('denied');

      setPermissionView(isPermissionDenied ? 'denied' : 'unavailable');
      setErrorMsg(
        isPermissionDenied
          ? 'Permiso de cámara bloqueado. Sigue los pasos de la guía o digita el DNI.'
          : 'No pudimos abrir la cámara. Puedes digitar el DNI o usar lector Bluetooth.'
      );
      setIsActive(false);
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [containerId, detectTorchSupport, disabled, stopScanner]);

  useEffect(() => {
    if (disabled || autoStartAttemptedRef.current) return;
    autoStartAttemptedRef.current = true;

    let cancelled = false;
    const initCameraState = async () => {
      let alreadyConsented = false;
      try {
        alreadyConsented = window.localStorage.getItem(CAMERA_CONSENT_KEY) === '1';
      } catch {
        alreadyConsented = false;
      }

      if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
        try {
          const perm = await navigator.permissions.query({
            name: 'camera' as PermissionName,
          });
          if (cancelled) return;
          if (perm.state === 'granted') {
            setPermissionView('ready');
            void startScanner();
            return;
          }
          if (perm.state === 'denied') {
            setPermissionView('denied');
            return;
          }
        } catch {
          // Safari / navegadores sin Permissions API para cámara
        }
      }

      if (alreadyConsented) {
        setPermissionView('ready');
        void startScanner();
      } else {
        setPermissionView('pre_prompt');
      }
    };

    void initCameraState();

    return () => {
      cancelled = true;
      void stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="rounded-2xl border border-zinc-300/80 bg-white/95 p-3.5 sm:p-4 shadow-xs min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-2.5">
        <div className="min-w-0">
          <h3 className="text-base font-extrabold text-zinc-900">Escáner DNI (Cámara)</h3>
          <p className="text-xs sm:text-sm text-zinc-600">
            Apunta al código de barras atrás del DNI o al QR del DNIe
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isActive && (
            <button
              type="button"
              onClick={handleToggleTorch}
              disabled={togglingTorch}
              title={
                torchSupported
                  ? 'Encender o apagar linterna de la cámara'
                  : 'Intentar encender linterna de la cámara'
              }
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                torchOn
                  ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300 shadow-xs'
                  : 'border border-zinc-300 bg-zinc-50 text-zinc-900 hover:bg-zinc-100'
              }`}
            >
              {torchOn ? (
                <>
                  <FlashlightOff className="h-4 w-4 shrink-0" />
                  <span>Apagar Luz</span>
                </>
              ) : (
                <>
                  <Flashlight className="h-4 w-4 shrink-0" />
                  <span>Linterna</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={isActive ? () => void stopScanner() : () => void startScanner()}
            disabled={starting || disabled}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
              isActive
                ? 'border border-zinc-300 bg-zinc-100 text-zinc-900 hover:bg-zinc-200'
                : 'bg-zinc-900 text-white hover:bg-zinc-800 shadow-xs'
            }`}
          >
            {starting ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Abriendo...</span>
              </>
            ) : isActive ? (
              <>
                <CameraOff className="h-4 w-4" />
                <span>Pausar</span>
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" />
                <span>Abrir Cámara</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-zinc-900 to-zinc-950 border border-zinc-800 min-h-[225px] flex items-center justify-center">
        <div id={containerId} className={isActive || starting ? 'w-full' : 'hidden'} />

        {/* Guía visual ancha para código PDF417 del DNI peruano */}
        {isActive && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4">
            <div className="relative h-28 w-[86%] max-w-[330px] rounded-xl border-2 border-emerald-400/75 shadow-[0_0_0_9999px_rgba(9,9,11,0.34)]">
              <span className="absolute -left-0.5 -top-0.5 h-5 w-5 rounded-tl-xl border-l-4 border-t-4 border-emerald-300" />
              <span className="absolute -right-0.5 -top-0.5 h-5 w-5 rounded-tr-xl border-r-4 border-t-4 border-emerald-300" />
              <span className="absolute -left-0.5 -bottom-0.5 h-5 w-5 rounded-bl-xl border-l-4 border-b-4 border-emerald-300" />
              <span className="absolute -right-0.5 -bottom-0.5 h-5 w-5 rounded-br-xl border-r-4 border-b-4 border-emerald-300" />
              <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-emerald-400/80 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
            </div>
            <span className="mt-2.5 rounded-lg bg-zinc-950/85 px-3 py-1 text-xs font-bold text-white shadow">
              Alinea el código de barras dentro del recuadro
            </span>
          </div>
        )}

        {!isActive && !starting && (
          <CameraPermissionGuide
            mode={permissionView === 'ready' ? 'pre_prompt' : permissionView}
            starting={starting}
            onStartCamera={() => void startScanner()}
            onUseOtherMode={onOpenOtherModes}
          />
        )}
      </div>

      {errorMsg && (
        <div className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-semibold text-amber-950">
          {errorMsg}
        </div>
      )}

      {lastScanDisplay && isActive && (
        <p
          className={`mt-2.5 truncate font-mono text-sm font-bold ${
            lastScanDisplay.recognized ? 'text-emerald-700' : 'text-amber-700'
          }`}
        >
          Última lectura: {lastScanDisplay.label}
        </p>
      )}
    </div>
  );
};
