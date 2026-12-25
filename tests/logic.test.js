import test from 'node:test';
import assert from 'node:assert/strict';
import { compound, compute, spendOf, statement, summary, vietqr, norm, hasKeyword } from '../web/core.js';
import { Store, emptyData } from '../web/store.js';
import { run } from '../web/actions.js';
import { addGoods, addMoney, rematch } from '../web/match.js';
import { demoData } from '../web/demo.js';
import { parseSepay, parseCasso } from '../server/bank.js';
import { parseTx } from '../server/roblox.js';
import { seal, unseal } from '../server/secret.js';

const D = n => `2026-12-${String(n).padStart(2, '0')} 10:00:00`;
let ext = 0;
const setup = (sup = {}) => {
  const db = new Store(emptyData());
  const s = run(db, 'savePartner', { kind: 'supplier', name: 'Nguồn', rate: 100, keyword: 'NGUON1', roblox: 'nguon_rb', ...sup });
  const c = run(db, 'savePartner', { kind: 'customer', name: 'Khách A', rate: 125, keyword: 'KHACHA', roblox: 'khach_rb' });
  return { db, s, c, bank: (day, amount, content) => addMoney(db, { source: 't', ext_id: String(++ext), date: D(day), amount, content, account: 'MB' }),
    robux: (day, qty, who) => addGoods(db, { source: 't', ext_id: String(++ext), date: D(day), qty, who }),
    info: (id, now = D(25)) => compute(db.data, now).orders.get(id), last: () => db.data.orders.at(-1) };
};
const sell = (x, o) => run(x.db, 'saveOrder', { type: 'sell', partner_id: x.c, date: D(5), ...o });
const buy = (x, o) => run(x.db, 'saveOrder', { type: 'buy', partner_id: x.s, date: D(1), ...o });

