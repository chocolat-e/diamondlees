// Nguồn hàng và khách, mỗi người một rate.
import { app, closeDialog, doRun, openDialog } from '../app.js';
import { empty, field, formData, h, money, numInput, options, raw, rate, rbx } from '../ui.js';
import { BANKS } from '../banks.js';
import { growthFields } from './orders.js';
import { setLedger } from './ledger.js';

export function view({ data, calc }) {
  const block = (kind, title, add, hint) => {
    const list = [...calc.people.values()].filter(w => w.p.kind === kind).sort((a, b) => a.p.archived - b.p.archived || b.volume - a.volume);
    return h`<section class="card"><div class="card-head"><h2>${title}</h2><button class="btn" data-act="editPartner" data-kind="${kind}">${add}</button></div>
      ${list.length ? h`<div class="scroll"><table class="rows"><thead><tr><th>Tên</th><th class="r">Rate</th><th>Từ khoá CK</th><th>Tên Roblox</th><th class="r">Đã giao dịch</th><th class="r">${kind === 'customer' ? 'Lãi' : 'Mình còn nợ'}</th><th></th></tr></thead><tbody>
        ${list.map(({ p, volume, count, profit, moneyOut }) => h`<tr class="${p.archived ? 'dead' : ''}"><td class="nw"><button class="link strong" data-act="editPartner" data-id="${p.id}">${p.name}</button>${p.growth_on || p.archived ? h`<small>${p.archived ? 'Đang ẩn' : `Lãi kép ${rate(p.growth_pct)}% mỗi ${p.growth_days} ngày`}</small>` : ''}</td>
          <td class="r">${p.rate ? rate(p.rate) : '—'}</td><td>${p.keyword}</td><td>${p.roblox}</td><td class="r">${money(volume)}<small>${count} đơn</small></td><td class="r">${kind === 'customer' ? money(profit) : money(moneyOut)}</td>
          <td class="r nw"><button class="link" data-act="partnerLedger" data-id="${p.id}">Sao kê</button></td></tr>`)}</tbody></table></div>` : empty('Chưa có ai', hint)}</section>`;
  };
  return h`<header class="top"><h1>Đối tác</h1></header>${block('supplier', 'Nguồn hàng', 'Thêm nguồn hàng', 'Thêm người bạn hay lấy hàng, kèm rate mua vào.')}${block('customer', 'Khách', 'Thêm khách', 'Thêm khách kèm rate bán riêng của từng người.')}`;
}
function form(p) {
  const sup = p.kind === 'supplier';
  return h`<form class="dlg-body" data-act="savePartner" data-id="${p.id || ''}" data-kind="${p.kind}"><h2>${p.id ? p.name : sup ? 'Thêm nguồn hàng' : 'Thêm khách'}</h2>
    <div class="grid2">${field('Tên', h`<input name="name" required maxlength="80" value="${p.name || ''}">`)}
      ${field(sup ? 'Rate mua vào (đ cho 1 R$)' : 'Rate bán ra (đ cho 1 R$)', numInput('rate', p.rate || '', { dec: true, ph: sup ? '102' : '125' }))}
      ${field('Từ khoá trong nội dung CK', h`<input name="keyword" maxlength="300" value="${p.keyword || ''}" placeholder="${sup ? 'Ví dụ: NGUON1, tên chủ TK' : 'Ví dụ: tên chủ TK của khách'}">`, sup ? 'Bạn chuyển tiền có chữ này là app tự ghi đơn mua' : 'Tiền vào có chữ này là app tự ghi đơn bán')}
      ${field('Tên Roblox', h`<input name="roblox" maxlength="120" value="${p.roblox || ''}" placeholder="username">`, 'Để tự khớp lúc Robux chạy vào hoặc ra')}
      ${sup ? h`${field('Ngân hàng', h`<select name="bank_bin">${options([['', 'Chưa chọn'], ...BANKS], p.bank_bin)}</select>`)}${field('Số tài khoản', h`<input name="bank_acc" maxlength="30" value="${p.bank_acc || ''}">`, 'Để hiện QR trả tiền kèm mã đơn')}` : ''}</div>
    ${sup ? growthFields(p) : ''}${field('Ghi chú', h`<input name="note" maxlength="300" value="${p.note || ''}">`)}
    <div class="btns end">${p.id && h`<button type="button" class="btn" data-act="removePartner" data-id="${p.id}">${p.archived ? 'Hiện lại' : app.data.orders.some(o => o.partner_id === p.id) ? 'Ẩn đi' : 'Xoá'}</button>`}<button type="button" class="btn" data-act="close">Đóng</button><button class="btn main">Lưu</button></div></form>`;
}
export const acts = {
  editPartner(d) { const p = d.id ? app.data.partners.find(x => x.id === Number(d.id)) : { kind: d.kind }; openDialog(() => form(p)); },
  async savePartner(d, fm) { if (await doRun('savePartner', { ...formData(fm), id: d.id ? Number(d.id) : undefined, kind: d.kind }, 'Đã lưu') !== undefined) closeDialog(); },
  async removePartner(d) { if (await doRun('removePartner', { id: d.id }) !== undefined) closeDialog(); },
  partnerLedger(d) { setLedger({ partner: Number(d.id), key: '30' }); location.hash = '#/sao-ke'; },
};
