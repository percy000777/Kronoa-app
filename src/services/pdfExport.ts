import {jsPDF} from 'jspdf';
import autoTable from 'jspdf-autotable';
import type ExcelJSType from 'exceljs';
import type {DailyRecord, GaritaSignatures, ScanAuditEvent, TripConfig} from '../types';
import {scanSourceLabel} from '../utils/scanCrypto';
import {buildGaritaRows, type GaritaPassengerRow} from './garitaRows';

export {buildGaritaRows, type GaritaPassengerRow};

export const EXCEL_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function getSpanishDayLabel(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  return days[dt.getDay()] || '';
}

export function getDeviceHhMm(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatLocalHhMm(value?: string): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    return trimmed.slice(0, 5);
  }
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) {
    return trimmed.slice(11, 16);
  }
  return getDeviceHhMm(dt);
}

export function formatLocalDateTime(value?: string): string {
  if (!value) return '';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) {
    return value.slice(0, 16).replace('T', ' ');
  }
  const yyyy = dt.getFullYear();
  const mo = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mo}-${dd} ${getDeviceHhMm(dt)}`;
}

export function getGaritaPdfFilename(trip: TripConfig, dateStr: string): string {
  const safeDate = dateStr.replace(/[^0-9-]/g, '');
  const safePlate = (trip.plate || 'UNIDAD').replace(/[^a-zA-Z0-9-]/g, '');
  const safeComp = (trip.company || 'KRONOS').replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  const tripSuffix = trip.tripNumber && trip.tripNumber > 1 ? `_V${trip.tripNumber}` : '';
  return `Garita_KRONOS_${safeComp}_${safeDate}_${safePlate}${tripSuffix}.pdf`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 15000);
}

function getDataUrlImageFormat(dataUrl: string): 'PNG' | 'JPEG' {
  return dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
}

function fitPdfText(doc: jsPDF, text: string, maxWidthMm: number): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean || doc.getTextWidth(clean) <= maxWidthMm) return clean;
  const ellipsis = '...';
  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${clean.slice(0, mid).trimEnd()}${ellipsis}`;
    if (doc.getTextWidth(candidate) <= maxWidthMm) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? `${clean.slice(0, lo).trimEnd()}${ellipsis}` : clean.slice(0, 1);
}

