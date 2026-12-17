// Crisp 5x7 circular LED dot-matrix glyph renderer (Nothing / Teenage Engineering OLED style)

const GLYPHS: Record<string, readonly string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['000', '000', '010', '000', '010', '000', '000'],
  ' ': ['00', '00', '00', '00', '00', '00', '00'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
};

function measureCols(text: string, gapCols: number): number {
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const g = GLYPHS[text[i].toUpperCase()] ?? GLYPHS[' '];
    total += g[0].length;
    if (i < text.length - 1) total += gapCols;
  }
  return total;
}

function emitTextCircles(
  text: string,
  originX: number,
  originY: number,
  pitch: number,
  radius: number,
  gapCols: number,
  fill: string,
  showDimInactive: boolean,
): string {
  let out = '';
  let colOffset = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i].toUpperCase();
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    const w = g[0].length;
    for (let r = 0; r < g.length; r++) {
      for (let c = 0; c < w; c++) {
        const cx = (originX + (colOffset + c) * pitch).toFixed(1);
        const cy = (originY + r * pitch).toFixed(1);
        if (g[r][c] === '1') {
          out += `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${fill}"/>`;
        } else if (showDimInactive) {
          out += `<circle cx="${cx}" cy="${cy}" r="${(radius * 0.72).toFixed(2)}" fill="rgba(255,255,255,0.06)"/>`;
        }
      }
    }
    colOffset += w + gapCols;
  }
  return out;
}

export function renderDotMatrixSvg(hours: string, minutes: string, dateText: string): string {
  const pitch = 14;
  const radius = 5.1;
  const gapCols = 1;
  const padX = 16;
  const padY = 14;

  const hrCols = measureCols(hours, gapCols);
  const colonCols = measureCols(':', gapCols);
  const minCols = measureCols(minutes, gapCols);
  const totalTimeCols = hrCols + gapCols + colonCols + gapCols + minCols;

  const datePitch = 5.4;
  const dateRadius = 1.95;
  const dateCols = measureCols(dateText, 1);
  const dateWidth = Math.max(0, (dateCols - 1) * datePitch);

  const timeWidth = Math.max(0, (totalTimeCols - 1) * pitch);
  // Lock viewBox width to at least a full 2-digit HH:MM budget (27 columns) so 1-digit 12h hours never balloon LED size
  const minTimeBudgetWidth = (Math.max(totalTimeCols, 27) - 1) * pitch;
  const viewW = Math.max(minTimeBudgetWidth, dateWidth) + padX * 2;
  const timeStartX = (viewW - timeWidth) * 0.5;
  const dateStartX = (viewW - dateWidth) * 0.5;
  const dateOriginY = padY + 7 * pitch + 20;
  const viewH = dateOriginY + 7 * datePitch + padY;

  const hrCircles = emitTextCircles(
    hours,
    timeStartX,
    padY,
    pitch,
    radius,
    gapCols,
    'url(#dot-hr-grad)',
    true,
  );
  const colonX = timeStartX + (hrCols + gapCols) * pitch;
  const colonCircles = emitTextCircles(
    ':',
    colonX,
    padY,
    pitch,
    radius,
    gapCols,
    'rgba(255,255,255,0.72)',
    false,
  );
  const minX = colonX + (colonCols + gapCols) * pitch;
  const minCircles = emitTextCircles(
    minutes,
    minX,
    padY,
    pitch,
    radius,
    gapCols,
    'url(#dot-min-grad)',
    true,
  );
  const dateCircles = emitTextCircles(
    dateText,
    dateStartX,
    dateOriginY,
    datePitch,
    dateRadius,
    1,
    'url(#dot-hr-grad)',
    false,
  );

  return `<svg class="dot-matrix-svg" viewBox="0 0 ${viewW.toFixed(1)} ${viewH.toFixed(1)}" role="img" aria-label="${hours}:${minutes} ${dateText}">
    <defs>
      <linearGradient id="dot-hr-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" style="stop-color: var(--clock-hr-1, #e0f4ff)"/>
        <stop offset="52%" style="stop-color: var(--clock-hr-2, #7dd3fc)"/>
        <stop offset="100%" style="stop-color: var(--clock-hr-3, #60a5fa)"/>
      </linearGradient>
      <linearGradient id="dot-min-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" style="stop-color: var(--clock-min-1, #f3e8ff)"/>
        <stop offset="52%" style="stop-color: var(--clock-min-2, #c084fc)"/>
        <stop offset="100%" style="stop-color: var(--clock-min-3, #e879f9)"/>
      </linearGradient>
    </defs>
    <g data-group="hours">${hrCircles}</g>
    <g data-group="colon" class="dot-matrix-colon">${colonCircles}</g>
    <g data-group="minutes">${minCircles}</g>
    <g data-group="date" opacity="0.82">${dateCircles}</g>
  </svg>`;
}
