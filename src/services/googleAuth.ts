import {initializeApp} from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updatePassword,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {isNativeCapacitorApp} from '../utils/appUrls';
import type {KronosClaimRole} from '../types';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

export interface ResolvedClaims {
  role: KronosClaimRole | null;
  companyId: string | null;
}

export function formatFirebaseAuthError(error: unknown, fallback?: string): string {
  const code = (error as {code?: string})?.code || '';
  const rawMessage = error instanceof Error ? error.message : '';
  if (
    code.includes('api-key-not-valid') ||
    rawMessage.toLowerCase().includes('api-key-not-valid')
  ) {
    return 'Tu navegador tiene una versión antigua en caché de KRONOS. Toca "Limpiar caché y recargar" para actualizar.';
  }
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Correo, usuario o contraseña incorrectos (o la cuenta aún no fue creada en KRONOS). Revisa e intenta de nuevo.';
    case 'auth/user-not-found':
      return 'Cuenta no activada en KRONOS. El Creador debe crear tu empresa primero o habilitarla por WhatsApp.';
    case 'auth/account-exists-with-different-credential':
      return 'Este correo está vinculado a otro método de ingreso. Entra con tu correo y contraseña o usa "¿Olvidaste tu contraseña?".';
    case 'auth/user-disabled':
      return 'Tu cuenta fue desactivada por tu administrador.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 8 caracteres.';
    case 'auth/requires-recent-login':
      return 'Por seguridad, vuelve a iniciar sesión antes de cambiar tu contraseña.';
    case 'auth/invalid-email':
      return 'Escribe un correo válido (por ejemplo: nombre@gmail.com).';
    case 'auth/too-many-requests':
      return 'Hiciste varios intentos seguidos. Espera 2 minutos e intenta de nuevo.';
    case 'auth/network-request-failed':
      return 'Sin conexión a internet. Revisa tu señal e intenta nuevamente.';
    case 'auth/popup-blocked':
      return 'Tu navegador bloqueó la ventana de Google. Permite ventanas emergentes o entra con correo.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Cerraste la ventana de Google antes de terminar. Intenta otra vez.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'este dominio';
      return `El dominio "${host}" aún no está autorizado para Google en Firebase Console (Authentication → Settings → Authorized domains). Agrega ese dominio o entra arriba con tu correo y "¿Olvidaste tu contraseña?".`;
    }
    case 'auth/operation-not-allowed':
      return 'Falta activar este método de acceso en Firebase Console.';
    default:
      if (rawMessage && !rawMessage.includes('auth/')) {
        return rawMessage;
      }
      return fallback || 'No pudimos completar el acceso. Revisa tus datos e intenta de nuevo.';
  }
}

export const initAuth = (
  onAuthSuccess?: (user: User) => void,
  onAuthFailure?: () => void
) => {
  let settled = false;
  const fallbackTimer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => {
          if (settled) return;
          settled = true;
          if (auth.currentUser) {
            onAuthSuccess?.(auth.currentUser);
          } else {
            onAuthFailure?.();
          }
        }, 5000)
      : undefined;

  const unsub = onAuthStateChanged(auth, (user: User | null) => {
    settled = true;
    if (fallbackTimer !== undefined) {
      window.clearTimeout(fallbackTimer);
    }
    if (user) {
      onAuthSuccess?.(user);
    } else {
      onAuthFailure?.();
    }
  });

  return () => {
    if (fallbackTimer !== undefined) {
      window.clearTimeout(fallbackTimer);
    }
    unsub();
  };
};

export const readCurrentUserClaims = async (
  user: User,
  forceRefresh = false
): Promise<ResolvedClaims> => {
  const tokenResult = await user.getIdTokenResult(forceRefresh);
  const rawRole = tokenResult.claims?.role;
  const role: KronosClaimRole | null =
    rawRole === 'creador' || rawRole === 'empresa' || rawRole === 'chofer' ? rawRole : null;
  const companyId =
    typeof tokenResult.claims?.companyId === 'string' && tokenResult.claims.companyId.trim()
      ? tokenResult.claims.companyId.trim()
      : null;
  return {role, companyId};
};

export const updateCurrentUserPassword = async (newPassword: string): Promise<void> => {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('No hay sesión activa para cambiar la contraseña.');
  }
  if (newPassword.trim().length < 8) {
    throw new Error('La nueva contraseña debe tener al menos 8 caracteres.');
  }
  try {
    await updatePassword(current, newPassword.trim());
  } catch (error: unknown) {
    throw new Error(formatFirebaseAuthError(error, 'No se pudo actualizar tu contraseña.'));
  }
};

export const sendPasswordReset = async (email: string): Promise<void> => {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Escribe primero tu correo electrónico.');
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (error: unknown) {
    throw new Error(
      formatFirebaseAuthError(error, 'No se pudo enviar el correo de recuperación.')
    );
  }
};

export const emailSignIn = async (
  email: string,
  password: string
): Promise<{user: User}> => {
  const cleanEmail = email.trim().toLowerCase();
  try {
    const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return {user: result.user};
  } catch (error: unknown) {
    const code = (error as {code?: string})?.code;
    const trimmedPassword = password.trim();
    if (
      (code === 'auth/invalid-credential' || code === 'auth/wrong-password') &&
      trimmedPassword &&
      trimmedPassword !== password
    ) {
      try {
        const retryResult = await signInWithEmailAndPassword(auth, cleanEmail, trimmedPassword);
        return {user: retryResult.user};
      } catch (retryError: unknown) {
        const wrappedRetry = new Error(formatFirebaseAuthError(retryError)) as Error & {code?: string};
        wrappedRetry.code = (retryError as {code?: string})?.code;
        throw wrappedRetry;
      }
    }
    const wrapped = new Error(formatFirebaseAuthError(error)) as Error & {code?: string};
    wrapped.code = code;
    throw wrapped;
  }
};

export const googleSignIn = async (): Promise<{user: User}> => {
  if (isNativeCapacitorApp()) {
    throw new Error('En la App instalada, entra con tu Correo y Contraseña.');
  }
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return {user: result.user};
  } catch (error: unknown) {
    const wrapped = new Error(formatFirebaseAuthError(error)) as Error & {code?: string};
    wrapped.code = (error as {code?: string})?.code;
    throw wrapped;
  }
};

export const logout = async () => {
  await auth.signOut();
};
