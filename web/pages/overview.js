// Tổng quan: lãi, công nợ, việc cần làm.
import { app, doRun, openDialog, closeDialog, render } from '../app.js';
import { summary } from '../core.js';
import { dm, h, money, n0, options, pct, raw, rbx, short, signed, formData, dmy, hm } from '../ui.js';
import { profitChart } from '../chart.js';
import { RANGES, rangeOf } from './ledger.js';

let key = '30';
const inboxTx = d => d.txs.filter(t => !t.kind), inboxGoods = d => d.goods.filter(g => !g.order_id && !g.ignored);

function todos({ data, calc }) {
  const out = [], live = [...calc.orders.values()].filter(i => i.o.status !== 'cancelled').sort((a, b) => a.o.date < b.o.date ? -1 : 1);
  for (const t of inboxTx(data)) out.push(h`<li><button data-act="openTx" data-id="${t.id}"><b>${signed(t.amount)} chưa rõ của ai</b><span>${dm(t.date)} · ${t.content || 'không có nội dung'}</span></button></li>`);
  for (const g of inboxGoods(data)) out.push(h`<li><button data-act="openGoods" data-id="${g.id}"><b>${g.qty > 0 ? '+' : ''}${rbx(g.qty)} chưa rõ của ai</b><span>${dm(g.date)} · ${g.who} · ${g.note}</span></button></li>`);
  for (const i of live) if (i.growth?.next && i.o.growth_on === 'cost') out.push(h`<li><button data-act="openOrder" data-id="${i.o.id}"><b>Trả ${i.partner?.name} trước khi thêm lãi</b><span>Còn nợ ${money(i.growth.left)}. Từ ${dmy(i.growth.next.date)} cộng thêm ${money(i.growth.next.add)}</span></button></li>`);
  for (const i of live) if (i.o.type === 'sell' && i.owedGoods > 0) out.push(h`<li><button data-act="openOrder" data-id="${i.o.id}"><b>Giao ${rbx(i.owedGoods)} cho ${i.partner?.name}</b><span>Khách đã trả ${money(i.paid)} · ${dm(i.o.date)}</span></button></li>`);
  for (const i of live) if (i.o.type === 'sell' && i.owedMoney > 0) out.push(h`<li><button data-act="openOrder" data-id="${i.o.id}"><b>Thu ${money(i.owedMoney)} từ ${i.partner?.name}</b><span>Đã giao ${rbx(i.moved)} · ${dm(i.o.date)}</span></button></li>`);
  for (const i of live) if (i.o.type === 'buy' && i.owedGoods > 0) out.push(h`<li><button data-act="openOrder" data-id="${i.o.id}"><b>Lấy ${rbx(i.owedGoods)} từ ${i.partner?.name}</b><span>Mình đã trả ${money(i.paid)} · ${dm(i.o.date)}</span></button></li>`);
  if (calc.stock.short > 0) out.push(h`<li><button data-act="newOrder" data-type="buy"><b>Cần nhập thêm ${rbx(calc.stock.short)}</b><span>Đơn bán đã nhận nhiều hơn hàng nhập về</span></button></li>`);
  return out;
}
export const todoCount = a => inboxTx(a.data).length + inboxGoods(a.data).length;