export function exportGaritaToPdf(
  rows: GaritaPassengerRow[],
  trip: TripConfig,
  dateStr: string,
  signatures?: GaritaSignatures,
  options?: {returnBlob?: boolean}
): Blob | void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const dayLabel = trip.garitaDayLabel || getSpanishDayLabel(dateStr);
  const serviceName = trip.serviceCompany?.trim() || 'KRONOS Flotas';
  const departureStr = trip.garitaManualDepartureTime?.trim() || 'No registrada';
  const arrivalStr = trip.garitaTime?.trim() || 'Pendiente';
  const isSealed = Boolean(signatures?.driver || signatures?.garita || signatures?.returnReceipt);
  const tripText =
    trip.tripNumber && trip.tripNumber >= 1
      ? `Viaje ${trip.tripNumber}${trip.tripLabel ? ` (${trip.tripLabel})` : ''}`
      : trip.tripLabel || '';
  const driverExtra = [
    trip.driverDni ? `DNI: ${trip.driverDni}` : '',
    trip.driverLicense ? `Lic: ${trip.driverLicense}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  doc.setProperties({
    title: `Manifiesto Garita ${trip.plate || ''} - ${dateStr}`,
    subject: 'Manifiesto de Control para Garita KRONOS',
    creator: 'KRONOS Control de Flotas',
  });

  // Encabezado oficial KRONOS (A4 ancho útil 182mm)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const isCorrected = Boolean(signatures?.corrected);
  const subtitleCore = `Transportista: ${serviceName}${
    trip.serviceRuc ? ` · RUC ${trip.serviceRuc}` : ''
  }  |  ${dayLabel ? `${dayLabel} ` : ''}${dateStr} · Partida: ${departureStr} · Llegada Garita: ${arrivalStr} · Turno: ${trip.shift}`;
  const headerSubtitleRaw = isCorrected ? `CORREGIDA · ${subtitleCore}` : subtitleCore;
  const headerSubtitleLines = doc.splitTextToSize(headerSubtitleRaw, 172) as string[];
  const headerExtraLines = Math.max(0, Math.min(2, headerSubtitleLines.length) - 1);
  const headerHeight = 20 + headerExtraLines * 4.2;

  doc.setFillColor(15, 23, 42);
  doc.rect(14, 12, 182, headerHeight, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(
    fitPdfText(
      doc,
      `KRONOS — MANIFIESTO DE CONTROL PARA GARITA${
        trip.tripNumber ? ` · VIAJE ${trip.tripNumber}` : ''
      }${isCorrected ? ' [CORREGIDA]' : ''}`,
      172
    ),
    19,
    19.5
  );
  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'normal');
  doc.text(headerSubtitleLines.slice(0, 2), 19, 26.5);

  // Caja de datos obligatorios para Garita (2 columnas limpias sin superposiciones)
  const boxTop = 12 + headerHeight + 3;
  const cleanNotes = (trip.garitaNotes || '').trim();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const noteLines = cleanNotes
    ? (doc.splitTextToSize(cleanNotes, 148) as string[]).slice(0, 2)
    : [];
  const boxHeight = noteLines.length > 0 ? 31 + noteLines.length * 4.5 + 3 : 31;

  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(14, boxTop, 182, boxHeight, 'FD');

  const drawField = (
    label: string,
    value: string,
    x: number,
    y: number,
    maxRightX: number
  ) => {
    doc.setFont('helvetica', 'bold');
    doc.text(label, x, y);
    const valX = x + doc.getTextWidth(label) + 1.8;
    doc.setFont('helvetica', 'normal');
    doc.text(fitPdfText(doc, value, Math.max(12, maxRightX - valX)), valX, y);
  };

  // Fila 1
  drawField('Empresa Cliente:', trip.company || 'KRONOS', 18, boxTop + 6.5, 108);
  drawField('RUC Cliente:', trip.companyRuc || '-', 112, boxTop + 6.5, 160);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total Pax: ${rows.length}`, 192, boxTop + 6.5, {align: 'right'});

  // Fila 2
  drawField(
    'Conductor:',
    `${trip.driverName || '-'}${driverExtra ? ` (${driverExtra})` : ''}`,
    18,
    boxTop + 13.5,
    108
  );
  drawField(
    'Placa / Unidad:',
    `${trip.plate || '-'}${trip.vehicleType ? ` · ${trip.vehicleType}` : ''}`,
    112,
    boxTop + 13.5,
    192
  );

  // Fila 3
  drawField('Ruta:', trip.route || '-', 18, boxTop + 20.5, 108);
  drawField('Garita / Control:', trip.garitaCheckpoint || 'Garita Principal', 112, boxTop + 20.5, 192);

  // Fila 4 (Limpia: Transportista a la izquierda, Fecha/Turno/Viaje a la derecha)
  drawField(
    'Transportista:',
    `${serviceName}${trip.serviceRuc ? ` · RUC ${trip.serviceRuc}` : ''}`,
    18,
    boxTop + 27.5,
    108
  );
  drawField(
    'Fecha / Turno:',
    `${dayLabel ? `${dayLabel} ` : ''}${dateStr} · ${trip.shift}${
      tripText ? ` · ${tripText}` : ''
    }`,
    112,
    boxTop + 27.5,
    192
  );

  if (noteLines.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.text('Observaciones:', 18, boxTop + 34.5);
    doc.setFont('helvetica', 'normal');
    doc.text(noteLines, 43, boxTop + 34.5);
  }

  // Tabla exclusivamente con N°, DNI, Nombres Completos y Ruta
  autoTable(doc, {
    startY: boxTop + boxHeight + 3.5,
    head: [['N°', 'DNI', 'Nombres Completos', 'Ruta']],
    body:
      rows.length > 0
        ? rows.map((r) => [String(r.index), r.dni, r.fullName, r.route])
        : [['-', '-', 'Sin pasajeros registrados en esta fecha', '-']],
    theme: 'grid',
    showHead: 'everyPage',
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: 255,
      fontStyle: 'bold',
      fontSize: 9.5,
      halign: 'left',
    },
    bodyStyles: {
      fontSize: 9,
      textColor: [15, 23, 42],
      cellPadding: 2.8,
    },
    columnStyles: {
      0: {cellWidth: 12, halign: 'center'},
      1: {cellWidth: 26, fontStyle: 'bold'},
      2: {cellWidth: 96},
      3: {cellWidth: 48},
    },
    margin: {left: 14, right: 14, bottom: 14},
  });

  const finalY = (doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY || 120;
  const hasSealPhoto = Boolean(signatures?.returnReceipt?.photoDataUrl);
  const neededBottomSpace = signatures?.returnReceipt
    ? hasSealPhoto
      ? 44
      : 33
    : isSealed
    ? 18
    : 16;
  let sigY = Math.max(finalY + 25, 155);
  if (sigY + neededBottomSpace > 282) {
    doc.addPage();
    sigY = 38;
  }

  // Firmas digitales incrustadas sobre las líneas de firma
  if (signatures?.driver?.dataUrl) {
    try {
      doc.addImage(
        signatures.driver.dataUrl,
        getDataUrlImageFormat(signatures.driver.dataUrl),
        26,
        sigY - 19,
        54,
        17
      );
    } catch {
      // ignore invalid image
    }
  }
  if (signatures?.garita?.dataUrl) {
    try {
      doc.addImage(
        signatures.garita.dataUrl,
        getDataUrlImageFormat(signatures.garita.dataUrl),
        126,
        sigY - 19,
        54,
        17
      );
    } catch {
      // ignore invalid image
    }
  }

  doc.setDrawColor(100, 116, 139);
  doc.line(22, sigY, 85, sigY);
  doc.line(122, sigY, 185, sigY);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Firma del Conductor', 39, sigY + 5);
  doc.text('V°B° Garita / Control', 138, sigY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  if (signatures?.driver?.signerName) {
    const driverTime = formatLocalHhMm(signatures.driver.signedAt);
    doc.text(
      fitPdfText(
        doc,
        `${signatures.driver.signerName}${driverTime ? ` (${driverTime})` : ''}`,
        70
      ),
      22,
      sigY + 10
    );
  } else {
    doc.text(fitPdfText(doc, trip.driverName || '-', 70), 22, sigY + 10);
  }

  if (signatures?.garita?.signerName) {
    const garitaSigTime = formatLocalHhMm(signatures.garita.signedAt);
    doc.text(
      fitPdfText(
        doc,
        `${signatures.garita.signerName}${garitaSigTime ? ` (${garitaSigTime})` : ''}`,
        70
      ),
      122,
      sigY + 10
    );
  } else {
    doc.text('Pendiente de firma digital', 122, sigY + 10);
  }

  if (signatures?.returnReceipt) {
    const rec = signatures.returnReceipt;
    const boxH = rec.photoDataUrl ? 24 : 14;
    const badgeY = Math.min(sigY + 15, 283 - boxH);
    const isOk = rec.status === 'CONFORME';
    const maxReceiptTextWidth = rec.photoDataUrl ? 138 : 174;
    const sealedLocalTime = formatLocalHhMm(rec.returnedAt) || arrivalStr;

    doc.setFillColor(isOk ? 236 : 254, isOk ? 253 : 243, isOk ? 245 : 199);
    doc.setDrawColor(isOk ? 16 : 217, isOk ? 185 : 119, isOk ? 129 : 6);
    doc.rect(14, badgeY, 182, boxH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const formatText =
      rec.format === 'impresa_devuelta' ? 'HOJA IMPRESA DEVUELTA' : 'HOJA DIGITAL FIRMADA';
    doc.text(
      fitPdfText(doc, `CONSTANCIA DE DEVOLUCIÓN GARITA: ${rec.status} · ${formatText}`, maxReceiptTextWidth),
      18,
      badgeY + 5.2
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(
      fitPdfText(
        doc,
        `Responsable: ${rec.returnedByName} · Llegada Garita: ${arrivalStr} · Sellado: ${sealedLocalTime}`,
        maxReceiptTextWidth
      ),
      18,
      badgeY + 10.2
    );
    if (rec.notes) {
      doc.text(
        fitPdfText(doc, `Obs.: ${rec.notes}`, maxReceiptTextWidth),
        18,
        badgeY + 15.2
      );
    }
    if (rec.photoDataUrl) {
      try {
        doc.addImage(
          rec.photoDataUrl,
          getDataUrlImageFormat(rec.photoDataUrl),
          160,
          badgeY + 2,
          32,
          20
        );
      } catch {
        // ignore invalid seal image
      }
    }
  }

  if (options?.returnBlob) {
    return doc.output('blob');
  }

  const pdfBlob = doc.output('blob');
  triggerBlobDownload(pdfBlob, getGaritaPdfFilename(trip, dateStr));
}

export function getGaritaCsvFilename(trip: TripConfig, dateStr: string): string {
  const safeDate = dateStr.replace(/[^0-9-]/g, '');
  const safePlate = (trip.plate || 'UNIDAD').replace(/[^a-zA-Z0-9-]/g, '');
  const safeComp = (trip.company || 'KRONOS').replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  const tripSuffix = trip.tripNumber && trip.tripNumber > 1 ? `_V${trip.tripNumber}` : '';
  return `Garita_KRONOS_${safeComp}_${safeDate}_${safePlate}${tripSuffix}.csv`;
}

export function buildGaritaCsvBlob(
  rows: GaritaPassengerRow[],
  trip: TripConfig,
  dateStr: string,
  signatures?: GaritaSignatures
): Blob {
  const dayLabel = trip.garitaDayLabel || getSpanishDayLabel(dateStr);
  const departureStr = trip.garitaManualDepartureTime?.trim() || 'No registrada';
  const arrivalStr = trip.garitaTime?.trim() || 'Pendiente';
  const esc = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
  const tripText =
    trip.tripNumber && trip.tripNumber >= 1
      ? `Viaje ${trip.tripNumber}${trip.tripLabel ? ` (${trip.tripLabel})` : ''}`
      : trip.tripLabel || 'Día completo';
  const driverSig = signatures?.driver
    ? `FIRMADO (${signatures.driver.signerName} · ${formatLocalHhMm(signatures.driver.signedAt)})`
    : 'Pendiente';
  const garitaSig = signatures?.garita
    ? `FIRMADO (${signatures.garita.signerName} · ${formatLocalHhMm(signatures.garita.signedAt)})`
    : 'Pendiente';

  const lines: string[] = [
    [esc('KRONOS - HOJA DE CONTROL PARA GARITA'), '', '', '', ''].join(','),
    [
      esc('Empresa Cliente'),
      esc(trip.company || 'KRONOS'),
      esc('RUC Cliente'),
      esc(trip.companyRuc || '-'),
      '',
    ].join(','),
    [
      esc('Empresa Transportista'),
      esc(trip.serviceCompany || 'KRONOS Flotas'),
      esc('RUC Transportista'),
      esc(trip.serviceRuc || '-'),
      '',
    ].join(','),
    [
      esc('Día y Fecha'),
      esc(`${dayLabel ? `${dayLabel} ` : ''}${dateStr} · ${tripText}`),
      esc('Partida / Llegada Garita'),
      esc(`Partida: ${departureStr} · Llegada Garita: ${arrivalStr} (${trip.shift})`),
      '',
    ].join(','),
    [
      esc('Conductor'),
      esc(
        `${trip.driverName || '-'}${trip.driverDni ? ` · DNI ${trip.driverDni}` : ''}${
          trip.driverLicense ? ` · Lic ${trip.driverLicense}` : ''
        }`
      ),
      esc('Placa / Unidad'),
      esc(`${trip.plate || '-'}${trip.vehicleType ? ` · ${trip.vehicleType}` : ''}`),
      '',
    ].join(','),
    [
      esc('Ruta del Servicio'),
      esc(trip.route || '-'),
      esc('Garita / Total Pax'),
      esc(`${trip.garitaCheckpoint || 'Garita Principal'} · ${rows.length} pasajeros`),
      '',
    ].join(','),
    [
      esc('Firma Conductor'),
      esc(driverSig),
      esc('V°B° Garita'),
      esc(garitaSig),
      '',
    ].join(','),
    ...(signatures?.returnReceipt
      ? [
          [
            esc('Conformidad Garita'),
            esc(
              `${signatures.returnReceipt.status} · ${
                signatures.returnReceipt.format === 'impresa_devuelta'
                  ? 'Hoja Impresa Devuelta'
                  : 'Hoja Digital Firmada'
              }`
            ),
            esc('Devuelto por'),
            esc(
              `${signatures.returnReceipt.returnedByName} (${formatLocalHhMm(
                signatures.returnReceipt.returnedAt
              )})`
            ),
            esc(signatures.returnReceipt.notes || ''),
          ].join(','),
        ]
      : []),
    ...(trip.garitaNotes?.trim()
      ? [[esc('Observaciones Garita'), esc(trip.garitaNotes.trim()), '', '', ''].join(',')]
      : []),
    '',
    ['N°', 'Documento', 'N° Doc.', 'Nombres Completos', 'Ruta'].map(esc).join(','),
    ...rows.map((r) =>
      [String(r.index), r.documentType || 'DNI', r.dni, r.fullName, r.route].map(esc).join(',')
    ),
  ];

  const bom = '\uFEFF';
  return new Blob([bom + lines.join('\r\n')], {type: 'text/csv;charset=utf-8;'});
}

export function exportGaritaToCsv(
  rows: GaritaPassengerRow[],
  trip: TripConfig,
  dateStr: string,
  signatures?: GaritaSignatures
) {
  const blob = buildGaritaCsvBlob(rows, trip, dateStr, signatures);
  triggerBlobDownload(blob, getGaritaCsvFilename(trip, dateStr));
}

async function loadExcelJs(): Promise<typeof ExcelJSType> {
  const mod = (await import('exceljs')) as unknown as {
    Workbook?: typeof ExcelJSType.Workbook;
    default?: typeof ExcelJSType & {Workbook?: typeof ExcelJSType.Workbook};
  };
  const winExcel =
    typeof window !== 'undefined'
      ? (window as unknown as {ExcelJS?: typeof ExcelJSType}).ExcelJS
      : undefined;
  const candidate = mod?.Workbook
    ? (mod as unknown as typeof ExcelJSType)
    : mod?.default?.Workbook
      ? mod.default
      : winExcel;
  if (!candidate?.Workbook) {
    throw new Error('No se pudo inicializar el motor Excel.');
  }
  return candidate;
}

export async function preloadExcelJs(): Promise<void> {
  await loadExcelJs().catch(() => {});
}

function styleRange(
  ws: ExcelJSType.Worksheet,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  apply: (cell: ExcelJSType.Cell, r: number, c: number) => void
): void {
  for (let r = r1; r <= r2; r += 1) {
    for (let c = c1; c <= c2; c += 1) {
      apply(ws.getCell(r, c), r, c);
    }
  }
}

function applyBoxBorders(
  ws: ExcelJSType.Worksheet,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  innerColor = 'FFCBD5E1',
  outerColor = 'FF0F172A',
  outerStyle: ExcelJSType.BorderStyle = 'thin'
): void {
  styleRange(ws, r1, c1, r2, c2, (cell, r, c) => {
    cell.border = {
      top:
        r === r1
          ? {style: outerStyle, color: {argb: outerColor}}
          : {style: 'thin', color: {argb: innerColor}},
      bottom:
        r === r2
          ? {style: outerStyle, color: {argb: outerColor}}
          : {style: 'thin', color: {argb: innerColor}},
      left:
        c === c1
          ? {style: outerStyle, color: {argb: outerColor}}
          : {style: 'thin', color: {argb: innerColor}},
      right:
        c === c2
          ? {style: outerStyle, color: {argb: outerColor}}
          : {style: 'thin', color: {argb: innerColor}},
    };
  });
}

function parseExcelImage(
  dataUrl?: string
): {base64: string; extension: 'png' | 'jpeg'} | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:image\/(png|jpeg|jpg);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const rawExt = match[1].toLowerCase();
  return {
    base64: match[2],
    extension: rawExt === 'png' ? 'png' : 'jpeg',
  };
}

async function triggerExcelJsDownload(
  wb: ExcelJSType.Workbook,
  filename: string,
  returnBlob?: boolean
): Promise<Blob | void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {type: EXCEL_MIME_TYPE});
  if (returnBlob) return blob;
  triggerBlobDownload(blob, filename);
}

