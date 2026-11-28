import React, {useEffect, useId, useRef, useState} from 'react';
import {Html5Qrcode, Html5QrcodeSupportedFormats} from 'html5-qrcode';
import {Camera, CameraOff, Flashlight, FlashlightOff, RefreshCw} from 'lucide-react';
import {extractDniFromRawScan} from '../services/dniResolver';

interface BarcodeScannerProps {
  onDniDetected: (dni: string, rawText: string) => void;
  disabled?: boolean;
}

type TorchTrackCapabilities = MediaTrackCapabilities & {torch?: boolean};

export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({onDniDetected, disabled}) => {
  const scannerId = useId().replace(/:/g, '_');
  const containerId = `kronos_scanner_${scannerId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{dni: string; time: number}>({dni: '', time: 0});
  const onDetectedRef = useRef(onDniDetected);
  onDetectedRef.current = onDniDetected;

  const [isActive, setIsActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [togglingTorch, setTogglingTorch] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastRaw, setLastRaw] = useState<string>('');

  const getActiveVideoTrack = (): MediaStreamTrack | null => {
    const container = document.getElementById(containerId);
    const video = container?.querySelector('video') as HTMLVideoElement | null;
    const stream = video?.srcObject as MediaStream | null;
    const tracks = stream?.getVideoTracks() || [];
    return tracks[0] || null;
  };

  const detectTorchSupport = (): boolean => {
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
  };

  const applyTorchState = async (nextState: boolean): Promise<boolean> => {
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
  };

  const handleToggleTorch = async () => {
    if (!isActive || togglingTorch) return;
    setTogglingTorch(true);
    setErrorMsg(null);
    try {
      const next = !torchOn;
      const ok = await applyTorchState(next);
      if (!ok) {
        setTorchSupported(false);
        setErrorMsg(
          'Esta cámara o navegador no permite controlar la linterna. En Android usa Google Chrome para habilitar el flash.'
        );
      } else {
        setTorchSupported(true);
      }
    } finally {
      setTogglingTorch(false);
    }
  };

  const stopScanner = async () => {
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
  };

  const startScanner = async () => {
    if (starting || disabled) return;
    setErrorMsg(null);
    setStarting(true);

    try {
      await stopScanner();
      const instance = new Html5Qrcode(containerId, {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.PDF_417,
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.ITF,
        ],
      });
      scannerRef.current = instance;

      await instance.start(
        {facingMode: 'environment'},
        {
          fps: 12,
          qrbox: {width: 260, height: 150},
          aspectRatio: 1.5,
        },
        (decodedText) => {
          setLastRaw(decodedText);
          const dni = extractDniFromRawScan(decodedText);
          if (!dni) return;
          const now = Date.now();
          if (lastScanRef.current.dni === dni && now - lastScanRef.current.time < 2600) {
            return;
          }
          lastScanRef.current = {dni, time: now};
          onDetectedRef.current(dni, decodedText);
        },
        () => {
          // frame without barcode - ignore
        }
      );

      setIsActive(true);
      setTorchOn(false);
      setTorchSupported(detectTorchSupport());
      setTimeout(() => {
        if (scannerRef.current?.isScanning) {
          setTorchSupported(detectTorchSupport());
        }
      }, 350);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar la cámara.';
      setErrorMsg(
        msg.includes('NotAllowedError') || msg.includes('Permission')
          ? 'Permiso de cámara denegado. Actívalo en tu navegador o usa el ingreso manual / lector USB abajo.'
          : 'Cámara no disponible en este dispositivo. Puedes usar el teclado numérico o lector USB.'
      );
      setIsActive(false);
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    return () => {
      stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="rounded-2xl border border-zinc-300/80 bg-white/95 p-3.5 sm:p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-2.5">
        <div>
          <h3 className="text-sm font-bold text-zinc-900">Escáner DNI (Cámara)</h3>
          <p className="text-[11px] text-zinc-500">
            Código de barras posterior o QR del DNIe
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                torchOn
                  ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300 shadow-xs'
                  : 'border border-zinc-300 bg-zinc-50 text-zinc-800 hover:bg-zinc-100'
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
            onClick={isActive ? stopScanner : startScanner}
            disabled={starting || disabled}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isActive
                ? 'border border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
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
                <span>Detener</span>
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" />
                <span>Activar Cámara</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-zinc-900 to-zinc-950 border border-zinc-800 min-h-[195px] flex items-center justify-center">
        <div id={containerId} className="w-full" />
        {isActive && (
          <button
            type="button"
            onClick={handleToggleTorch}
            disabled={togglingTorch}
            aria-label={torchOn ? 'Apagar linterna' : 'Encender linterna'}
            className={`absolute bottom-3 right-3 z-20 inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shadow-lg transition-colors ${
              torchOn
                ? 'bg-amber-400 text-zinc-950'
                : 'bg-zinc-900/85 text-white border border-zinc-700 hover:bg-zinc-800'
            }`}
          >
            {torchOn ? <FlashlightOff className="h-4 w-4" /> : <Flashlight className="h-4 w-4" />}
            <span>{torchOn ? 'Luz ON' : 'Luz'}</span>
          </button>
        )}
        {!isActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-zinc-300">
            <div className="relative flex h-14 w-24 items-center justify-center mb-2.5">
              <span className="absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-zinc-500 rounded-tl-xs" />
              <span className="absolute right-0 top-0 h-3 w-3 border-r-2 border-t-2 border-zinc-500 rounded-tr-xs" />
              <span className="absolute left-0 bottom-0 h-3 w-3 border-l-2 border-b-2 border-zinc-500 rounded-bl-xs" />
              <span className="absolute right-0 bottom-0 h-3 w-3 border-r-2 border-b-2 border-zinc-500 rounded-br-xs" />
              <Camera className="h-7 w-7 text-zinc-400" />
            </div>
            <p className="text-xs font-semibold text-zinc-100">
              Listo para escanear DNI
            </p>
            <p className="mt-0.5 max-w-[240px] text-[11px] text-zinc-400">
              Usa la cámara o pasa el lector USB / teclado numérico a la derecha
            </p>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          {errorMsg}
        </div>
      )}

      {lastRaw && isActive && (
        <p className="mt-2 truncate font-mono text-[11px] text-zinc-400">
          Última lectura: {lastRaw}
        </p>
      )}
    </div>
  );
};
