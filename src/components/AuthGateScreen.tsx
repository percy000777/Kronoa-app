import React, {useState} from 'react';
import {
  AlertCircle,
  Building2,
  Bus,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MessageCircle,
  User,
} from 'lucide-react';
import {emailSignIn, googleSignIn, sendPasswordReset} from '../services/googleAuth';
import {buildWhatsappUrl} from '../utils/appUrls';
import {KronosLogoMark} from './KronosLogoMark';
import {PWAInstallButton} from './PWAInstallButton';
import {Button, Card, Field, TextInput} from './ui';

interface AuthGateScreenProps {
  sharedAppUrl?: string;
  customPublicUrl?: string;
  choferEmailDomain?: string;
  providerWhatsapp?: string;
  healthConnecting?: boolean;
  externalNotice?: string | null;
  mustChangePasswordUserEmail?: string | null;
  onCompleteForcedPasswordChange?: (newPassword: string) => Promise<void>;
  onCancelForcedPasswordChange?: () => Promise<void>;
  onClearExternalNotice?: () => void;
  onSuccessToast: (msg: string) => void;
  onAuthenticated?: () => void;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  sharedAppUrl,
  customPublicUrl,
  choferEmailDomain = 'chofer.kronos.pe',
  providerWhatsapp,
  healthConnecting = false,
  externalNotice,
  mustChangePasswordUserEmail,
  onCompleteForcedPasswordChange,
  onCancelForcedPasswordChange,
  onClearExternalNotice,
  onSuccessToast,
  onAuthenticated,
}) => {
  const [roleTab, setRoleTab] = useState<'empresa' | 'chofer'>('empresa');

  // Empresa state
  const [email, setEmail] = useState('');
  const [empresaPassword, setEmpresaPassword] = useState('');
  const [showEmpresaPass, setShowEmpresaPass] = useState(false);

  // Chofer state
  const [choferUsername, setChoferUsername] = useState('');
  const [choferPassword, setChoferPassword] = useState('');
  const [showChoferPass, setShowChoferPass] = useState(false);

  // Forced password change state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [savingNewPass, setSavingNewPass] = useState(false);

  const [authLoading, setAuthLoading] = useState(false);
  const [resetSentMsg, setResetSentMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const whatsappActivationHref = providerWhatsapp
    ? buildWhatsappUrl(
        providerWhatsapp,
        'Hola, necesito activar mi cuenta de empresa en KRONOS.'
      )
    : '';

  const handleForcedPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword.trim().length < 8) {
      setErrorMsg('Tu nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }
    if (!onCompleteForcedPasswordChange) return;
    setSavingNewPass(true);
    try {
      await onCompleteForcedPasswordChange(newPassword.trim());
      setNewPassword('');
      setConfirmPassword('');
      onSuccessToast('Contraseña actualizada. Bienvenido a KRONOS.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar tu nueva contraseña.');
    } finally {
      setSavingNewPass(false);
    }
  };

  if (mustChangePasswordUserEmail) {
    return (
      <div className="min-h-screen kronos-canvas text-zinc-100 flex flex-col justify-center p-4 sm:p-6">
        <Card variant="dark" padding="lg" className="mx-auto w-full max-w-md space-y-5">
          <div className="flex items-center gap-3">
            <KronosLogoMark className="h-11 w-11 rounded-xl border border-zinc-700" />
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold text-white">Crea tu nueva contraseña</h1>
              <p className="text-xs text-zinc-400 truncate">{mustChangePasswordUserEmail}</p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs sm:text-sm text-amber-200 leading-relaxed">
            Por seguridad, debes reemplazar la contraseña temporal antes de ingresar a tu panel.
          </div>

          <form onSubmit={handleForcedPasswordSubmit} className="space-y-3.5">
            <Field label="Nueva contraseña (mín. 8 caracteres)" tone="dark">
              <TextInput
                tone="dark"
                type={showNewPass ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                leftIcon={<Lock className="h-4 w-4" />}
                rightAdornment={
                  <button
                    type="button"
                    onClick={() => setShowNewPass((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                    aria-label="Mostrar u ocultar contraseña"
                  >
                    {showNewPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
              />
            </Field>

            <Field label="Confirmar nueva contraseña" tone="dark">
              <TextInput
                tone="dark"
                type={showNewPass ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                leftIcon={<Lock className="h-4 w-4" />}
              />
            </Field>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <Button type="submit" variant="primary" size="lg" fullWidth disabled={savingNewPass}>
              {savingNewPass ? 'Guardando contraseña...' : 'Guardar contraseña y entrar'}
            </Button>

            {onCancelForcedPasswordChange && (
              <Button
                type="button"
                variant="dark"
                size="md"
                fullWidth
                onClick={() => void onCancelForcedPasswordChange()}
              >
                Cerrar sesión
              </Button>
            )}
          </form>
        </Card>
      </div>
    );
  }

  const handleEmpresaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetSentMsg(null);
    onClearExternalNotice?.();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Ingresa un correo electrónico válido.');
      return;
    }
    if (!empresaPassword) {
      setErrorMsg('Ingresa tu contraseña.');
      return;
    }
    setAuthLoading(true);
    try {
      await emailSignIn(cleanEmail, empresaPassword);
      onAuthenticated?.();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleEmpresaSignIn = async () => {
    setErrorMsg(null);
    setResetSentMsg(null);
    onClearExternalNotice?.();
    setAuthLoading(true);
    try {
      await googleSignIn();
      onAuthenticated?.();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo iniciar con Google.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    setErrorMsg(null);
    setResetSentMsg(null);
    onClearExternalNotice?.();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Escribe primero tu correo en el campo de arriba para enviarte el enlace.');
      return;
    }
    setAuthLoading(true);
    try {
      await sendPasswordReset(cleanEmail);
      setResetSentMsg(`Te enviamos un enlace de recuperación a ${cleanEmail}. Revisa también Spam.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo enviar la recuperación.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleChoferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetSentMsg(null);
    onClearExternalNotice?.();
    const cleanUsername = choferUsername.trim().toLowerCase().replace(/\s+/g, '');
    if (!cleanUsername || !cleanUsername.includes('-')) {
      setErrorMsg('Ingresa tu usuario asignado (ejemplo: translima-juan1).');
      return;
    }
    if (!choferPassword) {
      setErrorMsg('Ingresa tu contraseña.');
      return;
    }
    const syntheticEmail = cleanUsername.includes('@')
      ? cleanUsername
      : `${cleanUsername}@${choferEmailDomain}`;
    setAuthLoading(true);
    try {
      await emailSignIn(syntheticEmail, choferPassword);
      onAuthenticated?.();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Usuario o contraseña incorrectos.');
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <div className="min-h-screen kronos-canvas text-zinc-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="mx-auto w-full max-w-md my-auto space-y-4">
        <header className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/95 p-2 shadow-lg">
            <KronosLogoMark className="h-12 w-12 rounded-xl" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-black tracking-tight text-white">KRONOS</h1>
            <p className="text-xs sm:text-sm text-zinc-300">
              Control de embarque y garita para flotas
            </p>
          </div>
        </header>

        <PWAInstallButton
          variant="discreet"
          sharedAppUrl={sharedAppUrl}
          customPublicUrl={customPublicUrl}
        />

        {healthConnecting && (
          <div
            role="status"
            className="rounded-xl border border-zinc-700/80 bg-zinc-900/90 px-3.5 py-2 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-2"
          >
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <span>Conectando… verificando disponibilidad del servidor</span>
          </div>
        )}

        {externalNotice && (
          <Card variant="amberTint" padding="md" className="space-y-2.5">
            <div className="flex items-start gap-2 text-sm font-bold">
              <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <span>{externalNotice}</span>
            </div>
            {whatsappActivationHref && (
              <a
                href={whatsappActivationHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Escribir por WhatsApp</span>
              </a>
            )}
          </Card>
        )}

        <Card variant="dark" padding="md" className="space-y-4 border-zinc-800/90 backdrop-blur-md">
          {/* 2 únicas entradas: Soy empresa / Soy chofer */}
          <div
            role="tablist"
            aria-label="Tipo de acceso"
            className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-950 p-1 border border-zinc-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'empresa'}
              onClick={() => {
                setRoleTab('empresa');
                setErrorMsg(null);
                setResetSentMsg(null);
              }}
              className={`min-h-[50px] flex flex-col items-center justify-center rounded-lg px-2 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                roleTab === 'empresa'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-sm">
                <Building2 className="h-4 w-4" />
                <span>Soy empresa</span>
              </span>
              <span className="text-[10px] font-medium opacity-75">Dueño o administración</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'chofer'}
              onClick={() => {
                setRoleTab('chofer');
                setErrorMsg(null);
                setResetSentMsg(null);
              }}
              className={`min-h-[50px] flex flex-col items-center justify-center rounded-lg px-2 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                roleTab === 'chofer'
                  ? 'bg-emerald-500 text-zinc-950 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-sm">
                <Bus className="h-4 w-4" />
                <span>Soy chofer</span>
              </span>
              <span className="text-[10px] font-medium opacity-75">Registro y hoja de garita</span>
            </button>
          </div>

          {roleTab === 'empresa' ? (
            <div className="space-y-4">
              <form onSubmit={handleEmpresaSubmit} className="space-y-3">
                <Field label="Correo electrónico" tone="dark">
                  <TextInput
                    tone="dark"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="gerencia@tuempresa.com"
                    leftIcon={<Mail className="h-4 w-4" />}
                  />
                </Field>

                <Field
                  label="Contraseña"
                  tone="dark"
                  rightHeader={
                    <button
                      type="button"
                      onClick={() => void handlePasswordReset()}
                      className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  }
                >
                  <TextInput
                    tone="dark"
                    type={showEmpresaPass ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={empresaPassword}
                    onChange={(e) => setEmpresaPassword(e.target.value)}
                    placeholder="••••••••"
                    leftIcon={<KeyRound className="h-4 w-4" />}
                    rightAdornment={
                      <button
                        type="button"
                        onClick={() => setShowEmpresaPass((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                        aria-label="Mostrar u ocultar contraseña"
                      >
                        {showEmpresaPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    }
                  />
                </Field>

                {errorMsg && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {resetSentMsg && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs sm:text-sm text-emerald-200 flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{resetSentMsg}</span>
                  </div>
                )}

                <Button type="submit" variant="light" size="lg" fullWidth disabled={authLoading}>
                  {authLoading ? 'Verificando...' : 'Ingresar como Empresa'}
                </Button>
              </form>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-zinc-800" />
                <span className="mx-3 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  o acceso con Google
                </span>
                <div className="flex-grow border-t border-zinc-800" />
              </div>

              <Button
                type="button"
                variant="dark"
                size="lg"
                fullWidth
                disabled={authLoading}
                onClick={() => void handleGoogleEmpresaSignIn()}
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.6-4.8 9.6-7.3 0-.5-.1-.9-.1-1.3H12z"
                  />
                </svg>
                <span>Entrar con Google</span>
              </Button>

              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs text-zinc-400 text-center leading-relaxed">
                Para ingresar como Empresa, el Creador debe crear tu cuenta primero en{' '}
                <strong className="text-zinc-200">Empresas</strong> (con un correo distinto al del Creador) y enviarte tu clave temporal.
              </div>

              {whatsappActivationHref && (
                <p className="text-center text-xs text-zinc-400">
                  ¿Tu empresa aún no tiene acceso?{' '}
                  <a
                    href={whatsappActivationHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-emerald-400 hover:text-emerald-300 underline"
                  >
                    Escríbenos por WhatsApp
                  </a>
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={handleChoferSubmit} className="space-y-3">
              <Field label="Usuario de chofer" tone="dark">
                <TextInput
                  tone="dark"
                  type="text"
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="username"
                  value={choferUsername}
                  onChange={(e) => setChoferUsername(e.target.value)}
                  placeholder="ej. translima-juan1"
                  className="font-mono"
                  leftIcon={<User className="h-4 w-4" />}
                />
              </Field>

              <Field label="Contraseña" tone="dark">
                <TextInput
                  tone="dark"
                  type={showChoferPass ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={choferPassword}
                  onChange={(e) => setChoferPassword(e.target.value)}
                  placeholder="••••••••"
                  leftIcon={<KeyRound className="h-4 w-4" />}
                  rightAdornment={
                    <button
                      type="button"
                      onClick={() => setShowChoferPass((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                      aria-label="Mostrar u ocultar contraseña"
                    >
                      {showChoferPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }
                />
              </Field>

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <Button type="submit" variant="primary" size="lg" fullWidth disabled={authLoading}>
                {authLoading ? 'Ingresando...' : 'Ingresar a mi bus'}
              </Button>

              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs text-zinc-400 text-center leading-relaxed">
                ¿Olvidaste tu clave? Pídele a tu empresa que restablezca tu contraseña.
              </div>
            </form>
          )}
        </Card>
      </div>

      <footer className="mx-auto w-full max-w-md pt-4 text-center text-[11px] text-zinc-400 flex items-center justify-center gap-3">
        <a href="/privacidad" target="_blank" rel="noopener noreferrer" className="hover:text-zinc-200">
          Privacidad
        </a>
        <span aria-hidden="true">·</span>
        <a href="/terminos" target="_blank" rel="noopener noreferrer" className="hover:text-zinc-200">
          Términos
        </a>
      </footer>
    </div>
  );
};
