// Kho dữ liệu trong bộ nhớ, dùng chung cho bản trên máy (ghi ra file) và bản web (ghi vào trình duyệt).
export const DEFAULTS = {
  my_bank_bin: '', my_bank_acc: '', my_bank_name: '',
  auto_create: true,
  cat_personal: ['Ăn uống', 'Đi lại', 'Mua sắm', 'Nhà cửa', 'Giải trí', 'Học tập', 'Khác'],
  cat_business: ['Phí ngân hàng', 'Quảng cáo', 'Công cụ', 'Hoàn tiền', 'Khác'],
};
const TABLES = {
  partners: { name: '', kind: 'customer', rate: 0, keyword: '', roblox: '', bank_bin: '', bank_acc: '', note: '', growth_on: null, growth_pct: 0, growth_days: 0, archived: 0 },
  orders: { code: '', type: 'sell', partner_id: 0, qty: 0, rate: 0, total: 0, fee_pct: 0, date: '', note: '', auto: 0, lot_id: null, growth_on: null, growth_pct: 0, growth_days: 0, status: 'open' },
  txs: { source: 'manual', ext_id: null, date: '', amount: 0, content: '', other: '', account: 'Tiền mặt', kind: null, category: '' },
  allocs: { tx_id: 0, order_id: 0, amount: 0 },
  goods: { source: 'manual', ext_id: null, date: '', qty: 0, who: '', note: '', order_id: null, ignored: 0 },
  rules: { keyword: '', kind: 'personal', category: '' },
};
export const emptyData = () => ({
  version: 1, seq: 1, settings: {}, accounts: [{ name: 'Tiền mặt', opening: 0 }],
  ...Object.fromEntries(Object.keys(TABLES).map(t => [t, []])),
});

export class Store {
  /** `save(data)` được gọi sau mỗi lần thay đổi trọn vẹn. */
  constructor(data, save = () => {}) { this.data = Store.check(data); this.save = save; this.depth = 0; this.rev = 1; }

  static check(d) {
    if (!d || d.version !== 1 || !Array.isArray(d.accounts) || !Object.keys(TABLES).every(t => Array.isArray(d[t]))) throw new Error('File dữ liệu không đúng định dạng');
    // Bổ sung cột còn thiếu để file sao lưu cũ vẫn mở được
    for (const [t, def] of Object.entries(TABLES)) d[t] = d[t].map(r => ({ ...def, ...r }));
    d.settings ||= {};
    return d;
  }
  setting(k) { return this.data.settings[k] ?? DEFAULTS[k]; }
  get(table, id) { return this.data[table].find(r => r.id === id); }
  need(table, id, what) { const r = this.get(table, Number(id)); if (!r) throw new Error(`Không tìm thấy ${what}`); return r; }
  /** Thêm dòng; trả về null nếu ext_id đã có (giao dịch kéo về bị trùng). */
  insert(table, row) {
    if (row.ext_id != null && this.data[table].some(r => r.ext_id === row.ext_id && r.source === row.source)) return null;
    const r = { ...TABLES[table], ...row, id: this.data.seq++ };
    this.data[table].push(r);
    return r;
  }
  remove(table, test) { this.data[table] = this.data[table].filter(r => !test(r)); }
  account(name) { if (!this.data.accounts.some(a => a.name === name)) this.data.accounts.push({ name, opening: 0 }); return name; }

  /** Chạy trọn gói: lỗi giữa chừng (kể cả lỗi lúc lưu) thì trả dữ liệu về như cũ. */
  tx(fn) {
    if (this.depth) return fn();
    const before = structuredClone(this.data);
    this.depth++;
    try { const r = fn(); this.save(this.data); this.rev++; return r; }
    catch (e) { this.data = before; throw e; }
    finally { this.depth--; }
  }
}
