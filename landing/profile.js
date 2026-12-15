// Match the Android profile charts using the normalized positions computed by the core.
const heading = (title, note = '', tone = '') =>
  `<div class="chart-heading"><strong>${title}</strong><span class="${tone}">${note}</span></div>`;
const path = (values, key) => values.map(p => `${p.x * 320},${140 - 140 * p[key]}`).join(' ');
function arc(tone, angle, length) {
  return length > 0
    ? `<circle class="${tone}" cx="33" cy="33" r="30" fill="none" stroke="currentColor" stroke-width="6" pathLength="360" stroke-dasharray="${length} 360" transform="rotate(${angle - 90} 33 33)"/>`
    : '';
}
export function ratingChart(profile, range) {
  const { ranges, ratingTitle } = profile;
  const selected = ranges[range],
    pts = selected.points;
  return `${heading(ratingTitle, selected.change, selected.trend === 'up' ? 'won' : selected.trend === 'down' ? 'lost' : '')}
    <svg class="chart trend" viewBox="-4 0 328 140" role="img" aria-label="Rating and deviation, ${selected.label}">
      <path d="M0 35h320M0 70h320M0 105h320" fill="none" stroke="currentColor" stroke-width="1" opacity=".24" stroke-dasharray="2 4"/>
      <polygon points="${path(pts, 'high')} ${path([...pts].reverse(), 'low')}" opacity=".14"/>
      <polyline points="${path(pts, 'y')}" stroke="currentColor" fill="none" stroke-width="2"/>
      <circle cx="320" cy="${140 - pts.at(-1).y * 140}" r="4"/>
    </svg>
    <div class="choices">${ranges.map((r, i) => `<button aria-pressed="${i === range}" data-do="range:${i}">${r.label}</button>`).join('')}</div>`;
}
function resultsChart(profile, stone) {
  const { title, detail, rated: r } = profile.results;
  const waffle = Array.from(
    { length: 100 },
    (_, i) => `<i class="${i < r.wonSquares ? 'won' : i < r.wonSquares + r.lostSquares ? 'lost' : ''}"></i>`,
  ).join('');
  const bars = r.colours
    .map(
      c => `<div class="split" aria-label="${c.color}: ${c.lost} lost, ${c.won} won">
    <div>${c.lost}<i class="lost" style="width:${c.lostLength * 80}%"></i></div>
    ${stone(c.color === 'black')}
    <div><i class="won" style="width:${c.wonLength * 80}%"></i>${c.won}</div></div>`,
    )
    .join('');
  const rings = r.endings
    .map(e => {
      const gap = e.wonShare && e.lostShare ? 11 : 0;
      return `<div><svg class="chart" viewBox="0 0 66 66" role="img" aria-label="${Math.round(e.wonShare * e.count)} won, ${Math.round(e.lostShare * e.count)} lost">
       ${arc('won', 0, e.wonShare * 360 - gap)}${arc('lost', e.wonShare * 360 + gap, e.lostShare * 360 - 2 * gap)}
       <text x="33" y="38" text-anchor="middle" font-size="15">${e.count}</text></svg>${e.label}</div>`;
    })
    .join('');
  return `<div class="card results">${heading(title, detail)}
    <div class="wins"><div class="waffle" aria-hidden="true">${waffle}</div><div><div class="big">${r.winRate}</div>${r.winRateLabel}</div><div class="counts"><div class="won">${r.won}</div><div class="lost">${r.lost}</div></div></div>
    <hr>${heading(r.coloursTitle, r.coloursDetail)}${bars}
    <hr>${heading(r.endingsTitle)}<div class="rings">${rings}</div></div>`;
}
function opponentsChart(profile) {
  const o = profile.opponents,
    unit = 320 / o.buckets.length,
    x = o.you.x * 320;
  return `<div class="card">${heading(o.title, o.detail)}
    <svg class="chart" viewBox="0 0 320 198" role="img" aria-label="${o.title} ${o.detail}, ${o.you.label}">
      ${o.buckets.map((b, i) => `<rect x="${(i + 0.1) * unit}" y="${60 - b.height * 42}" width="${unit * 0.8}" height="${b.height * 42}" rx="4" opacity=".4"/><text x="${(i + 0.5) * unit}" y="172" text-anchor="middle">${b.label}</text>`).join('')}
      <path d="M0 112h320" stroke="currentColor" opacity=".3" stroke-width="1"/>
      ${o.dots.map(d => `<circle class="${d.won ? 'won' : 'lost'}" fill="currentColor" opacity=".85" cx="${d.x * 320}" cy="${112 + (d.won ? -1 : 1) * (6 + d.y * 36)}" r="2.1"/>`).join('')}
      <path d="M${x} 16v144" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 3"/>
      <text x="${x + 5}" y="11">${o.you.label}</text><text x="0" y="193">${o.weaker}</text><text x="320" y="193" text-anchor="end">${o.stronger}</text>
    </svg>
    <div class="legend"><span class="won">●</span> ${o.legendWon} · <span class="lost">●</span> ${o.legendLost} · ${o.legendBars}</div></div>`;
}
function calendarChart(profile) {
  const c = profile.calendar;
  return `<div class="card">${heading(c.title, c.detail)}
    <svg class="chart" viewBox="0 0 318 46" role="img" aria-label="Rated games per day">
      ${c.days.map((level, i) => (level < 0 ? '' : `<rect x="${6 * Math.floor(i / 7)}" y="${6 * (i % 7)}" width="4.8" height="4.8" rx="1.2" opacity="${[0.1, 0.5, 0.78, 1][level]}"/>`)).join('')}
    </svg>
    <div class="months">${c.start}<span>${c.end}</span></div></div>`;
}

export function profileCards(profile, range, stone) {
  return `<div class="card rating">${ratingChart(profile, range)}</div>${resultsChart(profile, stone)}${opponentsChart(profile)}${calendarChart(profile)}`;
}
