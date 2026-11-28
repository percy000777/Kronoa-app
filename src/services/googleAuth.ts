import {initializeApp} from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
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
  void getRedirectResult(auth).catch(() => {});
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (!isSigningIn) {
        onAuthSuccess?.(user);
      }
    } else {
      onAuthFailure?.();
    }
  });
};

export const googleSignIn = async (): Promise<{user: User}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    return {user: result.user};
  } catch (error: unknown) {
    const code = (error as {code?: string})?.code || '';
    if (
      isNativeCapacitorApp() &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request')
    ) {
      await signInWithRedirect(auth, googleProvider);
      throw new Error('Redirigiendo a Google para completar el acceso...');
    }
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
