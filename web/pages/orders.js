// Đơn mua / bán: danh sách, form tạo đơn, hộp chi tiết.
import { app, closeDialog, doRun, openDialog, render } from '../app.js';
import { compound, compute, spendOf, stamp, vietqr, addDays } from '../core.js';
import { $, copy, dealTag, dm, dmy, empty, field, formData, h, hm, money, n0, numInput, options, pct, pill, profitCell, raw, rate, rbx, readNum, showNum, signed, statePill } from '../ui.js';
import { bankName } from '../banks.js';
import qrcode from '../lib/qrcode.mjs';

const f = { tab: 'all', q: '', limit: 100 };
const TABS = [['all', 'Tất cả'], ['sell', 'Bán'], ['buy', 'Mua'], ['money', 'Chờ tiền'], ['goods', 'Chờ hàng'], ['cancelled', 'Đã huỷ']];
const pass = (i, tab) => tab === 'cancelled' ? i.o.status === 'cancelled' : i.o.status !== 'cancelled'
  && (tab === 'all' || i.o.type === tab || (tab === 'money' && i.moneyLeft > 0) || (tab === 'goods' && i.goodsLeft > 0));

export function view({ calc }) {
  const all = [...calc.orders.values()].sort((a, b) => a.o.date < b.o.date ? 1 : a.o.date > b.o.date ? -1 : b.o.id - a.o.id);
  const q = f.q.toLowerCase();
  const list = all.filter(i => pass(i, f.tab) && (!q || `${i.o.code} ${i.partner?.name} ${i.o.note}`.toLowerCase().includes(q)));
  return h`<header class="top"><h1>Đơn mua bán</h1><div class="btns">
      <button class="btn" data-act="newOrder" data-type="buy">Nhập hàng</button><button class="btn main" data-act="newOrder" data-type="sell">Bán hàng</button></div></header>
    <div class="filters"><div class="tabs">${TABS.map(([k, t]) => h`<button data-act="orderTab" data-k="${k}" ${k === f.tab ? raw('aria-pressed="true"') : ''}>${t}</button>`)}</div>
      <input type="search" data-act="orderSearch" placeholder="Tìm mã, tên, ghi chú" value="${f.q}" aria-label="Tìm đơn"></div>
    ${list.length ? table(list.slice(0, f.limit)) : all.length ? empty('Không có đơn nào khớp', 'Thử đổi bộ lọc hoặc từ khoá.')
      : empty('Chưa có đơn nào', 'Thêm nguồn hàng và khách ở trang Đối tác trước, rồi tạo đơn đầu tiên.', h`<a class="btn" href="#/doi-tac">Tới trang Đối tác</a>`)}
    ${list.length > f.limit && h`<button class="btn" data-act="orderMore">Xem thêm ${list.length - f.limit} đơn</button>`}`;
}

export const table = list => h`<div class="scroll"><table class="rows"><thead><tr><th>Ngày</th><th>Đơn</th><th class="r">Số Robux</th><th class="r">Rate</th><th class="r">Thành tiền</th><th>Tiền</th><th>Hàng</th><th class="r">Lãi</th><th class="r">Margin</th></tr></thead><tbody>
  ${list.map(i => h`<tr data-act="openOrder" data-id="${i.o.id}" class="${i.o.status === 'cancelled' ? 'dead' : ''}">
    <td class="nw">${dm(i.o.date)}</td>
    <td><button class="link strong" data-act="openOrder" data-id="${i.o.id}">${i.o.type === 'buy' ? 'Mua của' : 'Bán cho'} ${i.partner?.name}</button><small>${i.o.code}${dealTag(i) && ` · ${dealTag(i)}`}${i.growth ? ' · Lãi kép' : ''}</small></td>
    <td class="r">${n0(i.o.qty)}</td><td class="r">${rate(i.o.rate)}</td><td class="r">${n0(i.o.type === 'buy' ? i.due : i.o.total)}</td>
    <td>${statePill(i, 'money')}</td><td>${statePill(i, 'goods')}</td>
    <td class="r">${i.o.type === 'sell' && i.o.status !== 'cancelled' ? profitCell(i) : ''}</td><td class="r">${i.o.type === 'sell' && i.o.status !== 'cancelled' ? pct(i.margin) : ''}</td></tr>`)}</tbody></table></div>`;

