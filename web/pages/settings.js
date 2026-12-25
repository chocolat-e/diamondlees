import { app, closeDialog, doRun, openDialog, refresh } from '../app.js';
import { addDays, stamp } from '../core.js';
import { download, field, formData, h, money, n0, numInput, options, raw, toast } from '../ui.js';
import { BANKS } from '../banks.js';
import { DEFAULTS } from '../store.js';
import { KIND } from './ledger.js';

let incoming = null; // file sao lưu đang chờ xác nhận
const today = () => stamp().slice(0, 10);

function connections(be) {
  if (be.kind === 'web') return h`<section class="card"><h2>Tự kéo giao dịch</h2><p>Bản web chỉ ghi tay. Muốn ngân hàng và Roblox tự chạy về thì dùng bản cài trên máy, vì khoá kết nối phải nằm ở máy bạn, không để trên trang web được.</p><p>Sổ ghi ở đây mang sang được: tải bản sao lưu bên dưới, rồi mở lại trong bản trên máy.</p></section>`;
  if (be.demo) return h`<section class="card"><h2>Tự kéo giao dịch</h2><p>Bản xem thử không kết nối thật. Mở “Mo app.bat” để dùng thật.</p></section>`;
  const b = be.sync.bank, r = be.sync.roblox, c = be.conn;
  const st = s => s.ok ? h`<p class="ok-text">✓ Đang chạy</p>` : h`<p class="warn">${s.error || 'Đang kết nối…'}</p>`;
  return h`<section class="card"><h2>Ngân hàng</h2>${b.on ? h`${st(b)}<p>Qua ${c.bank?.provider === 'casso' ? 'Casso' : 'SePay'}, lấy giao dịch từ ${c.bank?.from}. 30 giây kiểm tra một lần.</p><div class="btns"><button class="btn" data-act="syncNow">Kiểm tra ngay</button><button class="btn" data-act="disconnect" data-which="bank">Ngắt kết nối</button></div>`
    : h`<form data-act="connect" data-which="bank"><div class="grid2">${field('Dịch vụ', h`<select name="provider">${options([['sepay', 'SePay'], ['casso', 'Casso']])}</select>`)}${field('Lấy giao dịch từ ngày', h`<input type="date" name="from" value="${today()}" max="${today()}" required>`)}</div>
      ${field('API Token', h`<input type="password" name="secret" autocomplete="off" required>`, 'SePay: my.sepay.vn → Cấu hình công ty → API Access. Casso: trang quản lý → API Key.')}
      <p class="mute">Muốn tự ghi đơn mua lúc bạn chuyển tiền đi thì ngân hàng phải đồng bộ được cả tiền ra. Với SePay kết nối API: TPBank, VietinBank, ACB, MB, Sacombank.</p><button class="btn main">Kết nối</button></form>`}</section>
  <section class="card"><h2>Roblox</h2>${r.on ? h`${st(r)}<p>${r.me ? `Đăng nhập là ${r.me}. ` : ''}${r.groupRobux != null ? `Quỹ group: ${n0(r.groupRobux)} R$. ` : ''}${r.robux != null ? `Tài khoản: ${n0(r.robux)} R$.` : ''}</p><div class="btns"><button class="btn" data-act="syncNow">Kiểm tra ngay</button><button class="btn" data-act="disconnect" data-which="roblox">Ngắt kết nối</button></div>`
    : h`<form data-act="connect" data-which="roblox"><div class="grid2">${field('ID group', h`<input name="group" inputmode="numeric" placeholder="Để trống nếu không dùng group">`)}${field('Lấy giao dịch từ ngày', h`<input type="date" name="from" value="${today()}" max="${today()}" required>`)}</div>
      <label class="check"><input type="checkbox" name="personal" checked> Đọc cả Robux của tài khoản cá nhân</label>
      ${field('Cookie .ROBLOSECURITY', h`<input type="password" name="secret" autocomplete="off" required>`)}
      <p class="warn">Ai có cookie này là vào được tài khoản Roblox của bạn. App chỉ đọc, và mã hoá cookie bằng Windows trên máy này. An toàn nhất là dùng một tài khoản phụ chỉ được cấp quyền xem doanh thu của group.</p><button class="btn main">Kết nối</button></form>`}</section>`;
}

