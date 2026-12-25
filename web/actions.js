// Mọi thao tác làm thay đổi dữ liệu. Giao diện chỉ gọi qua đây.
import { stamp } from './core.js';
import { emptyData, Store } from './store.js';
import { addMoney, createOrder, dropEmptyAuto, rematch } from './match.js';

const fail = m => { throw new Error(m); };
const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const num = (v, what, { min = 0, max = 1e13 } = {}) => {
  const n = Number(v);
  if (v === '' || v == null || !Number.isFinite(n) || n < min || n > max) fail(`${what} chưa hợp lệ`);
  return n;
};
const int = (v, what, o) => Math.round(num(v, what, o));
const when = v => {
  const s = str(v).replace('T', ' ');
  if (!s) return stamp();
  if (!/^\d{4}-\d\d-\d\d( \d\d:\d\d(:\d\d)?)?$/.test(s) || Number.isNaN(Date.parse(s.replace(' ', 'T')))) fail('Ngày giờ chưa hợp lệ');
  return s.length === 10 ? s + ' 00:00:00' : s.length === 16 ? s + ':00' : s;
};
const growth = p => {
  if (p.growth_on !== 'cost' && p.growth_on !== 'qty') return { growth_on: null, growth_pct: 0, growth_days: 0 };
  return { growth_on: p.growth_on, growth_pct: num(p.growth_pct, '% lãi', { min: 0.0001, max: 1000 }), growth_days: int(p.growth_days, 'Số ngày mỗi kỳ', { min: 1, max: 3650 }) };
};
const KINDS = ['personal', 'business', 'transfer'];

