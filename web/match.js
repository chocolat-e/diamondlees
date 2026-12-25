// Khớp tự động: tiền ngân hàng và Robux chạy vào/ra -> đơn mua/bán.
import { compute, squash, keywordsOf, hasKeyword, stamp } from './core.js';

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // bỏ 0/O, 1/I/L cho khỏi nhìn nhầm
export const AUTO_MIN = 10000; // tiền dư dưới mức này không tự tạo đơn mới

export function newCode(db, type) {
  for (;;) {
    let c = type === 'buy' ? 'MH' : 'BH';
    while (c.length < 8) { const [n] = crypto.getRandomValues(new Uint8Array(1)); if (n < 248) c += ALPHABET[n % 31]; }
    if (!db.data.orders.some(o => o.code === c)) return c;
  }
}

export function createOrder(db, o) {
  const p = db.need('partners', o.partner_id, 'đối tác');
  const g = o.growth_on !== undefined ? o : p; // không nói gì thì lấy theo cài đặt của nguồn hàng
  const grow = o.type === 'buy' && g.growth_on && g.growth_pct > 0 && g.growth_days > 0;
  return db.insert('orders', {
    code: newCode(db, o.type), type: o.type, partner_id: p.id, qty: o.qty, rate: o.rate, total: o.total,
    fee_pct: o.type === 'sell' ? o.fee_pct || 0 : 0, date: o.date || stamp(), note: o.note || '', auto: o.auto ? 1 : 0,
    lot_id: o.type === 'sell' ? o.lot_id || null : null,
    growth_on: grow ? g.growth_on : null, growth_pct: grow ? g.growth_pct : 0, growth_days: grow ? g.growth_days : 0,
  });
}

const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id;
const openOrders = (db, type, pid, left) => [...compute(db.data).orders.values()]
  .filter(i => i.o.type === type && i.o.status !== 'cancelled' && i.o.partner_id === pid && i[left] > 0)
  .sort((a, b) => byDate(a.o, b.o));

/** Tìm đúng MỘT đối tác theo từ khoá; hai người cùng khớp thì để người dùng tự chọn. */
function findPartner(db, kind, text) {
  let best = [], len = 0;
  for (const p of db.data.partners) {
    if (p.kind !== kind || p.archived) continue;
    for (const k of keywordsOf(p.keyword)) if (hasKeyword(text, k)) {
      if (k.length > len) { best = [p]; len = k.length; } else if (k.length === len && !best.includes(p)) best.push(p);
    }
  }
  return best.length === 1 ? best[0] : null;
}

const link = (db, t, o, amount) => db.insert('allocs', { tx_id: t.id, order_id: o.id, amount });

/** Xử lý một giao dịch tiền. Trả về câu mô tả đã làm gì, hoặc null nếu không nhận ra. */
export function matchMoney(db, txId) {
  return db.tx(() => {
    const t = db.get('txs', txId);
    if (!t || t.kind || !t.amount) return null;
    const type = t.amount > 0 ? 'sell' : 'buy', abs = Math.abs(t.amount);
    const text = `${t.content} ${t.other}`, flat = squash(text);
    const verb = type === 'sell' ? 'Nhận tiền bán' : 'Trả tiền mua';

    // 1. Có mã đơn trong nội dung -> chắc chắn nhất
    const hits = db.data.orders.filter(o => o.type === type && o.status !== 'cancelled' && flat.includes(o.code));
    if (hits.length) {
      const calc = compute(db.data); let rest = abs;
      hits.forEach((o, n) => {
        const a = n === hits.length - 1 ? rest : Math.min(rest, calc.orders.get(o.id).moneyLeft);
        if (a > 0) link(db, t, o, a);
        rest -= a;
      });
      t.kind = 'order';
      return `${verb} theo mã ${hits.map(o => o.code).join(', ')}`;
    }

    // 2. Có từ khoá của khách / nguồn hàng -> trả đơn cũ còn thiếu trước, dư thì là đơn mới
    const p = findPartner(db, type === 'sell' ? 'customer' : 'supplier', text);
    if (p) {
      const open = openOrders(db, type, p.id, 'moneyLeft');
      const exact = open.find(i => i.moneyLeft === abs);
      let rest = abs; const paid = [];
      for (const i of exact ? [exact] : open) {
        if (rest <= 0) break;
        const a = Math.min(rest, i.moneyLeft);
        paid.push([i.o, a]); rest -= a;
      }
      if (rest > 0 && rest < AUTO_MIN && paid.length) { paid.at(-1)[1] += rest; rest = 0; }
      const qty = db.setting('auto_create') && p.rate > 0 && rest >= AUTO_MIN ? Math.floor(rest / p.rate) : 0;
      if (rest > 0 && !qty) return null; // không đoán bừa: để vào mục cần xử lý
      for (const [o, a] of paid) link(db, t, o, a);
      t.kind = 'order';
      if (!rest) return `${verb} ${p.name}: ${paid.map(([o]) => o.code).join(', ')}`;
      const made = createOrder(db, { type, partner_id: p.id, qty, rate: p.rate, total: rest, date: t.date, auto: true });
      link(db, t, made, rest);
      return `Tự tạo đơn ${type === 'sell' ? 'bán cho' : 'mua của'} ${p.name} (${made.code})`;
    }

    // 3. Quy tắc chi tiêu, từ khoá dài hơn được ưu tiên
    let rule = null, len = 0;
    for (const r of db.data.rules) for (const k of keywordsOf(r.keyword)) if (k.length > len && hasKeyword(text, k)) { rule = r; len = k.length; }
    if (!rule) return null;
    t.kind = rule.kind; t.category = rule.category;
    return `Phân loại: ${rule.category}`;
  });
}