export function view({ be, data }) {
  const s = { ...DEFAULTS, ...data.settings };
  const bal = a => a.opening + data.txs.reduce((x, t) => x + (t.account === a.name ? t.amount : 0), 0);
  return h`<header class="top"><h1>Cài đặt</h1></header>${connections(be)}
    <section class="card"><h2>Tài khoản nhận tiền</h2><form data-act="saveSettings"><div class="grid2">${field('Ngân hàng', h`<select name="my_bank_bin">${options([['', 'Chưa chọn'], ...BANKS], s.my_bank_bin)}</select>`)}${field('Số tài khoản', h`<input name="my_bank_acc" value="${s.my_bank_acc}" maxlength="30">`)}${field('Tên chủ tài khoản', h`<input name="my_bank_name" value="${s.my_bank_name}" maxlength="60">`)}</div>
      <label class="check"><input type="checkbox" name="auto_create" ${s.auto_create ? raw('checked') : ''}> Nhận ra đối tác mà chưa có đơn thì tự tạo đơn theo rate của họ</label>
      <div class="grid2">${field('Danh mục chi cá nhân', h`<input name="cat_personal" value="${s.cat_personal.join(', ')}">`)}${field('Danh mục chi phí kinh doanh', h`<input name="cat_business" value="${s.cat_business.join(', ')}">`)}</div><button class="btn main">Lưu</button></form></section>
    <section class="card"><h2>Số dư đầu kỳ</h2><table class="rows"><thead><tr><th>Tài khoản</th><th class="r">Số dư đầu</th><th class="r">Số dư theo sổ</th><th></th></tr></thead><tbody>${data.accounts.map(a => h`<tr><td>${a.name}</td><td class="r">${money(a.opening)}</td><td class="r">${money(bal(a))}</td><td class="r nw"><button class="link" data-act="editAccount" data-name="${a.name}">Sửa</button></td></tr>`)}</tbody></table><button class="btn" data-act="editAccount" data-name="">Thêm tài khoản</button></section>
    <section class="card"><h2>Từ khoá tự xếp loại</h2>${data.rules.length ? h`<table class="rows"><tbody>${data.rules.map(r => h`<tr><td>${r.keyword}</td><td>${KIND[r.kind]}${r.category && `: ${r.category}`}</td><td class="r"><button class="link" data-act="removeRule" data-id="${r.id}">Xoá</button></td></tr>`)}</tbody></table>` : h`<p class="mute">Chưa có. Khi xếp loại một giao dịch, điền ô “Lần sau tự nhận” là có ngay.</p>`}<button class="btn" data-act="rematch">Quét lại các khoản chưa xếp</button></section>
    <section class="card"><h2>Sao lưu</h2><p>${be.kind === 'pc' ? (be.dir ? `Sổ nằm ở ${be.dir}. Mỗi ngày app tự giữ một bản, tối đa 30 bản.` : 'Bản xem thử không lưu gì.') : be.demo ? 'Đang xem dữ liệu mẫu.' : 'Sổ chỉ nằm trong trình duyệt này. Xoá dữ liệu trình duyệt là mất, nên hãy tải bản sao lưu thường xuyên.'} File sao lưu không chứa khoá kết nối.</p>
      <div class="btns"><button class="btn" data-act="backup">Tải bản sao lưu</button><button class="btn" data-act="pickRestore">Mở bản sao lưu</button>${be.kind === 'web' && !be.demo && h`<button class="btn" data-act="showDemo">Xem dữ liệu mẫu</button>`}</div></section>`;
}
export const acts = {
  async connect(d, fm) {
    try { await app.be.connect({ which: d.which, ...formData(fm) }); refresh(); toast('Đã kết nối'); } catch (e) { toast(e.message, true); }
  },
  async disconnect(d) { try { await app.be.disconnect(d.which); refresh(); toast('Đã ngắt và xoá khoá kết nối'); } catch (e) { toast(e.message, true); } },
  async syncNow() { try { await app.be.syncNow(); refresh(); toast('Đã kiểm tra xong'); } catch (e) { toast(e.message, true); } },
  saveSettings: (d, fm) => doRun('saveSettings', formData(fm), 'Đã lưu'),
  editAccount(d) {
    const a = app.data.accounts.find(x => x.name === d.name);
    openDialog(() => h`<form class="dlg-body" data-act="saveAccount"><h2>${a ? a.name : 'Thêm tài khoản'}</h2>${a ? h`<input type="hidden" name="name" value="${a.name}">` : field('Tên', h`<input name="name" required maxlength="60" placeholder="Ví dụ: Ví Momo">`)}${field('Số dư lúc bắt đầu dùng app', numInput('opening', a?.opening ?? '', { ph: '0' }))}
      <div class="btns end">${a && h`<button type="button" class="btn" data-act="removeAccount" data-name="${a.name}">Xoá</button>`}<button type="button" class="btn" data-act="close">Đóng</button><button class="btn main">Lưu</button></div></form>`);
  },
  async saveAccount(d, fm) { if (await doRun('saveAccount', formData(fm), 'Đã lưu') !== undefined) closeDialog(); },
  async removeAccount(d) { if (await doRun('removeAccount', { name: d.name }, 'Đã xoá') !== undefined) closeDialog(); },
  removeRule: d => doRun('removeRule', { id: d.id }, 'Đã xoá'),
  async rematch() { const r = await doRun('rematch', {}); if (r) toast(r.count ? `Xếp được thêm ${r.count} khoản` : 'Không xếp thêm được khoản nào'); },
  backup() { download(new Blob([JSON.stringify(app.data)], { type: 'application/json' }), `so-dong-tien-${today()}.json`); },
  pickRestore() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json';
    i.onchange = async () => {
      try {
        const data = JSON.parse(await i.files[0].text());
        openDialog(() => h`<div class="dlg-body"><h2>Thay toàn bộ sổ hiện tại?</h2><p>Sổ đang mở có ${n0(app.data.orders.length)} đơn, ${n0(app.data.txs.length)} giao dịch. File này có ${n0(data.orders?.length || 0)} đơn, ${n0(data.txs?.length || 0)} giao dịch.</p><div class="btns end"><button class="btn" data-act="backup">Tải sổ hiện tại về trước</button><button class="btn" data-act="close">Giữ sổ hiện tại</button><button class="btn main" data-act="doRestore">Thay bằng file này</button></div></div>`);
        incoming = data;
      } catch { toast('File này không phải bản sao lưu của app', true); }
    };
    i.click();
  },
  async doRestore() { if (await doRun('restore', { data: incoming }, 'Đã mở bản sao lưu') !== undefined) closeDialog(); },
  showDemo() { app.be.useReal(false); refresh(); },
};