/* ---------- Form tạo / sửa ---------- */
function form(o, isNew) {
  const buy = o.type === 'buy', who = app.data.partners.filter(p => p.kind === (buy ? 'supplier' : 'customer') && (!p.archived || p.id === o.partner_id));
  const lots = app.calc.lots.filter(l => l.left > 0 || l.o.id === o.lot_id);
  if (!who.length) return h`<div class="dlg-body">${empty(buy ? 'Chưa có nguồn hàng nào' : 'Chưa có khách nào', 'Thêm một người kèm rate của họ, lần sau app tự điền.', h`<button class="btn main" data-act="editPartner" data-kind="${buy ? 'supplier' : 'customer'}">Thêm ${buy ? 'nguồn hàng' : 'khách'}</button>`)}<button class="btn" data-act="close">Đóng</button></div>`;
  return h`<form data-act="saveOrder" data-id="${o.id || ''}" data-type="${o.type}" class="dlg-body">
    <h2>${isNew ? (buy ? 'Nhập hàng' : 'Bán hàng') : `Sửa đơn ${o.code}`}</h2>
    <div class="grid2">
      ${field(buy ? 'Nguồn hàng' : 'Khách', h`<select name="partner_id" data-act="orderPartner">${options(who.map(p => [p.id, p.name]), o.partner_id)}</select>`)}
      ${field('Ngày giờ', h`<input type="datetime-local" name="date" value="${(o.date || stamp()).slice(0, 16).replace(' ', 'T')}">`)}
      ${field(buy ? 'Số Robux nhận về' : 'Số Robux khách nhận', numInput('qty', o.qty, { ph: '10.000' }))}
      ${field('Rate (đ cho 1 R$)', numInput('rate', o.rate, { dec: true, ph: '125' }))}
      ${field('Thành tiền', numInput('total', o.total, { ph: '1.250.000, 500k, 1tr2' }), 'Bỏ trống số Robux rồi nhập tiền, app tự chia theo rate')}
      ${buy ? '' : field('Cách giao', h`<select name="fee_pct">${options([[0, 'Group payout / chuyển thẳng (0%)'], [30, 'Gamepass, mình chịu phí 30%'], ...(o.fee_pct && o.fee_pct !== 30 ? [[o.fee_pct, `Phí ${o.fee_pct}%`]] : [])], o.fee_pct || 0)}</select>`)}
    </div>
    ${buy ? growthFields(o) : lots.length > 1 ? field('Lấy vốn từ lô', h`<select name="lot_id">${options([['', 'Tự động: hàng nhập trước bán trước'], ...lots.map(l => [l.o.id, `${dm(l.o.date)} · ${l.partner?.name} · còn ${n0(l.left)} R$ · vốn ${rate(l.unit)}`])], o.lot_id)}</select>`) : ''}
    ${field('Ghi chú', h`<input name="note" maxlength="300" value="${o.note || ''}">`)}
    <div id="preview" class="preview"></div>
    <div class="btns end"><button type="button" class="btn" data-act="close">Đóng</button><button class="btn main">${isNew ? 'Tạo đơn' : 'Lưu'}</button></div></form>`;
}
/** Ô cài lãi kép, dùng chung cho đơn mua và trang Đối tác. */
export const growthFields = o => h`<fieldset><legend>Kiểu tính vốn</legend>
  <select name="growth_on" data-act="growthMode">${options([['', 'Rate cố định'], ['cost', 'Lãi kép: tiền chưa trả tăng dần'], ['qty', 'Lãi kép: hàng chưa nhận tăng dần']], o.growth_on || '')}</select>
  <div class="grid2" data-growth ${o.growth_on ? '' : raw('hidden')}>${field('Mỗi kỳ cộng (%)', numInput('growth_pct', o.growth_pct || '', { dec: true, ph: '1,5' }))}${field('Một kỳ là mấy ngày', numInput('growth_days', o.growth_days || '', { ph: '1' }))}</div></fieldset>`;

