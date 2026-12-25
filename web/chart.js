import { $, dm, dmy, h, n0, short, signed } from './ui.js';

/** Vạch chia tròn số, luôn chứa mốc 0. */
function ticks(lo, hi) {
  const span = hi - lo || 1, p = 10 ** Math.floor(Math.log10(span / 4));
  const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => span / s <= 5);
  const out = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(Math.round(v));
  return out;
}

/** Biểu đồ cột: lãi từng ngày. Bảng số đi kèm để đọc được mà không cần rê chuột. */
export function profitChart(days, width) {
  if (!days.some(d => d.count)) return h`<p class="mute pad">Chưa có đơn bán nào trong khoảng này.</p>`;
  const W = Math.max(300, width), H = 220, L = 52, B = 26, T = 10;
  const t = ticks(Math.min(0, ...days.map(d => d.profit)), Math.max(0, ...days.map(d => d.profit)));
  const lo = t[0], hi = t.at(-1), y = v => T + (H - T - B) * (hi - v) / (hi - lo);
  const band = (W - L) / days.length, bw = Math.max(2, Math.min(24, band - 2));
  const every = Math.ceil(days.length / Math.max(2, Math.floor((W - L) / 56)));
  const bar = (d, i) => {
    if (!d.count) return null;
    const x = L + band * i + (band - bw) / 2, y0 = y(0), y1 = y(d.profit), hh = Math.max(1, Math.abs(y1 - y0)), r = Math.min(4, bw / 2, hh), up = d.profit >= 0;
    return h`<path class="bar" d="${up ? `M${x},${y0}v${-(hh - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${hh - r}z` : `M${x},${y0}v${hh - r}q0,${r} ${r},${r}h${bw - 2 * r}q${r},0 ${r},${-r}v${-(hh - r)}z`}"/>`;
  };
  return h`<div class="view-chart"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Lãi gộp theo ngày">
    ${t.map(v => h`<line class="${v === 0 ? 'axis' : 'grid'}" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`)}
    ${days.map(bar)}
    ${days.map((d, i) => i % every === 0 && h`<text x="${L + band * (i + .5)}" y="${H - 8}" text-anchor="middle">${dm(d.date)}</text>`)}
    ${days.map((d, i) => h`<rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${H - T - B}" tabindex="${d.count ? 0 : -1}" data-tip="${dmy(d.date)}\n${d.count ? `Lãi ${signed(d.profit)}\nDoanh thu ${n0(d.revenue)} đ\n${d.count} đơn` : 'Không có đơn'}"/>`)}
  </svg></div>
  <details class="table-view"><summary>Xem dạng bảng</summary><table><thead><tr><th>Ngày</th><th class="r">Đơn</th><th class="r">Doanh thu</th><th class="r">Lãi gộp</th></tr></thead><tbody>
    ${days.filter(d => d.count).map(d => h`<tr><td>${dmy(d.date)}</td><td class="r">${d.count}</td><td class="r">${n0(d.revenue)}</td><td class="r">${n0(d.profit)}</td></tr>`)}</tbody></table></details>`;
}

export function initTips() {
  const tip = $('#tip');
  const show = (el, x, y) => {
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px';
    tip.style.top = Math.max(8, y - r.height - 12) + 'px';
  };
  document.addEventListener('pointermove', e => { const el = e.target.closest?.('[data-tip]'); el ? show(el, e.clientX, e.clientY) : tip.hidden = true; });
  document.addEventListener('focusin', e => { const el = e.target.closest?.('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); show(el, r.x + r.width / 2, r.y); } else tip.hidden = true; });
}
