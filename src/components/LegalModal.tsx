import React from 'react';
import {FileText, ShieldCheck, X} from 'lucide-react';

export type LegalTab = 'privacidad' | 'terminos';

interface LegalModalProps {
  tab: LegalTab | null;
  onChangeTab: (tab: LegalTab) => void;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({tab, onChangeTab, onClose}) => {
  if (!tab) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={tab === 'privacidad' ? 'Política de Privacidad KRONOS' : 'Términos y Condiciones KRONOS'}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-300 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-950 px-5 py-4 text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {tab === 'privacidad' ? (
              <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
            ) : (
              <FileText className="h-5 w-5 text-emerald-400 shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">
                {tab === 'privacidad'
                  ? 'Política de Privacidad — KRONOS'
                  : 'Términos y Condiciones de Uso — KRONOS'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                Vigente · Plataforma de Control de Flotas y Personal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-800 hover:text-white shrink-0"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex border-b border-zinc-200 bg-zinc-50 px-5 pt-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChangeTab('privacidad')}
            className={`min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-extrabold border-b-2 transition-colors ${
              tab === 'privacidad'
                ? 'border-emerald-600 text-emerald-800'
                : 'border-transparent text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Política de Privacidad
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('terminos')}
            className={`min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-extrabold border-b-2 transition-colors ${
              tab === 'terminos'
                ? 'border-emerald-600 text-emerald-800'
                : 'border-transparent text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Términos y Condiciones
          </button>
        </div>

        {/* Scrollable body */}
        <div className="p-5 overflow-y-auto text-sm leading-relaxed text-zinc-700 space-y-4">
          {tab === 'privacidad' ? (
            <>
              <section className="space-y-1.5">
                <h3 className="text-base font-extrabold text-zinc-950">
                  1. Cumplimiento Ley N° 29733 y Responsable del Tratamiento
                </h3>
                <p>
                  <strong>KRONOS Flotas</strong> trata los datos estrictamente necesarios para el
                  control de embarque de personal y manifiestos de garita, en cumplimiento de la{' '}
                  <strong>Ley N° 29733 (Ley de Protección de Datos Personales del Perú)</strong> y
                  su Reglamento, aplicando el principio de minimización de datos.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-base font-extrabold text-zinc-950">
                  2. Datos Recopilados y Minimización por Huella SHA-256
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>Cuenta de acceso:</strong> correo electrónico y nombre de perfil
                    (Firebase Authentication) para identificar su rol (Creador, Empresa o Conductor).
                  </li>
                  <li>
                    <strong>Registro de pasajeros y trabajadores:</strong> número de DNI (8 dígitos),
                    apellidos y nombres del padrón o consulta única a RENIEC, estado operativo
                    (Trabajando, Nuevo, Cesado) y hora/bus de embarque.
                  </li>
                  <li>
                    <strong>Seguridad al escanear (sin fotos ni texto bruto):</strong> KRONOS{' '}
                    <strong>no almacena fotografías del DNI ni el texto bruto del código PDF417/QR</strong>.
                    Solo calcula en el dispositivo una <strong>huella criptográfica SHA-256</strong>{' '}
                    irreversible para respaldar la autenticidad de la lectura y guarda el canal de
                    captura (cámara, Bluetooth o ingreso manual).
                  </li>
                  <li>
                    <strong>Auditoría inmutable de correcciones:</strong> cada registro, cambio de
                    estado, edición o eliminación genera un evento de auditoría inmutable con
                    fecha/hora y usuario responsable para transparencia de la empresa contratante.
                  </li>
                  <li>
                    <strong>Dictado por voz (opcional):</strong> si usa micrófono para dictar un DNI,
                    el navegador transcribe localmente los dígitos sin almacenar audio.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-base font-extrabold text-zinc-950">
                  3. Aislamiento Multi-Empresa y Confidencialidad
                </h3>
                <p>
                  Cada Empresa accede únicamente a los buses, conductores, registros y reportes
                  (WhatsApp, PDF y Excel) de su propia flota. Cada Conductor solo visualiza la unidad
                  asignada. KRONOS <strong>no vende ni cede datos personales a terceros</strong>.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-base font-extrabold text-zinc-950">
                  4. Derechos ARCO (Acceso, Rectificación, Cancelación y Oposición)
                </h3>
                <p>
                  Conforme a la Ley N° 29733, el titular o representante de empresa puede ejercer sus{' '}
                  <strong>derechos ARCO</strong> (solicitar acceso, rectificación, cancelación o
                  eliminación definitiva de datos) escribiendo a{' '}
                  <strong className="text-zinc-950">acunaalachep@gmail.com</strong>. Versión web
                  pública en <code className="font-mono bg-zinc-100 px-1 rounded">/privacidad</code>.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  1. Objeto del Servicio y Roles Autorizados
                </h3>
                <p>
                  El acceso a KRONOS está restringido a usuarios previamente autorizados mediante código de
                  activación de Empresa (<code className="font-mono bg-zinc-100 px-1 rounded">KRXXXXXX</code>) o
                  clave individual de Conductor (<code className="font-mono bg-zinc-100 px-1 rounded">DRXXXXXX</code>).
                  Está prohibido compartir enlaces con terceros no autorizados o utilizar las consultas de
                  DNI para fines distintos al control de transporte y garita de la empresa contratante.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  2. Prueba Gratuita, Gracia y Control de Licencias
                </h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    Cada empresa o cuenta autorizada inicia con 7 días calendario de prueba gratuita,
                    con corte a las 23:59 hora Lima del último día vigente.
                  </li>
                  <li>
                    Tras vencer el período contratado o la prueba, existe una ventana de gracia de 3 días.
                    Si continúa vencida, se pausan únicamente las descargas PDF y Excel hasta reportar y
                    confirmar el pago manual por Yape, Plin o Transferencia Bancaria, manteniendo operativo
                    el escaneo en campo.
                  </li>
                  <li>
                    Los conductores asignados a una flota no visualizan ni gestionan cobros de empresa.
                    La falta de pago prolongada o uso indebido faculta al administrador a suspender
                    manualmente el acceso hasta su regularización.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  3. Operación Offline, Reportes y Responsabilidad
                </h3>
                <p>
                  KRONOS guarda en caché local los escaneos cuando no existe cobertura móvil y los
                  sincroniza al recuperar conexión. Es responsabilidad de la empresa verificar que el
                  personal en campo cuente con conexión periódica para consolidar sus reportes en tiempo
                  real (WhatsApp, PDF y Excel).
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  4. Soporte Técnico y Contacto
                </h3>
                <p>
                  Para consultas comerciales, activaciones de flota o soporte técnico comuníquese con la
                  administración de KRONOS al correo <strong className="text-zinc-950">acunaalachep@gmail.com</strong>.
                  Versión web pública disponible en <code className="font-mono bg-zinc-100 px-1 rounded">/terminos</code>.
                </p>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-zinc-200 bg-zinc-50 px-5 py-3 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-xl bg-zinc-900 px-6 py-2 text-sm font-extrabold text-white hover:bg-zinc-800"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