function wireForm(d, o) {
  const fm = $('form', d); if (!fm) return;
  const { qty, rate: rt, total } = fm.elements;
  let qtyTyped = !!o.qty;
  const calc = () => {
    const v = formData(fm), box = $('#preview', d);
    if (!(v.qty > 0) || !(v.total > 0)) { box.innerHTML = ''; return; }
    const temp = { id: o.id || 1e15, code: '—', auto: 0, status: 'open', note: '', ...v, partner_id: Number(v.partner_id), type: o.type, rate: v.total / v.qty, date: (v.date || stamp()).replace('T', ' '), fee_pct: Number(v.fee_pct) || 0, lot_id: Number(v.lot_id) || null, growth_on: v.growth_on || null, growth_pct: v.growth_pct || 0, growth_days: v.growth_days || 0 };
    if (o.type === 'sell') {
      const i = compute({ ...app.data, orders: [...app.data.orders.filter(x => x.id !== o.id), temp] }).orders.get(temp.id);
      box.innerHTML = h`<dl><div><dt>Vốn</dt><dd>${money(i.cost)}</dd></div><div><dt>Lãi</dt><dd>${profitCell(i)}</dd></div><div><dt>Margin</dt><dd>${pct(i.margin)}</dd></div>${temp.fee_pct > 0 && h`<div><dt>Robux bỏ ra</dt><dd>${rbx(i.need)}</dd></div>`}</dl>
        ${i.short > 0 && h`<p class="warn">Kho thiếu ${rbx(i.short)} cho đơn này, phần thiếu đang tạm tính theo giá lô gần nhất.</p>`}`;
    } else if (temp.growth_on && temp.growth_pct > 0 && temp.growth_days > 0) {
      const base = temp.growth_on === 'cost' ? v.total : v.qty, unit = temp.growth_on === 'cost' ? money : rbx;
      const at = [1, 3, 5, 10].map(k => k * temp.growth_days);
      box.innerHTML = h`<p>${temp.growth_on === 'cost' ? 'Nếu chưa trả đồng nào, tiền phải trả sẽ là:' : 'Nếu chưa lấy hàng, số Robux được nhận sẽ là:'}</p><dl>${at.map(n => h`<div><dt>Sau ${n} ngày</dt><dd>${unit(compound({ base, pct: temp.growth_pct, every: temp.growth_days, start: temp.date, now: addDays(temp.date, n) }).total)}</dd></div>`)}</dl>`;
    } else box.innerHTML = '';
  };
  fm.addEventListener('input', e => {
    const q = readNum(qty), r = readNum(rt), t = readNum(total);
    if (e.target === qty) { qtyTyped = qty.value.trim() !== ''; if (q > 0 && r > 0) showNum(total, Math.round(q * r)); }
    if (e.target === rt && r > 0) { if (qtyTyped && q > 0) showNum(total, Math.round(q * r)); else if (t > 0) showNum(qty, Math.floor(t / r)); }
    if (e.target === total && t > 0) { if (qtyTyped && q > 0) showNum(rt, t / q); else if (r > 0) showNum(qty, Math.floor(t / r)); }
    calc();
  });
  fm.recalc = calc;
  calc();
}

