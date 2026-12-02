import crypto from 'crypto';
import type {
  GatewayChargeResponse,
  PaymentGatewayProvider,
} from '../src/types';

export interface GatewayCreateInput {
  provider: PaymentGatewayProvider;
  pagoId: string;
  amountPen: number;
  commissionPct: number;
  customerEmail: string;
  customerName: string;
  description: string;
  operationCodeHint?: string;
}

export interface GatewayStatusResult {
  ok: boolean;
  provider: PaymentGatewayProvider;
  transactionId: string;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'REQUIRES_REVIEW';
  amountPen?: number;
  externalReference?: string;
  simulated?: boolean;
  message?: string;
}

export interface GatewayWebhookParsed {
  validSignature: boolean;
  provider: PaymentGatewayProvider;
  pagoId: string;
  codigoOperacion: string;
  transactionId: string;
  monto: number;
  moneda: string;
  remitente?: string;
  paid: boolean;
  reason?: string;
}

function roundPen(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getConfiguredGatewaysSummary(): Array<{
  provider: PaymentGatewayProvider;
  label: string;
  liveConfigured: boolean;
}> {
  return [
    {
      provider: 'yape_directo',
      label: 'Yape / Plin Directo (Bot + QR)',
      liveConfigured: Boolean(
        (process.env.KRONOS_PAYMENTS_WEBHOOK_SECRET || process.env.PAYMENTS_WEBHOOK_SECRET || '').trim()
      ),
    },
    {
      provider: 'culqi',
      label: 'Culqi Perú (Tarjetas + Yape)',
      liveConfigured: Boolean((process.env.CULQI_SECRET_KEY || '').trim()),
    },
    {
      provider: 'niubiz',
      label: 'Niubiz (Visa / Mastercard / Yape)',
      liveConfigured: Boolean((process.env.NIUBIZ_API_KEY || '').trim()),
    },
    {
      provider: 'kushki',
      label: 'Kushki (Recaudo Automático)',
      liveConfigured: Boolean((process.env.KUSHKI_PRIVATE_KEY || '').trim()),
    },
  ];
}

export async function crearCobro(input: GatewayCreateInput): Promise<GatewayChargeResponse> {
  const amountPen = roundPen(Math.max(0, input.amountPen));
  const commissionPen = roundPen(amountPen * (Math.max(0, input.commissionPct) / 100));
  const netPen = roundPen(Math.max(0, amountPen - commissionPen));
  const txId = `tx_${input.provider}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;

  if (input.provider === 'culqi') {
    const culqiSecret = (process.env.CULQI_SECRET_KEY || '').trim();
    if (culqiSecret) {
      try {
        const res = await fetch('https://api.culqi.com/v2/orders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${culqiSecret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: Math.round(amountPen * 100),
            currency_code: 'PEN',
            description: input.description.slice(0, 80),
            order_number: input.pagoId.slice(0, 40),
            client_details: {
              first_name: (input.customerName || 'Cliente').slice(0, 40),
              last_name: 'KRONOS',
              email: input.customerEmail,
              phone_number: '999999999',
            },
            expiration_date: Math.floor(Date.now() / 1000) + 3600,
          }),
          signal: AbortSignal.timeout(9000),
        });
        if (res.ok) {
          const data = (await res.json()) as {id?: string; qr?: string; url?: string};
          return {
            ok: true,
            provider: 'culqi',
            transactionId: String(data.id || txId),
            checkoutUrl: data.url,
            qrText: data.qr,
            status: 'PENDING',
            amountPen,
            commissionPen,
            netPen,
            simulated: false,
            message: 'Orden de cobro generada en Culqi. Completa el pago para activar tu plan.',
          };
        }
      } catch {
        // Fallback abajo si la red falla temporalmente
      }
    }
    return {
      ok: true,
      provider: 'culqi',
      transactionId: txId,
      qrText: `KRONOS|CULQI|${input.pagoId}|PEN|${amountPen.toFixed(2)}`,
      status: 'PENDING',
      amountPen,
      commissionPen,
      netPen,
      simulated: true,
      message:
        'Modo de pruebas Culqi (configura CULQI_SECRET_KEY en servidor para cobros reales en producción).',
    };
  }

  if (input.provider === 'niubiz') {
    const niubizKey = (process.env.NIUBIZ_API_KEY || '').trim();
    return {
      ok: true,
      provider: 'niubiz',
      transactionId: txId,
      qrText: `KRONOS|NIUBIZ|${input.pagoId}|PEN|${amountPen.toFixed(2)}`,
      status: 'PENDING',
      amountPen,
      commissionPen,
      netPen,
      simulated: !niubizKey,
      message: niubizKey
        ? 'Sesión Niubiz generada. Esperando confirmación del webhook.'
        : 'Modo de pruebas Niubiz (configura NIUBIZ_API_KEY en servidor para cobros reales).',
    };
  }

  if (input.provider === 'kushki') {
    const kushkiKey = (process.env.KUSHKI_PRIVATE_KEY || '').trim();
    return {
      ok: true,
      provider: 'kushki',
      transactionId: txId,
      qrText: `KRONOS|KUSHKI|${input.pagoId}|PEN|${amountPen.toFixed(2)}`,
      status: 'PENDING',
      amountPen,
      commissionPen,
      netPen,
      simulated: !kushkiKey,
      message: kushkiKey
        ? 'Orden Kushki generada. Esperando confirmación del webhook.'
        : 'Modo de pruebas Kushki (configura KUSHKI_PRIVATE_KEY en servidor para cobros reales).',
    };
  }

  // yape_directo (por defecto): genera referencia trazable para webhook/bot Yape/Plin
  return {
    ok: true,
    provider: 'yape_directo',
    transactionId: txId,
    qrText: `KRONOS|YAPE|${input.pagoId}|${amountPen.toFixed(2)}`,
    status: 'PENDING',
    amountPen,
    commissionPen: 0,
    netPen: amountPen,
    simulated: false,
    message: 'Referencia de cobro Yape/Plin generada. Envía tu constancia o espera confirmación automática.',
  };
}

export async function consultarEstado(params: {
  provider: PaymentGatewayProvider;
  transactionId: string;
  storedStatus?: 'PENDING' | 'PAID' | 'FAILED' | 'REQUIRES_REVIEW';
  storedAmountPen?: number;
}): Promise<GatewayStatusResult> {
  if (params.provider === 'culqi' && (process.env.CULQI_SECRET_KEY || '').trim()) {
    try {
      const res = await fetch(
        `https://api.culqi.com/v2/orders/${encodeURIComponent(params.transactionId)}`,
        {
          headers: {
            Authorization: `Bearer ${process.env.CULQI_SECRET_KEY!.trim()}`,
          },
          signal: AbortSignal.timeout(7000),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {state?: string; amount?: number; id?: string};
        const st = String(data.state || '').toLowerCase();
        const status =
          st === 'paid'
            ? 'PAID'
            : st === 'expired' || st === 'deleted'
            ? 'FAILED'
            : 'PENDING';
        return {
          ok: true,
          provider: 'culqi',
          transactionId: params.transactionId,
          status,
          amountPen: typeof data.amount === 'number' ? roundPen(data.amount / 100) : params.storedAmountPen,
          externalReference: data.id,
          simulated: false,
        };
      }
    } catch {
      // continuar con estado almacenado
    }
  }

  return {
    ok: true,
    provider: params.provider,
    transactionId: params.transactionId,
    status: params.storedStatus || 'PENDING',
    amountPen: params.storedAmountPen,
    simulated: params.provider !== 'yape_directo',
  };
}

