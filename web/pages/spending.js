// Chi tiêu cá nhân, tách hẳn khỏi tiền buôn.
import { app, render } from '../app.js';
import { addDays, stamp } from '../core.js';
import { dmy, empty, h, money, n0, pct, signed } from '../ui.js';

let month = '';
export function view({ data }) {
  month ||= stamp().slice(0, 7);
  const inMonth = m => data.txs.filter(t => t.kind === 'personal' && t.date.startsWith(m));
  const prev = addDays(month + '-01', -1).slice(0, 7), list = inMonth(month).sort((a, b) => a.date < b.date ? 1 : -1);
  const out = l => l.reduce((s, t) => s + (t.amount < 0 ? -t.amount : 0), 0), total = out(list), before = out(inMonth(prev));
  const cats = new Map();
  for (const t of list) if (t.amount < 0) cats.set(t.category || 'Khác', (cats.get(t.category || 'Khác') || 0) - t.amount);
  const rows = [...cats].sort((a, b) => b[1] - a[1]), max = rows[0]?.[1] || 1;
  const label = m => `tháng ${Number(m.slice(5))}/${m.slice(0, 4)}`;
  return h`<header class="top"><h1>Chi tiêu cá nhân</h1><div class="btns"><button class="btn main" data-act="newTx">Ghi khoản chi</button></div></header>
    <div class="filters"><input type="month" data-act="spendMonth" value="${month}" aria-label="Tháng"></div>
    <section class="hero"><div class="lead"><p>Đã chi ${label(month)}</p><strong>${money(total)}</strong><p class="mute">${before ? `${total >= before ? 'Nhiều' : 'Ít'} hơn ${money(Math.abs(total - before))} so với ${label(prev)}` : `Không có số liệu ${label(prev)}`}</p></div></section>
    ${list.length ? h`<section class="card"><h2>Theo danh mục</h2><div class="hbars">${rows.map(([c, v]) => h`<div data-tip="${c}\n${money(v)}\n${pct(v / total * 100)} tổng chi" tabindex="0"><span>${c}</span><div><i style="width:${v / max * 100}%"></i><b>${n0(v)}</b></div></div>`)}</div></section>
    <section class="card"><h2>Từng khoản</h2><div class="scroll"><table class="rows"><thead><tr><th>Ngày</th><th>Nội dung</th><th>Danh mục</th><th class="r">Số tiền</th></tr></thead><tbody>${list.map(t => h`<tr data-act="openTx" data-id="${t.id}"><td class="nw">${dmy(t.date)}</td><td><button class="link plain" data-act="openTx" data-id="${t.id}">${t.content}</button><small>${t.account}</small></td><td>${t.category}</td><td class="r nw ${t.amount > 0 ? 'pos' : ''}">${signed(t.amount)}</td></tr>`)}</tbody></table></div></section>`
      : empty(`Chưa có khoản nào trong ${label(month)}`, 'Giao dịch xếp loại “Cá nhân” sẽ hiện ở đây và không tính vào lãi buôn bán.')}`;
}
export const acts = { spendMonth(d, el) { if (el.value) { month = el.value; render(); } } };
