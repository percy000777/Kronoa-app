/**
 * Generador QR Code estándar ISO/IEC 18004 (Modo Byte, corrección de errores L, Versiones 1..8)
 * 100% en TypeScript sin dependencias externas para funcionar incluso sin internet.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function polyMultiply(p: Uint8Array, q: Uint8Array): Uint8Array {
  const out = new Uint8Array(p.length + q.length - 1);
  for (let i = 0; i < p.length; i += 1) {
    for (let j = 0; j < q.length; j += 1) {
      out[i + j] ^= gfMul(p[i], q[j]);
    }
  }
  return out;
}

function rsGeneratorPoly(ecCount: number): Uint8Array {
  let g: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < ecCount; i += 1) {
    g = polyMultiply(g, new Uint8Array([1, GF_EXP[i]]));
  }
  return g;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const work = new Uint8Array(data.length + ecCount);
  work.set(data, 0);
  for (let i = 0; i < data.length; i += 1) {
    const coef = work[i];
    if (coef === 0) continue;
    for (let j = 1; j < gen.length; j += 1) {
      work[i + j] ^= gfMul(gen[j], coef);
    }
  }
  return work.slice(data.length);
}

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecPerBlock: number;
  blocks: number;
  remainderBits: number;
  alignCenters: number[];
}

// Parámetros ECC Level L (ISO/IEC 18004) para versiones 1..8 (hasta 192 bytes UTF-8)
const QR_SPECS_L: QrVersionSpec[] = [
  {version: 1, size: 21, dataCodewords: 19, ecPerBlock: 7, blocks: 1, remainderBits: 0, alignCenters: []},
  {version: 2, size: 25, dataCodewords: 34, ecPerBlock: 10, blocks: 1, remainderBits: 7, alignCenters: [6, 18]},
  {version: 3, size: 29, dataCodewords: 55, ecPerBlock: 15, blocks: 1, remainderBits: 7, alignCenters: [6, 22]},
  {version: 4, size: 33, dataCodewords: 80, ecPerBlock: 20, blocks: 1, remainderBits: 7, alignCenters: [6, 26]},
  {version: 5, size: 37, dataCodewords: 108, ecPerBlock: 26, blocks: 1, remainderBits: 7, alignCenters: [6, 30]},
  {version: 6, size: 41, dataCodewords: 136, ecPerBlock: 18, blocks: 2, remainderBits: 7, alignCenters: [6, 34]},
  {version: 7, size: 45, dataCodewords: 156, ecPerBlock: 20, blocks: 2, remainderBits: 0, alignCenters: [6, 22, 38]},
  {version: 8, size: 49, dataCodewords: 194, ecPerBlock: 24, blocks: 2, remainderBits: 0, alignCenters: [6, 24, 42]},
];

function encodeUtf8Bytes(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    bytes.push(text.charCodeAt(i) & 0xff);
  }
  return new Uint8Array(bytes);
}

function selectSpec(byteLength: number): QrVersionSpec {
  for (const spec of QR_SPECS_L) {
    const capacityBytes = Math.floor((spec.dataCodewords * 8 - 12) / 8);
    if (byteLength <= capacityBytes) return spec;
  }
  return QR_SPECS_L[QR_SPECS_L.length - 1];
}

function buildCodewords(bytes: Uint8Array, spec: QrVersionSpec): number[] {
  const maxBytes = Math.floor((spec.dataCodewords * 8 - 12) / 8);
  const payload = bytes.slice(0, maxBytes);

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  // Mode: Byte (0100) + Count (8 bits for V1..V9)
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (let i = 0; i < payload.length; i += 1) {
    pushBits(payload[i], 8);
  }

  const totalDataBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, totalDataBits - bits.length);
  pushBits(0, terminatorLen);

  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) {
      b = (b << 1) | bits[i + j];
    }
    dataBytes.push(b);
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataBytes.length < spec.dataCodewords) {
    dataBytes.push(padBytes[padIdx % 2]);
    padIdx += 1;
  }

  const blockSize = Math.floor(spec.dataCodewords / spec.blocks);
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const slice = new Uint8Array(dataBytes.slice(b * blockSize, (b + 1) * blockSize));
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, spec.ecPerBlock));
  }

  const interleaved: number[] = [];
  for (let i = 0; i < blockSize; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      interleaved.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      interleaved.push(ecBlocks[b][i]);
    }
  }
  return interleaved;
}

function computeFormatBits(mask: number): number {
  // ECC L = 01
  const data = (0b01 << 3) | (mask & 7);
  let d = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i -= 1) {
    if ((d >> i) & 1) {
      d ^= poly << (i - 10);
    }
  }
  return ((data << 10) | d) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let d = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i -= 1) {
    if ((d >> i) & 1) {
      d ^= poly << (i - 12);
    }
  }
  return (version << 12) | d;
}

function createReservedAndBase(spec: QrVersionSpec): {
  modules: boolean[][];
  isReserved: boolean[][];
} {
  const n = spec.size;
  const modules = Array.from({length: n}, () => Array<boolean>(n).fill(false));
  const isReserved = Array.from({length: n}, () => Array<boolean>(n).fill(false));

  const setFixed = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      modules[r][c] = dark;
      isReserved[r][c] = true;
    }
  };

  const placeFinder = (topR: number, leftC: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = topR + dr;
        const c = leftC + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inSeparator = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFixed(r, c, !inSeparator && (isBorder || isCenter));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i += 1) {
    const dark = i % 2 === 0;
    setFixed(6, i, dark);
    setFixed(i, 6, dark);
  }

  // Alignment patterns
  const centers = spec.alignCenters;
  for (const rCenter of centers) {
    for (const cCenter of centers) {
      const overlapsTopLeft = rCenter <= 8 && cCenter <= 8;
      const overlapsTopRight = rCenter <= 8 && cCenter >= n - 9;
      const overlapsBottomLeft = rCenter >= n - 9 && cCenter <= 8;
      if (overlapsTopLeft || overlapsTopRight || overlapsBottomLeft) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setFixed(rCenter + dr, cCenter + dc, dark);
        }
      }
    }
  }

  // Dark module
  setFixed(4 * spec.version + 9, 8, true);

  // Reserve format info slots
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      isReserved[8][i] = true;
      isReserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    isReserved[8][n - 1 - i] = true;
    if (i < 7) isReserved[n - 1 - i][8] = true;
  }

  // Version info (V7+)
  if (spec.version >= 7) {
    const verBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i += 1) {
      const bit = Boolean((verBits >> i) & 1);
      const a = Math.floor(i / 3);
      const b = i % 3;
      setFixed(a, n - 11 + b, bit);
      setFixed(n - 11 + b, a, bit);
    }
  }

  return {modules, isReserved};
}

function applyMaskAndFormat(
  baseModules: boolean[][],
  isReserved: boolean[][],
  dataBits: number[],
  mask: number
): boolean[][] {
  const n = baseModules.length;
  const grid = baseModules.map((row) => [...row]);

  const maskFn = (r: number, c: number): boolean => {
    switch (mask) {
      case 0:
        return (r + c) % 2 === 0;
      case 1:
        return r % 2 === 0;
      case 2:
        return c % 3 === 0;
      case 3:
        return (r + c) % 3 === 0;
      case 4:
        return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5:
        return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6:
        return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default:
        return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  let bitIdx = 0;
  let upward = true;
  for (let rightCol = n - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol -= 1;
    for (let step = 0; step < n; step += 1) {
      const r = upward ? n - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = rightCol + dc;
        if (isReserved[r][c]) continue;
        const bit = bitIdx < dataBits.length ? Boolean(dataBits[bitIdx]) : false;
        bitIdx += 1;
        grid[r][c] = maskFn(r, c) ? !bit : bit;
      }
    }
    upward = !upward;
  }

  const fmt = computeFormatBits(mask);
  for (let i = 0; i <= 5; i += 1) {
    const bit = Boolean((fmt >> i) & 1);
    grid[8][i] = bit;
    grid[n - 1 - i][8] = bit;
  }
  grid[8][7] = Boolean((fmt >> 6) & 1);
  grid[n - 7][8] = Boolean((fmt >> 6) & 1);
  grid[8][8] = Boolean((fmt >> 7) & 1);
  grid[8][n - 8] = Boolean((fmt >> 7) & 1);
  grid[7][8] = Boolean((fmt >> 8) & 1);
  grid[8][n - 7] = Boolean((fmt >> 8) & 1);
  for (let i = 9; i < 15; i += 1) {
    const bit = Boolean((fmt >> i) & 1);
    grid[14 - i][8] = bit;
    grid[8][n - 15 + i] = bit;
  }

  return grid;
}

function evaluatePenalty(grid: boolean[][]): number {
  const n = grid.length;
  let penalty = 0;

  // Rule 1: runs of 5+ same color
  for (let r = 0; r < n; r += 1) {
    let runRow = 1;
    let runCol = 1;
    for (let c = 1; c < n; c += 1) {
      if (grid[r][c] === grid[r][c - 1]) {
        runRow += 1;
        if (runRow === 5) penalty += 3;
        else if (runRow > 5) penalty += 1;
      } else {
        runRow = 1;
      }
      if (grid[c][r] === grid[c - 1][r]) {
        runCol += 1;
        if (runCol === 5) penalty += 3;
        else if (runCol > 5) penalty += 1;
      } else {
        runCol = 1;
      }
    }
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule 3: finder-like pattern 1011101 with 4 white either side
  const isPattern = (seq: boolean[]) => {
    if (seq.length < 11) return false;
    for (let i = 0; i <= seq.length - 11; i += 1) {
      const a =
        !seq[i] && !seq[i + 1] && !seq[i + 2] && !seq[i + 3] &&
        seq[i + 4] && !seq[i + 5] && seq[i + 6] && seq[i + 7] && seq[i + 8] && !seq[i + 9] && seq[i + 10];
      const b =
        seq[i] && !seq[i + 1] && seq[i + 2] && seq[i + 3] && seq[i + 4] && !seq[i + 5] && seq[i + 6] &&
        !seq[i + 7] && !seq[i + 8] && !seq[i + 9] && !seq[i + 10];
      if (a || b) return true;
    }
    return false;
  };
  for (let r = 0; r < n; r += 1) {
    if (isPattern(grid[r])) penalty += 40;
    const col = grid.map((row) => row[r]);
    if (isPattern(col)) penalty += 40;
  }

  // Rule 4: dark ratio
  let darkCount = 0;
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (grid[r][c]) darkCount += 1;
    }
  }
  const pct = (darkCount * 100) / (n * n);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export interface QrMatrixResult {
  version: number;
  size: number;
  modules: boolean[][];
}

export function generateQrMatrix(text: string): QrMatrixResult {
  const bytes = encodeUtf8Bytes(text || 'https://kronos.pe/');
  const spec = selectSpec(bytes.length);
  const codewords = buildCodewords(bytes, spec);

  const dataBits: number[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i -= 1) {
      dataBits.push((cw >> i) & 1);
    }
  }
  for (let i = 0; i < spec.remainderBits; i += 1) {
    dataBits.push(0);
  }

  const {modules, isReserved} = createReservedAndBase(spec);

  let bestMask = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestGrid = applyMaskAndFormat(modules, isReserved, dataBits, 0);
  bestScore = evaluatePenalty(bestGrid);

  for (let mask = 1; mask < 8; mask += 1) {
    const candidate = applyMaskAndFormat(modules, isReserved, dataBits, mask);
    const score = evaluatePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestGrid = candidate;
    }
  }

  void bestMask;
  return {
    version: spec.version,
    size: spec.size,
    modules: bestGrid,
  };
}
