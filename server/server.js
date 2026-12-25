// Bản chạy trên máy: phục vụ giao diện, lưu sổ ra file, tự kéo ngân hàng + Roblox.
// Chỉ nghe ở 127.0.0.1 nên máy khác trong mạng không vào được.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { addDays, dayOf, stamp } from '../web/core.js';
import { emptyData, Store } from '../web/store.js';
import { run } from '../web/actions.js';
import { addGoods, addMoney } from '../web/match.js';
import { demoData } from '../web/demo.js';
import { fetchBank } from './bank.js';
import { fetchRoblox } from './roblox.js';
import { seal, unseal } from './secret.js';

const DEMO = process.argv.includes('--demo'), OPEN = !process.argv.includes('--no-open');
const PORT = Number(process.env.DONGTIEN_PORT) || (DEMO ? 4714 : 4713);
const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const DIR = process.env.DONGTIEN_DATA || join(process.env.LOCALAPPDATA || process.env.HOME || '.', 'QuanLyDongTien');
const LEDGER = join(DIR, 'so-lieu.json'), KEYS = join(DIR, 'ket-noi.json'), BACKUPS = join(DIR, 'sao-luu');
const APP = 'quan-ly-dong-tien', BOOT = randomUUID();

/* ---------- Lưu file ---------- */
/** Ghi ra file tạm rồi mới đổi tên: mất điện giữa chừng cũng không hỏng sổ. */
function writeSafe(file, text) {
  const tmp = file + '.tmp', fd = openSync(tmp, 'w');
  try { writeSync(fd, text); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, file);
}
function backup() {
  if (DEMO || !existsSync(LEDGER)) return;
  mkdirSync(BACKUPS, { recursive: true });
  const name = `so-lieu-${dayOf(stamp())}.json`;
  if (existsSync(join(BACKUPS, name))) return;
  writeFileSync(join(BACKUPS, name), readFileSync(LEDGER));
  readdirSync(BACKUPS).filter(n => /^so-lieu-\d{4}-\d\d-\d\d\.json$/.test(n)).sort().slice(0, -30).forEach(n => unlinkSync(join(BACKUPS, n)));
}
let db;
if (DEMO) db = new Store(demoData());
else {
  mkdirSync(DIR, { recursive: true });
  backup(); // sao lưu sổ của lần trước, trước khi đụng vào
  db = new Store(existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, 'utf8')) : emptyData(), d => writeSafe(LEDGER, JSON.stringify(d)));
}

/* ---------- Kết nối & đồng bộ ---------- */
const conn = !DEMO && existsSync(KEYS) ? JSON.parse(readFileSync(KEYS, 'utf8')) : {};
const secrets = {}; // khoá đã giải mã, chỉ nằm trong bộ nhớ
const sync = { bank: { on: false }, roblox: { on: false } };
const events = []; let eventId = 0;
const say = text => { events.push({ id: ++eventId, at: stamp(), text }); if (events.length > 50) events.shift(); };
const saveKeys = () => writeSafe(KEYS, JSON.stringify(conn));
const has = (table, source, ext_id) => db.data[table].some(r => r.ext_id === ext_id && r.source === source);
const vnd = n => (n > 0 ? '+' : '') + n.toLocaleString('vi-VN') + ' đ';

const jobs = {
  bank: {
    every: 30e3,
    async pull(c, secret) {
      // Lùi lại 2 ngày để không sót giao dịch ngân hàng báo về muộn; trùng thì tự bỏ qua
      const from = c.seen ? [c.from, addDays(c.seen, -2)].sort().pop() : c.from;
      const rows = await fetchBank(c.provider, secret, from);
      return { rows, add: () => { for (const t of rows) if (!has('txs', t.source, t.ext_id)) { const r = addMoney(db, t); say(`${vnd(t.amount)} · ${r.did || 'Chưa nhận ra, cần xử lý'}`); } },
        fresh: rows.some(t => !has('txs', t.source, t.ext_id)), info: {} };
    },
  },
  roblox: {
    every: 180e3,
    async pull(c, secret) {
      const r = await fetchRoblox(secret, { ...c, known: id => has('goods', 'roblox', id) });
      return { add: () => { for (const g of r.rows) { const a = addGoods(db, g); if (a) say(`${g.qty > 0 ? '+' : ''}${g.qty.toLocaleString('vi-VN')} R$ · ${a.did || 'Chưa nhận ra, cần xử lý'}`); } },
        fresh: r.rows.length > 0, info: { me: r.me, robux: r.robux, groupRobux: r.groupRobux } };
    },
  },
};

async function pull(which) {
  const s = sync[which], c = conn[which];
  if (!c || s.busy) return;
  s.busy = true;
  try {
    secrets[which] ??= unseal(c.secret);
    const r = await jobs[which].pull(c, secrets[which]);
    if (conn[which] !== c) return; // vừa bị ngắt kết nối trong lúc đang tải
    if (r.fresh) db.tx(r.add);
    if (c.seen !== dayOf(stamp())) { c.seen = dayOf(stamp()); saveKeys(); }
    Object.assign(s, r.info, { on: true, ok: true, error: '', stop: false, at: Date.now() });
  } catch (e) {
    const net = e.name === 'TimeoutError' || e.message === 'fetch failed';
    Object.assign(s, { on: true, ok: false, error: net ? 'Không kết nối được, sẽ tự thử lại' : e.message, stop: !!e.auth });
  } finally { s.busy = false; }
}
for (const which of ['bank', 'roblox']) {
  if (conn[which]) { sync[which].on = true; pull(which); }
  setInterval(() => { if (!sync[which].stop) pull(which); }, jobs[which].every);
}
setInterval(backup, 3600e3);

