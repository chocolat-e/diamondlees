// Toàn bộ công thức tiền / hàng / lãi nằm ở file này.
// Server và giao diện dùng chung, nên sửa một chỗ là đúng cả hai nơi.

/** Lệch dưới mức này (đồng) coi như đã trả đủ. */
export const MONEY_EPS = 1000;

export const pad = n => String(n).padStart(2, '0');
export const stamp = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
export const dayOf = s => String(s).slice(0, 10);
const dayNum = s => { const [y, m, d] = dayOf(s).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const dayStr = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const addDays = (s, n) => dayStr(dayNum(s) + n);

/* ------------------------------------------------------------------ *
 * LÃI KÉP
 * Cứ `every` ngày, phần CÒN LẠI (gốc + lãi cũ - đã trả) lại nhân thêm `pct`%.
 * Trả tới đâu lãi giảm tới đó, trả hết thì ngừng chạy.
 * Lãi cộng ngay đầu ngày đến kỳ: muốn khỏi bị cộng thì phải trả từ hôm trước.
 * Dùng cho cả hai kiểu:
 *   - growth_on = 'cost': tiền nợ nguồn hàng tăng dần  -> giá vốn tăng
 *   - growth_on = 'qty' : số hàng nguồn trả tăng dần   -> giá vốn giảm
 * Khi có file Excel gốc của khách thì chỉ cần sửa hàm này.
 * ------------------------------------------------------------------ */
export function compound({ base, pct, every, start, paid = [], now, eps = 0 }) {
  const events = [...paid].sort((a, b) => dayNum(a.date) - dayNum(b.date));
  const steps = [];
  let balance = base, interest = 0, i = 0, nextAt = null;
  const today = dayNum(now), s0 = dayNum(start);
  if (pct > 0 && every > 0) {
    for (let k = 1; k <= 3650; k++) {
      const at = s0 + k * every;
      if (at > today) { nextAt = at; break; }
      while (i < events.length && dayNum(events[i].date) < at) balance -= events[i++].amount;
      if (balance <= eps) break;
      const add = Math.round(balance * pct / 100);
      steps.push({ date: dayStr(at), before: balance, add, after: balance + add });
      balance += add;
      interest += add;
      if (balance > 1e15) break;
    }
  }
  while (i < events.length) balance -= events[i++].amount;
  const running = pct > 0 && every > 0 && balance > eps;
  // `next`: kỳ sắp tới, chưa trả thì bị cộng thêm bao nhiêu
  return { interest, total: base + interest, left: balance, steps, running,
    next: running && nextAt != null ? { date: dayStr(nextAt), add: Math.round(balance * pct / 100) } : null };
}

/** Số Robux thật sự phải bỏ ra để khách nhận đủ `qty` khi Roblox cắt `fee`%. */
export const spendOf = (qty, fee) => fee > 0 ? Math.ceil(qty / (1 - fee / 100) - 1e-9) : qty;

const side = (done, target, eps) =>
  done <= 0 ? 'none' : done > target + eps ? 'over' : done >= target - eps ? 'full' : 'part';

const groupBy = (rows, key) => {
  const m = new Map();
  for (const r of rows) { const k = r[key]; if (k == null) continue; m.has(k) ? m.get(k).push(r) : m.set(k, [r]); }
  return m;
};

/**
 * Tính lại mọi thứ từ dữ liệu gốc.
 * data = { partners, orders, txs, allocs, goods }
 */
export function compute(data, now = stamp()) {
  const partners = new Map(data.partners.map(p => [p.id, p]));
  const txs = new Map(data.txs.map(t => [t.id, t]));
  const allocs = groupBy(data.allocs, 'order_id');
  const goods = groupBy(data.goods, 'order_id');
  const orders = new Map();

  for (const o of data.orders) {
    const pays = (allocs.get(o.id) || []).map(a => ({ ...a, date: txs.get(a.tx_id)?.date || o.date }));
    const moves = goods.get(o.id) || [];
    const paid = pays.reduce((s, a) => s + a.amount, 0);
    const moved = moves.reduce((s, g) => s + g.qty, 0) * (o.type === 'buy' ? 1 : -1) || 0; // || 0: tránh ra -0
    const i = { o, partner: partners.get(o.partner_id), pays, moves, paid, moved, due: o.total, need: o.qty, growth: null };
    if (o.type === 'sell') {
      i.need = spendOf(o.qty, o.fee_pct);
    } else if (o.growth_on === 'cost') {
      i.growth = compound({ base: o.total, pct: o.growth_pct, every: o.growth_days, start: o.date, now, eps: MONEY_EPS,
        paid: pays });
      i.due = i.growth.total;
    } else if (o.growth_on === 'qty') {
      i.growth = compound({ base: o.qty, pct: o.growth_pct, every: o.growth_days, start: o.date, now,
        paid: moves.map(g => ({ date: g.date, amount: g.qty })) });
      i.need = i.growth.total;
    }
    i.money = side(paid, i.due, MONEY_EPS);
    i.goods = side(moved, i.need, 0);
    i.moneyLeft = i.money === 'full' || i.money === 'over' ? 0 : i.due - paid;
    i.goodsLeft = Math.max(0, i.need - moved);
    i.active = o.status !== 'cancelled' && (paid !== 0 || moved !== 0);
    i.done = i.moneyLeft === 0 && i.goodsLeft === 0;
    orders.set(o.id, i);
  }

  // ---- Giá vốn: hàng nhập trước bán trước (FIFO), trừ khi đơn bán chỉ định lô ----
  const byDate = (a, b) => a.o.date < b.o.date ? -1 : a.o.date > b.o.date ? 1 : a.o.id - b.o.id;
  const live = [...orders.values()].filter(i => i.o.status !== 'cancelled');
  const lots = live.filter(i => i.o.type === 'buy' && i.need > 0).sort(byDate);
  for (const l of lots) { l.unit = l.due / l.need; l.left = l.need; l.settled = !l.growth?.running; }
  const lastUnit = lots.length ? lots[lots.length - 1].unit
    : data.partners.find(p => p.kind === 'supplier' && p.rate > 0)?.rate ?? null;

  const sells = live.filter(i => i.o.type === 'sell').sort((a, b) => (b.active - a.active) || byDate(a, b));
  for (const s of sells) { s.short = s.need; s.from = []; }
  const take = (s, l) => {
    const q = Math.min(s.short, l.left);
    if (q <= 0) return;
    l.left -= q; s.short -= q;
    s.from.push({ order_id: l.o.id, code: l.o.code, qty: q, unit: l.unit, cost: q * l.unit });
  };
  for (const s of sells) if (s.o.lot_id) { const l = orders.get(s.o.lot_id); if (l?.left > 0) take(s, l); }
  for (const s of sells) for (const l of lots) { if (!s.short) break; take(s, l); }
  for (const s of sells) {
    const known = s.from.reduce((a, f) => a + f.cost, 0);
    s.cost = s.short && lastUnit == null ? null : Math.round(known + s.short * (lastUnit ?? 0));
    s.profit = s.cost == null ? null : s.o.total - s.cost;
    s.margin = s.profit == null || !s.o.total ? null : s.profit / s.o.total * 100;
    // "Đã chốt": tiền đủ, hàng đủ, giá vốn không còn đổi nữa
    s.locked = s.done && !s.short && s.from.every(f => orders.get(f.order_id).settled);
  }

  // ---- Công nợ từng người ----
  const people = new Map(data.partners.map(p => [p.id, { p, moneyIn: 0, moneyOut: 0, goodsIn: 0, goodsOut: 0, profit: 0, volume: 0, count: 0 }]));
  for (const i of live) {
    const w = people.get(i.o.partner_id);
    if (!w) continue;
    const got = i.need ? Math.min(1, Math.max(0, i.moved / i.need)) : 0;
    const paidPart = i.due ? Math.min(1, Math.max(0, i.paid / i.due)) : 0;
    const owedMoney = i.moneyLeft ? Math.max(0, Math.round(i.due * (i.o.growth_on === 'cost' && got > 0 ? 1 : got)) - i.paid) : 0;
    const owedGoods = i.goodsLeft ? Math.max(0, Math.round((paidPart - got) * (i.o.type === 'sell' ? i.o.qty : i.need))) : 0;
    i.owedMoney = owedMoney; i.owedGoods = owedGoods;
    if (i.active) { w.count++; w.volume += i.o.total; }
    if (i.o.type === 'sell') { w.moneyIn += owedMoney; w.goodsOut += owedGoods; if (i.active) w.profit += i.profit || 0; }
    else { w.moneyOut += owedMoney; w.goodsIn += owedGoods; }
  }

  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  return {
    now, orders, lots, sells, people, lastUnit,
    stock: {
      onHand: sum(data.goods.filter(g => g.order_id), g => g.qty),
      free: sum(lots, l => l.left), value: Math.round(sum(lots, l => l.left * l.unit)), short: sum(sells, s => s.short),
    },
    totals: {
      receivable: sum([...people.values()], w => w.moneyIn), payable: sum([...people.values()], w => w.moneyOut),
      goodsToGive: sum([...people.values()], w => w.goodsOut), goodsToGet: sum([...people.values()], w => w.goodsIn),
    },
  };
}

const within = (date, from, to) => dayOf(date) >= from && dayOf(date) <= to;

/** Kết quả kinh doanh trong khoảng ngày [from, to]. Chỉ tính đơn đã có tiền hoặc hàng chạy. */
export function summary(data, calc, from, to) {
  const sells = calc.sells.filter(s => s.active && within(s.o.date, from, to));
  const r = { revenue: 0, cost: 0, gross: 0, locked: 0, count: sells.length, unknown: 0, business: 0, personal: 0, personalIn: 0, cashIn: 0, cashOut: 0, days: [] };
  const byDay = new Map();
  for (const s of sells) {
    if (s.profit == null) { r.unknown++; continue; }
    r.revenue += s.o.total; r.cost += s.cost; r.gross += s.profit;
    if (s.locked) r.locked += s.profit;
    const d = byDay.get(dayOf(s.o.date)) || { profit: 0, revenue: 0, count: 0 };
    d.profit += s.profit; d.revenue += s.o.total; d.count++;
    byDay.set(dayOf(s.o.date), d);
  }
  for (const t of data.txs) {
    if (!within(t.date, from, to)) continue;
    if (t.kind !== 'transfer') t.amount > 0 ? r.cashIn += t.amount : r.cashOut -= t.amount;
    if (t.kind === 'business') r.business -= t.amount;
    if (t.kind === 'personal') t.amount < 0 ? r.personal -= t.amount : r.personalIn += t.amount;
  }
  r.margin = r.revenue ? r.gross / r.revenue * 100 : null;
  r.net = r.gross - r.business;
  for (let n = dayNum(from), e = dayNum(to); n <= e && r.days.length < 400; n++) {
    const k = dayStr(n); r.days.push({ date: k, ...(byDay.get(k) || { profit: 0, revenue: 0, count: 0 }) });
  }
  return r;
}

/** Sao kê: số dư đầu kỳ, từng dòng có số dư chạy, số dư cuối kỳ. */
export function statement(data, { from, to, account = '', partner = 0, kind = '' }) {
  const orderPartner = new Map(data.orders.map(o => [o.id, o.partner_id]));
  const links = groupBy(data.allocs, 'tx_id');
  const partial = !!(partner || kind); // lọc theo người/loại thì số dư không còn ý nghĩa
  const opening0 = data.accounts.filter(a => !account || a.name === account).reduce((s, a) => s + a.opening, 0);
  const rows = data.txs.filter(t => !account || t.account === account)
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id);
  let bal = opening0, opening = opening0, inn = 0, out = 0;
  const list = [];
  for (const t of rows) {
    if (dayOf(t.date) > to) break;
    if (dayOf(t.date) < from) { bal += t.amount; opening = bal; continue; }
    const al = links.get(t.id) || [];
    bal += t.amount;
    if (partner && !al.some(a => orderPartner.get(a.order_id) === partner)) continue;
    if (kind && (kind === 'inbox' ? !!t.kind : t.kind !== kind)) continue;
    t.amount > 0 ? inn += t.amount : out -= t.amount;
    list.push({ t, allocs: al, balance: partial ? null : bal });
  }
  return { opening: partial ? null : opening, closing: partial ? null : bal, in: inn, out, list };
}

/* ---------- Nhận diện nội dung chuyển khoản ---------- */
export const norm = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'D')
  .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
export const squash = s => norm(s).replace(/ /g, '');
export const keywordsOf = s => String(s || '').split(/[,;\n]/).map(norm).filter(k => k.length >= 3);
export const hasKeyword = (text, kw) => ` ${norm(text)} `.includes(` ${kw} `);

/* ---------- Mã VietQR (chuẩn EMVCo của NAPAS) ---------- */
export function vietqr({ bin, acc, amount, content }) {
  const f = (id, v) => id + pad(v.length) + v;
  let s = f('00', '01') + f('01', amount ? '12' : '11')
    + f('38', f('00', 'A000000727') + f('01', f('00', String(bin)) + f('01', String(acc))) + f('02', 'QRIBFTTA'))
    + f('53', '704') + (amount ? f('54', String(amount)) : '') + f('58', 'VN')
    + (content ? f('62', f('08', content)) : '') + '6304';
  let crc = 0xFFFF;
  for (const ch of s) { crc ^= ch.charCodeAt(0) << 8; for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xFFFF; }
  return s + crc.toString(16).toUpperCase().padStart(4, '0');
}
