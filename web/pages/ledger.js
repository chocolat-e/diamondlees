// Sao kê: lọc, số dư chạy, xuất Excel, và xử lý giao dịch chưa nhận ra.
import { app, closeDialog, doRun, openDialog, render } from '../app.js';
import { addDays, stamp, statement } from '../core.js';
import { download, dmy, empty, field, formData, h, hm, money, n0, numInput, options, pill, raw, signed, toast, $, readNum, showNum } from '../ui.js';
import { xlsx } from '../xlsx.js';

const today = () => stamp().slice(0, 10);
export const RANGES = [['today', 'Hôm nay'], ['7', '7 ngày'], ['30', '30 ngày'], ['month', 'Tháng này'], ['prev', 'Tháng trước']];
export function rangeOf(key) {
  const t = today(), m1 = t.slice(0, 8) + '01';
  if (key === 'today') return [t, t];
  if (key === 'month') return [m1, t];
  if (key === 'prev') { const e = addDays(m1, -1); return [e.slice(0, 8) + '01', e]; }
  return [addDays(t, 1 - Number(key)), t];
}
const f = { key: '30', from: '', to: '', account: '', partner: 0, kind: '' };
export const KIND = { order: 'Mua bán', personal: 'Cá nhân', business: 'Chi phí kinh doanh', transfer: 'Chuyển nội bộ' };
const span = () => f.key === 'custom' ? [f.from, f.to] : rangeOf(f.key);
export const setLedger = o => Object.assign(f, { account: '', partner: 0, kind: '' }, o);

export function kindCell(t, calc, allocs) {
  if (!t.kind) return pill('half', '!', 'Cần xử lý');
  if (t.kind === 'order') return allocs.map(a => { const i = calc.orders.get(a.order_id); return i && h`<button class="link" data-act="openOrder" data-id="${a.order_id}">${i.o.type === 'buy' ? 'Mua' : 'Bán'} · ${i.partner?.name} · ${i.o.code}</button> `; });
  return h`<span>${t.kind === 'transfer' ? KIND.transfer : t.category || KIND[t.kind]}</span>`;
}

export function view({ data, calc }) {
  const [from, to] = span(), s = statement(data, { from, to, account: f.account, partner: f.partner, kind: f.kind });
  const rows = [...s.list].reverse();
  return h`<header class="top"><h1>Sao kê</h1><div class="btns"><button class="btn" data-act="printPage">In</button><button class="btn" data-act="exportExcel">Xuất Excel</button><button class="btn main" data-act="newTx">Ghi giao dịch</button></div></header>
    <div class="filters">
      <select data-act="ledgerSet" data-k="key" aria-label="Khoảng thời gian">${options([...RANGES, ['custom', 'Tự chọn ngày']], f.key)}</select>
      ${f.key === 'custom' && h`<input type="date" data-act="ledgerSet" data-k="from" value="${from}" aria-label="Từ ngày"><input type="date" data-act="ledgerSet" data-k="to" value="${to}" aria-label="Đến ngày">`}
      <select data-act="ledgerSet" data-k="account" aria-label="Tài khoản">${options([['', 'Mọi tài khoản'], ...data.accounts.map(a => [a.name, a.name])], f.account)}</select>
      <select data-act="ledgerSet" data-k="partner" aria-label="Đối tác">${options([[0, 'Mọi đối tác'], ...data.partners.map(p => [p.id, p.name])], f.partner)}</select>
      <select data-act="ledgerSet" data-k="kind" aria-label="Loại">${options([['', 'Mọi loại'], ['inbox', 'Cần xử lý'], ...Object.entries(KIND)], f.kind)}</select></div>
    <p class="print-only">Từ ${dmy(from)} đến ${dmy(to)}${f.account && ` · ${f.account}`}</p>
    <dl class="tiles four"><div><dt>Đầu kỳ</dt><dd>${money(s.opening)}</dd></div><div><dt>Tiền vào</dt><dd>${money(s.in)}</dd></div><div><dt>Tiền ra</dt><dd>${money(s.out)}</dd></div><div><dt>Cuối kỳ</dt><dd>${money(s.closing)}</dd></div></dl>
    ${rows.length ? h`<div class="scroll"><table class="rows"><thead><tr><th>Thời gian</th><th>Nội dung</th><th>Thuộc về</th><th class="r">Số tiền</th><th class="r">Số dư</th></tr></thead><tbody>
      ${rows.slice(0, 1000).map(({ t, allocs, balance }) => h`<tr data-act="openTx" data-id="${t.id}"><td class="nw">${dmy(t.date)}<small>${hm(t.date)}</small></td><td><button class="link plain" data-act="openTx" data-id="${t.id}">${t.content || '(không có nội dung)'}</button><small>${t.account}</small></td>
        <td>${kindCell(t, calc, allocs)}</td><td class="r nw ${t.amount > 0 ? 'pos' : ''}">${signed(t.amount)}</td><td class="r nw mute">${balance == null ? '' : n0(balance)}</td></tr>`)}</tbody></table></div>
      ${rows.length > 1000 && h`<p class="mute">Chỉ hiện 1.000 dòng mới nhất. File Excel có đủ ${n0(rows.length)} dòng.</p>`}`
      : empty('Không có giao dịch nào', 'Trong khoảng ngày và bộ lọc này.')}`;
}

