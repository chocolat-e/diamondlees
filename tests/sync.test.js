// Kéo dữ liệu từ ngân hàng / Roblox, dùng máy chủ giả.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchBank } from '../server/bank.js';
import { fetchRoblox } from '../server/roblox.js';

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
const mock = (t, fn) => { const calls = []; t.mock.method(globalThis, 'fetch', async (u, o) => { calls.push({ url: new URL(u), o }); return fn(new URL(u), o); }); return calls; };
const tx = (id, day, i, o) => ({ id, transaction_date: `2026-12-${day} 08:00:00`, account_number: '1', bank_brand_name: 'MB', amount_in: i, amount_out: o, transaction_content: 'x' });

test('SePay: đọc hết các trang, đúng token, bỏ khoản trước ngày bắt đầu', async t => {
  const calls = mock(t, u => u.searchParams.get('page') === '1' ? reply({ data: [tx('a', '01', 5, 0), tx('b', '10', 100000, 0)], meta: { pagination: { has_more: true } } }) : reply({ data: [tx('c', '11', 0, 50000)], meta: { pagination: { has_more: false } } }));
  const r = await fetchBank('sepay', 'TOKEN123', '2026-12-10');
  assert.deepEqual(r.map(x => [x.ext_id, x.amount]), [['b', 100000], ['c', -50000]]);
  assert.equal(calls.length, 2); assert.equal(calls[0].url.host, 'userapi.sepay.vn'); assert.equal(calls[0].o.headers.Authorization, 'Bearer TOKEN123');
});
test('Casso: tiền ra là số âm, có tên người chuyển', async t => {
  mock(t, () => reply({ error: 0, data: { totalPages: 1, records: [{ id: 7, description: 'ck', amount: -9000, when: '2026-12-12 09:00:00', corresponsiveName: 'NGUYEN VAN A', bankCodeName: 'mb' }] } }));
  const [r] = await fetchBank('casso', 'K', '2026-12-10'); assert.deepEqual([r.amount, r.other, r.date], [-9000, 'NGUYEN VAN A', '2026-12-12 09:00:00']);
});
test('token sai thì báo rõ và đánh dấu để ngừng gọi', async t => {
  mock(t, () => reply({}, 401)); await assert.rejects(fetchBank('sepay', 'x', '2026-12-10'), e => e.auth === true);
});
test('Roblox: chỉ gọi GET tới roblox.com, dừng khi gặp giao dịch đã có', async t => {
  const calls = mock(t, u => u.pathname.endsWith('/authenticated') ? reply({ id: 9, name: 'me' }) : u.pathname.endsWith('/currency') ? reply({ robux: 777 })
    : reply({ data: u.searchParams.get('transactionType') === 'GroupPayout' ? [{ idHash: 'n1', created: '2026-12-20T05:00:00Z', agent: { name: 'khach' }, currency: { amount: 500 } }, { idHash: 'cu', created: '2026-12-19T05:00:00Z', agent: { name: 'khach' }, currency: { amount: 300 } }] : [], nextPageCursor: null }));
  const r = await fetchRoblox('COOKIE', { group: '55', personal: false, from: '2026-12-01', known: id => id.endsWith(':cu') });
  assert.equal(r.groupRobux, 777); assert.deepEqual(r.rows.map(x => [x.qty, x.who]), [[-500, 'khach']]);
  assert.ok(calls.every(c => c.url.host.endsWith('.roblox.com') && !c.o.method && c.o.redirect === 'error'));
});
