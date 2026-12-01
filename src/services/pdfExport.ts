import {jsPDF} from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {DailyRecord, GaritaSignatures, TripConfig} from '../types';
import {buildGaritaRows, type GaritaPassengerRow} from './garitaRows';

export {buildGaritaRows, type GaritaPassengerRow};

export function getSpanishDayLabel(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  return days[dt.getDay()] || '';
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

  // Encabezado oficial KRONOS
  doc.setFillColor(15, 23, 42);
  doc.rect(14, 12, 182, 21, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(
    `KRONOS — MANIFIESTO DE CONTROL PARA GARITA${
      trip.tripNumber ? ` · VIAJE ${trip.tripNumber}` : ''
    }`,
    19,
    20
  );
  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Transportista: ${serviceName}${trip.serviceRuc ? ` · RUC ${trip.serviceRuc}` : ''}   |   ${
      dayLabel ? `${dayLabel} ` : ''
    }${dateStr} · Partida: ${departureStr} · Llegada Garita: ${arrivalStr} · Turno: ${trip.shift}`.slice(0, 108),
    19,
    27.5
  );

  // Caja de datos obligatorios para Garita
  const hasNotes = Boolean(trip.garitaNotes?.trim());
  const boxHeight = hasNotes ? 38 : 31;
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(14, 35, 182, boxHeight, 'FD');

  doc.setFontSize(8.5);

  // Fila 1
  doc.setFont('helvetica', 'bold');
  doc.text('Empresa Cliente:', 18, 41.5);
  doc.text('RUC Cliente:', 112, 41.5);
  doc.text('Total Pax:', 165, 41.5);
  doc.setFont('helvetica', 'normal');
  doc.text((trip.company || 'KRONOS').slice(0, 34), 46, 41.5);
  doc.text(trip.companyRuc || '-', 134, 41.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`${rows.length}`, 183, 41.5);

  // Fila 2
  doc.setFont('helvetica', 'bold');
  doc.text('Conductor:', 18, 48.5);
  doc.text('Placa / Unidad:', 112, 48.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${trip.driverName || '-'}${driverExtra ? ` (${driverExtra})` : ''}`.slice(0, 42),
    38,
    48.5
  );
  doc.text(
    `${trip.plate || '-'}${trip.vehicleType ? ` · ${trip.vehicleType}` : ''}`.slice(0, 30),
    138,
    48.5
  );

  // Fila 3
  doc.setFont('helvetica', 'bold');
  doc.text('Ruta:', 18, 55.5);
  doc.text('Garita / Control:', 112, 55.5);
  doc.setFont('helvetica', 'normal');
  doc.text((trip.route || '-').slice(0, 46), 30, 55.5);
  doc.text((trip.garitaCheckpoint || 'Garita Principal').slice(0, 28), 140, 55.5);

  // Fila 4 (Hora de Partida ANTES de Hora de Llegada a Garita)
  doc.setFont('helvetica', 'bold');
  doc.text('Partida / Llegada:', 18, 62.5);
  doc.text('Transportista:', 112, 62.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${dayLabel ? `${dayLabel} ` : ''}${dateStr} · Partida ${departureStr} · Llegada ${arrivalStr}${
      tripText ? ` · ${tripText}` : ''
    }`.slice(0, 54),
    48,
    62.5
  );
  doc.text(
    `${serviceName}${trip.serviceRuc ? ` (${trip.serviceRuc})` : ''}`.slice(0, 32),
    136,
    62.5
  );

  if (hasNotes) {
    doc.setFont('helvetica', 'bold');
    doc.text('Observaciones:', 18, 69.5);
    doc.setFont('helvetica', 'normal');
    doc.text((trip.garitaNotes || '').slice(0, 92), 45, 69.5);
  }

  // Tabla exclusivamente con N°, DNI, Nombres Completos y Ruta
  autoTable(doc, {
    startY: 37 + boxHeight,
    head: [['N°', 'DNI', 'Nombres Completos', 'Ruta']],
    body:
      rows.length > 0
        ? rows.map((r) => [String(r.index), r.dni, r.fullName, r.route])
        : [['-', '-', 'Sin pasajeros registrados en esta fecha', '-']],
    theme: 'grid',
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
    margin: {left: 14, right: 14},
  });

  const finalY = (doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY || 120;
  const hasSealPhoto = Boolean(signatures?.returnReceipt?.photoDataUrl);
  const neededBottomSpace = signatures?.returnReceipt ? (hasSealPhoto ? 64 : 46) : isSealed ? 36 : 26;
  let sigY = Math.max(finalY + 24, 155);
  if (sigY + neededBottomSpace > 284) {
    doc.addPage();
    sigY = 38;
  }

  // Firmas digitales incrustadas (PNG) sobre las líneas de firma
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
    doc.text(
      `${signatures.driver.signerName} (${signatures.driver.signedAt.slice(11, 16)})`,
      22,
      sigY + 10
    );
  } else {
    doc.text(trip.driverName || '-', 22, sigY + 10);
  }

  if (signatures?.garita?.signerName) {
    doc.text(
      `${signatures.garita.signerName} (${signatures.garita.signedAt.slice(11, 16)})`,
      122,
      sigY + 10
    );
  } else {
    doc.text('Pendiente de firma digital', 122, sigY + 10);
  }

  let footerY = sigY + 16;

  if (signatures?.returnReceipt) {
    const rec = signatures.returnReceipt;
    const boxH = rec.photoDataUrl ? 24 : 13;
    const badgeY = Math.min(sigY + 15, 284 - boxH - 8);
    const isOk = rec.status === 'CONFORME';
    doc.setFillColor(isOk ? 236 : 254, isOk ? 253 : 243, isOk ? 245 : 199);
    doc.setDrawColor(isOk ? 16 : 217, isOk ? 185 : 119, isOk ? 129 : 6);
    doc.rect(14, badgeY, 182, boxH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const formatText =
      rec.format === 'impresa_devuelta' ? 'HOJA IMPRESA DEVUELTA' : 'HOJA DIGITAL FIRMADA';
    doc.text(
      `CONSTANCIA DE DEVOLUCIÓN GARITA: ${rec.status} · ${formatText}`,
      18,
      badgeY + 5.2
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(
      `Responsable: ${rec.returnedByName} · Llegada Garita: ${arrivalStr} · Sellado: ${rec.returnedAt.slice(11, 16)}`,
      18,
      badgeY + 10.2
    );
    if (rec.notes) {
      doc.text(`Obs.: ${rec.notes.slice(0, 78)}`, 18, badgeY + 15.2);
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
    footerY = badgeY + boxH + 3;
  }

  if (isSealed) {
    const sealBarY = Math.min(footerY, 286);
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.rect(14, sealBarY, 182, 6.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(30, 41, 59);
    doc.text(
      `DOCUMENTO FIRMADO Y SELLADO · NO EDITABLE   |   PARTIDA: ${departureStr}   |   LLEGADA GARITA: ${arrivalStr}`,
      18,
      sealBarY + 4.4
    );
  }

  if (options?.returnBlob) {
    return doc.output('blob');
  }

  const pdfBlob = doc.output('blob');
  triggerBlobDownload(pdfBlob, getGaritaPdfFilename(trip, dateStr));
}

export function exportGaritaToCsv(
  rows: GaritaPassengerRow[],
  trip: TripConfig,
  dateStr: string
) {
  const dayLabel = trip.garitaDayLabel || getSpanishDayLabel(dateStr);
  const departureStr = trip.garitaManualDepartureTime?.trim() || 'No registrada';
  const arrivalStr = trip.garitaTime?.trim() || 'Pendiente';
  const esc = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
  const tripText =
    trip.tripNumber && trip.tripNumber >= 1
      ? `Viaje ${trip.tripNumber}${trip.tripLabel ? ` (${trip.tripLabel})` : ''}`
      : trip.tripLabel || 'Día completo';
  const lines: string[] = [
    [esc('KRONOS - HOJA DE CONTROL PARA GARITA'), '', '', ''].join(','),
    [
      esc('Empresa Cliente'),
      esc(trip.company || 'KRONOS'),
      esc('RUC Cliente'),
      esc(trip.companyRuc || '-'),
    ].join(','),
    [
      esc('Empresa Transportista'),
      esc(trip.serviceCompany || 'KRONOS Flotas'),
      esc('RUC Transportista'),
      esc(trip.serviceRuc || '-'),
    ].join(','),
    [
      esc('Día y Fecha'),
      esc(`${dayLabel ? `${dayLabel} ` : ''}${dateStr} · ${tripText}`),
      esc('Partida / Llegada Garita'),
      esc(`Partida: ${departureStr} · Llegada Garita: ${arrivalStr} (${trip.shift})`),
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
    ].join(','),
    [
      esc('Ruta del Servicio'),
      esc(trip.route || '-'),
      esc('Garita / Total Pax'),
      esc(`${trip.garitaCheckpoint || 'Garita Principal'} · ${rows.length} pasajeros`),
    ].join(','),
    ...(trip.garitaNotes?.trim()
      ? [[esc('Observaciones Garita'), esc(trip.garitaNotes.trim()), '', ''].join(',')]
      : []),
    '',
    ['N°', 'DNI', 'Nombres Completos', 'Ruta'].map(esc).join(','),
    ...rows.map((r) => [String(r.index), r.dni, r.fullName, r.route].map(esc).join(',')),
  ];

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], {type: 'text/csv;charset=utf-8;'});
  const safeDate = dateStr.replace(/[^0-9-]/g, '');
  const safePlate = (trip.plate || 'UNIDAD').replace(/[^a-zA-Z0-9-]/g, '');
  const safeComp = (trip.company || 'KRONOS').replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  const tripSuffix = trip.tripNumber && trip.tripNumber > 1 ? `_V${trip.tripNumber}` : '';
  triggerBlobDownload(blob, `Garita_KRONOS_${safeComp}_${safeDate}_${safePlate}${tripSuffix}.csv`);
}

function escapeXml(val: string | number | undefined): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerExcelDownload(xmlContent: string, filename: string, returnBlob?: boolean): Blob | void {
  const blob = new Blob([xmlContent], {type: 'application/vnd.ms-excel;charset=utf-8;'});
  if (returnBlob) return blob;
  triggerBlobDownload(blob, filename);
}

export function getGaritaExcelFilename(trip: TripConfig, dateStr: string): string {
  const safeDate = dateStr.replace(/[^0-9-]/g, '');
  const safePlate = (trip.plate || 'UNIDAD').replace(/[^a-zA-Z0-9-]/g, '');
  const safeComp = (trip.company || 'KRONOS').replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  const tripSuffix = trip.tripNumber && trip.tripNumber > 1 ? `_V${trip.tripNumber}` : '';
  return `Garita_KRONOS_${safeComp}_${safeDate}_${safePlate}${tripSuffix}.xls`;
}

export function exportGaritaToExcel(
  rows: GaritaPassengerRow[],
  trip: TripConfig,
  dateStr: string,
  signatures?: GaritaSignatures,
  options?: {returnBlob?: boolean}
): Blob | void {
  const dayLabel = trip.garitaDayLabel || getSpanishDayLabel(dateStr);
  const departureStr = trip.garitaManualDepartureTime?.trim() || 'No registrada';
  const arrivalStr = trip.garitaTime?.trim() || 'Pendiente';
  const isSealed = Boolean(signatures?.driver || signatures?.garita || signatures?.returnReceipt);
  const tripText =
    trip.tripNumber && trip.tripNumber >= 1
      ? `Viaje ${trip.tripNumber}${trip.tripLabel ? ` (${trip.tripLabel})` : ''}`
      : trip.tripLabel || 'Día completo';
  const cell = (v: string | number, styleId = 'Default') =>
    `<Cell ss:StyleID="${styleId}"><Data ss:Type="String">${escapeXml(v)}</Data></Cell>`;
  const numCell = (v: number, styleId = 'Center') =>
    `<Cell ss:StyleID="${styleId}"><Data ss:Type="Number">${v}</Data></Cell>`;

  const infoRows = [
    `<Row ss:Height="24"><Cell ss:MergeAcross="3" ss:StyleID="Title"><Data ss:Type="String">KRONOS — HOJA DE CONTROL PARA GARITA${escapeXml(trip.tripNumber ? ` (VIAJE ${trip.tripNumber})` : '')}</Data></Cell></Row>`,
    ...(isSealed
      ? [
          `<Row ss:Height="18"><Cell ss:MergeAcross="3" ss:StyleID="SealedBanner"><Data ss:Type="String">DOCUMENTO FIRMADO Y SELLADO · HOJA PROTEGIDA (SOLO LECTURA / NO EDITABLE)</Data></Cell></Row>`,
        ]
      : []),
    `<Row>${cell('Empresa Cliente:', 'Label')}${cell(`${trip.company || 'KRONOS'}${trip.companyRuc ? ` (RUC ${trip.companyRuc})` : ''}`)}${cell('Transportista:', 'Label')}${cell(`${trip.serviceCompany || 'KRONOS Flotas'}${trip.serviceRuc ? ` (RUC ${trip.serviceRuc})` : ''}`)}</Row>`,
    `<Row>${cell('Día / Fecha:', 'Label')}${cell(`${dayLabel ? `${dayLabel} ` : ''}${dateStr} · ${tripText}`)}${cell('Partida / Llegada Garita:', 'Label')}${cell(`Partida: ${departureStr} · Llegada Garita: ${arrivalStr} (${trip.shift})`)}</Row>`,
    `<Row>${cell('Conductor:', 'Label')}${cell(`${trip.driverName || '-'}${trip.driverDni ? ` · DNI ${trip.driverDni}` : ''}${trip.driverLicense ? ` · Lic ${trip.driverLicense}` : ''}`)}${cell('Placa / Unidad:', 'Label')}${cell(`${trip.plate || '-'}${trip.vehicleType ? ` · ${trip.vehicleType}` : ''}`)}</Row>`,
    `<Row>${cell('Ruta:', 'Label')}${cell(trip.route || '-')}${cell('Garita / Pax:', 'Label')}${cell(`${trip.garitaCheckpoint || 'Garita Principal'} · ${rows.length} pax`)}</Row>`,
    ...(trip.garitaNotes?.trim()
      ? [`<Row>${cell('Observaciones:', 'Label')}<Cell ss:MergeAcross="2" ss:StyleID="Default"><Data ss:Type="String">${escapeXml(trip.garitaNotes.trim())}</Data></Cell></Row>`]
      : []),
    ...(isSealed
      ? [
          `<Row>${cell('Firma Conductor:', 'Label')}${cell(
            signatures?.driver
              ? `FIRMADO (${signatures.driver.signerName} · ${signatures.driver.signedAt.slice(11, 16)})`
              : 'Pendiente'
          )}${cell('V°B° Garita:', 'Label')}${cell(
            signatures?.garita
              ? `FIRMADO (${signatures.garita.signerName} · ${signatures.garita.signedAt.slice(11, 16)})`
              : 'Pendiente'
          )}</Row>`,
        ]
      : []),
    ...(signatures?.returnReceipt
      ? [
          `<Row>${cell('Conformidad Garita:', 'Label')}${cell(
            `${signatures.returnReceipt.status} · ${
              signatures.returnReceipt.format === 'impresa_devuelta'
                ? 'HOJA IMPRESA DEVUELTA'
                : 'HOJA DIGITAL FIRMADA'
            }${signatures.returnReceipt.photoDataUrl ? ' (CON SELLO)' : ''}`
          )}${cell('Responsable Garita:', 'Label')}${cell(
            `${signatures.returnReceipt.returnedByName} (${signatures.returnReceipt.returnedAt.slice(11, 16)})`
          )}</Row>`,
        ]
      : []),
    `<Row ss:Height="10"></Row>`,
    `<Row ss:Height="20">${cell('N°', 'Header')}${cell('DNI', 'Header')}${cell('Nombres Completos', 'Header')}${cell('Ruta', 'Header')}</Row>`,
  ];

  const dataRows =
    rows.length > 0
      ? rows.map(
          (r) =>
            `<Row>${numCell(r.index, 'CellCenter')}${cell(r.dni, 'CellBold')}${cell(r.fullName, 'Cell')}${cell(r.route, 'Cell')}</Row>`
        )
      : [`<Row>${cell('-', 'CellCenter')}${cell('-', 'Cell')}${cell('Sin pasajeros registrados en esta fecha', 'Cell')}${cell('-', 'Cell')}</Row>`];

  const worksheetProtectionXml = isSealed
    ? `\n  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">\n   <ProtectContents>True</ProtectContents>\n   <ProtectObjects>True</ProtectObjects>\n   <ProtectScenarios>True</ProtectScenarios>\n  </WorksheetOptions>`
    : '';

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="10"/><Protection ss:Protected="1"/></Style>
  <Style ss:ID="Title"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F172A" ss:Pattern="Solid"/><Protection ss:Protected="1"/></Style>
  <Style ss:ID="SealedBanner"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#065F46"/><Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/><Protection ss:Protected="1"/></Style>
  <Style ss:ID="Label"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#0F172A"/><Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/><Protection ss:Protected="1"/></Style>
  <Style ss:ID="Header"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E293B" ss:Pattern="Solid"/><Protection ss:Protected="1"/></Style>
  <Style ss:ID="Cell"><Alignment ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders><Font ss:FontName="Calibri" ss:Size="10"/><Protection ss:Protected="1"/></Style>
  <Style ss:ID="CellBold"><Alignment ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1"/><Protection ss:Protected="1"/></Style>
  <Style ss:ID="CellCenter"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders><Font ss:FontName="Calibri" ss:Size="10"/><Protection ss:Protected="1"/></Style>
  <Style ss:ID="Center"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Protection ss:Protected="1"/></Style>
 </Styles>
 <Worksheet ss:Name="Hoja_Garita"${isSealed ? ' ss:Protected="1"' : ''}>
  <Table>
   <Column ss:Width="45"/>
   <Column ss:Width="90"/>
   <Column ss:Width="250"/>
   <Column ss:Width="165"/>
   ${infoRows.join('\n   ')}
   ${dataRows.join('\n   ')}
  </Table>${worksheetProtectionXml}
 </Worksheet>
</Workbook>`;

  return triggerExcelDownload(xml, getGaritaExcelFilename(trip, dateStr), options?.returnBlob);
}

export function getHistoryExcelFilename(scopeLabel: string, fromDate: string, toDate: string): string {
  const safeScope = (scopeLabel || 'FLOTA').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 20);
  return `KRONOS_Control_${safeScope}_${fromDate}_a_${toDate}.xls`;
}

export function exportHistoryToExcel(
  records: DailyRecord[],
  scopeLabel: string,
  fromDate: string,
  toDate: string,
  options?: {returnBlob?: boolean}
): Blob | void {
  const cell = (v: string, styleId = 'Cell') =>
    `<Cell ss:StyleID="${styleId}"><Data ss:Type="String">${escapeXml(v)}</Data></Cell>`;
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
    'Nube',
  ]
    .map((h) => cell(h, 'Header'))
    .join('');

  const bodyRows = records.map((r) => {
    const statusTxt = r.workerStatus === 'LABORANDO' ? 'TRABAJANDO' : r.workerStatus;
    const tripTxt = `Viaje ${r.tripNumber ?? 1}${r.tripLabel ? ` (${r.tripLabel})` : ''}`;
    return `<Row>${cell(r.date)}${cell(r.time)}${cell(tripTxt)}${cell(r.dni, 'CellBold')}${cell(r.fullName)}${cell(statusTxt)}${cell(modeTxt(r.mode))}${cell(r.plate)}${cell(r.company)}${cell(r.route)}${cell(r.driverName)}${cell(r.supervisorNote || '')}${cell(r.syncedToCloud ? 'SINCRONIZADO' : 'LOCAL')}</Row>`;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="10"/></Style>
  <Style ss:ID="Title"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F172A" ss:Pattern="Solid"/></Style>
  <Style ss:ID="Header"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E293B" ss:Pattern="Solid"/></Style>
  <Style ss:ID="Cell"><Alignment ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders><Font ss:FontName="Calibri" ss:Size="10"/></Style>
  <Style ss:ID="CellBold"><Alignment ss:Vertical="Center"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1"/></Style>
 </Styles>
 <Worksheet ss:Name="Control_Historico">
  <Table>
   <Column ss:Width="75"/>
   <Column ss:Width="65"/>
   <Column ss:Width="95"/>
   <Column ss:Width="75"/>
   <Column ss:Width="210"/>
   <Column ss:Width="105"/>
   <Column ss:Width="100"/>
   <Column ss:Width="75"/>
   <Column ss:Width="140"/>
   <Column ss:Width="140"/>
   <Column ss:Width="130"/>
   <Column ss:Width="140"/>
   <Column ss:Width="95"/>
   <Row ss:Height="24"><Cell ss:MergeAcross="12" ss:StyleID="Title"><Data ss:Type="String">KRONOS — CONTROL HISTÓRICO (${escapeXml(scopeLabel)} · ${escapeXml(fromDate)} al ${escapeXml(toDate)})</Data></Cell></Row>
   <Row ss:Height="8"></Row>
   <Row ss:Height="20">${headerRow}</Row>
   ${bodyRows.join('\n   ')}
  </Table>
 </Worksheet>
</Workbook>`;

  return triggerExcelDownload(
    xml,
    getHistoryExcelFilename(scopeLabel, fromDate, toDate),
    options?.returnBlob
  );
}