/* ---------- Xử lý một giao dịch ---------- */
function txDialog(id) {
  const t = app.data.txs.find(x => x.id === id);
  if (!t) return null;
  const type = t.amount > 0 ? 'sell' : 'buy', al = app.data.allocs.filter(a => a.tx_id === id);
  const open = [...app.calc.orders.values()].filter(i => i.o.status !== 'cancelled' && (i.o.type === type ? i.moneyLeft > 0 : i.paid > 0)).sort((a, b) => (b.o.type === type) - (a.o.type === type) || (a.o.date < b.o.date ? 1 : -1));
  const who = app.data.partners.filter(p => !p.archived && p.kind === (type === 'sell' ? 'customer' : 'supplier'));
  return h`<div class="dlg-body"><div class="dlg-head"><div><h2>${signed(t.amount)}</h2><p class="mute">${dmy(t.date)} ${hm(t.date)} · ${t.account}</p></div><button class="x" data-act="close" aria-label="Đóng">✕</button></div>
    <p class="note">${t.content || '(không có nội dung)'}${t.other && h`<br>${t.other}`}</p>
    ${t.kind ? h`<p>Đang xếp vào: ${kindCell(t, app.calc, al)}</p><div class="btns end">${t.source === 'manual' && h`<button class="btn" data-act="removeTx" data-id="${id}">Xoá giao dịch</button>`}<button class="btn" data-act="unlinkTx" data-id="${id}">Xếp lại từ đầu</button></div>`
    : h`${open.length ? h`<section><h3>Thuộc một đơn đã có</h3><form class="inline" data-act="linkTx" data-id="${id}"><select name="order_id" aria-label="Đơn">${options(open.map(i => [i.o.id, i.o.type === type ? `${i.partner?.name} · ${i.o.code} · còn ${money(i.moneyLeft)}` : `Hoàn tiền · ${i.partner?.name} · ${i.o.code}`]))}</select><button class="btn">Gắn vào đơn</button></form></section>` : ''}
      ${who.length ? h`<section><h3>Là đơn ${type === 'sell' ? 'bán' : 'mua'} mới</h3><form class="inline" data-act="orderFromTx" data-id="${id}" data-amount="${Math.abs(t.amount)}"><select name="partner_id" data-act="fillQty" aria-label="Đối tác">${options(who.map(p => [p.id, p.name]))}</select>${numInput('qty', who[0].rate > 0 ? Math.floor(Math.abs(t.amount) / who[0].rate) : '', { ph: 'Số Robux' })}<button class="btn">Tạo đơn</button></form></section>` : ''}
      <section><h3>${t.amount > 0 ? 'Không phải tiền hàng' : 'Là khoản chi'}</h3><form data-act="classifyTx" data-id="${id}">
        <div class="grid2">${field('Loại', h`<select name="kind" data-act="pickKind">${options([['personal', 'Cá nhân'], ['business', 'Chi phí kinh doanh'], ['transfer', 'Chuyển giữa tài khoản của mình']])}</select>`)}
        ${field('Danh mục', h`<select name="category">${options(app.cats.personal.map(c => [c, c]))}</select>`)}</div>
        ${field('Lần sau tự nhận nếu nội dung có', h`<input name="remember" maxlength="80" placeholder="Ví dụ: GRABFOOD">`, 'Bỏ trống nếu chỉ xếp lần này')}
        <div class="btns end"><button class="btn main">Lưu</button></div></form></section>`}</div>`;
}
const newTxForm = () => h`<form class="dlg-body" data-act="addTx"><h2>Ghi giao dịch</h2>
  <div class="grid2">${field('Chiều', h`<select name="dir">${options([['out', 'Tiền ra'], ['in', 'Tiền vào']])}</select>`)}${field('Số tiền', numInput('amount', '', { required: true, ph: '500k' }))}
  ${field('Tài khoản', h`<select name="account">${options(app.data.accounts.map(a => [a.name, a.name]))}</select>`)}${field('Ngày giờ', h`<input type="datetime-local" name="date" value="${stamp().slice(0, 16).replace(' ', 'T')}">`)}</div>
  ${field('Nội dung', h`<input name="content" maxlength="300" placeholder="Mã đơn, tên khách, hoặc nội dung chi">`, 'Có mã đơn hoặc từ khoá của đối tác thì app tự khớp, giống lúc ngân hàng báo về')}
  <div class="btns end"><button type="button" class="btn" data-act="close">Đóng</button><button class="btn main">Lưu</button></div></form>`;

