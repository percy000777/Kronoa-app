import React, {Component, type ReactNode} from 'react';
import {AlertTriangle, RefreshCw} from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  reloading: boolean;
}

function isChunkLoadMessage(msg: string): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('loading chunk') ||
    lower.includes('failed to fetch')
  );
}

async function clearCachesAndReload() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    window.location.reload();
    return;
  }
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
    }
  } catch {
    // ignore cleanup issues
  }
  window.location.reload();
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {hasError: false, message: '', reloading: false};

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado en la aplicación.',
      reloading: false,
    };
  }

  componentDidCatch(error: Error) {
    if (isChunkLoadMessage(error?.message || '') && typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const key = 'kronos_chunk_autoreload';
        const last = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - last > 15000) {
          sessionStorage.setItem(key, String(Date.now()));
          this.setState({reloading: true});
          void clearCachesAndReload();
        }
      } catch {
        // ignore sessionStorage error
      }
    }
  }

  render() {
    if (this.state.hasError) {
      const isStaleVersion = isChunkLoadMessage(this.state.message);
      return (
        <div className="min-h-screen bg-[#0b0e14] flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl space-y-4 text-center text-white">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-400 border border-red-500/30">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-bold text-white">
              {this.state.reloading
                ? 'Actualizando KRONOS a la última versión...'
                : isStaleVersion
                ? 'Hay una versión nueva de KRONOS disponible'
                : 'Ocurrió un problema en KRONOS'}
            </h1>
            <p className="text-xs text-zinc-400 break-words">
              {isStaleVersion
                ? 'El navegador tenía guardada una versión anterior. Toca el botón para limpiar caché y cargar la actualización.'
                : this.state.message}
            </p>
            <button
              type="button"
              disabled={this.state.reloading}
              onClick={() => {
                this.setState({reloading: true});
                void clearCachesAndReload();
              }}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${this.state.reloading ? 'animate-spin' : ''}`} />
              <span>
                {this.state.reloading ? 'Actualizando...' : 'Actualizar y Recargar'}
              </span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
