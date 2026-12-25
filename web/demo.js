// Dữ liệu mẫu, toàn bộ là tên giả. Ngày được tính lùi từ hôm nay để lúc nào mở cũng thấy số liệu mới.
import { addDays, stamp } from './core.js';
import { emptyData, Store } from './store.js';
import { run } from './actions.js';
import { addGoods, addMoney } from './match.js';

export function demoData(now = stamp()) {
  const db = new Store(emptyData());
  const at = (ago, time = '10:00:00') => `${addDays(now, -ago)} ${time}`;
  const BANK = 'MBBank 0000000000';
  const last = () => db.data.orders.at(-1);
  const bank = (ago, amount, content, time) => addMoney(db, { source: 'demo', ext_id: `b${db.data.seq}`, date: at(ago, time), amount, content, account: BANK });
  const robux = (ago, qty, who, time) => addGoods(db, { source: 'demo', ext_id: `r${db.data.seq}`, date: at(ago, time), qty, who, note: 'Group payout' });

  run(db, 'saveSettings', { my_bank_bin: '970422', my_bank_acc: '0000000000', my_bank_name: 'TAI KHOAN MAU' });
  run(db, 'saveAccount', { name: BANK, opening: 18500000 });
  run(db, 'saveAccount', { name: 'Tiền mặt', opening: 1200000 });

  run(db, 'savePartner', { kind: 'supplier', name: 'Nguồn Kho Sỉ', rate: 102, keyword: 'KHOSI', roblox: 'khosi_demo', note: 'Rate cố định' });
  const lai = run(db, 'savePartner', { kind: 'supplier', name: 'Nguồn Lãi Kép', rate: 98, keyword: 'NGUONLK', roblox: 'laikep_demo', growth_on: 'cost', growth_pct: 1.5, growth_days: 3, note: 'Lấy hàng trước, trả sau, 3 ngày cộng 1,5%' });
  run(db, 'savePartner', { kind: 'customer', name: 'Khách An', rate: 128, keyword: 'KHACHAN', roblox: 'an_demo' });
  const binh = run(db, 'savePartner', { kind: 'customer', name: 'Khách Bình', rate: 124, keyword: 'KHACHBINH', roblox: 'binh_demo', note: 'Mối quen, hay lấy trước trả sau' });
  run(db, 'savePartner', { kind: 'customer', name: 'Khách Chi', rate: 135, keyword: 'KHACHCHI', roblox: 'chi_demo' });
  const shop = run(db, 'savePartner', { kind: 'customer', name: 'Shop Dương', rate: 119, keyword: 'SHOPDUONG', roblox: 'duong_demo', note: 'Lấy sỉ' });
  for (const [keyword, category] of [['GRABFOOD, HIGHLANDS, QUAN COM', 'Ăn uống'], ['GRAB, XANG DAU', 'Đi lại'], ['SHOPEE', 'Mua sắm'], ['TIEN NHA', 'Nhà cửa'], ['NETFLIX', 'Giải trí']])
    db.insert('rules', { keyword, kind: 'personal', category });
  db.insert('rules', { keyword: 'QUANG CAO', kind: 'business', category: 'Quảng cáo' });

  bank(27, -5100000, 'KHOSI lay hang dot 1'); robux(27, 50000, 'khosi_demo', '10:30:00');
  bank(26, 1280000, 'KHACHAN mua robux'); robux(26, -10000, 'an_demo', '11:00:00');
  bank(25, -65000, 'GRABFOOD 8841'); bank(24, -3500000, 'TIEN NHA thang nay');
  robux(23, -12000, 'binh_demo'); bank(21, 1488000, 'KHACHBINH tra tien');
  bank(22, 1350000, 'KHACHCHI ck'); robux(22, -10000, 'chi_demo', '15:00:00');
  bank(20, -210000, 'XANG DAU 12'); bank(19, 1785000, 'SHOPDUONG lay si'); robux(19, -15000, 'duong_demo', '13:00:00');
  bank(18, -4080000, 'KHOSI dot 2'); robux(18, 40000, 'khosi_demo', '10:40:00'); bank(17, -489000, 'SHOPEE don hang');
  bank(16, 2560000, 'KHACHAN 20k'); robux(16, -20000, 'an_demo', '20:00:00'); bank(15, -300000, 'QUANG CAO fb');
  bank(13, 675000, 'KHACHCHI ck'); robux(13, -5000, 'chi_demo', '09:20:00'); bank(12, -78000, 'HIGHLANDS COFFEE');

  // Lô lãi kép: nhận hàng trước, mới trả một phần
  run(db, 'saveOrder', { type: 'buy', partner_id: lai, qty: 60000, total: 5880000, date: at(11), growth_on: 'cost', growth_pct: 1.5, growth_days: 3, note: 'Nhận hàng trước, trả dần' });
  const lot = last();
  robux(11, 60000, 'laikep_demo', '10:20:00'); bank(6, -3000000, `${lot.code} tra truoc 1 phan`);

  bank(10, 2380000, 'SHOPDUONG 20k'); robux(10, -20000, 'duong_demo', '16:00:00');
  bank(8, 1024000, 'KHACHAN'); robux(8, -8000, 'an_demo', '18:30:00'); bank(8, -260000, 'NETFLIX');
  run(db, 'saveOrder', { type: 'sell', partner_id: binh, qty: 10000, total: 1250000, fee_pct: 30, date: at(5), note: 'Giao qua gamepass, mình chịu 30%' });
  { const o = last(); bank(5, 1250000, `MBVCB.99 ${o.code} CT tu tk 1234`); robux(5, -14286, 'binh_demo', '14:00:00'); }
  bank(4, -5100000, 'KHOSI dot 3 tien truoc', '09:00:00'); robux(3, 20000, 'khosi_demo', '21:00:00'); // nguồn mới giao một phần
  bank(4, 2025000, 'KHACHCHI 15k'); robux(4, -15000, 'chi_demo', '12:00:00'); bank(3, -96000, 'QUAN COM trua');
  robux(2, -8000, 'binh_demo'); // giao trước, chưa trả tiền
  bank(1, 1920000, 'KHACHAN dat truoc 15k'); // tiền trước, chưa giao
  bank(1, 500000, 'CT tu NGUYEN VAN X'); // không nhận ra -> cần xử lý
  bank(0, -150000, 'POS 0412 CUA HANG', '00:05:00');
  run(db, 'saveOrder', { type: 'sell', partner_id: shop, qty: 25000, total: 2950000, date: at(0, '00:10:00'), note: 'Đang chờ khách chuyển khoản' });
  return db.data;
}