/* ---------- Hộp chi tiết ---------- */
function qrBlock(i) {
  if (!(i.moneyLeft > 0) || i.o.status === 'cancelled') return '';
  const sell = i.o.type === 'sell', s = { ...app.data.settings };
  const bin = sell ? s.my_bank_bin : i.partner?.bank_bin, acc = sell ? s.my_bank_acc : i.partner?.bank_acc;
  const amount = Math.round(i.moneyLeft);
  let img = '';
  if (bin && acc) {
    const q = qrcode(0, 'M'); q.addData(vietqr({ bin, acc, amount, content: i.o.code })); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4},${y + 4}h1v1h-1z`;
    img = h`<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="Mã VietQR"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }
  return h`<section class="pay"><h3>${sell ? 'Gửi khách chuyển khoản' : 'Chuyển tiền cho nguồn'}</h3>
    ${img || h`<p class="mute">Muốn có mã QR thì điền số tài khoản ${sell ? h`của bạn ở <a href="#/cai-dat">Cài đặt</a>` : h`của nguồn này ở <a href="#/doi-tac">Đối tác</a>`}.</p>`}
    <dl class="kv"><dt>Nội dung CK</dt><dd><code>${i.o.code}</code></dd><dt>Số tiền</dt><dd>${money(amount)}</dd>${bin && acc && h`<dt>Tài khoản</dt><dd>${bankName(bin)} ${acc}</dd>`}</dl>
    <div class="btns"><button class="btn" data-act="copyText" data-text="${i.o.code}">Chép mã</button>${sell && bin && acc && h`<button class="btn" data-act="copyText" data-text="${`Chuyển ${money(amount)}\n${bankName(bin)} ${acc}${s.my_bank_name ? ' - ' + s.my_bank_name : ''}\nNội dung: ${i.o.code}`}">Chép tin nhắn</button>`}</div></section>`;
}
function detail(id) {
  const i = app.calc.orders.get(id);
  if (!i) return null;
  const { o } = i, sell = o.type === 'sell', off = o.status === 'cancelled', acc = app.data.accounts;
  const bar = (v, t) => h`<div class="meter"><span style="width:${Math.max(0, Math.min(100, t ? v / t * 100 : 100))}%"></span></div>`;
  return h`<div class="dlg-body wide"><div class="dlg-head"><div><h2>${sell ? 'Bán cho' : 'Mua của'} ${i.partner?.name}</h2>
      <p class="mute">${o.code} · ${dmy(o.date)} ${hm(o.date)} · ${rbx(o.qty)} × ${rate(o.rate)}${o.auto ? ' · máy tự tạo' : ''}${off ? ' · đã huỷ' : ''}</p></div><button class="x" data-act="close" aria-label="Đóng">✕</button></div>
    ${o.note && h`<p class="note">${o.note}</p>`}
    ${sell && !off && h`<dl class="big"><div><dt>Lãi</dt><dd>${profitCell(i)}</dd></div><div><dt>Margin</dt><dd>${pct(i.margin)}</dd></div><div><dt>Thu về</dt><dd>${money(o.total)}</dd></div><div><dt>Vốn</dt><dd>${money(i.cost)}</dd></div></dl>
      <p class="mute">${i.locked ? 'Đã chốt: tiền đủ, hàng đủ, vốn không đổi nữa.' : `Tạm tính: ${[i.moneyLeft > 0 && 'chưa thu đủ tiền', i.goodsLeft > 0 && 'chưa giao đủ hàng', i.short > 0 && `kho thiếu ${rbx(i.short)}`, i.done && !i.short && 'lô hàng gốc còn đang chạy lãi kép'].filter(Boolean).join(', ')}.`}</p>`}
    <div class="cols"><div>
      <section><h3>Tiền ${statePill(i, 'money')}</h3>${bar(i.paid, i.due)}<p>${sell ? 'Đã thu' : 'Đã trả'} <b>${money(i.paid)}</b> / ${money(i.due)}${i.moneyLeft > 0 ? ` · còn ${money(i.moneyLeft)}` : ''}</p>
        ${i.pays.map(a => h`<div class="line"><span>${dm(a.date)} ${hm(a.date)}</span><b>${money(a.amount)}</b><button class="link" data-act="unlinkPay" data-tx="${a.tx_id}">Gỡ</button></div>`)}
        ${!off && i.moneyLeft > 0 && h`<form class="inline" data-act="payOrder" data-id="${o.id}">${numInput('amount', Math.round(i.moneyLeft))}<select name="account" aria-label="Tài khoản">${options(acc.map(a => [a.name, a.name]))}</select><button class="btn">${sell ? 'Đã nhận tiền' : 'Đã trả tiền'}</button></form>`}</section>
      <section><h3>Hàng ${statePill(i, 'goods')}</h3>${bar(i.moved, i.need)}<p>${sell ? 'Đã giao' : 'Đã nhận'} <b>${rbx(i.moved)}</b> / ${rbx(i.need)}${o.fee_pct > 0 ? ` (khách nhận ${rbx(o.qty)} sau phí ${o.fee_pct}%)` : ''}</p>
        ${i.moves.map(g => h`<div class="line"><span>${dm(g.date)} ${hm(g.date)} · ${g.note}</span><b>${rbx(Math.abs(g.qty))}</b><button class="link" data-act="unlinkMove" data-id="${g.id}">Gỡ</button></div>`)}
        ${!off && i.goodsLeft > 0 && h`<form class="inline" data-act="moveGoods" data-id="${o.id}">${numInput('qty', i.goodsLeft)}<button class="btn">${sell ? 'Đã giao hàng' : 'Đã nhận hàng'}</button></form>`}</section>
      ${sell && i.from?.length ? h`<section><h3>Vốn lấy từ</h3><table><tbody>${i.from.map(l => h`<tr><td><button class="link" data-act="openOrder" data-id="${l.order_id}">${l.code}</button></td><td class="r">${n0(l.qty)} × ${rate(l.unit)}</td><td class="r">${money(l.cost)}</td></tr>`)}</tbody></table></section>` : ''}
      ${i.growth && h`<section><h3>Lãi kép ${o.growth_pct.toLocaleString('vi-VN')}% mỗi ${o.growth_days} ngày</h3>
        <p>${o.growth_on === 'cost' ? `Lãi đã cộng: ${money(i.growth.interest)}. Vốn thực tế ${rate(i.due / i.need)} đ / 1 R$.` : `Hàng được cộng thêm: ${rbx(i.growth.interest)}. Vốn thực tế ${rate(i.due / i.need)} đ / 1 R$.`}</p>
        ${i.growth.next && h`<p class="${o.growth_on === 'cost' ? 'warn' : 'mute'}">${o.growth_on === 'cost' ? `Trả hết trước ngày ${dmy(i.growth.next.date)} thì khỏi bị cộng thêm ${money(i.growth.next.add)}.` : `Ngày ${dmy(i.growth.next.date)} được cộng thêm ${rbx(i.growth.next.add)} nếu chưa lấy hàng.`}</p>`}
        ${i.growth.steps.length ? h`<details class="table-view"><summary>Từng kỳ</summary><table><thead><tr><th>Ngày</th><th class="r">Trước</th><th class="r">Cộng</th><th class="r">Sau</th></tr></thead><tbody>${i.growth.steps.map(s => h`<tr><td>${dmy(s.date)}</td><td class="r">${n0(s.before)}</td><td class="r">${n0(s.add)}</td><td class="r">${n0(s.after)}</td></tr>`)}</tbody></table></details>` : ''}</section>`}
    </div>${qrBlock(i)}</div>
    <div class="btns end"><button class="btn" data-act="cancelOrder" data-id="${o.id}">${off ? 'Mở lại đơn' : 'Huỷ đơn'}</button>${!off && h`<button class="btn" data-act="editOrder" data-id="${o.id}">Sửa đơn</button>`}</div></div>`;
}
export const openOrder = id => openDialog(() => detail(id), { live: true });

