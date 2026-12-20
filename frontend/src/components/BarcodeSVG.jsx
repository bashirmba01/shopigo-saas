import React, { useMemo } from 'react';

import { code128Pattern } from '../utils/code128';

export default function BarcodeSVG({ value, height = 48, barWidth = 2, showText = true, className = '' }) {
  const safeText = String(value || '').trim();

  const { bars, totalWidth } = useMemo(() => {
    if (!safeText) return { bars: [], totalWidth: 100 };
    const pattern = code128Pattern(safeText);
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
