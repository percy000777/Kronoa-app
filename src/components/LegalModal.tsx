import React from 'react';
import {FileText, ShieldCheck, X} from 'lucide-react';
import type {PlatformSettingsConfig} from '../types';

export type LegalTab = 'privacidad' | 'terminos';

interface LegalModalProps {
  tab: LegalTab | null;
  platformSettings?: PlatformSettingsConfig;
  onChangeTab: (tab: LegalTab) => void;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  tab,
  platformSettings,
  onChangeTab,
  onClose,
}) => {
  if (!tab) return null;

  const customPrivacy = (platformSettings?.legalPrivacyText || '').trim();
  const customTerms = (platformSettings?.legalTermsText || '').trim();
  const versionLabel = (platformSettings?.legalVersion || '').trim();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={
        tab === 'privacidad' ? 'Política de Privacidad KRONOS' : 'Términos y Condiciones KRONOS'
      }
    >
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-300 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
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
                {versionLabel ? `Versión ${versionLabel} · ` : 'Vigente · '}
                Plataforma de Control de Flotas y Personal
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

        <div className="p-5 overflow-y-auto text-sm leading-relaxed text-zinc-700 space-y-4">
          {tab === 'privacidad' ? (
            customPrivacy ? (
              <div className="whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                {customPrivacy}
              </div>
            ) : (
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
                      <strong>Cuenta de acceso:</strong> correo electrónico o usuario asignado
                      (Firebase Authentication) para identificar su rol (Creador, Empresa o Chofer).
                    </li>
                    <li>
                      <strong>Registro de pasajeros y trabajadores:</strong> número de DNI u otros
                      documentos válidos, apellidos y nombres del padrón o consulta única a RENIEC,
                      estado operativo (Trabajando, Nuevo, Cesado) y hora/bus de embarque.
                    </li>
                    <li>
                      <strong>Seguridad al escanear (sin fotos ni texto bruto):</strong> KRONOS{' '}
                      <strong>
                        no almacena fotografías del DNI ni el texto bruto del código PDF417/QR
                      </strong>
                      . Solo calcula en el dispositivo una{' '}
                      <strong>huella criptográfica SHA-256</strong> irreversible para respaldar la
                      autenticidad de la lectura.
                    </li>
                    <li>
                      <strong>Auditoría inmutable:</strong> cada creación, edición, acceso de
                      soporte en solo lectura o gestión administrativa queda registrado con fecha y
                      responsable, sin almacenar datos personales sensibles en los registros de
                      auditoría del sistema.
                    </li>
                  </ul>
                </section>

                <section className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-zinc-950">
                    3. Aislamiento Multi-Empresa y Confidencialidad
                  </h3>
                  <p>
                    Cada Empresa accede únicamente a los buses, choferes, registros y manifiestos de
                    su propia flota. Cada Chofer solo opera los buses asignados por su empresa.
                    KRONOS <strong>no vende ni cede datos personales a terceros</strong>.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-zinc-950">4. Derechos ARCO</h3>
                  <p>
                    Conforme a la Ley N° 29733, el titular o representante de empresa puede ejercer
                    sus <strong>derechos ARCO</strong> escribiendo al correo{' '}
                    <strong className="text-zinc-950">
                      {platformSettings?.providerEmail || 'acunaalachep@gmail.com'}
                    </strong>
                    . Versión web pública en{' '}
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
                  1. Objeto del Servicio y Roles Autorizados
                </h3>
                <p>
                  El acceso a KRONOS está habilitado exclusivamente para empresas de transporte
                  registradas por el administrador del servicio y para los choferes dados de alta
                  por cada empresa dentro de su flota. Está prohibido compartir credenciales con
                  terceros o utilizar las consultas de DNI para fines distintos al control de
                  transporte y garita.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  2. Tarifa Mensual, Gracia y Cobranza Manual
                </h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    El servicio se contrata con tarifa mensual acordada por empresa y cobro manual
                    mediante Yape, Plin o Transferencia Bancaria.
                  </li>
                  <li>
                    Los choferes no visualizan ni gestionan cobros de empresa. Ante falta de pago
                    prolongada o uso indebido, el administrador puede suspender temporalmente el
                    acceso hasta su regularización.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  3. Operación Offline y Reportes
                </h3>
                <p>
                  KRONOS guarda en caché local los escaneos cuando no existe cobertura móvil y los
                  sincroniza automáticamente al recuperar conexión, permitiendo emitir manifiestos
                  de garita y reportes operativos en campo.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  4. Soporte Técnico y Contacto
                </h3>
                <p>
                  Para consultas comerciales o soporte técnico comuníquese con la administración de
                  KRONOS al correo{' '}
                  <strong className="text-zinc-950">
                    {platformSettings?.providerEmail || 'acunaalachep@gmail.com'}
                  </strong>
                  .
                </p>
              </section>
            </>
          )}
        </div>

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
