/* ============================================================
   Animasyonlu SVG hava ikonları (harici görsel yok)
   ============================================================ */

const rayAngles = Array.from({ length: 8 }, (_, i) => i * 45);

function sun(cx = 50, cy = 44, r = 15) {
  const rays = rayAngles.map(a => {
    const rad = (a * Math.PI) / 180;
    const x1 = cx + Math.cos(rad) * (r + 7), y1 = cy + Math.sin(rad) * (r + 7);
    const x2 = cx + Math.cos(rad) * (r + 15), y2 = cy + Math.sin(rad) * (r + 15);
    return `<line class="ray" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }).join('');
  return `<g class="sun">
    <circle class="sun-glow" cx="${cx}" cy="${cy}" r="${r + 10}"/>
    <g class="rays">${rays}</g>
    <circle class="sun-core" cx="${cx}" cy="${cy}" r="${r}"/>
    <circle class="sun-shine" cx="${cx - r * 0.3}" cy="${cy - r * 0.35}" r="${r * 0.42}"/>
  </g>`;
}

function moon(cx = 50, cy = 42, r = 16) {
  const stars = [[22, 24, 1.4], [30, 34, 1], [74, 22, 1.6], [82, 38, 1], [68, 14, 1.1], [18, 46, 1]]
    .map(([x, y, s], i) => `<circle class="star s${i % 3}" cx="${x}" cy="${y}" r="${s}"/>`).join('');
  return `<g class="moon-g">
    ${stars}
    <circle class="moon-glow" cx="${cx}" cy="${cy}" r="${r + 8}"/>
    <path class="moon" d="M${cx + r * 0.55} ${cy - r}
      a ${r} ${r} 0 1 0 ${r * 0.62} ${r * 1.42}
      a ${r * 0.86} ${r * 0.86} 0 1 1 ${-r * 0.62} ${-r * 1.42} z"/>
    <circle class="moon-crater" cx="${cx - 4}" cy="${cy + 2}" r="3.2"/>
    <circle class="moon-crater" cx="${cx + 2}" cy="${cy + 8}" r="2.1"/>
  </g>`;
}

function cloud(x = 50, y = 58, s = 1, cls = 'cloud-a') {
  return `<g class="cloud ${cls}" transform="translate(${x} ${y}) scale(${s})">
    <path d="M-30 6
      a 13 13 0 0 1 3 -25
      a 17 17 0 0 1 32 -5
      a 14 14 0 0 1 21 9
      a 11 11 0 0 1 4 21
      z"/>
  </g>`;
}

function drops(n = 4, cls = 'rain') {
  return Array.from({ length: n }, (_, i) => {
    const x = 30 + i * 13;
    return `<line class="drop d${i}" x1="${x}" y1="68" x2="${x - 3}" y2="79" style="--d:${(i * 0.22).toFixed(2)}s"/>`;
  }).join('');
}

function flakes(n = 4) {
  return Array.from({ length: n }, (_, i) => {
    const x = 30 + i * 13;
    return `<g class="flake f${i}" style="--d:${(i * 0.45).toFixed(2)}s" transform="translate(${x} 74)">
      <line x1="-3" y1="0" x2="3" y2="0"/><line x1="0" y1="-3" x2="0" y2="3"/>
      <line x1="-2.1" y1="-2.1" x2="2.1" y2="2.1"/><line x1="-2.1" y1="2.1" x2="2.1" y2="-2.1"/>
    </g>`;
  }).join('');
}

const BODY = {
  clear: (day) => day ? sun(50, 48, 18) : moon(50, 46, 18),

  partly: (day) => day
    ? sun(38, 36, 12) + cloud(56, 62, 0.95)
    : moon(38, 34, 12) + cloud(56, 62, 0.95),

  cloudy: () => cloud(48, 56, 1.15) + `<g class="cloud cloud-back" opacity=".55">${cloud(64, 44, 0.62, '')}</g>`,

  overcast: () => cloud(46, 50, 1.1) + cloud(60, 66, 0.86, 'cloud-b'),

  fog: () => `
    <g class="fog-cloud">${cloud(50, 44, 0.95)}</g>
    <g class="fog-lines">
      <line x1="24" y1="70" x2="76" y2="70"/><line x1="18" y1="79" x2="70" y2="79"/><line x1="30" y1="88" x2="82" y2="88"/>
    </g>`,

  drizzle: () => cloud(50, 52, 1) + drops(3, 'drizzle'),

  rain: () => cloud(50, 50, 1.05) + drops(5),

  'rain-heavy': () => cloud(50, 48, 1.08) + drops(6) +
    `<g class="splash"><line x1="26" y1="90" x2="30" y2="86"/><line x1="48" y1="91" x2="52" y2="87"/><line x1="70" y1="90" x2="74" y2="86"/></g>`,

  sleet: () => cloud(50, 50, 1.02) + drops(3) + flakes(2),

  snow: () => cloud(50, 50, 1.05) + flakes(4),

  'snow-heavy': () => cloud(50, 48, 1.08) + flakes(5),

  thunder: () => `
    ${cloud(50, 48, 1.05)}
    <path class="bolt" d="M52 62 L40 82 L50 82 L44 98 L62 76 L52 76 Z"/>
    <g class="sparks"><circle cx="30" cy="88" r="1.4"/><circle cx="72" cy="86" r="1.2"/></g>`
};

export function wxIcon(key = 'partly', { isDay = true, size = 96, cls = '' } = {}) {
  const body = (BODY[key] || BODY.partly)(isDay);
  return `<svg class="wx-icon wx-${key} ${isDay ? 'is-day' : 'is-night'} ${cls}"
    viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-hidden="true">${body}</svg>`;
}

/* Küçük, statik ikonlar (saatlik şerit / kartlar için) */
export function miniIcon(key = 'partly', isDay = true) {
  return wxIcon(key, { isDay, size: 40, cls: 'mini' });
}
