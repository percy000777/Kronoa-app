import React, {useEffect, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Bus,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import type {AccountType} from '../types';
import {
  checkEmailAccountStatus,
  sendPasswordReset,
} from '../services/googleAuth';
import {KronosLogoMark} from './KronosLogoMark';
import {PWAInstallButton} from './PWAInstallButton';

export interface AuthSignupPayload {
  email: string;
  password: string;
  isRegister: boolean;
  accountType: AccountType;
  displayName?: string;
  plate?: string;
  companyName?: string;
  inviteCode?: string;
}

interface AuthGateScreenProps {
  initialInviteCode?: string;
  initialAccountType?: AccountType;
  isOnline: boolean;
  isStandalone: boolean;
  isNativeApp: boolean;
  isInAppBrowser: boolean;
  signingInGate: boolean;
  authGateError: string | null;
  apkDownloadUrl?: string;
  sharedAppUrl?: string;
  effectiveCustomDomain?: string;
  onClearError: () => void;
  onGoogleLogin: (opts: {accountType: AccountType; inviteCode?: string}) => Promise<void>;
  onEmailAuthSubmit: (payload: AuthSignupPayload) => Promise<{code?: string} | void>;
}

type AuthStep =
  | 'home'
  | 'invite'
  | 'email_check'
  | 'email_login'
  | 'signup_role'
  | 'signup_details';

const SHOW_INDEPENDENT_DRIVER_OPTION = false;

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  initialInviteCode = '',
  initialAccountType = 'empresa',
  isOnline,
  isStandalone,
  isNativeApp,
  isInAppBrowser,
  signingInGate,
  authGateError,
  apkDownloadUrl,
  sharedAppUrl,
  effectiveCustomDomain,
  onClearError,
  onGoogleLogin,
  onEmailAuthSubmit,
}) => {
  const [step, setStep] = useState<AuthStep>(() =>
    initialInviteCode ? 'invite' : 'home'
  );
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accountType, setAccountType] = useState<AccountType>(
    initialInviteCode.startsWith('KR')
      ? 'empresa'
      : initialInviteCode.startsWith('DR')
      ? 'conductor'
      : initialAccountType
  );
  const [displayName, setDisplayName] = useState('');
  const [busPlate, setBusPlate] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [googleHintOnly, setGoogleHintOnly] = useState(false);

  useEffect(() => {
    if (initialInviteCode) {
      setInviteCode(initialInviteCode);
      setStep('invite');
      if (initialInviteCode.startsWith('KR')) {
        setAccountType('empresa');
      }
    }
  }, [initialInviteCode]);

  const activeError = localError || authGateError;

  const resetMessages = () => {
    setLocalError(null);
    setInfoMsg(null);
    onClearError();
  };

  const cleanInvite = inviteCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');

  const handleCheckEmailContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setGoogleHintOnly(false);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setLocalError('Escribe un correo válido (ejemplo: tu.nombre@gmail.com).');
      return;
    }
    if (!isOnline) {
      setLocalError('Necesitas internet la primera vez para verificar tu correo.');
      return;
    }
    setCheckingEmail(true);
    try {
      const detection = await checkEmailAccountStatus(trimmed);
      if (detection.status === 'google_only') {
        setGoogleHintOnly(true);
        setInfoMsg('Este correo entra con Google. Toca el botón de Google para entrar rápido.');
        return;
      }
      if (detection.status === 'password') {
        setStep('email_login');
        return;
      }
      if (cleanInvite) {
        setAccountType(cleanInvite.startsWith('KR') ? 'empresa' : 'conductor');
        setStep('signup_details');
      } else if (!SHOW_INDEPENDENT_DRIVER_OPTION) {
        setAccountType('empresa');
        setStep('signup_details');
      } else {
        setStep('signup_role');
      }
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'No se pudo revisar el correo.'
      );
    } finally {
      setCheckingEmail(false);
    }
  };

  const handleForgotPassword = async () => {
    resetMessages();
    if (!isOnline) {
      setLocalError('Necesitas internet para enviarte el enlace de recuperación.');
      return;
    }
    setSendingReset(true);
    try {
      await sendPasswordReset(email);
      setInfoMsg(
        `Te enviamos un correo a ${email.trim().toLowerCase()} para cambiar tu contraseña. Revisa tu bandeja o carpeta de spam.`
      );
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'No pudimos enviar el correo de recuperación.'
      );
    } finally {
      setSendingReset(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!password || password.length < 6) {
      setLocalError('Ingresa tu contraseña (mínimo 6 caracteres).');
      return;
    }
    await onEmailAuthSubmit({
      email,
      password,
      isRegister: false,
      accountType: cleanInvite.startsWith('KR') ? 'empresa' : accountType,
      inviteCode: cleanInvite || undefined,
    });
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!displayName.trim()) {
      setLocalError('Escribe tu nombre completo.');
      return;
    }
    if (!cleanInvite && accountType === 'conductor' && !busPlate.trim()) {
      setLocalError('Escribe la placa de tu bus (ejemplo: ABC-123).');
      return;
    }
    if (!cleanInvite && accountType === 'empresa' && !companyName.trim()) {
      setLocalError('Escribe el nombre de tu empresa.');
      return;
    }
    if (!password || password.length < 6) {
      setLocalError('Crea una contraseña de al menos 6 caracteres.');
      return;
    }
    const result = await onEmailAuthSubmit({
      email,
      password,
      isRegister: true,
      accountType: cleanInvite.startsWith('KR') ? 'empresa' : accountType,
      displayName: displayName.trim(),
      plate: busPlate.trim().toUpperCase() || undefined,
      companyName: companyName.trim() || undefined,
      inviteCode: cleanInvite || undefined,
    });
    if (result?.code === 'auth/email-already-in-use') {
      setStep('email_login');
      setInfoMsg('Este correo ya tiene cuenta. Ingresa tu contraseña para entrar.');
      setLocalError(null);
      onClearError();
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-3xl border border-amber-500/45 bg-gradient-to-b from-[#1a150b] to-zinc-950 p-5 sm:p-7 text-white shadow-2xl space-y-5 mt-4 sm:mt-6">
      <div className="text-center space-y-2">
        <KronosLogoMark className="mx-auto h-20 w-20 rounded-2xl border border-amber-500/60 shadow-lg" />
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">
          KRONOS · Control de Flotas
        </h1>
        <p className="text-sm leading-relaxed text-zinc-300">
          {step === 'home' && 'Control de pasajeros y garita. 7 días de prueba gratis.'}
          {step === 'invite' && 'Ingresa el código que te envió tu empresa o el administrador.'}
          {step === 'email_check' && 'Escribe tu correo para entrar o crear tu cuenta.'}
          {step === 'email_login' && 'Ingresa tu contraseña para entrar a KRONOS.'}
          {step === 'signup_role' && 'Cuenta nueva: elige cómo usarás KRONOS.'}
          {step === 'signup_details' &&
            (cleanInvite
              ? 'Completa tus datos para activar tu código.'
              : accountType === 'empresa'
              ? 'Completa los datos de tu empresa (7 días gratis).'
              : 'Completa los datos de tu bus (7 días gratis).')}
        </p>
      </div>

      {cleanInvite && step !== 'home' && step !== 'invite' && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-sm">
          <span className="text-emerald-200 font-semibold">
            Código listo: <strong className="font-mono text-white">{cleanInvite}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              resetMessages();
              setStep('invite');
            }}
            className="min-h-[44px] inline-flex items-center px-2.5 text-xs sm:text-sm font-bold text-emerald-300 underline shrink-0"
          >
            Cambiar
          </button>
        </div>
      )}

      {isInAppBrowser && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2.5 text-left text-sm text-amber-200">
          <strong>Abre en Chrome o Safari:</strong> toca el menú <strong>⋮</strong> o{' '}
          <strong>Compartir</strong> y elige <strong>Abrir en navegador</strong>.
        </div>
      )}

      {infoMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-3 text-left text-sm text-emerald-100">
          <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
          <span>{infoMsg}</span>
        </div>
      )}

      {activeError && (
        <div className="rounded-xl border border-red-400/60 bg-red-500/15 px-3.5 py-3 text-left text-sm font-medium text-red-100 space-y-2">
          <div>{activeError}</div>
          {(activeError.toLowerCase().includes('caché') ||
            activeError.toLowerCase().includes('api-key-not-valid')) && (
            <button
              type="button"
              onClick={() => {
                const win = window as unknown as {__kronosRecoverApp?: () => void};
                if (typeof win.__kronosRecoverApp === 'function') {
                  win.__kronosRecoverApp();
                } else {
                  window.location.reload();
                }
              }}
              className="min-h-[40px] w-full rounded-xl bg-amber-400 px-3 py-2 text-xs font-extrabold text-zinc-950 hover:bg-amber-300"
            >
              Limpiar caché y recargar KRONOS
            </button>
          )}
        </div>
      )}

      {step === 'home' && (
        <div className="space-y-3">
          <button
            type="button"
            disabled={signingInGate || !isOnline}
            onClick={() => {
              resetMessages();
              void onGoogleLogin({accountType: initialAccountType});
            }}
            className="min-h-[52px] w-full inline-flex items-center justify-center gap-2.5 rounded-2xl bg-amber-400 px-5 py-3 text-base font-extrabold text-zinc-950 shadow-lg hover:bg-amber-300 disabled:opacity-50 transition-all active:scale-[0.98]"
          >
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <span>{signingInGate ? 'Conectando...' : 'Continuar con Google'}</span>
          </button>

          <button
            type="button"
            disabled={signingInGate}
            onClick={() => {
              resetMessages();
              setStep('invite');
            }}
            className="min-h-[48px] w-full inline-flex items-center justify-center gap-2.5 rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm font-bold text-white hover:bg-zinc-800 transition-colors"
          >
            <KeyRound className="h-5 w-5 text-emerald-400 shrink-0" />
            <span>Tengo código de empresa / conductor</span>
          </button>

          <button
            type="button"
            disabled={signingInGate}
            onClick={() => {
              resetMessages();
              setStep('email_check');
            }}
            className="min-h-[48px] w-full inline-flex items-center justify-center gap-2.5 rounded-2xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-sm font-bold text-zinc-200 hover:bg-zinc-900 transition-colors"
          >
            <Mail className="h-5 w-5 text-zinc-400 shrink-0" />
            <span>Entrar con correo</span>
          </button>

          {!isStandalone && !isNativeApp && (
            <div className="pt-1">
              <PWAInstallButton
                variant="discreet"
                alwaysShowInBrowser
                apkDownloadUrl={apkDownloadUrl}
                sharedAppUrl={sharedAppUrl}
                customPublicUrl={effectiveCustomDomain}
              />
            </div>
          )}
        </div>
      )}

      {step === 'invite' && (
        <div className="space-y-4">
          <div className="text-left space-y-1.5">
            <label className="block text-sm font-bold text-zinc-200">
              Código de invitación
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-amber-400" />
              <input
                type="text"
                autoFocus
                value={inviteCode}
                onChange={(e) => {
                  resetMessages();
                  const val = e.target.value.toUpperCase().trim();
                  setInviteCode(val);
                  if (val.startsWith('KR')) setAccountType('empresa');
                  else if (val.startsWith('DR')) setAccountType('conductor');
                }}
                placeholder="Ej. DR8K4P o KR9M2X"
                className="w-full min-h-[50px] rounded-2xl border border-zinc-700 bg-zinc-900 pl-11 pr-4 py-2 font-mono text-base font-bold uppercase tracking-wider text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={signingInGate || !isOnline}
            onClick={() => {
              resetMessages();
              if (cleanInvite.length < 6) {
                setLocalError('Escribe el código completo (al menos 6 caracteres).');
                return;
              }
              void onGoogleLogin({
                accountType: cleanInvite.startsWith('KR') ? 'empresa' : 'conductor',
                inviteCode: cleanInvite,
              });
            }}
            className="min-h-[50px] w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-400 px-4 py-3 text-base font-extrabold text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
          >
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <span>{signingInGate ? 'Conectando...' : 'Validar código con Google'}</span>
          </button>

          <button
            type="button"
            disabled={signingInGate}
            onClick={() => {
              resetMessages();
              if (cleanInvite.length < 6) {
                setLocalError('Escribe el código completo (al menos 6 caracteres).');
                return;
              }
              setStep('email_check');
            }}
            className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-zinc-800"
          >
            <Mail className="h-4 w-4 text-zinc-300 shrink-0" />
            <span>Validar código con mi correo</span>
          </button>

          <button
            type="button"
            onClick={() => {
              resetMessages();
              setStep('home');
            }}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 text-sm font-bold text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Volver al inicio</span>
          </button>
        </div>
      )}

      {step === 'email_check' && (
        <form onSubmit={handleCheckEmailContinue} className="space-y-4 text-left">
          <div className="space-y-1.5">
            <label className="block text-sm font-bold text-zinc-200">
              Correo electrónico
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
              <input
                type="email"
                autoFocus
                required
                value={email}
                onChange={(e) => {
                  resetMessages();
                  setGoogleHintOnly(false);
                  setEmail(e.target.value);
                }}
                placeholder="nombre@gmail.com"
                className="w-full min-h-[50px] rounded-2xl border border-zinc-700 bg-zinc-900 pl-11 pr-4 py-2 text-base text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          {googleHintOnly ? (
            <button
              type="button"
              disabled={signingInGate || !isOnline}
              onClick={() => {
                resetMessages();
                void onGoogleLogin({accountType, inviteCode: cleanInvite || undefined});
              }}
              className="min-h-[50px] w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-400 px-4 py-3 text-base font-extrabold text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
            >
              <ShieldCheck className="h-5 w-5" />
              <span>Continuar con Google</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={checkingEmail || !isOnline}
              className="min-h-[50px] w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-base font-extrabold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <span>{checkingEmail ? 'Verificando...' : 'Continuar'}</span>
              <ArrowRight className="h-5 w-5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              resetMessages();
              setStep(cleanInvite ? 'invite' : 'home');
            }}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 text-sm font-bold text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Volver</span>
          </button>
        </form>
      )}

      {step === 'email_login' && (
        <form onSubmit={handleLoginSubmit} className="space-y-4 text-left">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-2.5 text-sm">
            <span className="truncate font-semibold text-zinc-200">{email.trim().toLowerCase()}</span>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setStep('email_check');
              }}
              className="min-h-[44px] inline-flex items-center px-2.5 text-xs sm:text-sm font-bold text-amber-400 hover:underline shrink-0"
            >
              Cambiar
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-bold text-zinc-200">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                autoFocus
                required
                value={password}
                onChange={(e) => {
                  resetMessages();
                  setPassword(e.target.value);
                }}
                placeholder="Tu contraseña"
                className="w-full min-h-[50px] rounded-2xl border border-zinc-700 bg-zinc-900 pl-11 pr-12 py-2 text-base text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-zinc-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={signingInGate || !isOnline}
            className="min-h-[50px] w-full rounded-2xl bg-emerald-500 px-4 py-3 text-base font-extrabold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {signingInGate ? 'Entrando...' : 'Entrar a KRONOS'}
          </button>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={sendingReset || !isOnline}
              onClick={handleForgotPassword}
              className="min-h-[44px] text-sm font-bold text-amber-300 hover:text-amber-200 disabled:opacity-50"
            >
              {sendingReset ? 'Enviando correo...' : '¿Olvidaste tu contraseña?'}
            </button>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                if (cleanInvite || !SHOW_INDEPENDENT_DRIVER_OPTION) {
                  if (!cleanInvite) setAccountType('empresa');
                  setStep('signup_details');
                } else {
                  setStep('signup_role');
                }
              }}
              className="min-h-[44px] text-sm font-bold text-zinc-300 hover:text-white"
            >
              Crear cuenta nueva
            </button>
          </div>
        </form>
      )}

      {step === 'signup_role' && (
        <div className="space-y-3 text-left">
          {SHOW_INDEPENDENT_DRIVER_OPTION && (
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setAccountType('conductor');
                setStep('signup_details');
              }}
              className="w-full min-h-[88px] flex items-center gap-3.5 rounded-2xl border border-amber-400/50 bg-zinc-900 p-4 text-left hover:bg-zinc-800/90 transition-colors"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-zinc-950">
                <Bus className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="text-base font-extrabold text-white">Chofer / Bus propio</div>
                <div className="text-sm text-zinc-300">
                  Escanea DNI, lleva tu control diario y hoja de garita.
                </div>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              resetMessages();
              setAccountType('empresa');
              setStep('signup_details');
            }}
            className="w-full min-h-[88px] flex items-center gap-3.5 rounded-2xl border border-emerald-400/50 bg-zinc-900 p-4 text-left hover:bg-zinc-800/90 transition-colors"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-zinc-950">
              <Building2 className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="text-base font-extrabold text-white">
                Empresa / Dueño de bus (desde 1 bus)
              </div>
              <div className="text-sm text-zinc-300">
                ¿Tienes 1 bus o varios? Inicia con el Plan Inicial, invita choferes y descarga reportes.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              resetMessages();
              setStep('email_login');
            }}
            className="min-h-[44px] w-full text-center text-sm font-bold text-amber-300 hover:text-amber-200"
          >
            ¿Ya tienes cuenta? Inicia sesión aquí
          </button>

          <button
            type="button"
            onClick={() => {
              resetMessages();
              setStep('email_check');
            }}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 text-sm font-bold text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Cambiar correo</span>
          </button>
        </div>
      )}

      {step === 'signup_details' && (
        <form onSubmit={handleSignupSubmit} className="space-y-3.5 text-left">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-2 text-sm">
            <span className="truncate text-zinc-200 font-semibold">{email.trim().toLowerCase()}</span>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setStep(
                  cleanInvite || !SHOW_INDEPENDENT_DRIVER_OPTION ? 'email_check' : 'signup_role'
                );
              }}
              className="min-h-[44px] inline-flex items-center px-2.5 text-xs sm:text-sm font-bold text-amber-400 hover:underline shrink-0"
            >
              Cambiar
            </button>
          </div>

          {/* Campo 1: Nombre */}
          <div>
            <label className="block text-sm font-bold text-zinc-200 mb-1">
              Tu nombre completo
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
              <input
                type="text"
                autoFocus
                required
                value={displayName}
                onChange={(e) => {
                  resetMessages();
                  setDisplayName(e.target.value);
                }}
                placeholder={accountType === 'empresa' ? 'Ej. Carlos Mendoza' : 'Ej. Juan Pérez'}
                className="w-full min-h-[48px] rounded-2xl border border-zinc-700 bg-zinc-900 pl-11 pr-4 py-2 text-base text-white placeholder-zinc-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Campo 2 (solo si no viene con código): Placa o Empresa */}
          {!cleanInvite && accountType === 'conductor' && (
            <div>
              <label className="block text-sm font-bold text-zinc-200 mb-1">
                Placa de tu bus
              </label>
              <div className="relative">
                <Bus className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-amber-400" />
                <input
                  type="text"
                  required
                  value={busPlate}
                  onChange={(e) => {
                    resetMessages();
                    setBusPlate(e.target.value.toUpperCase());
                  }}
                  placeholder="Ej. ABC-123"
                  className="w-full min-h-[48px] rounded-2xl border border-zinc-700 bg-zinc-900 pl-11 pr-4 py-2 font-mono text-base uppercase text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          {!cleanInvite && accountType === 'empresa' && (
            <div>
              <label className="block text-sm font-bold text-zinc-200 mb-1">
                Nombre de tu empresa o contratista (desde 1 bus)
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-emerald-400" />
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => {
                    resetMessages();
                    setCompanyName(e.target.value);
                  }}
                  placeholder="Ej. Transportes Horizonte S.A.C."
                  className="w-full min-h-[48px] rounded-2xl border border-zinc-700 bg-zinc-900 pl-11 pr-4 py-2 text-base text-white placeholder-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Campo 3: Contraseña con ver/ocultar */}
          <div>
            <label className="block text-sm font-bold text-zinc-200 mb-1">
              Crea una contraseña (mínimo 6 letras o números)
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => {
                  resetMessages();
                  setPassword(e.target.value);
                }}
                placeholder="Mínimo 6 caracteres"
                className="w-full min-h-[48px] rounded-2xl border border-zinc-700 bg-zinc-900 pl-11 pr-12 py-2 text-base text-white placeholder-zinc-500 focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-zinc-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={signingInGate || !isOnline}
            className="min-h-[52px] w-full rounded-2xl bg-emerald-500 px-4 py-3 text-base font-extrabold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {signingInGate ? 'Creando cuenta...' : 'Crear cuenta y empezar'}
          </button>

          <button
            type="button"
            onClick={() => {
              resetMessages();
              setStep('email_login');
            }}
            className="min-h-[44px] w-full text-center text-sm font-bold text-amber-300 hover:text-amber-200"
          >
            ¿Ya tienes cuenta? Ingresa aquí
          </button>
        </form>
      )}

      {!isOnline && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2.5 text-left text-sm text-amber-200">
          <strong>Sin internet:</strong> solo el primer ingreso necesita señal. Luego podrás abrir y escanear sin conexión.
        </div>
      )}

      <p className="text-center text-xs text-zinc-400 pt-1">
        Protección de datos bajo{' '}
        <a
          href="/privacidad"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-zinc-200 underline underline-offset-2 hover:text-white"
        >
          Ley N° 29733 (Política de Privacidad)
        </a>
        .
      </p>
    </div>
  );
};