export function getGaritaExcelFilename(trip: TripConfig, dateStr: string): string {
  const safeDate = dateStr.replace(/[^0-9-]/g, '');
  const safePlate = (trip.plate || 'UNIDAD').replace(/[^a-zA-Z0-9-]/g, '');
  const safeComp = (trip.company || 'KRONOS').replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  const tripSuffix = trip.tripNumber && trip.tripNumber > 1 ? `_V${trip.tripNumber}` : '';
  return `Garita_KRONOS_${safeComp}_${safeDate}_${safePlate}${tripSuffix}.xlsx`;
}

export async function exportGaritaToExcel(
  rows: GaritaPassengerRow[],
  trip: TripConfig,
  dateStr: string,
  signatures?: GaritaSignatures,
  options?: {returnBlob?: boolean}
): Promise<Blob | void> {
  const ExcelJS = await loadExcelJs();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'KRONOS Control de Flotas';
  wb.company = trip.serviceCompany || 'KRONOS Flotas';
  wb.created = new Date();

  const ws = wb.addWorksheet('Hoja_Garita', {
    views: [{showGridLines: true}],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.45,
        bottom: 0.45,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  // Grid de 6 columnas equilibrado para ficha corporativa + tabla de pasajeros + firmas
  ws.columns = [
    {width: 9},
    {width: 17},
    {width: 22},
    {width: 24},
    {width: 18},
    {width: 24},
  ];

  const dayLabel = trip.garitaDayLabel || getSpanishDayLabel(dateStr);
  const departureStr = trip.garitaManualDepartureTime?.trim() || 'No registrada';
  const arrivalStr = trip.garitaTime?.trim() || 'Pendiente';
  const tripText =
    trip.tripNumber && trip.tripNumber >= 1
      ? `VIAJE ${trip.tripNumber}${trip.tripLabel ? ` (${trip.tripLabel})` : ''}`
      : trip.tripLabel || 'DÍA COMPLETO';

  // Banda 1: Encabezado Corporativo
  const isCorrected = Boolean(signatures?.corrected);
  ws.mergeCells(1, 1, 1, 6);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `KRONOS — MANIFIESTO OFICIAL DE CONTROL PARA GARITA · ${tripText}${
    isCorrected ? ' [CORREGIDA]' : ''
  }`;
  ws.getRow(1).height = 30;
  styleRange(ws, 1, 1, 1, 6, (cell) => {
    cell.font = {name: 'Calibri', size: 13, bold: true, color: {argb: 'FFFFFFFF'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF0F172A'}};
    cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
  });

  ws.mergeCells(2, 1, 2, 6);
  const subtitleCell = ws.getCell(2, 1);
  subtitleCell.value = `${isCorrected ? 'ESTADO: GARITA CORREGIDA   |   ' : ''}Transportista: ${
    trip.serviceCompany || 'KRONOS Flotas'
  }${
    trip.serviceRuc ? ` (RUC ${trip.serviceRuc})` : ''
  }   |   ${dayLabel ? `${dayLabel} ` : ''}${dateStr}   |   Partida: ${departureStr}   |   Llegada Garita: ${arrivalStr}   |   Turno: ${
    trip.shift
  }`;
  ws.getRow(2).height = 20;
  styleRange(ws, 2, 1, 2, 6, (cell) => {
    cell.font = {name: 'Calibri', size: 9.5, bold: false, color: {argb: 'FFE2E8F0'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF1E293B'}};
    cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
  });

  ws.getRow(3).height = 8;

  // Banda 2: Ficha Técnica de Unidad y Servicio
  let r = 4;
  ws.mergeCells(r, 1, r, 6);
  ws.getCell(r, 1).value = '1. DATOS GENERALES DE LA UNIDAD Y SERVICIO';
  ws.getRow(r).height = 22;
  styleRange(ws, r, 1, r, 6, (cell) => {
    cell.font = {name: 'Calibri', size: 10, bold: true, color: {argb: 'FF0F172A'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFE2E8F0'}};
    cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
    cell.border = {
      top: {style: 'thin', color: {argb: 'FF0F172A'}},
      bottom: {style: 'thin', color: {argb: 'FF0F172A'}},
      left: {style: 'thin', color: {argb: 'FF0F172A'}},
      right: {style: 'thin', color: {argb: 'FF0F172A'}},
    };
  });

  const metaStartRow = r + 1;
  const driverExtra = [
    trip.driverDni ? `DNI ${trip.driverDni}` : '',
    trip.driverLicense ? `Lic. ${trip.driverLicense}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const metaPairs: Array<{
    lLabel: string;
    lValue: string;
    rLabel: string;
    rValue: string;
    boldLeft?: boolean;
    boldRight?: boolean;
  }> = [
    {
      lLabel: 'Empresa Cliente',
      lValue: trip.company || 'KRONOS',
      rLabel: 'RUC Cliente',
      rValue: trip.companyRuc || '-',
      boldLeft: true,
    },
    {
      lLabel: 'Transportista',
      lValue: trip.serviceCompany || 'KRONOS Flotas',
      rLabel: 'RUC Transportista',
      rValue: trip.serviceRuc || '-',
    },
    {
      lLabel: 'Conductor Asignado',
      lValue: `${trip.driverName || '-'}${driverExtra ? ` (${driverExtra})` : ''}`,
      rLabel: 'Placa / Unidad',
      rValue: `${trip.plate || '-'}${trip.vehicleType ? ` · ${trip.vehicleType}` : ''}`,
      boldRight: true,
    },
    {
      lLabel: 'Ruta del Servicio',
      lValue: trip.route || '-',
      rLabel: 'Garita / Control',
      rValue: trip.garitaCheckpoint || 'Garita Principal',
    },
    {
      lLabel: 'Partida / Llegada',
      lValue: `Partida: ${departureStr}   ·   Llegada Garita: ${arrivalStr}`,
      rLabel: 'Total Pasajeros',
      rValue: `${rows.length} pasajero${rows.length === 1 ? '' : 's'}`,
      boldRight: true,
    },
  ];

  for (const item of metaPairs) {
    r += 1;
    ws.mergeCells(r, 1, r, 2);
    ws.mergeCells(r, 3, r, 4);
    ws.getCell(r, 1).value = item.lLabel;
    ws.getCell(r, 3).value = item.lValue;
    ws.getCell(r, 5).value = item.rLabel;
    ws.getCell(r, 6).value = item.rValue;
    ws.getRow(r).height = 20;

    styleRange(ws, r, 1, r, 2, (cell) => {
      cell.font = {name: 'Calibri', size: 9.5, bold: true, color: {argb: 'FF1E293B'}};
      cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF1F5F9'}};
      cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
    });
    styleRange(ws, r, 3, r, 4, (cell) => {
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: Boolean(item.boldLeft),
        color: {argb: 'FF0F172A'},
      };
      cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFFFFFF'}};
      cell.alignment = {horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1};
    });
    const rLbl = ws.getCell(r, 5);
    rLbl.font = {name: 'Calibri', size: 9.5, bold: true, color: {argb: 'FF1E293B'}};
    rLbl.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF1F5F9'}};
    rLbl.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};

    const rVal = ws.getCell(r, 6);
    rVal.font = {
      name: 'Calibri',
      size: 9.5,
      bold: Boolean(item.boldRight),
      color: {argb: 'FF0F172A'},
    };
    rVal.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFFFFFF'}};
    rVal.alignment = {horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1};
  }

  if (trip.garitaNotes?.trim()) {
    r += 1;
    ws.mergeCells(r, 1, r, 2);
    ws.mergeCells(r, 3, r, 6);
    ws.getCell(r, 1).value = 'Observaciones Garita';
    ws.getCell(r, 3).value = trip.garitaNotes.trim();
    ws.getRow(r).height = 22;
    styleRange(ws, r, 1, r, 2, (cell) => {
      cell.font = {name: 'Calibri', size: 9.5, bold: true, color: {argb: 'FF1E293B'}};
      cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF1F5F9'}};
      cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
    });
    styleRange(ws, r, 3, r, 6, (cell) => {
      cell.font = {name: 'Calibri', size: 9.5, color: {argb: 'FF0F172A'}};
      cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFFFFFF'}};
      cell.alignment = {horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1};
    });
  }

  applyBoxBorders(ws, metaStartRow, 1, r, 6, 'FFCBD5E1', 'FF0F172A', 'thin');

  r += 1;
  ws.getRow(r).height = 10;

  // Banda 3: Relación Nominal de Pasajeros
  r += 1;
  ws.mergeCells(r, 1, r, 6);
  ws.getCell(r, 1).value = '2. RELACIÓN NOMINAL DE PASAJEROS EMBARCADOS';
  ws.getRow(r).height = 22;
  styleRange(ws, r, 1, r, 6, (cell) => {
    cell.font = {name: 'Calibri', size: 10, bold: true, color: {argb: 'FF0F172A'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFE2E8F0'}};
    cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
    cell.border = {
      top: {style: 'thin', color: {argb: 'FF0F172A'}},
      bottom: {style: 'thin', color: {argb: 'FF0F172A'}},
      left: {style: 'thin', color: {argb: 'FF0F172A'}},
      right: {style: 'thin', color: {argb: 'FF0F172A'}},
    };
  });

  r += 1;
  const tableHeaderRow = r;
  ws.mergeCells(r, 3, r, 4);
  ws.mergeCells(r, 5, r, 6);
  ws.getCell(r, 1).value = 'N°';
  ws.getCell(r, 2).value = 'DNI / DOC.';
  ws.getCell(r, 3).value = 'APELLIDOS Y NOMBRES COMPLETOS';
  ws.getCell(r, 5).value = 'RUTA / PARADERO';
  ws.getRow(r).height = 24;

  styleRange(ws, r, 1, r, 6, (cell, _row, col) => {
    cell.font = {name: 'Calibri', size: 10, bold: true, color: {argb: 'FFFFFFFF'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF1E293B'}};
    cell.alignment = {
      horizontal: col <= 2 ? 'center' : 'left',
      vertical: 'middle',
      indent: col <= 2 ? 0 : 1,
    };
  });

  if (rows.length > 0) {
    rows.forEach((pax, idx) => {
      r += 1;
      const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
      ws.mergeCells(r, 3, r, 4);
      ws.mergeCells(r, 5, r, 6);
      ws.getCell(r, 1).value = pax.index;
      ws.getCell(r, 2).value = pax.dni;
      ws.getCell(r, 3).value = pax.fullName;
      ws.getCell(r, 5).value = pax.route;
      ws.getRow(r).height = 20;

      ws.getCell(r, 1).font = {name: 'Calibri', size: 10, color: {argb: 'FF475569'}};
      ws.getCell(r, 1).alignment = {horizontal: 'center', vertical: 'middle'};
      ws.getCell(r, 2).font = {name: 'Calibri', size: 10, bold: true, color: {argb: 'FF0F172A'}};
      ws.getCell(r, 2).alignment = {horizontal: 'center', vertical: 'middle'};

      styleRange(ws, r, 3, r, 4, (cell) => {
        cell.font = {name: 'Calibri', size: 10, color: {argb: 'FF0F172A'}};
        cell.alignment = {horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1};
      });
      styleRange(ws, r, 5, r, 6, (cell) => {
        cell.font = {name: 'Calibri', size: 9.5, color: {argb: 'FF334155'}};
        cell.alignment = {horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1};
      });
      styleRange(ws, r, 1, r, 6, (cell) => {
        cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: bg}};
      });
    });
  } else {
    r += 1;
    ws.mergeCells(r, 3, r, 4);
    ws.mergeCells(r, 5, r, 6);
    ws.getCell(r, 1).value = '-';
    ws.getCell(r, 2).value = '-';
    ws.getCell(r, 3).value = 'Sin pasajeros registrados en esta fecha';
    ws.getCell(r, 5).value = '-';
    ws.getRow(r).height = 22;
    styleRange(ws, r, 1, r, 6, (cell, _row, col) => {
      cell.font = {name: 'Calibri', size: 10, italic: true, color: {argb: 'FF64748B'}};
      cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFFFFFF'}};
      cell.alignment = {
        horizontal: col <= 2 ? 'center' : 'left',
        vertical: 'middle',
        indent: col <= 2 ? 0 : 1,
      };
    });
  }

  // Fila de Resumen de Pasajeros
  r += 1;
  ws.mergeCells(r, 1, r, 4);
  ws.mergeCells(r, 5, r, 6);
  ws.getCell(r, 1).value = 'TOTAL PASAJEROS REGISTRADOS EN MANIFIESTO';
  ws.getCell(r, 5).value = `${rows.length} PASAJERO${rows.length === 1 ? '' : 'S'}`;
  ws.getRow(r).height = 21;
  styleRange(ws, r, 1, r, 4, (cell) => {
    cell.font = {name: 'Calibri', size: 9.5, bold: true, color: {argb: 'FF0F172A'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF1F5F9'}};
    cell.alignment = {horizontal: 'right', vertical: 'middle'};
  });
  styleRange(ws, r, 5, r, 6, (cell) => {
    cell.font = {name: 'Calibri', size: 10, bold: true, color: {argb: 'FF065F46'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFD1FAE5'}};
    cell.alignment = {horizontal: 'center', vertical: 'middle'};
  });

  applyBoxBorders(ws, tableHeaderRow, 1, r, 6, 'FFCBD5E1', 'FF0F172A', 'thin');

  r += 1;
  ws.getRow(r).height = 10;

  // Banda 4: Validación, Firmas Digitales y Conformidad de Garita
  r += 1;
  ws.mergeCells(r, 1, r, 6);
  ws.getCell(r, 1).value = '3. VALIDACIÓN, FIRMAS Y CONFORMIDAD DE GARITA';
  ws.getRow(r).height = 22;
  styleRange(ws, r, 1, r, 6, (cell) => {
    cell.font = {name: 'Calibri', size: 10, bold: true, color: {argb: 'FF0F172A'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFE2E8F0'}};
    cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
    cell.border = {
      top: {style: 'thin', color: {argb: 'FF0F172A'}},
      bottom: {style: 'thin', color: {argb: 'FF0F172A'}},
      left: {style: 'thin', color: {argb: 'FF0F172A'}},
      right: {style: 'thin', color: {argb: 'FF0F172A'}},
    };
  });

  r += 1;
  const sigHeaderRow = r;
  ws.mergeCells(r, 1, r, 3);
  ws.mergeCells(r, 4, r, 6);
  ws.getCell(r, 1).value = 'FIRMA DEL CONDUCTOR';
  ws.getCell(r, 4).value = 'V°B° GARITA / VIGILANCIA';
  ws.getRow(r).height = 20;
  styleRange(ws, r, 1, r, 6, (cell) => {
    cell.font = {name: 'Calibri', size: 9.5, bold: true, color: {argb: 'FF1E293B'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF1F5F9'}};
    cell.alignment = {horizontal: 'center', vertical: 'middle'};
  });

  r += 1;
  const sigBoxRow = r;
  ws.mergeCells(r, 1, r, 3);
  ws.mergeCells(r, 4, r, 6);
  const driverImg = parseExcelImage(signatures?.driver?.dataUrl);
  const garitaImg = parseExcelImage(signatures?.garita?.dataUrl);
  const hasAnySigImg = Boolean(driverImg || garitaImg);
  ws.getRow(r).height = hasAnySigImg ? 64 : 36;

  if (driverImg) {
    try {
      const imgId = wb.addImage({base64: driverImg.base64, extension: driverImg.extension});
      ws.addImage(imgId, {
        tl: {col: 1.15, row: sigBoxRow - 0.9},
        ext: {width: 145, height: 48},
      });
    } catch {
      // Omit image if malformed
    }
  }
  if (garitaImg) {
    try {
      const imgId = wb.addImage({base64: garitaImg.base64, extension: garitaImg.extension});
      ws.addImage(imgId, {
        tl: {col: 4.15, row: sigBoxRow - 0.9},
        ext: {width: 145, height: 48},
      });
    } catch {
      // Omit image if malformed
    }
  }

  styleRange(ws, r, 1, r, 6, (cell) => {
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFFFFFF'}};
    cell.alignment = {horizontal: 'center', vertical: 'bottom'};
  });
  if (!driverImg) {
    ws.getCell(r, 1).value = signatures?.driver
      ? 'Firma digital registrada'
      : 'Pendiente de firma digital';
    ws.getCell(r, 1).font = {name: 'Calibri', size: 9, italic: true, color: {argb: 'FF64748B'}};
    ws.getCell(r, 1).alignment = {horizontal: 'center', vertical: 'middle'};
  }
  if (!garitaImg) {
    ws.getCell(r, 4).value = signatures?.garita
      ? 'V°B° digital registrado'
      : 'Pendiente de firma digital';
    ws.getCell(r, 4).font = {name: 'Calibri', size: 9, italic: true, color: {argb: 'FF64748B'}};
    ws.getCell(r, 4).alignment = {horizontal: 'center', vertical: 'middle'};
  }

  r += 1;
  ws.mergeCells(r, 1, r, 3);
  ws.mergeCells(r, 4, r, 6);
  ws.getCell(r, 1).value = signatures?.driver
    ? `${signatures.driver.signerName} · Firmado ${formatLocalHhMm(signatures.driver.signedAt)}`
    : `Conductor: ${trip.driverName || '-'}`;
  ws.getCell(r, 4).value = signatures?.garita
    ? `${signatures.garita.signerName} · Firmado ${formatLocalHhMm(signatures.garita.signedAt)}`
    : 'Responsable de Garita / Control';
  ws.getRow(r).height = 20;
  styleRange(ws, r, 1, r, 3, (cell) => {
    cell.font = {
      name: 'Calibri',
      size: 9,
      bold: Boolean(signatures?.driver),
      color: {argb: signatures?.driver ? 'FF065F46' : 'FF475569'},
    };
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF8FAFC'}};
    cell.alignment = {horizontal: 'center', vertical: 'middle'};
  });
  styleRange(ws, r, 4, r, 6, (cell) => {
    cell.font = {
      name: 'Calibri',
      size: 9,
      bold: Boolean(signatures?.garita),
      color: {argb: signatures?.garita ? 'FF065F46' : 'FF475569'},
    };
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF8FAFC'}};
    cell.alignment = {horizontal: 'center', vertical: 'middle'};
  });

  // Fila de Conformidad de Garita
  r += 1;
  ws.mergeCells(r, 1, r, 2);
  ws.mergeCells(r, 3, r, 6);
  const receipt = signatures?.returnReceipt;
  if (receipt) {
    const isConforme = receipt.status === 'CONFORME';
    const modalidadTxt =
      receipt.format === 'impresa_devuelta' ? 'HOJA IMPRESA DEVUELTA' : 'HOJA DIGITAL FIRMADA';
    ws.getCell(r, 1).value = `CONFORMIDAD: ${receipt.status}`;
    ws.getCell(r, 3).value = `${modalidadTxt} · Responsable: ${
      receipt.returnedByName
    } · Llegada Garita: ${arrivalStr} · Sellado: ${formatLocalDateTime(receipt.returnedAt)}${
      receipt.notes ? ` · Obs.: ${receipt.notes}` : ''
    }${receipt.photoDataUrl ? ' · (CON SELLO ADJUNTO)' : ''}`;
    ws.getRow(r).height = 28;
    styleRange(ws, r, 1, r, 2, (cell) => {
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: true,
        color: {argb: isConforme ? 'FF166534' : 'FF92400E'},
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {argb: isConforme ? 'FFDCFCE7' : 'FFFEF3C7'},
      };
      cell.alignment = {horizontal: 'center', vertical: 'middle'};
    });
    styleRange(ws, r, 3, r, 6, (cell) => {
      cell.font = {name: 'Calibri', size: 9, bold: true, color: {argb: 'FF0F172A'}};
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {argb: isConforme ? 'FFF0FDF4' : 'FFFFFBEB'},
      };
      cell.alignment = {horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1};
    });
  } else {
    ws.getCell(r, 1).value = 'CONFORMIDAD GARITA';
    ws.getCell(r, 3).value =
      '[  ] Conforme    [  ] Observado    |    Modalidad: [  ] Impresa Devuelta   [  ] Digital Firmada    |    Hora devolución: ________';
    ws.getRow(r).height = 24;
    styleRange(ws, r, 1, r, 2, (cell) => {
      cell.font = {name: 'Calibri', size: 9.5, bold: true, color: {argb: 'FF334155'}};
      cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF1F5F9'}};
      cell.alignment = {horizontal: 'center', vertical: 'middle'};
    });
    styleRange(ws, r, 3, r, 6, (cell) => {
      cell.font = {name: 'Calibri', size: 9, color: {argb: 'FF475569'}};
      cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFFFFFF'}};
      cell.alignment = {horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1};
    });
  }

  applyBoxBorders(ws, sigHeaderRow, 1, r, 6, 'FFCBD5E1', 'FF0F172A', 'thin');

  return triggerExcelJsDownload(wb, getGaritaExcelFilename(trip, dateStr), options?.returnBlob);
}

export function getHistoryExcelFilename(scopeLabel: string, fromDate: string, toDate: string): string {
  const safeScope = (scopeLabel || 'FLOTA').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 20);
  return `KRONOS_Control_${safeScope}_${fromDate}_a_${toDate}.xlsx`;
}

export async function exportHistoryToExcel(
  records: DailyRecord[],
  scopeLabel: string,
  fromDate: string,
  toDate: string,
  options?: {returnBlob?: boolean; auditEvents?: ScanAuditEvent[]}
): Promise<Blob | void> {
  const ExcelJS = await loadExcelJs();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'KRONOS Control de Flotas';
  wb.created = new Date();

  const ws = wb.addWorksheet('Control_Historico', {
    views: [{state: 'frozen', ySplit: 4, showGridLines: true}],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.4,
        bottom: 0.4,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  ws.columns = [
    {width: 12},
    {width: 9},
    {width: 16},
    {width: 12},
    {width: 32},
    {width: 16},
    {width: 16},
    {width: 12},
    {width: 22},
    {width: 22},
    {width: 22},
    {width: 26},
    {width: 15},
    {width: 18},
    {width: 26},
    {width: 13},
  ];

  const colCount = 16;

  // Banda 1: Encabezado Corporativo
  ws.mergeCells(1, 1, 1, colCount);
  ws.getCell(1, 1).value = 'KRONOS CONTROL DE FLOTAS — REPORTE CORPORATIVO HISTÓRICO DE EMBARQUE';
  ws.getRow(1).height = 30;
  styleRange(ws, 1, 1, 1, colCount, (cell) => {
    cell.font = {name: 'Calibri', size: 13, bold: true, color: {argb: 'FFFFFFFF'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF0F172A'}};
    cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
  });

  ws.mergeCells(2, 1, 2, colCount);
  ws.getCell(2, 1).value = `Ámbito: ${scopeLabel}   |   Período: ${fromDate} al ${toDate}   |   Registros: ${
    records.length
  }   |   Ley N° 29733 (SHA-256)   |   Generado: ${formatLocalDateTime(new Date().toISOString())}`;
  ws.getRow(2).height = 20;
  styleRange(ws, 2, 1, 2, colCount, (cell) => {
    cell.font = {name: 'Calibri', size: 9.5, color: {argb: 'FFE2E8F0'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF1E293B'}};
    cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
  });

  ws.getRow(3).height = 8;

  const modeTxt = (m: DailyRecord['mode']) =>
    m === 'ingreso_manana' ? 'Ingreso Mañana' : m === 'salida_bus' ? 'Salida Bus' : 'Registro';

  const headerRow = [
    'Fecha',
    'Hora',
    'Viaje',
    'DNI',
    'Nombres Completos',
    'Estado Personal',
    'Modo',
    'Placa',
    'Empresa',
    'Ruta',
    'Conductor',
    'Observación',
    'Sincronización',
    'Origen Escaneo',
    'Huella SHA-256',
    'Correcciones',
  ];

  const headerRowIdx = 4;
  headerRow.forEach((label, idx) => {
    const cell = ws.getCell(headerRowIdx, idx + 1);
    cell.value = label;
    cell.font = {name: 'Calibri', size: 10, bold: true, color: {argb: 'FFFFFFFF'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF1E293B'}};
    cell.alignment = {
      horizontal: idx <= 3 || idx === 5 || idx === 7 || idx === 12 || idx === 15 ? 'center' : 'left',
      vertical: 'middle',
      indent: idx <= 3 || idx === 5 || idx === 7 || idx === 12 || idx === 15 ? 0 : 1,
    };
  });
  ws.getRow(headerRowIdx).height = 24;
  ws.autoFilter = {
    from: {row: headerRowIdx, column: 1},
    to: {row: headerRowIdx, column: colCount},
  };

  let r = headerRowIdx;
  if (records.length > 0) {
    records.forEach((rec, idx) => {
      r += 1;
      const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
      const statusTxt = rec.workerStatus === 'LABORANDO' ? 'TRABAJANDO' : rec.workerStatus;
      const tripTxt = `Viaje ${rec.tripNumber ?? 1}${rec.tripLabel ? ` (${rec.tripLabel})` : ''}`;
      const syncTxt = rec.syncedToCloud ? 'SINCRONIZADO' : 'LOCAL';
      const corrCount = rec.correctionCount ?? 0;

      const vals = [
        rec.date,
        rec.time,
        tripTxt,
        rec.dni,
        rec.fullName,
        statusTxt,
        modeTxt(rec.mode),
        rec.plate,
        rec.company,
        rec.route,
        rec.driverName,
        rec.supervisorNote || '',
        syncTxt,
        scanSourceLabel(rec.scanSource),
        rec.payloadHash || '—',
        corrCount,
      ];

      vals.forEach((v, colIdx) => {
        const cell = ws.getCell(r, colIdx + 1);
        cell.value = v;
        cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: bg}};
        cell.font = {
          name: colIdx === 14 ? 'Consolas' : 'Calibri',
          size: colIdx === 14 ? 8 : 9.5,
          bold: colIdx === 3 || colIdx === 7 || (colIdx === 15 && corrCount > 0),
          color: {argb: colIdx === 15 && corrCount > 0 ? 'FFB45309' : 'FF0F172A'},
        };
        cell.alignment = {
          horizontal:
            colIdx === 0 ||
            colIdx === 1 ||
            colIdx === 3 ||
            colIdx === 5 ||
            colIdx === 7 ||
            colIdx === 12 ||
            colIdx === 15
              ? 'center'
              : 'left',
          vertical: 'middle',
          wrapText: colIdx === 4 || colIdx === 11 || colIdx === 14,
          indent:
            colIdx === 0 ||
            colIdx === 1 ||
            colIdx === 3 ||
            colIdx === 5 ||
            colIdx === 7 ||
            colIdx === 12 ||
            colIdx === 15
              ? 0
              : 1,
        };
      });

      const statusCell = ws.getCell(r, 6);
      if (statusTxt === 'TRABAJANDO') {
        statusCell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFDCFCE7'}};
        statusCell.font = {name: 'Calibri', size: 9, bold: true, color: {argb: 'FF166534'}};
      } else if (statusTxt === 'NO_PERTENECE') {
        statusCell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFEE2E2'}};
        statusCell.font = {name: 'Calibri', size: 9, bold: true, color: {argb: 'FF991B1B'}};
      } else {
        statusCell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFEF3C7'}};
        statusCell.font = {name: 'Calibri', size: 9, bold: true, color: {argb: 'FF92400E'}};
      }

      const syncCell = ws.getCell(r, 13);
      syncCell.font = {
        name: 'Calibri',
        size: 9,
        bold: true,
        color: {argb: rec.syncedToCloud ? 'FF065F46' : 'FFB45309'},
      };

      ws.getRow(r).height = 22;
    });
  } else {
    r += 1;
    ws.mergeCells(r, 1, r, colCount);
    ws.getCell(r, 1).value = 'No existen registros en el período seleccionado.';
    ws.getRow(r).height = 24;
    styleRange(ws, r, 1, r, colCount, (cell) => {
      cell.font = {name: 'Calibri', size: 10, italic: true, color: {argb: 'FF64748B'}};
      cell.alignment = {horizontal: 'center', vertical: 'middle'};
    });
  }

  r += 1;
  ws.mergeCells(r, 1, r, colCount - 2);
  ws.mergeCells(r, colCount - 1, r, colCount);
  ws.getCell(r, 1).value = 'TOTAL REGISTROS EXPORTADOS';
  ws.getCell(r, colCount - 1).value = `${records.length} REGISTRO${records.length === 1 ? '' : 'S'}`;
  ws.getRow(r).height = 22;
  styleRange(ws, r, 1, r, colCount - 2, (cell) => {
    cell.font = {name: 'Calibri', size: 9.5, bold: true, color: {argb: 'FF0F172A'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFF1F5F9'}};
    cell.alignment = {horizontal: 'right', vertical: 'middle'};
  });
  styleRange(ws, r, colCount - 1, r, colCount, (cell) => {
    cell.font = {name: 'Calibri', size: 10, bold: true, color: {argb: 'FF065F46'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFD1FAE5'}};
    cell.alignment = {horizontal: 'center', vertical: 'middle'};
  });

  applyBoxBorders(ws, headerRowIdx, 1, r, colCount, 'FFCBD5E1', 'FF0F172A', 'thin');

  // Hoja 2: Auditoria_Escaneos (inmutable, Ley 29733 sin payload bruto)
  const auditEvents = [...(options?.auditEvents || [])].sort(
    (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
  );
  const wsAudit = wb.addWorksheet('Auditoria_Escaneos', {
    views: [{state: 'frozen', ySplit: 4, showGridLines: true}],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  wsAudit.columns = [
    {width: 19},
    {width: 17},
    {width: 12},
    {width: 12},
    {width: 12},
    {width: 18},
    {width: 26},
    {width: 26},
    {width: 22},
    {width: 24},
    {width: 24},
    {width: 26},
  ];

  const auditCols = 12;
  wsAudit.mergeCells(1, 1, 1, auditCols);
  wsAudit.getCell(1, 1).value =
    'KRONOS — AUDITORÍA INMUTABLE DE ESCANEOS Y CORRECCIONES (LEY N° 29733 · SIN TEXTO BRUTO)';
  wsAudit.getRow(1).height = 28;
  styleRange(wsAudit, 1, 1, 1, auditCols, (cell) => {
    cell.font = {name: 'Calibri', size: 12, bold: true, color: {argb: 'FFFFFFFF'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF0F172A'}};
    cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
  });

  wsAudit.mergeCells(2, 1, 2, auditCols);
  wsAudit.getCell(2, 1).value = `Ámbito: ${scopeLabel}   |   Período: ${fromDate} al ${toDate}   |   Eventos auditados: ${auditEvents.length}`;
  wsAudit.getRow(2).height = 20;
  styleRange(wsAudit, 2, 1, 2, auditCols, (cell) => {
    cell.font = {name: 'Calibri', size: 9.5, color: {argb: 'FFE2E8F0'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF1E293B'}};
    cell.alignment = {horizontal: 'left', vertical: 'middle', indent: 1};
  });
  wsAudit.getRow(3).height = 8;

  const auditHeaders = [
    'Fecha / Hora Evento',
    'Acción',
    'DNI',
    'Fecha Viaje',
    'Placa',
    'Origen Escaneo',
    'Huella SHA-256',
    'Usuario / Rol',
    'Estado (Antes → Después)',
    'Nombre (Antes → Después)',
    'ID Registro',
    'Motivo / Nota',
  ];
  auditHeaders.forEach((lbl, idx) => {
    const cell = wsAudit.getCell(4, idx + 1);
    cell.value = lbl;
    cell.font = {name: 'Calibri', size: 10, bold: true, color: {argb: 'FFFFFFFF'}};
    cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF1E293B'}};
    cell.alignment = {
      horizontal: idx <= 4 ? 'center' : 'left',
      vertical: 'middle',
      indent: idx <= 4 ? 0 : 1,
    };
  });
  wsAudit.getRow(4).height = 24;
  wsAudit.autoFilter = {
    from: {row: 4, column: 1},
    to: {row: 4, column: auditCols},
  };

  const actionEs = (a: ScanAuditEvent['action']) =>
    a === 'CREATED'
      ? 'CREADO'
      : a === 'STATUS_CHANGED'
      ? 'ESTADO CAMBIADO'
      : a === 'EDITED'
      ? 'EDITADO'
      : 'ELIMINADO';

  let ar = 4;
  if (auditEvents.length > 0) {
    auditEvents.forEach((ev, idx) => {
      ar += 1;
      const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
      const eventIso = ev.createdAtMs ? new Date(ev.createdAtMs).toISOString() : '';
      const statusTransition = ev.previousStatus
        ? `${ev.previousStatus} → ${ev.nextStatus || '—'}`
        : ev.nextStatus || '—';
      const nameTransition =
        ev.previousName && ev.nextName && ev.previousName !== ev.nextName
          ? `${ev.previousName} → ${ev.nextName}`
          : ev.nextName ||
            ev.previousName ||
            (ev.changedFields && ev.changedFields.length > 0
              ? `Campos: ${ev.changedFields.join(', ')}`
              : '—');
      const rowVals = [
        eventIso ? formatLocalDateTime(eventIso) : ev.date,
        actionEs(ev.action),
        ev.dni || 'Reservado (Ley 29733)',
        ev.date,
        ev.plate,
        scanSourceLabel(ev.scanSource),
        ev.payloadHash || '—',
        `${ev.actorEmail || 'local'} (${ev.actorRole || 'usuario'})`,
        statusTransition,
        nameTransition,
        ev.recordId,
        ev.reason || '—',
      ];
      rowVals.forEach((v, cIdx) => {
        const cell = wsAudit.getCell(ar, cIdx + 1);
        cell.value = v;
        cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: bg}};
        cell.font = {
          name: cIdx === 6 || cIdx === 10 ? 'Consolas' : 'Calibri',
          size: cIdx === 6 || cIdx === 10 ? 8 : 9.5,
          bold: cIdx === 1,
          color: {
            argb:
              cIdx === 1 && ev.action === 'DELETED'
                ? 'FF991B1B'
                : cIdx === 1 && (ev.action === 'EDITED' || ev.action === 'STATUS_CHANGED')
                ? 'FFB45309'
                : 'FF0F172A',
          },
        };
        cell.alignment = {
          horizontal: cIdx <= 4 ? 'center' : 'left',
          vertical: 'middle',
          wrapText: cIdx >= 6,
          indent: cIdx <= 4 ? 0 : 1,
        };
      });
      wsAudit.getRow(ar).height = 22;
    });
  } else {
    ar += 1;
    wsAudit.mergeCells(ar, 1, ar, auditCols);
    wsAudit.getCell(ar, 1).value =
      'Sin eventos de auditoría locales o en la nube registrados para este rango.';
    wsAudit.getRow(ar).height = 24;
    styleRange(wsAudit, ar, 1, ar, auditCols, (cell) => {
      cell.font = {name: 'Calibri', size: 10, italic: true, color: {argb: 'FF64748B'}};
      cell.alignment = {horizontal: 'center', vertical: 'middle'};
    });
  }
  applyBoxBorders(wsAudit, 4, 1, ar, auditCols, 'FFCBD5E1', 'FF0F172A', 'thin');

  return triggerExcelJsDownload(
    wb,
    getHistoryExcelFilename(scopeLabel, fromDate, toDate),
    options?.returnBlob
  );
}
