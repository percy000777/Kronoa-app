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
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex border-b border-zinc-200 bg-zinc-50 px-5 pt-2.5 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChangeTab('privacidad')}
            className={`px-3.5 py-2 text-xs font-extrabold border-b-2 transition-colors ${
              tab === 'privacidad'
                ? 'border-emerald-600 text-emerald-800'
                : 'border-transparent text-zinc-500 hover:text-zinc-900'
            }`}
          >
            Política de Privacidad
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('terminos')}
            className={`px-3.5 py-2 text-xs font-extrabold border-b-2 transition-colors ${
              tab === 'terminos'
                ? 'border-emerald-600 text-emerald-800'
                : 'border-transparent text-zinc-500 hover:text-zinc-900'
            }`}
          >
            Términos y Condiciones
          </button>
        </div>

        {/* Scrollable body */}
        <div className="p-5 overflow-y-auto text-xs leading-relaxed text-zinc-700 space-y-4">
          {tab === 'privacidad' ? (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  1. Responsable del Tratamiento y Alcance
                </h3>
                <p>
                  <strong>KRONOS Flotas</strong> es una aplicación web y móvil (PWA) diseñada para el
                  control de embarque de personal, validación de identidad por DNI y emisión de
                  manifiestos de garita para empresas de transporte y sus conductores autorizados.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  2. Datos que Recopilamos
                </h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>Cuenta de acceso:</strong> correo electrónico y nombre de perfil de Google
                    (Firebase Authentication) para identificar su rol (Creador, Dueño de Empresa o Conductor).
                  </li>
                  <li>
                    <strong>Registro de pasajeros y trabajadores:</strong> número de DNI (8 dígitos),
                    apellidos y nombres completos obtenidos del padrón interno o consulta única a RENIEC,
                    estado operativo (Trabajando, Nuevo, Cesado) y hora/bus de embarque.
                  </li>
                  <li>
                    <strong>Datos de flota y garita:</strong> placa de unidad, ruta, nombre y DNI/licencia
                    del conductor, RUC/razón social de empresa cliente, firmas digitales manuscritas y
                    constancia fotográfica opcional de hoja de garita.
                  </li>
                  <li>
                    <strong>Dictado por voz (opcional):</strong> si presiona el micrófono para dictar un
                    DNI, el navegador transcribe localmente los 8 dígitos sin almacenar grabaciones de audio.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  3. Aislamiento Multi-Empresa y Confidencialidad
                </h3>
                <p>
                  Cada Empresa Compradora accede únicamente a los buses, conductores, registros y reportes
                  (WhatsApp, PDF y Excel) de su propia flota. Cada Conductor solo visualiza la unidad
                  asignada a su clave. El Creador mantiene respaldo técnico centralizado y administración
                  de copias de seguridad para continuidad del servicio. KRONOS <strong>no vende ni cede
                  datos personales a terceros</strong>.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  4. Derechos de Acceso, Rectificación y Eliminación
                </h3>
                <p>
                  El titular de la cuenta o representante de empresa puede solicitar la exportación,
                  corrección o eliminación definitiva de sus registros escribiendo a{' '}
                  <strong className="text-zinc-950">acunaalachep@gmail.com</strong>. También puede
                  revisar la versión pública en <code className="font-mono bg-zinc-100 px-1 rounded">/privacidad</code>.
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
                  2. Prueba Gratuita y Control de Licencias
                </h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    Cada empresa o cuenta Gmail autorizada por el proveedor recibe un período inicial de
                    acceso de 7 días calendario desde su activación.
                  </li>
                  <li>
                    Al vencer el período, se habilitará la opción directa para comunicarse con el proveedor
                    y coordinar la renovación de acceso. Los conductores asignados no visualizan ni gestionan licencias de empresa.
                  </li>
                  <li>
                    El vencimiento del período o el uso indebido faculta al Creador a suspender temporalmente
                    el acceso hasta su regularización.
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
            className="min-h-[40px] rounded-xl bg-zinc-900 px-5 py-2 text-xs font-extrabold text-white hover:bg-zinc-800"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
