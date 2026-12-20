/**
 * Real Code 128 (subset B) encoder producing scannable SVG bar patterns.
 * Shared by BarcodeSVG component and printable barcode labels so printed
 * stickers scan at POS exactly like on-screen barcodes.
 */
const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_B = 104;
const STOP = 106;

/** Code values incl. checksum + stop, or [] for empty input. */
export function code128Values(text) {
  const s = String(text || '');
  if (!s) return [];
  const codes = [START_B];
  let checkSum = START_B;
  let pos = 0;
  for (let i = 0; i < s.length; i++) {
    const val = s.charCodeAt(i) - 32;
    if (val >= 0 && val <= 95) {
      pos += 1;
      codes.push(val);
      checkSum += val * pos;
    }
  }
  codes.push(checkSum % 103);
  codes.push(STOP);
  return codes;
}

/** Bar/space module widths string for the value. */
export function code128Pattern(text) {
  return code128Values(text).map((c) => CODE128_PATTERNS[c] || '').join('');
}

/** Standalone SVG string (for print windows / labels). */
export function code128Svg(text, { height = 34, barWidth = 1.6 } = {}) {
  const pattern = code128Pattern(text);
  if (!pattern) return '';
  let x = 10; // quiet zone
  let rects = '';
  for (let i = 0; i < pattern.length; i++) {
    const w = parseInt(pattern[i], 10) * barWidth;
    if (i % 2 === 0) rects += `<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${height}" fill="#000"/>`;
    x += w;
  }
  const total = Math.ceil(x + 10);
  return `<svg viewBox="0 0 ${total} ${height}" width="${Math.min(150, total)}" height="${height}" style="display:block;margin:4px auto" role="img" aria-label="${String(text).replace(/"/g, '')}">${rects}</svg>`;
}
