import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUsageDocId,
  computeApisPeruAlert,
  normalizeMonthKeyAaaamm,
} from './apisperuUsage.ts';
import {buildGaritaRows} from '../src/services/garitaRows.ts';
import type {DailyRecord} from '../src/types.ts';

test('buildUsageDocId formats {companyId}_{aaaamm} and sanitizes safely', () => {
  assert.equal(normalizeMonthKeyAaaamm('2026-07'), '202607');
  assert.equal(normalizeMonthKeyAaaamm('202608'), '202608');
  assert.equal(buildUsageDocId('comp_abc-1', '2026-07'), 'comp_abc-1_202607');
  assert.throws(() => buildUsageDocId('   ', '2026-07'));
});

test('computeApisPeruAlert calculates 70/80/90/100 thresholds accurately', () => {
  assert.deepEqual(computeApisPeruAlert(500, 10000), {
    percentUsed: 5,
    warning80: false,
    alertLevel: 'ok',
  });
  assert.deepEqual(computeApisPeruAlert(7000, 10000), {
    percentUsed: 70,
    warning80: false,
    alertLevel: '70',
  });
  assert.deepEqual(computeApisPeruAlert(8000, 10000), {
    percentUsed: 80,
    warning80: true,
    alertLevel: '80',
  });
  assert.deepEqual(computeApisPeruAlert(9000, 10000), {
    percentUsed: 90,
    warning80: true,
    alertLevel: '90',
  });
  assert.deepEqual(computeApisPeruAlert(12000, 10000), {
    percentUsed: 100,
    warning80: true,
    alertLevel: '100',
  });
  assert.deepEqual(computeApisPeruAlert(100, 0), {
    percentUsed: 0,
    warning80: false,
    alertLevel: 'ok',
  });
});

test('buildGaritaRows excludes voided records and preserves documentType, isManual, and correctionCount', () => {
  const base: Omit<DailyRecord, 'id' | 'dni' | 'fullName' | 'time'> = {
    companyId: 'comp_1',
    busId: 'bus_1',
    date: '2026-07-10',
    tripNumber: 1,
    mode: 'ingreso_manana',
    workerStatus: 'LABORANDO',
    route: 'RUTA A',
    plate: 'ABC-123',
    driverName: 'Chofer 1',
    company: 'Cliente SA',
    syncedToSheets: false,
    tokenSpent: false,
  };

  const records: DailyRecord[] = [
    {
      ...base,
      id: 'rec_voided',
      documentType: 'DNI',
      dni: '11111111',
      fullName: 'PASAJERO ANULADO',
      time: '06:00',
      voided: true,
    },
    {
      ...base,
      id: 'rec_manual_ce',
      documentType: 'CE',
      dni: 'CE998877',
      fullName: 'MARIA LOPEZ',
      time: '06:05',
      isManual: true,
      correctionCount: 1,
    },
    {
      ...base,
      id: 'rec_dni',
      documentType: 'DNI',
      dni: '22222222',
      fullName: 'JUAN PEREZ',
      time: '06:02',
    },
  ];

  const rows = buildGaritaRows(records, '2026-07-10', 'bus_1', 'ABC-123', 1);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].dni, '22222222');
  assert.equal(rows[0].index, 1);
  assert.equal(rows[0].documentType, 'DNI');

  assert.equal(rows[1].dni, 'CE998877');
  assert.equal(rows[1].index, 2);
  assert.equal(rows[1].documentType, 'CE');
  assert.equal(rows[1].isManual, true);
  assert.equal(rows[1].correctionCount, 1);
});
