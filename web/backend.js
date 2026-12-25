// Nơi giữ sổ: app trên máy (server) nếu có, không thì trình duyệt này (bản web).
import { Store, emptyData } from './store.js';
import { run } from './actions.js';
import { demoData } from './demo.js';

const APP = 'quan-ly-dong-tien', KEY = 'qldt:so-lieu', MODE = 'qldt:dung-so-that';

export async function openBackend() {
  if (['127.0.0.1', 'localhost'].includes(location.hostname)) {
    try { const r = await fetch('api/state'); if (r.ok && r.headers.get('x-app') === APP) return remote(await r.json()); } catch { /* không có server thì dùng trình duyệt */ }
  }
  return local();
}

function remote(first) {
  let state = first, lost = false;
  const call = async (path, payload) => {
    const r = await fetch('api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': APP }, body: JSON.stringify(payload) })
      .catch(() => { throw new Error('App đã tắt. Mở lại file "Mo app.bat"'); });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    state = j.state;
    return j.result;
  };
  return {
    kind: 'pc', get demo() { return state.demo; }, get data() { return state.data; }, get sync() { return state.sync; }, get conn() { return state.conn; },
    get events() { return state.events; }, get dir() { return state.dir; }, get lost() { return lost; },
    run: (name, payload) => call('run', { name, payload }),
    connect: p => call('connect', p), disconnect: which => call('disconnect', { which }), syncNow: () => call('sync', {}),
    /** Hỏi server xem có gì mới. Trả về true nếu số liệu đã đổi. */
    async poll() {
      try {
        const j = await (await fetch('api/state?rev=' + encodeURIComponent(state.rev))).json();
        const back = lost; lost = false;
        if (j.same) { state = { ...state, sync: j.sync, events: j.events }; return back; }
        state = j; return true;
      } catch { const was = lost; lost = true; return !was; }
    },
  };
}

function local() {
  let real = localStorage.getItem(MODE) === '1', db, changed = false;
  const load = () => {
    if (!real) return new Store(demoData());
    const s = localStorage.getItem(KEY);
    return new Store(s ? JSON.parse(s) : emptyData(), d => {
      try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { throw new Error('Trình duyệt hết chỗ lưu. Hãy tải bản sao lưu rồi chuyển sang bản chạy trên máy'); }
    });
  };
  db = load();
  addEventListener('storage', e => { if (e.key === KEY && real) { db = load(); changed = true; } }); // mở hai tab vẫn khớp nhau
  return {
    kind: 'web', get demo() { return !real; }, get data() { return db.data; }, sync: { bank: { on: false }, roblox: { on: false } }, conn: {}, events: [], dir: '', lost: false,
    run: async (name, payload) => run(db, name, payload),
    async poll() { const c = changed; changed = false; return c; },
    /** Chuyển giữa sổ thật (lưu trong trình duyệt) và dữ liệu mẫu. */
    useReal(on) { real = on; localStorage.setItem(MODE, on ? '1' : '0'); db = load(); },
  };
}
