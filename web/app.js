import { openBackend } from './backend.js';
import { compute, stamp } from './core.js';
import { DEFAULTS } from './store.js';
import { $, h, showNum, readNum, toast } from './ui.js';
import { initTips } from './chart.js';
import * as overview from './pages/overview.js';
import * as orders from './pages/orders.js';
import * as ledger from './pages/ledger.js';
import * as spending from './pages/spending.js';
import * as partners from './pages/partners.js';
import * as settings from './pages/settings.js';

const PAGES = [['', 'Tổng quan', overview], ['don', 'Đơn mua bán', orders], ['sao-ke', 'Sao kê', ledger], ['chi-tieu', 'Chi tiêu cá nhân', spending], ['doi-tac', 'Đối tác', partners], ['cai-dat', 'Cài đặt', settings]];

export const app = { be: null, data: null, calc: null, dialog: null };
/** Các nút trên giao diện gọi hàm ở đây qua data-act="tên". */
export const acts = Object.assign({}, ...PAGES.map(([, , m]) => m.acts || {}));

const pageNow = () => PAGES.find(p => p[0] === location.hash.replace(/^#\/?/, '')) || PAGES[0];

export function refresh() {
  app.data = app.be.data;
  app.calc = compute(app.data, stamp());
  app.day = stamp().slice(0, 10);
  const s = { ...DEFAULTS, ...app.data.settings };
  app.cats = { personal: s.cat_personal, business: s.cat_business };
  render();
  if (app.dialog?.live) drawDialog();
}
function syncLine(which, name) {
  const s = app.be.sync[which];
  if (!s.on) return h`<li class="off">${name}: chưa kết nối</li>`;
  if (!s.ok) return h`<li class="${s.error ? 'bad' : 'off'}" title="${s.error || ''}">${name}: ${s.error || 'đang kết nối…'}</li>`;
  const sec = Math.round((Date.now() - s.at) / 1000);
  return h`<li class="on">${name}: ${sec < 60 ? 'vừa cập nhật' : `${Math.round(sec / 60)} phút trước`}</li>`;
}
function drawNav() {
  const cur = pageNow()[0], todo = overview.todoCount(app);
  $('#nav').innerHTML = h`<div class="brand"><img src="icon.svg" alt="" width="28" height="28"><b>Dòng tiền</b></div>
    <div class="links">${PAGES.map(([id, name]) => h`<a href="#/${id}" ${id === cur ? h`aria-current="page"` : ''}>${name}${!id && todo ? h`<span class="count">${todo}</span>` : ''}</a>`)}</div>
    ${app.be.kind === 'pc' && !app.be.demo ? h`<ul class="sync">${syncLine('bank', 'Ngân hàng')}${syncLine('roblox', 'Roblox')}</ul>` : ''}`;
}
export function render() {
  const p = pageNow();
  document.title = `${p[1]} · Quản lý dòng tiền`;
  $('#banner').innerHTML = app.be.lost ? h`<div class="banner bad">App đã tắt. Mở lại file “Mo app.bat”, trang này sẽ tự nối lại.</div>`
    : app.be.demo ? h`<div class="banner">Đang xem dữ liệu mẫu, sửa thoải mái, tải lại là về như cũ.${app.be.kind === 'web' ? h` <button class="link" data-act="useReal">Mở sổ trống của tôi</button>` : ''}</div>` : '';
  drawNav();
  $('#main').innerHTML = p[2].view(app, $('#main').clientWidth);
}

/* ---------- Hộp thoại ---------- */
/** draw() trả về nội dung. live = tự vẽ lại khi số liệu đổi (chỉ dùng cho hộp xem, không dùng cho form). */
export function openDialog(draw, { live = false, ready } = {}) {
  app.dialog = { draw, live, ready };
  drawDialog();
  const d = $('#dlg');
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
function drawDialog() {
  const d = $('#dlg'), html = app.dialog.draw();
  if (html == null) return closeDialog();
  d.innerHTML = html;
  app.dialog.ready?.(d);
}
export function closeDialog() { app.dialog = null; if ($('#dlg').open) $('#dlg').close(); $('#dlg').innerHTML = ''; }

/** Gọi một thao tác, báo lỗi nếu có, rồi vẽ lại. Trả về undefined khi lỗi. */
export async function doRun(name, payload, okText) {
  try { const r = await app.be.run(name, payload) ?? null; refresh(); if (okText) toast(okText); return r; }
  catch (e) { toast(e.message, true); }
}

Object.assign(acts, {
  close: closeDialog,
  async useReal() { app.be.useReal(true); refresh(); toast('Sổ của bạn, lưu ngay trong trình duyệt này'); },
});

document.addEventListener('click', e => {
  if (e.target === $('#dlg') && app.dialog?.live) return closeDialog(); // bấm ra ngoài: chỉ đóng hộp xem, không làm mất form đang gõ
  const b = e.target.closest('[data-act]');
  if (!b || b.tagName === 'FORM' || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
  e.preventDefault();
  acts[b.dataset.act]?.(b.dataset, b);
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = e.submitter;
  if (!acts[f.dataset.act] || btn?.disabled) return;
  if (btn) btn.disabled = true; // chống bấm hai lần thành hai đơn
  try { await acts[f.dataset.act](f.dataset, f); } finally { if (btn) btn.disabled = false; }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.num) { const n = readNum(el); if (Number.isFinite(n)) showNum(el, n); }
  if (el.matches('select[data-act], input[data-act]')) acts[el.dataset.act]?.(el.dataset, el);
});
$('#dlg').addEventListener('close', () => { app.dialog = null; });
addEventListener('hashchange', () => { closeDialog(); render(); $('#main').focus({ preventScroll: true }); scrollTo(0, 0); });
let sized; addEventListener('resize', () => { clearTimeout(sized); sized = setTimeout(() => { if (!typing()) render(); }, 200); });
const typing = () => $('#main').contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);

let pending = false, seen = 0;
async function tick() {
  if (await app.be.poll()) pending = true;
  if (app.day !== stamp().slice(0, 10)) pending = true; // sang ngày mới thì lãi kép chạy tiếp
  for (const ev of app.be.events) if (ev.id > seen) { seen = ev.id; toast(ev.text); }
  if (pending && !typing()) { pending = false; refresh(); } else drawNav();
}

initTips();
try {
  app.be = await openBackend();
  seen = app.be.events.at(-1)?.id || 0;
  refresh();
  setInterval(tick, 4000);
} catch (e) { $('#main').innerHTML = h`<div class="empty"><b>Không mở được sổ</b><p>${e.message}</p></div>`; }
