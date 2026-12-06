import {initializeApp} from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  fetchSignInMethodsForEmail,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {isNativeCapacitorApp} from '../utils/appUrls';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

let isSigningIn = false;

export type EmailAccountDetection =
  | {status: 'password'; methods: string[]}
  | {status: 'google_only'; methods: string[]}
  | {status: 'new_or_unknown'; methods: string[]};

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
      return 'La contraseña no coincide. Revisa e intenta de nuevo.';
    case 'auth/user-not-found':
      return 'No existe una cuenta con ese correo. Puedes crear una nueva.';
    case 'auth/email-already-in-use':
      return 'Este correo ya tiene cuenta. Ingresa tu contraseña para entrar.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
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
    case 'auth/unauthorized-domain':
      return 'Este dominio no está autorizado para Google en Firebase. Entra con tu correo o abre el enlace oficial de KRONOS.';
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
      if (!isSigningIn) {
        onAuthSuccess?.(user);
      }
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

export const checkEmailAccountStatus = async (
  email: string
): Promise<EmailAccountDetection> => {
  const cleanEmail = email.trim().toLowerCase();
  try {
    const methods = await fetchSignInMethodsForEmail(auth, cleanEmail);
    if (methods.includes('password')) {
      return {status: 'password', methods};
    }
    if (methods.includes('google.com')) {
      return {status: 'google_only', methods};
    }
    return {status: 'new_or_unknown', methods};
  } catch (error: unknown) {
    const code = (error as {code?: string})?.code || '';
    if (code === 'auth/invalid-email') {
      throw new Error('Escribe un correo válido (por ejemplo: nombre@gmail.com).');
    }
    if (code === 'auth/network-request-failed') {
      throw new Error('Sin internet para verificar tu correo. Revisa tu señal.');
    }
    return {status: 'new_or_unknown', methods: []};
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
  password: string,
  isRegister = false,
  displayName?: string
): Promise<{user: User}> => {
  try {
    isSigningIn = true;
    const cleanEmail = email.trim().toLowerCase();
    const result = isRegister
      ? await createUserWithEmailAndPassword(auth, cleanEmail, password)
      : await signInWithEmailAndPassword(auth, cleanEmail, password);
    const cleanName = (displayName || '').replace(/\s+/g, ' ').trim();
    if (isRegister && cleanName) {
      await updateProfile(result.user, {displayName: cleanName}).catch(() => {});
    }
    return {user: result.user};
  } catch (error: unknown) {
    const wrapped = new Error(formatFirebaseAuthError(error)) as Error & {code?: string};
    wrapped.code = (error as {code?: string})?.code;
    throw wrapped;
  } finally {
    isSigningIn = false;
  }
};

export const googleSignIn = async (): Promise<{user: User}> => {
  if (isNativeCapacitorApp()) {
    throw new Error(
      'En la App Android instalada, entra con tu Correo y Contraseña o usa tu Código.'
    );
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    return {user: result.user};
  } catch (error: unknown) {
    const wrapped = new Error(formatFirebaseAuthError(error)) as Error & {code?: string};
    wrapped.code = (error as {code?: string})?.code;
    throw wrapped;
  } finally {
    isSigningIn = false;
  }
};

export const logout = async () => {
  await auth.signOut();
};
