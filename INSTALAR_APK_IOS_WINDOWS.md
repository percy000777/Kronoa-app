# Cómo obtener GABY.T como App Nativa (.apk Android, .exe Windows e iOS)

Este proyecto ya incluye toda la configuración nativa lista para compilar sin modificar código:
- `capacitor.config.json` -> Proyecto nativo para **Android (.apk)** y **iPhone / iPad (iOS)**
- `electron/main.cjs` + `electron-builder.json` -> Programa instalable y portable para **Windows (.exe)**
- `.github/workflows/build-native-apps.yml` -> Compilación automática gratuita en la nube

---

## Opción 1 (La más fácil y sin instalar nada en tu PC): Descargar `.apk` y `.exe` desde GitHub
Google AI Studio funciona en un navegador y no tiene compilador Android/Windows/Mac adentro, pero **GitHub compila el `.apk` y el `.exe` automáticamente por ti en ~4 minutos**:

1. En Google AI Studio (arriba a la derecha), haz clic en **Save to GitHub** (o descarga el ZIP y súbelo a un repositorio gratuito en tu cuenta de GitHub).
2. Entra a tu repositorio en GitHub → pestaña **Actions**.
3. Selecciona **"Compilar Apps Nativas GABY.T (Android APK, Windows EXE, iOS)"** y presiona **Run workflow** (o ya habrá iniciado solo al subirlo).
4. Cuando termine (check verde), baja a la sección **Artifacts** y descarga:
   - **`GABY.T-Android-APK`** → contiene el archivo `.apk` listo para enviarlo por WhatsApp a tus choferes e instalarlo directo en cualquier Android.
   - **`GABY.T-Windows-EXE`** → contiene el instalador `Setup.exe` y el `Portable.exe` para Windows (funciona sin navegador y guarda datos offline en la PC).
   - **`GABY.T-iOS-Xcode`** → contiene el proyecto iOS listo para abrir en Mac/Xcode o TestFlight y generar el `.ipa` firmado con cuenta Apple Developer (Apple exige certificado propio para instalar fuera del App Store).

---

## Opción 2: Si el enlace web compartido (`ais-pre-...`) no abre para tus choferes
Si además quieres usar el enlace web compartido:
1. En la esquina superior derecha de Google AI Studio haz clic en **Share** (Compartir) o **Deploy** y activa el acceso compartido/público; si no se activa ese permiso en AI Studio, `ais-pre-...` permanece cerrado para otras personas.
2. En **Firebase Console → Authentication → Settings → Authorized domains**, agrega el dominio final donde publiques la app para que el inicio de sesión con Google funcione sin bloqueos.