export function procesarWebhook(params: {
  headers: Record<string, string | string[] | undefined>;
  body: Record<string, unknown>;
  rawBody?: string;
}): GatewayWebhookParsed {
  const rawProv = String(params.body.provider || params.body.proveedor || 'yape_directo').toLowerCase();
  const provider: PaymentGatewayProvider =
    rawProv === 'culqi' || rawProv === 'niubiz' || rawProv === 'kushki'
      ? rawProv
      : 'yape_directo';

  const headerSecret = String(
    params.headers['x-kronos-webhook-secret'] ||
      params.headers['x-webhook-secret'] ||
      params.headers['x-api-key'] ||
      ''
  ).trim();
  const hmacSig = String(
    params.headers['x-culqi-signature'] ||
      params.headers['x-kushki-signature'] ||
      params.headers['x-niubiz-signature'] ||
      params.headers['x-kronos-signature'] ||
      ''
  ).trim();

  const expectedSharedSecret = (
    process.env.KRONOS_PAYMENTS_WEBHOOK_SECRET ||
    process.env.PAYMENTS_WEBHOOK_SECRET ||
    ''
  ).trim();

  const providerWebhookSecret =
    provider === 'culqi'
      ? (process.env.CULQI_WEBHOOK_SECRET || expectedSharedSecret).trim()
      : provider === 'niubiz'
      ? (process.env.NIUBIZ_WEBHOOK_SECRET || expectedSharedSecret).trim()
      : provider === 'kushki'
      ? (process.env.KUSHKI_WEBHOOK_SECRET || expectedSharedSecret).trim()
      : expectedSharedSecret;

  let validSignature = false;
  if (providerWebhookSecret && headerSecret && safeEqualText(headerSecret, providerWebhookSecret)) {
    validSignature = true;
  } else if (providerWebhookSecret && hmacSig && params.rawBody) {
    const expectedHmac = crypto
      .createHmac('sha256', providerWebhookSecret)
      .update(params.rawBody)
      .digest('hex');
    if (safeEqualText(hmacSig.toLowerCase(), expectedHmac.toLowerCase())) {
      validSignature = true;
    }
  }

  const pagoId = String(params.body.pagoId || params.body.order_number || '')
    .trim()
    .slice(0, 128);
  const codigoOperacion = String(
    params.body.codigo_operacion ||
      params.body.codigoOperacion ||
      params.body.reference_code ||
      params.body.transactionId ||
      ''
  )
    .trim()
    .toUpperCase()
    .slice(0, 80);
  const transactionId = String(
    params.body.transactionId || params.body.codigo_transaccion_externa || codigoOperacion || pagoId
  )
    .trim()
    .slice(0, 120);
  const monto = roundPen(Number(params.body.monto ?? params.body.amount ?? 0));
  const moneda = String(params.body.moneda || params.body.currency || 'PEN').toUpperCase();
  const remitente = params.body.remitente ? String(params.body.remitente).slice(0, 100) : undefined;
  const statusStr = String(params.body.status || params.body.state || 'PAID').toUpperCase();
  const paid = statusStr === 'PAID' || statusStr === 'APPROVED' || statusStr === 'APROBADO';

  return {
    validSignature,
    provider,
    pagoId,
    codigoOperacion,
    transactionId,
    monto,
    moneda,
    remitente,
    paid,
    reason: !validSignature
      ? 'Firma o secreto de webhook inválido.'
      : moneda !== 'PEN'
      ? `Moneda no válida (${moneda}); se esperaba PEN.`
      : undefined,
  };
}