export function view(a, width) {
  const { data, calc } = a, [from, to] = rangeOf(key), s = summary(data, calc, from, to), T = calc.totals, todo = todos(a);
  const cash = data.accounts.reduce((x, c) => x + c.opening, 0) + data.txs.reduce((x, t) => x + t.amount, 0), rb = a.be.sync.roblox;
  const debts = [...calc.people.values()].filter(w => w.moneyIn || w.moneyOut || w.goodsIn || w.goodsOut);
  if (!data.partners.length) return start();
  return h`<header class="top"><h1>Tổng quan</h1><div class="btns"><button class="btn" data-act="newTx">Ghi giao dịch</button><button class="btn" data-act="newOrder" data-type="buy">Nhập hàng</button><button class="btn main" data-act="newOrder" data-type="sell">Bán hàng</button></div></header>
    <div class="filters"><div class="tabs">${RANGES.map(([k, t]) => h`<button data-act="overviewRange" data-k="${k}" ${k === key ? raw('aria-pressed="true"') : ''}>${t}</button>`)}</div></div>
    <section class="hero"><div class="lead"><p>Lãi gộp</p><strong>${money(s.gross)}</strong><p class="mute">${s.count} đơn bán · đã chốt ${money(s.locked)}${s.unknown ? ` · ${s.unknown} đơn chưa rõ vốn` : ''}</p></div>
      <dl class="tiles"><div><dt>Doanh thu</dt><dd>${money(s.revenue)}</dd></div><div><dt>Margin</dt><dd>${pct(s.margin)}</dd></div><div><dt>Chi phí kinh doanh</dt><dd>${money(s.business)}</dd></div><div><dt>Lãi sau chi phí</dt><dd>${money(s.net)}</dd></div></dl></section>
    <div class="cols main-cols"><section class="card"><h2>Lãi gộp theo ngày</h2>${profitChart(s.days, Math.min(width, 1180) > 860 ? Math.min(width, 1180) * .62 - 60 : width - 34)}</section>
      <section class="card"><h2>Việc cần làm</h2>${todo.length ? h`<ul class="todo">${todo.slice(0, 7)}</ul>${todo.length > 7 ? h`<details class="table-view"><summary>Còn ${todo.length - 7} việc nữa</summary><ul class="todo">${todo.slice(7)}</ul></details>` : ''}` : h`<p class="mute pad">Không còn việc nào. Tiền và hàng đều khớp.</p>`}</section></div>
    <section class="card"><h2>Ngay lúc này</h2><dl class="tiles"><div><dt>Tiền trong tài khoản</dt><dd>${money(cash)}</dd></div>
      <div><dt>Robux còn bán được</dt><dd>${n0(calc.stock.free)}</dd><small>vốn ${money(calc.stock.value)}</small></div>
      <div><dt>Robux đang cầm theo sổ</dt><dd>${n0(calc.stock.onHand)}</dd>${rb.on && rb.ok ? h`<small>trên Roblox: ${n0((rb.robux || 0) + (rb.groupRobux || 0))}</small>` : ''}</div>
      <div><dt>Khách nợ mình</dt><dd>${money(T.receivable)}</dd></div><div><dt>Mình nợ nguồn</dt><dd>${money(T.payable)}</dd></div></dl></section>
    ${debts.length ? h`<section class="card"><h2>Công nợ</h2><div class="scroll"><table class="rows"><thead><tr><th>Đối tác</th><th class="r">Họ nợ tiền</th><th class="r">Mình nợ tiền</th><th class="r">Họ nợ hàng</th><th class="r">Mình nợ hàng</th></tr></thead><tbody>
      ${debts.map(w => h`<tr data-act="partnerLedger" data-id="${w.p.id}"><td class="nw"><button class="link strong" data-act="partnerLedger" data-id="${w.p.id}">${w.p.name}</button></td>${[w.moneyIn, w.moneyOut].map(n => h`<td class="r">${n ? money(n) : ''}</td>`)}${[w.goodsIn, w.goodsOut].map(n => h`<td class="r">${n ? rbx(n) : ''}</td>`)}</tr>`)}</tbody></table></div></section>` : ''}`;
}
const start = () => h`<header class="top"><h1>Bắt đầu</h1></header><ol class="start">
  <li><b>Thêm nguồn hàng</b><p>Tên, rate mua vào, từ khoá trong nội dung chuyển khoản. Nguồn tính lãi kép thì chọn luôn ở đây.</p><button class="btn main" data-act="editPartner" data-kind="supplier">Thêm nguồn hàng</button></li>
  <li><b>Thêm khách</b><p>Mỗi khách một rate riêng, app tự điền khi tạo đơn.</p><button class="btn" data-act="editPartner" data-kind="customer">Thêm khách</button></li>
  <li><b>${app.be.kind === 'pc' ? 'Kết nối ngân hàng và Roblox' : 'Điền tài khoản nhận tiền'}</b><p>${app.be.kind === 'pc' ? 'Để giao dịch tự chạy về. Chưa có thì vẫn ghi tay được.' : 'Để tạo mã QR chuyển khoản kèm mã đơn.'}</p><a class="btn" href="#/cai-dat">Tới Cài đặt</a></li></ol>`;

function goodsDialog(id) {
  const g = app.data.goods.find(x => x.id === id);
  if (!g) return null;
  const type = g.qty < 0 ? 'sell' : 'buy', open = [...app.calc.orders.values()].filter(i => i.o.type === type && i.o.status !== 'cancelled' && i.goodsLeft > 0);
  return h`<div class="dlg-body"><div class="dlg-head"><div><h2>${g.qty > 0 ? '+' : ''}${rbx(g.qty)}</h2><p class="mute">${dmy(g.date)} ${hm(g.date)}</p></div><button class="x" data-act="close" aria-label="Đóng">✕</button></div>
    <p class="note">${g.who} · ${g.note}</p>
    ${open.length ? h`<section><h3>Thuộc đơn</h3><form class="inline" data-act="linkGoods" data-id="${id}"><select name="order_id" aria-label="Đơn">${options(open.map(i => [i.o.id, `${i.partner?.name} · ${i.o.code} · còn ${rbx(i.goodsLeft)}`]))}</select><button class="btn main">Gắn vào đơn</button></form></section>` : h`<p>Không có đơn ${type === 'sell' ? 'bán' : 'mua'} nào đang chờ hàng.</p>`}
    <p class="mute">Lần sau muốn tự khớp thì điền tên Roblox “${g.who}” vào đối tác tương ứng.</p>
    <div class="btns end"><button class="btn" data-act="ignoreGoods" data-id="${id}">Không phải hàng buôn, bỏ qua</button></div></div>`;
}
export const acts = {
  overviewRange(d) { key = d.k; render(); },
  openGoods: d => openDialog(() => goodsDialog(Number(d.id))),
  async linkGoods(d, fm) { if (await doRun('linkGoods', { id: d.id, ...formData(fm) }, 'Đã gắn vào đơn') !== undefined) closeDialog(); },
  async ignoreGoods(d) { if (await doRun('ignoreGoods', { id: d.id }, 'Đã bỏ qua') !== undefined) closeDialog(); },
};