/* ---------- Excel ---------- */
function exportExcel() {
  const { data, calc } = app, [from, to] = span(), s = statement(data, { from, to, account: f.account, partner: f.partner, kind: f.kind });
  const H = a => a.map(v => ({ v, s: 'h' })), one = n => n == null ? '' : { v: Math.round(n * 10) / 10, s: 'p' };
  const text = ({ t, allocs }) => !t.kind ? 'Cần xử lý' : t.kind === 'order' ? allocs.map(a => { const i = calc.orders.get(a.order_id); return `${i.o.type === 'buy' ? 'Mua' : 'Bán'} ${i.partner?.name} ${i.o.code}`; }).join('; ') : [KIND[t.kind], t.category].filter(Boolean).join(': ');
  const od = [...calc.orders.values()].filter(i => i.o.status !== 'cancelled' && i.o.date.slice(0, 10) >= from && i.o.date.slice(0, 10) <= to && (!f.partner || i.o.partner_id === f.partner)).sort((a, b) => a.o.date < b.o.date ? -1 : 1);
  download(xlsx([
    { name: 'Sao kê', widths: [18, 24, 50, 34, 15, 15, 16], rows: [H([`Sao kê từ ${dmy(from)} đến ${dmy(to)}`]),
      ...(s.opening == null ? [] : [H(['Số dư đầu kỳ', '', '', '', '', '', s.opening])]), H(['Thời gian', 'Tài khoản', 'Nội dung', 'Thuộc về', 'Tiền vào', 'Tiền ra', 'Số dư']),
      ...s.list.map(r => [`${dmy(r.t.date)} ${hm(r.t.date)}`, r.t.account, r.t.content, text(r), r.t.amount > 0 ? r.t.amount : null, r.t.amount < 0 ? -r.t.amount : null, r.balance]), H(['Tổng', '', '', '', s.in, s.out, s.closing ?? ''])] },
    { name: 'Đơn và lãi', widths: [12, 12, 8, 22, 12, 10, 15, 15, 15, 15, 10, 12, 30], rows: [H(['Ngày', 'Mã', 'Loại', 'Đối tác', 'Số Robux', 'Rate', 'Thành tiền', 'Đã thu/trả', 'Vốn', 'Lãi', 'Margin %', 'Trạng thái', 'Ghi chú']),
      ...od.map(i => [dmy(i.o.date), i.o.code, i.o.type === 'buy' ? 'Mua' : 'Bán', i.partner?.name, i.o.qty, one(i.o.rate), i.due, i.paid, i.o.type === 'sell' ? i.cost : null, i.o.type === 'sell' ? i.profit : null, i.o.type === 'sell' ? one(i.margin) : null, i.done ? 'Xong' : i.active ? 'Đang chạy' : 'Mới', i.o.note])] },
    { name: 'Công nợ hiện tại', widths: [24, 14, 16, 16, 18, 18, 16], rows: [H(['Đối tác', 'Loại', 'Họ nợ mình', 'Mình nợ họ', 'Họ nợ hàng (R$)', 'Mình nợ hàng (R$)', 'Tổng lãi']),
      ...[...calc.people.values()].map(w => [w.p.name, w.p.kind === 'supplier' ? 'Nguồn' : 'Khách', w.moneyIn, w.moneyOut, w.goodsIn, w.goodsOut, w.p.kind === 'customer' ? w.profit : null])] },
  ]), `sao-ke-${from}-den-${to}.xlsx`);
  toast('Đã tải file Excel');
}

