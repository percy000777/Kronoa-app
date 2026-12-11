import React, {useState} from 'react';
import {CheckCircle2, FileText, ShieldCheck, X} from 'lucide-react';
import type {PlatformSettingsConfig} from '../types';

export type LegalTab = 'privacidad' | 'terminos';

interface LegalModalProps {
  tab: LegalTab | null;
  platformSettings?: PlatformSettingsConfig;
  requireAcceptance?: boolean;
  companyName?: string;
  onAccept?: () => Promise<void> | void;
  onSignOut?: () => Promise<void> | void;
  onChangeTab: (tab: LegalTab) => void;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  tab,
  platformSettings,
  requireAcceptance = false,
  companyName,
  onAccept,
  onSignOut,
  onChangeTab,
  onClose,
}) => {
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  if (!tab) return null;

  const customPrivacy = (platformSettings?.legalPrivacyText || '').trim();
  const customTerms = (platformSettings?.legalTermsText || '').trim();
  const versionLabel = (platformSettings?.legalVersion || '').trim() || '2026.1';
  const contactEmail = (platformSettings?.providerEmail || '').trim().toLowerCase();
  const todayLimaLabel = new Date().toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const handleConfirmAccept = async () => {
    if (!checked || !onAccept || submitting) return;
    setAcceptError(null);
    setSubmitting(true);
    try {
      await onAccept();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('permission')) {
        setAcceptError(
          'Permisos insuficientes en Firestore. Verifica que las reglas firestore.rules actualizadas estén publicadas en Firebase Console.'
        );
      } else {
        setAcceptError(msg || 'No se pudo guardar la aceptación legal.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={
        tab === 'privacidad' ? 'Política de Privacidad KRONOS' : 'Términos y Condiciones KRONOS'
      }
    >
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-300 bg-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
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
                  ? 'Política de Privacidad — KRONOS (Ley N° 29733)'
                  : 'Términos y Condiciones de Uso — KRONOS'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                Versión {versionLabel} · {companyName ? `${companyName} · ` : ''}
                Control de Flotas y Personal
              </p>
            </div>
          </div>
          {!requireAcceptance && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-800 hover:text-white shrink-0 cursor-pointer"
              aria-label="Cerrar"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="flex border-b border-zinc-200 bg-zinc-50 px-5 pt-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChangeTab('privacidad')}
            className={`min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-extrabold border-b-2 transition-colors cursor-pointer ${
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
            className={`min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-extrabold border-b-2 transition-colors cursor-pointer ${
              tab === 'terminos'
                ? 'border-emerald-600 text-emerald-800'
                : 'border-transparent text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Términos y Condiciones
          </button>
        </div>

        <div className="p-5 overflow-y-auto text-sm leading-relaxed text-zinc-700 space-y-4">
          {requireAcceptance && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs sm:text-sm text-amber-950 leading-relaxed">
              <strong>Aceptación obligatoria para operar:</strong> revisa la Política de Privacidad
              (Ley N° 29733) y los Términos de Uso vigentes ({versionLabel}) antes de ingresar a tu
              flota.
            </div>
          )}

          {tab === 'privacidad' ? (
            customPrivacy ? (
              <div className="whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                {customPrivacy}
              </div>
            ) : (
              <>
                <section className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-zinc-950">
                    1. Roles bajo la Ley N° 29733 (Responsable y Encargado)
                  </h3>
                  <p>
                    En cumplimiento de la{' '}
                    <strong>Ley N° 29733 (Ley de Protección de Datos Personales del Perú)</strong> y
                    su Reglamento, cada <strong>Empresa de transporte</strong> es{' '}
                    <strong>responsable del banco de datos</strong> de sus pasajeros y personal. El{' '}
                    <strong>operador de KRONOS actúa únicamente por encargo</strong> de dicha empresa
                    para proveer el registro de embarque, control de garita y respaldo operativo.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-zinc-950">
                    2. Datos Recopilados y Minimización por Huella SHA-256
                  </h3>
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li>
                      <strong>Cuentas de acceso:</strong> correo electrónico de Empresa o usuario de
                      Chofer asignado en Firebase Authentication.
                    </li>
                    <li>
                      <strong>Registro de pasajeros:</strong> número de documento (DNI, CE u otro),
                      nombres del padrón o consulta única autorizada, estado operativo y bus/hora de
                      embarque.
                    </li>
                    <li>
                      <strong>Sin fotos ni texto bruto del DNI:</strong> KRONOS no guarda imágenes
                      del documento ni la cadena completa leída; solo calcula una huella{' '}
                      <strong>SHA-256</strong> irreversible para respaldar la lectura.
                    </li>
                  </ul>
                </section>

                <section className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-zinc-950">
                    3. Retención y Purga Definitiva a los 28 Días
                  </h3>
                  <p>
                    Cuando una empresa archiva un bus, puede consultar y exportar su historial en
                    Excel durante <strong>28 días calendario</strong>. Al vencerse los 28 días, el
                    sistema elimina de forma definitiva e irreversible el bus archivado, sus
                    registros diarios, hojas de garita, firmas y las cuentas de chofer exclusivas de
                    esa unidad.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-zinc-950">
                    4. Aislamiento Multi-Empresa y Acceso de Soporte
                  </h3>
                  <p>
                    Cada empresa accede exclusivamente a su propia flota (<code>companyId</code>).
                    El <strong>Creador / operador del sistema solo visualiza datos en modo solo
                    lectura</strong> cuando brinda soporte y cada visita queda registrada de forma
                    inmutable en la auditoría de la empresa. KRONOS no vende ni cede datos a
                    terceros.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-zinc-950">
                    5. Derechos ARCO, Exportación y Eliminación
                  </h3>
                  <p>
                    El representante de la empresa puede <strong>exportar toda su información</strong>{' '}
                    en cualquier momento desde <em>Ajustes → Sistema</em> y registrar una{' '}
                    <strong>solicitud de eliminación definitiva / derechos ARCO</strong> directamente
                    desde la aplicación
                    {contactEmail ? (
                      <>
                        {' '}
                        o escribiendo a <strong className="text-zinc-950">{contactEmail}</strong>
                      </>
                    ) : (
                      ''
                    )}
                    . Versión pública en{' '}
                    <code className="font-mono bg-zinc-100 px-1 rounded">/privacidad</code>.
                  </p>
                </section>
              </>
            )
          ) : customTerms ? (
            <div className="whitespace-pre-line text-sm leading-relaxed text-zinc-700">
              {customTerms}
            </div>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  1. Objeto del Servicio y Titularidad de los Datos
                </h3>
                <p>
                  KRONOS se habilita exclusivamente para empresas registradas por el operador y para
                  los choferes creados por cada empresa. Cada empresa conserva la titularidad y
                  responsabilidad sobre los datos de sus pasajeros y conductores; el operador los
                  procesa únicamente por encargo para ejecutar el servicio.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  2. Tarifa Mensual, Gracia y Suspensión
                </h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    El servicio opera con tarifa mensual acordada por empresa y cobro manual por Yape,
                    Plin o Transferencia Bancaria.
                  </li>
                  <li>
                    Los choferes nunca visualizan montos ni fechas de pago. En periodos de gracia o
                    vencimiento el escaneo continúa activo; la suspensión manual por falta de pago
                    prolongada restringe la escritura hasta regularizar el abono.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  3. Operación Offline, Archivo (28 días) y Devolución de Datos
                </h3>
                <p>
                  KRONOS guarda en el dispositivo los escaneos sin señal y los sincroniza al volver
                  internet. Al archivar un bus, la empresa dispone de 28 días para exportarlo o
                  restaurarlo antes de su purga automática definitiva. Ante cierre o baja de cuenta,
                  la empresa puede exportar previamente todos sus registros.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  4. Auditoría y Soporte en Solo Lectura
                </h3>
                <p>
                  El Creador no puede crear, editar ni eliminar buses, choferes o registros de
                  pasajeros de una empresa; cualquier revisión de soporte ocurre en solo lectura y
                  genera una entrada visible en la auditoría de la empresa.
                  {contactEmail ? (
                    <>
                      {' '}
                      Contacto del operador: <strong className="text-zinc-950">{contactEmail}</strong>.
                    </>
                  ) : null}
                </p>
              </section>
            </>
          )}
        </div>

        <div className="border-t border-zinc-200 bg-zinc-50 px-5 py-3.5 space-y-3 shrink-0">
          {requireAcceptance && (
            <label className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className="mt-0.5 h-5 w-5 rounded border-zinc-300 accent-emerald-600 shrink-0"
              />
              <span>
                En representación de <strong>{companyName || 'mi empresa'}</strong>, declaro ser
                responsable de los datos de nuestros pasajeros bajo la Ley N° 29733 y acepto la
                Política de Privacidad y Términos versión <strong>{versionLabel}</strong> (fecha:{' '}
                {todayLimaLabel}).
              </span>
            </label>
          )}

          {acceptError && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
              {acceptError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {requireAcceptance ? (
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono text-zinc-500">
                  Versión {versionLabel} · {todayLimaLabel}
                </span>
                {onSignOut && (
                  <button
                    type="button"
                    onClick={() => void onSignOut()}
                    className="text-xs font-bold text-zinc-600 hover:text-zinc-900 underline cursor-pointer"
                  >
                    Cerrar sesión
                  </button>
                )}
              </div>
            ) : (
              <span />
            )}
            {requireAcceptance ? (
              <button
                type="button"
                disabled={!checked || submitting}
                onClick={() => void handleConfirmAccept()}
                className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {submitting
                    ? 'Registrando aceptación...'
                    : 'Aceptar y continuar'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] rounded-xl bg-zinc-900 px-6 py-2 text-sm font-extrabold text-white hover:bg-zinc-800 cursor-pointer"
              >
                Entendido
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