/** Xử lý một lượt Robux vào/ra: khớp theo tên Roblox của đối tác. */
export function matchGoods(db, goodsId) {
  return db.tx(() => {
    const g = db.get('goods', goodsId);
    if (!g || g.order_id || g.ignored || !g.qty || !g.who) return null;
    const type = g.qty < 0 ? 'sell' : 'buy', abs = Math.abs(g.qty), who = g.who.trim().toLowerCase();
    const ps = db.data.partners.filter(p => p.kind === (type === 'sell' ? 'customer' : 'supplier') && !p.archived
      && p.roblox.split(',').some(n => n.trim().replace(/^@/, '').toLowerCase() === who));
    if (ps.length !== 1) return null;
    const p = ps[0], open = openOrders(db, type, p.id, 'goodsLeft');
    let o = (open.find(i => i.goodsLeft === abs) || open.find(i => i.goodsLeft >= abs))?.o, made = false;
    if (!o) {
      if (open.length || !db.setting('auto_create') || !(p.rate > 0)) return null;
      // Hàng đi trước, tiền tính sau
      o = createOrder(db, { type, partner_id: p.id, qty: abs, rate: p.rate, total: Math.round(abs * p.rate), date: g.date, auto: true });
      made = true;
    }
    g.order_id = o.id;
    return `${made ? 'Tự tạo đơn, ' : ''}${type === 'sell' ? 'giao' : 'nhận'} ${abs} R$ - ${p.name} (${o.code})`;
  });
}

/** Thêm giao dịch rồi khớp luôn. Trả về null nếu giao dịch này đã có. */
export function addMoney(db, t) {
  return db.tx(() => {
    db.account(t.account);
    const r = db.insert('txs', t);
    return r && { id: r.id, did: matchMoney(db, r.id) };
  });
}
export function addGoods(db, g) {
  return db.tx(() => {
    const r = db.insert('goods', g);
    return r && { id: r.id, did: matchGoods(db, r.id) };
  });
}

/** Chạy lại nhận diện cho mọi thứ còn nằm trong mục "cần xử lý". */
export function rematch(db) {
  return db.tx(() => {
    let n = 0;
    for (const t of db.data.txs.filter(t => !t.kind).sort(byDate)) if (matchMoney(db, t.id)) n++;
    for (const g of db.data.goods.filter(g => !g.order_id && !g.ignored).sort(byDate)) if (matchGoods(db, g.id)) n++;
    return n;
  });
}

/** Đơn do máy tự tạo mà không còn tiền/hàng nào gắn vào thì xoá luôn. */
export function dropEmptyAuto(db, id) {
  const d = db.data;
  if (d.allocs.some(a => a.order_id === id) || d.goods.some(g => g.order_id === id) || d.orders.some(o => o.lot_id === id)) return;
  db.remove('orders', o => o.id === id && o.auto);
}