export const acts = {
  ledgerSet(d, el) {
    if (d.k === 'key' && el.value === 'custom') [f.from, f.to] = span();
    if ((d.k === 'from' || d.k === 'to') && !el.value) return;
    f[d.k] = d.k === 'partner' ? Number(el.value) : el.value; render();
  },
  openTx: d => openDialog(() => txDialog(Number(d.id))),
  newTx: () => openDialog(newTxForm),
  async addTx(d, fm) {
    const v = formData(fm), r = await doRun('addTx', { ...v, amount: Math.abs(v.amount) * (v.dir === 'out' ? -1 : 1) });
    if (r === undefined) return;
    closeDialog(); toast(r.did || 'Đã ghi. Chưa nhận ra là khoản gì, xem ở mục Cần xử lý');
  },
  pickKind(d, el) { const c = el.form.elements.category; c.closest('label').hidden = el.value === 'transfer'; c.innerHTML = String(h`${options((app.cats[el.value] || []).map(x => [x, x]))}`); },
  fillQty(d, el) { const p = app.data.partners.find(x => x.id === Number(el.value)); if (p?.rate > 0) showNum(el.form.elements.qty, Math.floor(Number(el.form.dataset.amount) / p.rate)); },
  async classifyTx(d, fm) { const r = await doRun('classifyTx', { id: d.id, ...formData(fm) }); if (r !== undefined) { closeDialog(); toast(r?.also ? `Đã xếp, kèm ${r.also} giao dịch cũ cùng từ khoá` : 'Đã xếp loại'); } },
  async linkTx(d, fm) { if (await doRun('linkTx', { id: d.id, ...formData(fm) }, 'Đã gắn vào đơn') !== undefined) closeDialog(); },
  async orderFromTx(d, fm) { if (await doRun('orderFromTx', { id: d.id, ...formData(fm) }, 'Đã tạo đơn') !== undefined) closeDialog(); },
  async unlinkTx(d) { if (await doRun('unlinkTx', { id: d.id }) !== undefined) openDialog(() => txDialog(Number(d.id))); },
  async removeTx(d) { if (await doRun('removeTx', { id: d.id }, 'Đã xoá') !== undefined) closeDialog(); },
  exportExcel, printPage: () => print(),
};
