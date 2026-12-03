import React, { useMemo } from 'react';

// Code128 subset B table for pure SVG barcode rendering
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
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
];

const START_B = 104;
const STOP = 106;

function encodeCode128B(text) {
  const codes = [START_B];
  let checkSum = START_B;

  for (let i = 0; i < text.length; i++) {
    const charCode = text.charCodeAt(i);
    const val = charCode - 32;
    if (val >= 0 && val <= 95) {
      codes.push(val);
      checkSum += val * (i + 1);
    }
  }

  const checkVal = checkSum % 103;
  codes.push(checkVal);
  codes.push(STOP);

  let barString = '';
  for (const c of codes) {
    barString += CODE128_PATTERNS[c] || '';
  }
  return barString;
}

export default function BarcodeSVG({ value, height = 48, barWidth = 2, showText = true, className = '' }) {
  const safeText = String(value || '').trim();

  const { bars, totalWidth } = useMemo(() => {
    if (!safeText) return { bars: [], totalWidth: 100 };
    const pattern = encodeCode128B(safeText);
    const barList = [];
    let currentX = 10; // Left quiet zone

    for (let i = 0; i < pattern.length; i++) {
      const width = parseInt(pattern[i], 10) * barWidth;
      const isBar = i % 2 === 0;
      if (isBar) {
        barList.push({ x: currentX, w: width });
      }
      currentX += width;
    }
    const total = currentX + 10; // Right quiet zone
    return { bars: barList, totalWidth: total };
  }, [safeText, barWidth]);

  if (!safeText) return null;

  const svgHeight = showText ? height + 18 : height;

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <svg
        viewBox={`0 0 ${totalWidth} ${svgHeight}`}
        className="max-w-full h-auto"
        style={{ width: `${totalWidth}px`, maxHeight: `${svgHeight}px` }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width={totalWidth} height={svgHeight} fill="transparent" />
        {bars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y={2}
            width={bar.w}
            height={height}
            fill="currentColor"
          />
        ))}
        {showText && (
          <text
            x={totalWidth / 2}
            y={height + 14}
            textAnchor="middle"
            fill="currentColor"
            fontSize="11"
            fontWeight="bold"
            letterSpacing="2px"
            fontFamily="monospace"
          >
            {safeText}
          </text>
        )}
      </svg>
    </div>
  );
}