export function newOrder(type, preset = {}) {
  const p = app.data.partners.find(x => x.id === preset.partner_id) || app.data.partners.find(x => x.kind === (type === 'buy' ? 'supplier' : 'customer') && !x.archived);
  const o = { type, partner_id: p?.id, rate: p?.rate || '', growth_on: p?.growth_on, growth_pct: p?.growth_pct, growth_days: p?.growth_days, ...preset };
  openDialog(() => form(o, true), { ready: d => wireForm(d, o) });
}

let searchTimer;
export const acts = {
  orderTab(d) { f.tab = d.k; f.limit = 100; render(); },
  orderMore() { f.limit += 200; render(); },
  orderSearch(d, el) { clearTimeout(searchTimer); f.q = el.value.trim(); render(); },
  openOrder: d => openOrder(Number(d.id)),
  newOrder: d => newOrder(d.type, d.partner ? { partner_id: Number(d.partner) } : {}),
  editOrder(d) { const o = app.calc.orders.get(Number(d.id)).o; openDialog(() => form(o, false), { ready: el => wireForm(el, o) }); },
  orderPartner(d, el) {
    const p = app.data.partners.find(x => x.id === Number(el.value)), fm = el.form;
    if (!p) return;
    if (p.rate > 0) { showNum(fm.elements.rate, p.rate); fm.elements.rate.dispatchEvent(new Event('input', { bubbles: true })); }
    if (fm.elements.growth_on) { fm.elements.growth_on.value = p.growth_on || ''; showNum(fm.elements.growth_pct, p.growth_pct || NaN); showNum(fm.elements.growth_days, p.growth_days || NaN); acts.growthMode(null, fm.elements.growth_on); }
    fm.recalc?.();
  },
  growthMode(d, el) { $('[data-growth]', el.form).hidden = !el.value; el.form.recalc?.(); },
  async saveOrder(d, fm) {
    const id = await doRun('saveOrder', { ...formData(fm), id: d.id ? Number(d.id) : undefined, type: d.type });
    if (id !== undefined) openOrder(id);
  },
  cancelOrder: d => doRun('cancelOrder', { id: d.id }),
  payOrder: (d, fm) => doRun('payOrder', { order_id: d.id, ...formData(fm) }, 'Đã ghi tiền'),
  moveGoods: (d, fm) => doRun('moveGoods', { order_id: d.id, ...formData(fm) }, 'Đã ghi hàng'),
  unlinkPay(d) { const t = app.data.txs.find(x => x.id === Number(d.tx)); return doRun(t.source === 'manual' && t.content.endsWith('(ghi tay)') ? 'removeTx' : 'unlinkTx', { id: d.tx }, 'Đã gỡ khoản tiền'); },
  unlinkMove: d => doRun('unlinkGoods', { id: d.id }, 'Đã gỡ lượt hàng'),
  copyText: d => copy(d.text),
};