export const actions = {
  savePartner(db, p) {
    const row = {
      name: str(p.name, 80) || fail('Chưa nhập tên'), kind: p.kind === 'supplier' ? 'supplier' : 'customer',
      rate: num(p.rate || 0, 'Rate', { max: 1e6 }), keyword: str(p.keyword), roblox: str(p.roblox, 120),
      bank_bin: str(p.bank_bin, 6), bank_acc: str(p.bank_acc, 30).replace(/\s/g, ''), note: str(p.note),
      ...(p.kind === 'supplier' ? growth(p) : growth({})),
    };
    if (!p.id) return db.insert('partners', row).id;
    const old = db.need('partners', p.id, 'đối tác');
    if (old.kind !== row.kind && db.data.orders.some(o => o.partner_id === old.id)) fail('Đối tác đã có đơn, không đổi loại được');
    Object.assign(old, row);
    return old.id;
  },
  removePartner(db, { id }) {
    const p = db.need('partners', id, 'đối tác');
    if (db.data.orders.some(o => o.partner_id === p.id)) p.archived = p.archived ? 0 : 1; // còn đơn cũ thì chỉ ẩn đi
    else db.remove('partners', r => r.id === p.id);
  },

  saveOrder(db, p) {
    const old = p.id ? db.need('orders', p.id, 'đơn') : null;
    const type = old ? old.type : p.type === 'buy' ? 'buy' : 'sell';
    const partner = db.need('partners', p.partner_id, 'đối tác');
    if (partner.kind !== (type === 'buy' ? 'supplier' : 'customer')) fail('Đối tác không đúng loại');
    const qty = int(p.qty, 'Số Robux', { min: 1 }), total = int(p.total, 'Thành tiền', { min: 0 });
    const lot = type === 'sell' && p.lot_id ? db.need('orders', p.lot_id, 'lô hàng') : null;
    if (lot && lot.type !== 'buy') fail('Lô hàng phải là đơn mua');
    const row = {
      partner_id: partner.id, qty, total, rate: total / qty, note: str(p.note), date: when(p.date),
      fee_pct: type === 'sell' ? num(p.fee_pct || 0, 'Phí', { max: 90 }) : 0, lot_id: lot?.id ?? null,
      ...(type === 'buy' ? growth(p) : growth({})),
    };
    if (old) { Object.assign(old, row, { auto: 0 }); return old.id; }
    return createOrder(db, { ...row, type }).id;
  },
  cancelOrder(db, { id }) {
    const o = db.need('orders', id, 'đơn');
    if (o.status !== 'cancelled' && (db.data.allocs.some(a => a.order_id === o.id) || db.data.goods.some(g => g.order_id === o.id)))
      fail('Đơn đã có tiền hoặc hàng chạy. Gỡ các khoản đó ra trước rồi mới huỷ được');
    o.status = o.status === 'cancelled' ? 'open' : 'cancelled';
  },
  /** Ghi tay một khoản tiền cho đơn (tiền mặt, hoặc ngân hàng chưa kết nối). Số âm = hoàn tiền. */
  payOrder(db, p) {
    const o = db.need('orders', p.order_id, 'đơn');
    if (o.status === 'cancelled') fail('Đơn đã huỷ');
    const amount = int(p.amount, 'Số tiền', { min: -1e13 }) || fail('Số tiền phải khác 0');
    const account = db.account(str(p.account, 60) || 'Tiền mặt');
    const t = db.insert('txs', { date: when(p.date), amount: o.type === 'sell' ? amount : -amount, account, kind: 'order',
      content: str(p.content) || `${o.code} (ghi tay)` });
    db.insert('allocs', { tx_id: t.id, order_id: o.id, amount });
  },
  /** Ghi tay hàng đã giao / đã nhận. Số âm = trả lại. */
  moveGoods(db, p) {
    const o = db.need('orders', p.order_id, 'đơn');
    if (o.status === 'cancelled') fail('Đơn đã huỷ');
    const qty = int(p.qty, 'Số Robux', { min: -1e13 }) || fail('Số Robux phải khác 0');
    db.insert('goods', { date: when(p.date), qty: o.type === 'sell' ? -qty : qty, order_id: o.id,
      who: db.get('partners', o.partner_id)?.name || '', note: str(p.note) || 'Ghi tay' });
  },

  /** Ghi một giao dịch bất kỳ rồi cho máy tự nhận diện, y như lúc ngân hàng báo về. */
  addTx(db, p) {
    const amount = int(p.amount, 'Số tiền', { min: -1e13 }) || fail('Số tiền phải khác 0');
    const row = { date: when(p.date), amount, content: str(p.content), account: str(p.account, 60) || 'Tiền mặt' };
    if (KINDS.includes(p.kind)) Object.assign(row, { kind: p.kind, category: str(p.category, 60) });
    const r = addMoney(db, row);
    return { did: r.did, kind: db.get('txs', r.id).kind };
  },
  classifyTx(db, p) {
    const t = db.need('txs', p.id, 'giao dịch');
    if (!KINDS.includes(p.kind)) fail('Chưa chọn loại');
    freeTx(db, t);
    t.kind = p.kind; t.category = p.kind === 'transfer' ? '' : str(p.category, 60) || 'Khác';
    const kw = str(p.remember, 80);
    if (kw) { if (kw.length < 3) fail('Từ khoá cần ít nhất 3 ký tự'); db.insert('rules', { keyword: kw, kind: p.kind, category: t.category }); return { also: rematch(db) }; }
  },
  linkTx(db, p) {
    const t = db.need('txs', p.id, 'giao dịch'), o = db.need('orders', p.order_id, 'đơn');
    if (o.status === 'cancelled') fail('Đơn đã huỷ');
    freeTx(db, t);
    t.kind = 'order'; t.category = '';
    db.insert('allocs', { tx_id: t.id, order_id: o.id, amount: o.type === 'sell' ? t.amount : -t.amount });
  },
  /** Tạo đơn mới từ một giao dịch chưa nhận ra. */
  orderFromTx(db, p) {
    const t = db.need('txs', p.id, 'giao dịch');
    if (t.kind) fail('Giao dịch này đã được xử lý');
    const type = t.amount > 0 ? 'sell' : 'buy', partner = db.need('partners', p.partner_id, 'đối tác');
    if (partner.kind !== (type === 'buy' ? 'supplier' : 'customer')) fail('Đối tác không đúng loại');
    const total = Math.abs(t.amount), qty = int(p.qty, 'Số Robux', { min: 1 });
    const o = createOrder(db, { type, partner_id: partner.id, qty, total, rate: total / qty, date: t.date });
    db.insert('allocs', { tx_id: t.id, order_id: o.id, amount: total });
    t.kind = 'order';
    return o.id;
  },
  unlinkTx(db, { id }) { freeTx(db, db.need('txs', id, 'giao dịch')); },
  removeTx(db, { id }) {
    const t = db.need('txs', id, 'giao dịch');
    if (t.source !== 'manual') fail('Giao dịch lấy từ ngân hàng không xoá được, chỉ đổi loại được');
    freeTx(db, t);
    db.remove('txs', r => r.id === t.id);
  },

  linkGoods(db, p) {
    const g = db.need('goods', p.id, 'lượt Robux'), o = db.need('orders', p.order_id, 'đơn');
    if (o.status === 'cancelled') fail('Đơn đã huỷ');
    const was = g.order_id;
    g.order_id = o.id; g.ignored = 0;
    if (was && was !== o.id) dropEmptyAuto(db, was);
  },
  ignoreGoods(db, { id }) { const g = db.need('goods', id, 'lượt Robux'); if (!g.order_id) g.ignored = g.ignored ? 0 : 1; },
  unlinkGoods(db, { id }) {
    const g = db.need('goods', id, 'lượt Robux'), was = g.order_id;
    if (g.source === 'manual') db.remove('goods', r => r.id === g.id); else Object.assign(g, { order_id: null, ignored: 0 });
    if (was) dropEmptyAuto(db, was);
  },

  rematch: db => ({ count: rematch(db) }),
  removeRule(db, { id }) { db.remove('rules', r => r.id === Number(id)); },
  saveAccount(db, p) {
    const name = str(p.name, 60) || fail('Chưa nhập tên tài khoản');
    db.account(name);
    db.data.accounts.find(a => a.name === name).opening = int(p.opening || 0, 'Số dư đầu', { min: -1e13 });
  },
  removeAccount(db, { name }) {
    if (db.data.txs.some(t => t.account === name)) fail('Tài khoản đã có giao dịch nên không xoá được');
    db.data.accounts = db.data.accounts.filter(a => a.name !== name);
  },
  saveSettings(db, p) {
    const s = db.data.settings, list = v => [...new Set(String(v).split(/[\n,]/).map(x => str(x, 40)).filter(Boolean))];
    for (const k of ['my_bank_bin', 'my_bank_acc', 'my_bank_name']) if (k in p) s[k] = str(p[k], 60).replace(k === 'my_bank_acc' ? /\s/g : /$^/, '');
    if ('auto_create' in p) s.auto_create = !!p.auto_create;
    for (const k of ['cat_personal', 'cat_business']) if (k in p) s[k] = list(p[k]).length ? list(p[k]) : fail('Cần ít nhất một danh mục');
  },
  /** Thay toàn bộ dữ liệu bằng file sao lưu. */
  restore(db, { data }) { db.data = Store.check(structuredClone(data)); },
  reset(db) { db.data = emptyData(); },
};

function freeTx(db, t) {
  const ids = db.data.allocs.filter(a => a.tx_id === t.id).map(a => a.order_id);
  db.remove('allocs', a => a.tx_id === t.id);
  t.kind = null; t.category = '';
  ids.forEach(id => dropEmptyAuto(db, id));
}

export function run(db, name, payload = {}) {
  if (!Object.hasOwn(actions, name)) fail('Thao tác không tồn tại');
  return db.tx(() => actions[name](db, payload));
}

