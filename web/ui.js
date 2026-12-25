// Đồ nghề giao diện: dựng HTML an toàn, định dạng số, hộp thoại, thông báo.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const part = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(part).join('') : v == null || v === false ? '' : esc(v);
/** h`<b>${ten}</b>`: mọi giá trị chèn vào đều được khử HTML, nội dung CK lạ không chạy được mã. */
export const h = (s, ...v) => new Raw(s.reduce((o, t, i) => o + part(v[i - 1]) + t));
export const raw = s => new Raw(s);
export const $ = (q, el = document) => el.querySelector(q);

const nf = new Intl.NumberFormat('vi-VN'), nf1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }), nf2 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
export const n0 = n => nf.format(Math.round(n));
export const money = n => n == null ? '—' : n0(n) + ' đ';
export const signed = n => (n > 0 ? '+' : '') + money(n);
export const rbx = n => n0(n) + ' R$';
export const rate = n => nf2.format(n);
export const pct = n => n == null ? '—' : nf1.format(n) + '%';
export const short = n => {
  const a = Math.abs(n);
  return a >= 1e9 ? nf2.format(n / 1e9) + ' tỷ' : a >= 1e6 ? nf2.format(n / 1e6) + ' tr' : a >= 1e4 ? nf.format(Math.round(n / 1e3)) + 'k' : n0(n);
};
export const dm = s => s.slice(8, 10) + '/' + s.slice(5, 7);
export const dmy = s => dm(s) + '/' + s.slice(0, 4);
export const hm = s => s.slice(11, 16);

/** Đọc số người dùng gõ: "1.250.000", "500k", "1tr2", "2,5tr". Rate thì dấu chấm/phẩy là phần lẻ. */
export function parseNum(text, dec) {
  let s = String(text ?? '').trim().toLowerCase().replace(/\s|đ|r\$/g, '');
  if (!s) return NaN;
  if (dec) return Number(s.replace(',', '.'));
  const m = s.match(/^(-?)(\d+(?:[.,]\d+)?)(k|tr|m|tỷ|ty)(\d*)$/);
  if (m) {
    const u = m[3] === 'k' ? 1e3 : m[3] === 'tr' || m[3] === 'm' ? 1e6 : 1e9;
    return Math.round((Number(m[2].replace(',', '.')) + (m[4] ? Number('0.' + m[4]) : 0)) * u) * (m[1] ? -1 : 1);
  }
  return /^-?[\d.,]+$/.test(s) ? Number(s.replace(/[.,]/g, '')) : NaN;
}
export const readNum = el => parseNum(el.value, el.dataset.num === 'dec');
export const showNum = (el, n) => { el.value = Number.isFinite(n) ? (el.dataset.num === 'dec' ? nf2.format(n).replace(/\./g, '') : n0(n)) : ''; };

/** Lấy dữ liệu form; ô số được đọc bằng parseNum. */
export function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.dataset.num) o[el.name] = el.value.trim() === '' ? '' : readNum(el);
    else o[el.name] = el.value;
  }
  return o;
}

export function toast(text, bad) {
  const d = document.createElement('div');
  d.className = 'toast' + (bad ? ' bad' : '');
  d.textContent = text;
  const box = $('#toasts');
  while (box.children.length > 2) box.firstChild.remove();
  box.append(d);
  // popover: luôn nổi trên hộp thoại đang mở
  if (box.showPopover) { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); }
  setTimeout(() => d.remove(), bad ? 7000 : 4500);
}
export async function copy(text, what = 'Đã chép') {
  try { await navigator.clipboard.writeText(text); toast(what); } catch { toast('Trình duyệt không cho chép, hãy bôi đen rồi chép tay', true); }
}
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/* ---------- Mảnh ghép dùng lại ---------- */
export const field = (label, input, hint) => h`<label class="field"><span>${label}</span>${input}${hint && h`<small>${hint}</small>`}</label>`;
export const numInput = (name, value, o = {}) => h`<input name="${name}" data-num="${o.dec ? 'dec' : 'int'}" inputmode="${o.dec ? 'decimal' : 'text'}" autocomplete="off" value="${value == null || value === '' ? '' : o.dec ? nf2.format(value).replace(/\./g, '') : n0(value)}" ${o.required ? raw('required') : ''} placeholder="${o.ph || ''}">`;
export const options = (list, cur) => list.map(([v, t]) => h`<option value="${v}" ${String(v) === String(cur ?? '') ? raw('selected') : ''}>${t}</option>`);
export const pill = (tone, icon, text) => h`<span class="pill ${tone}"><i aria-hidden="true">${icon}</i>${text}</span>`;
export const empty = (title, text, btn) => h`<div class="empty"><b>${title}</b><p>${text}</p>${btn}</div>`;

const WORDS = {
  sell: { money: ['Chưa thu', 'Thu', 'Đã thu', 'Thu dư'], goods: ['Chưa giao', 'Giao', 'Đã giao', 'Giao dư'] },
  buy: { money: ['Chưa trả', 'Trả', 'Đã trả', 'Trả dư'], goods: ['Chưa nhận', 'Nhận', 'Đã nhận', 'Nhận dư'] },
};
export function statePill(i, which) {
  const w = WORDS[i.o.type][which], s = i[which];
  const done = which === 'money' ? i.paid / i.due : i.moved / i.need;
  return s === 'none' ? pill('off', '○', w[0]) : s === 'part' ? pill('half', '◐', `${w[1]} ${Math.min(99, Math.floor(done * 100))}%`)
    : s === 'full' ? pill('ok', '✓', w[2]) : pill('half', '!', w[3]);
}
/** Kèo lệch: tiền đi trước hay hàng đi trước. */
export function dealTag(i) {
  if (!i.active || i.done) return null;
  const m = i.due ? i.paid / i.due : 1, g = i.need ? i.moved / i.need : 1;
  return m > g + 0.01 ? 'Tiền trước, hàng sau' : g > m + 0.01 ? 'Hàng trước, tiền sau' : null;
}
export const profitCell = i => i.profit == null ? h`<span class="mute">chưa rõ vốn</span>`
  : h`<b class="${i.profit < 0 ? 'neg' : 'pos'}">${signed(i.profit)}</b>`;
