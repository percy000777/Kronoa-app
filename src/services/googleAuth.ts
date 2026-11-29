import {initializeApp} from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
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
    const code = (error as {code?: string})?.code || '';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      throw new Error('Correo o contraseña incorrectos.');
    }
    if (code === 'auth/email-already-in-use') {
      throw new Error('Este correo ya está registrado. Inicia sesión con tu contraseña.');
    }
    if (code === 'auth/weak-password') {
      throw new Error('La contraseña debe tener al menos 6 caracteres.');
    }
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const googleSignIn = async (): Promise<{user: User}> => {
  if (isNativeCapacitorApp()) {
    throw new Error(
      'En la App Android instalada, ingresa con tu Correo y Contraseña asignados.'
    );
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    return {user: result.user};
  } catch (error: unknown) {
    const code = (error as {code?: string})?.code || '';
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'El navegador bloqueó la ventana de Google. Permite ventanas emergentes o abre el enlace en Google Chrome.'
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Se cerró la ventana de Google antes de completar el inicio de sesión.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'Falta autorizar este dominio en Firebase Console → Authentication → Settings → Authorized domains.'
      );
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Falta activar el proveedor Google en Firebase Console → Authentication → Sign-in method.'
      );
    }
    if (code === 'auth/network-request-failed') {
      throw new Error('Error de red al conectar con Google Auth. Verifica tu conexión a internet.');
    }
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const logout = async () => {
  await auth.signOut();
};