async function connect({ which, provider, secret, from, group, personal }) {
  if (DEMO) throw new Error('Bản xem thử không kết nối thật được');
  if (!jobs[which]) throw new Error('Không rõ loại kết nối');
  secret = String(secret || '').trim().replace(/^\.ROBLOSECURITY=/, '');
  if (!/^[\x21-\x7e]{8,4000}$/.test(secret)) throw new Error('Khoá kết nối chưa hợp lệ');
  if (!/^\d{4}-\d\d-\d\d$/.test(from || '')) throw new Error('Chưa chọn ngày bắt đầu');
  const c = which === 'bank' ? { provider, from } : { group: String(group || '').replace(/\D/g, ''), personal: !!personal, from };
  if (which === 'roblox' && !c.group && !c.personal) throw new Error('Chọn ít nhất một: group hoặc tài khoản cá nhân');
  const r = await jobs[which].pull(c, secret); // thử thật trước, sai thì báo ngay và không lưu
  c.secret = seal(secret);
  conn[which] = c; secrets[which] = secret; saveKeys();
  if (r.fresh) db.tx(r.add);
  sync[which] = { on: true, ok: true, error: '', at: Date.now(), ...r.info };
}
function disconnect({ which }) {
  if (!jobs[which]) throw new Error('Không rõ loại kết nối');
  delete conn[which]; delete secrets[which]; sync[which] = { on: false };
  if (!DEMO) saveKeys();
}

/* ---------- HTTP ---------- */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const json = (res, code, v) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-app': APP }); res.end(JSON.stringify(v)); };
const publicConn = () => Object.fromEntries(Object.entries(conn).map(([k, { secret, ...rest }]) => [k, rest]));
const state = () => ({ rev: `${BOOT}:${db.rev}`, demo: DEMO, data: db.data, sync, conn: publicConn(), events, dir: DEMO ? '' : DIR });

async function body(req) {
  let s = '';
  for await (const c of req.setEncoding('utf8')) { s += c; if (s.length > 5e7) throw new Error('Dữ liệu quá lớn'); }
  return JSON.parse(s || '{}');
}

const server = createServer(async (req, res) => {
  try {
    // Chặn trang web lạ lén gọi vào app qua trình duyệt
    if (!HOSTS.includes(req.headers.host)) return json(res, 403, { error: 'Sai địa chỉ' });
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/state') {
      const rev = `${BOOT}:${db.rev}`;
      return json(res, 200, url.searchParams.get('rev') === rev ? { rev, same: true, sync, events } : state());
    }
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'POST' || req.headers['x-app'] !== APP) return json(res, 403, { error: 'Không cho phép' });
      const p = await body(req); let result = null;
      if (url.pathname === '/api/run') result = run(db, p.name, p.payload);
      else if (url.pathname === '/api/connect') await connect(p);
      else if (url.pathname === '/api/disconnect') disconnect(p);
      else if (url.pathname === '/api/sync') await Promise.all(['bank', 'roblox'].map(w => { sync[w].stop = false; return pull(w); }));
      else return json(res, 404, { error: 'Không có' });
      return json(res, 200, { result: result ?? null, state: state() });
    }
    const file = normalize(join(WEB, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
    if (!file.startsWith(WEB.endsWith(sep) ? WEB : WEB + sep) || !TYPES[extname(file)] || !existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] + '; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' });
    res.end(readFileSync(file));
  } catch (e) { if (!res.headersSent) json(res, 400, { error: e.message }); else res.end(); }
});

function openWindow() {
  if (!OPEN) return;
  const url = `http://127.0.0.1:${PORT}/`;
  if (process.platform !== 'win32') return console.log('Mở trình duyệt tại ' + url);
  const app = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(existsSync);
  spawn(app || 'explorer.exe', [app ? '--app=' + url : url], { detached: true, stdio: 'ignore' }).unref();
}
server.on('error', async e => {
  if (e.code === 'EADDRINUSE') { // app đang mở sẵn thì chỉ cần hiện cửa sổ lên
    const r = await fetch(`http://127.0.0.1:${PORT}/api/state?rev=x`).catch(() => null);
    if (r?.headers.get('x-app') === APP) { openWindow(); return setTimeout(() => process.exit(0), 500); }
  }
  console.error('Không mở được app: ' + e.message); process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => { console.log(`Quản lý dòng tiền đang chạy: http://127.0.0.1:${PORT}\nĐóng cửa sổ này là tắt app.${DEMO ? '\n(Bản xem thử, dữ liệu giả, tắt đi là mất)' : `\nSổ lưu ở: ${DIR}`}`); openWindow(); });