test('lãi kép: cộng dồn đúng công thức gốc × (1 + r)^n', () => {
  const r = compound({ base: 1e7, pct: 1, every: 1, start: D(1), now: D(11) });
  assert.ok(Math.abs(r.total - 1e7 * 1.01 ** 10) <= 10);
  assert.equal(compound({ base: 1e7, pct: 2, every: 3, start: D(1), now: D(3) }).interest, 0, 'chưa đủ kỳ thì chưa có lãi');
  assert.equal(compound({ base: 1e7, pct: 2, every: 3, start: D(1), now: D(4) }).interest, 200000);
});
test('lãi kép: trả bớt thì lãi giảm, trả hết thì ngừng', () => {
  const part = compound({ base: 1e7, pct: 1, every: 1, start: D(1), now: D(3), paid: [{ date: D(2), amount: 5e6 }] });
  assert.equal(part.interest, 100000 + 51000);
  assert.equal(part.left, 5151000);
  assert.deepEqual(part.next, { date: '2026-12-04', add: 51510 });
  const full = compound({ base: 1e7, pct: 1, every: 1, start: D(1), now: D(25), paid: [{ date: D(1), amount: 1e7 }] });
  assert.equal(full.total, 1e7); assert.equal(full.running, false); assert.equal(full.next, null);
});
test('lãi kép: trả đúng số app đang hiện vào ngày đến kỳ là hết nợ', () => {
  const o = { base: 1e7, pct: 1, every: 5, start: D(1), now: D(6) }, due = compound(o).total;
  const r = compound({ ...o, now: D(25), paid: [{ date: D(6), amount: due }] });
  assert.deepEqual([due, r.total, r.left], [10100000, 10100000, 0]);
});
test('chuyển tiền cho nguồn có từ khoá -> tự ghi đơn mua', () => {
  const x = setup(), r = x.bank(1, -1000000, 'MBVCB.123.Nguon1 lay hang.CT tu 0123');
  assert.match(r.did, /Tự tạo đơn mua/);
  const i = x.info(x.last().id);
  assert.deepEqual([i.o.type, i.o.qty, i.money, i.goods], ['buy', 10000, 'full', 'none']);
});
test('rate mỗi khách khác nhau, lãi từng đơn, margin', () => {
  const x = setup(); buy(x, { qty: 10000, total: 1000000 });
  const vip = run(x.db, 'savePartner', { kind: 'customer', name: 'Vip', rate: 110, keyword: 'VIPVIP' });
  x.bank(2, 500000, 'KHACHA'); const a = x.last(); x.bank(3, 440000, 'vipvip mua'); const b = x.last();
  assert.equal(b.partner_id, vip);
  assert.deepEqual([a.qty, x.info(a.id).profit, x.info(a.id).margin], [4000, 100000, 20]);
  assert.deepEqual([b.qty, x.info(b.id).profit], [4000, 40000]);
});
test('khớp theo mã dù ngân hàng chèn dấu cách, viết thường', () => {
  const x = setup(), id = sell(x, { qty: 1000, total: 125000 }), code = x.info(id).o.code;
  x.bank(6, 125000, `ck ${code.slice(0, 4).toLowerCase()} ${code.slice(4)} cam on`);
  assert.equal(x.info(id).money, 'full'); assert.equal(x.db.data.orders.length, 1);
});
test('tiền ra mang mã đơn bán thì không tự nhận bừa', () => {
  const x = setup(), id = sell(x, { qty: 1000, total: 125000 });
  assert.equal(x.bank(6, -125000, x.info(id).o.code).did, null);
});
test('hàng trước tiền sau: giao rồi khách trả, không đẻ thêm đơn', () => {
  const x = setup(); buy(x, { qty: 10000, total: 1000000 });
  x.robux(4, -4000, 'Khach_RB');
  const i = x.info(x.last().id);
  assert.deepEqual([i.o.total, i.goods, i.money, i.owedMoney], [500000, 'full', 'none', 500000]);
  x.bank(9, 500000, 'KHACHA tra');
  assert.equal(x.db.data.orders.length, 2); assert.equal(x.info(i.o.id).done, true);
});
test('tiền trước hàng sau: nhận tiền rồi mới giao', () => {
  const x = setup(); buy(x, { qty: 10000, total: 1000000 });
  x.bank(4, 500000, 'KHACHA'); const id = x.last().id;
  assert.equal(x.info(id).owedGoods, 4000); assert.equal(x.info(id).locked, false);
  x.robux(6, -4000, 'khach_rb'); assert.equal(x.info(id).goods, 'full');
});
test('trả nợ đơn cũ trước, dư ra mới thành đơn mới', () => {
  const x = setup(), a = sell(x, { qty: 1000, total: 125000, date: D(1) }), b = sell(x, { qty: 2000, total: 250000, date: D(2) });
  x.bank(5, 625000, 'KHACHA');
  assert.equal(x.info(a).money, 'full'); assert.equal(x.info(b).money, 'full');
  assert.deepEqual([x.last().auto, x.last().total], [1, 250000]);
});
test('bán trước khi có hàng: tạm tính, nhập về thì thành vốn thật', () => {
  const x = setup(), id = sell(x, { qty: 1000, total: 125000 });
  assert.deepEqual([x.info(id).short, x.info(id).cost], [1000, 100000]);
  buy(x, { qty: 1000, total: 90000, date: D(8) });
  assert.deepEqual([x.info(id).short, x.info(id).cost], [0, 90000]);
});
test('hàng nhập trước bán trước, và chọn riêng một lô', () => {
  const x = setup(); buy(x, { qty: 1000, total: 90000, date: D(1) }); const l2 = buy(x, { qty: 1000, total: 110000, date: D(2) });
  assert.equal(x.info(sell(x, { qty: 1500, total: 187500 })).cost, 145000);
  const y = setup(); buy(y, { qty: 1000, total: 90000, date: D(1) }); const m2 = buy(y, { qty: 1000, total: 110000, date: D(2) });
  assert.equal(y.info(sell(y, { qty: 500, total: 62500, lot_id: m2 })).cost, 55000); assert.ok(l2);
});
test('lãi kép làm đổi lãi của đơn bán lấy từ lô đó, trả hết thì chốt', () => {
  const x = setup(), lot = buy(x, { qty: 10000, total: 1000000, growth_on: 'cost', growth_pct: 10, growth_days: 10 });
  x.robux(1, 10000, 'nguon_rb'); const id = sell(x, { qty: 10000, total: 1250000 });
  run(x.db, 'payOrder', { order_id: id, amount: 1250000, date: D(5) }); run(x.db, 'moveGoods', { order_id: id, qty: 10000, date: D(5) });
  assert.equal(x.info(id, D(10)).profit, 250000); assert.equal(x.info(id, D(11)).profit, 150000); assert.equal(x.info(id, D(21)).profit, 40000);
  assert.equal(x.info(id, D(11)).locked, false);
  run(x.db, 'payOrder', { order_id: lot, amount: 1100000, date: D(12) });
  assert.equal(x.info(id, D(28)).profit, 150000); assert.equal(x.info(id, D(28)).locked, true);
});
test('lãi kép tính trên hàng: để lâu được nhiều hàng hơn, vốn rẻ đi', () => {
  const x = setup(), id = buy(x, { qty: 10000, total: 1000000, growth_on: 'qty', growth_pct: 10, growth_days: 5 });
  assert.equal(x.info(id, D(11)).need, 12100);
  run(x.db, 'moveGoods', { order_id: id, qty: 12100, date: D(11) });
  assert.equal(x.info(id, D(28)).need, 12100); assert.equal(x.info(id, D(28)).goods, 'full');
});
test('phí gamepass 30% tính vào vốn', () => {
  assert.equal(spendOf(7000, 30), 10000); assert.equal(spendOf(1000, 30), 1429); assert.equal(spendOf(1000, 0), 1000);
  const x = setup(); buy(x, { qty: 10000, total: 1000000 });
  assert.equal(x.info(sell(x, { qty: 7000, total: 875000, fee_pct: 30 })).profit, -125000);
});
test('chi tiêu cá nhân tách khỏi lãi buôn', () => {
  const x = setup(); buy(x, { qty: 10000, total: 1000000 }); x.bank(3, 1250000, 'KHACHA'); const t = x.bank(4, -80000, 'GRABFOOD 1');
  run(x.db, 'classifyTx', { id: t.id, kind: 'personal', category: 'Ăn uống', remember: 'GRABFOOD' });
  assert.equal(x.bank(5, -20000, 'thanh toan grabfood 2').did, 'Phân loại: Ăn uống');
  const s = summary(x.db.data, compute(x.db.data, D(25)), '2026-12-01', '2026-12-25');
  assert.deepEqual([s.gross, s.net, s.personal], [250000, 250000, 100000]);
});
test('gỡ khoản tiền thì đơn máy tự tạo biến mất; kéo trùng thì bỏ qua', () => {
  const x = setup(), t = { source: 't', ext_id: 'same', date: D(2), amount: 500000, content: 'KHACHA', account: 'MB' };
  const a = addMoney(x.db, { ...t }); assert.equal(addMoney(x.db, { ...t }), null); assert.equal(x.db.data.orders.length, 1);
  run(x.db, 'unlinkTx', { id: a.id }); assert.equal(x.db.data.orders.length, 0);
  assert.equal(rematch(x.db), 1); assert.equal(x.db.data.orders.length, 1);
});
test('hai khách trùng từ khoá thì để người dùng tự chọn', () => {
  const x = setup(); run(x.db, 'savePartner', { kind: 'customer', name: 'Khách A2', rate: 120, keyword: 'KHACHA' });
  assert.equal(x.bank(2, 500000, 'KHACHA').did, null);
});
test('sao kê: đầu kỳ + vào - ra = cuối kỳ', () => {
  const x = setup(); x.db.data.accounts.push({ name: 'MB', opening: 1000000 }); x.bank(1, 300000, 'a'); x.bank(5, 200000, 'b'); x.bank(6, -50000, 'c'); x.bank(20, 9, 'd');
  const s = statement(x.db.data, { from: '2026-12-05', to: '2026-12-10' });
  assert.deepEqual([s.opening, s.in, s.out, s.closing, s.list.length], [1300000, 200000, 50000, 1450000, 2]);
});
test('lỗi giữa chừng hoặc nhập sai thì sổ giữ nguyên', () => {
  const x = setup(), before = JSON.stringify(x.db.data);
  assert.throws(() => sell(x, { qty: 0, total: 1 })); assert.throws(() => sell(x, { qty: 5, total: 'abc' })); assert.throws(() => run(x.db, 'constructor', {}));
  assert.throws(() => run(x.db, 'restore', { data: { version: 9 } }));
  x.db.save = () => { throw new Error('hết chỗ'); }; assert.throws(() => sell(x, { qty: 5, total: 5 }), /hết chỗ/);
  assert.equal(JSON.stringify(x.db.data), before);
});
test('VietQR đúng chuẩn và đúng mã kiểm tra', () => {
  const s = vietqr({ bin: '970422', acc: '0123456789', amount: 125000, content: 'BH234567' });
  assert.match(s, /^000201010212/); assert.match(s, /5406125000/); assert.match(s, /62120808BH2345676304[0-9A-F]{4}$/);
});
test('chữ có dấu và từ khoá nguyên từ', () => {
  assert.equal(norm('Nguyễn Văn Đức'), 'NGUYEN VAN DUC'); assert.ok(!hasKeyword('ANHKHOA', 'ANH'));
});
test('đọc đúng dữ liệu SePay, Casso, Roblox', () => {
  assert.deepEqual(parseSepay({ id: 'u1', transaction_date: '2026-12-20 14:15:00', account_number: '01', amount_in: 0, amount_out: 500000, transaction_content: 'x', bank_brand_name: 'ACB' }),
    { source: 'sepay', ext_id: 'u1', date: '2026-12-20 14:15:00', amount: -500000, content: 'x', other: '', account: 'ACB 01' });
  assert.equal(parseCasso({ id: 5, amount: -193000, when: '2026-04-15T00:00:00', bankCodeName: 'acb_digi', bankSubAccId: '8' }).account, 'ACB 8');
  const t = (scope, type) => parseTx({ idHash: 'h', created: '2026-12-20T03:00:00Z', agent: { name: 'a' }, currency: { amount: -5 } }, scope, type).qty;
  assert.deepEqual([t('group', 'GroupPayout'), t('user', 'GroupPayout'), t('user', 'Purchase'), t('group', 'Sale')], [-5, 5, -5, 5]);
});
test('khoá kết nối được Windows mã hoá', { skip: process.platform !== 'win32' }, () => {
  const s = seal('khoa-thu-123'); assert.ok(!Buffer.from(s, 'base64').includes('khoa-thu')); assert.equal(unseal(s), 'khoa-thu-123');
});
test('dữ liệu mẫu dựng được, có đủ các tình huống', () => {
  const d = demoData(), c = compute(d);
  assert.ok(d.txs.some(t => !t.kind)); assert.ok(c.totals.receivable > 0 && c.totals.payable > 0 && c.totals.goodsToGive > 0 && c.totals.goodsToGet > 0);
});
