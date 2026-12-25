// Kéo giao dịch ngân hàng qua SePay hoặc Casso. Chỉ đọc, không chuyển tiền được.
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url, headers) {
  const r = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Khoá kết nối ngân hàng sai hoặc hết hạn'), { auth: true });
  if (r.status === 429) throw new Error('Gọi quá nhanh, sẽ tự thử lại');
  if (!r.ok) throw new Error(`Máy chủ trả lỗi ${r.status}`);
  return r.json();
}
const time = s => { const t = String(s || '').replace('T', ' ').slice(0, 19); return t.length === 10 ? t + ' 00:00:00' : t; };

export function parseSepay(x) {
  const inn = Math.round(Number(x.amount_in) || 0), out = Math.round(Number(x.amount_out) || 0);
  return { source: 'sepay', ext_id: String(x.id), date: time(x.transaction_date), amount: inn - out,
    content: String(x.transaction_content || ''), other: '', account: `${x.bank_brand_name || 'NH'} ${x.account_number || ''}`.trim() };
}
export function parseCasso(x) {
  return { source: 'casso', ext_id: String(x.id), date: time(x.when), amount: Math.round(Number(x.amount) || 0),
    content: String(x.description || ''), other: [x.corresponsiveName, x.corresponsiveAccount].filter(Boolean).join(' '),
    account: `${String(x.bankCodeName || 'NH').replace(/_.*/, '').toUpperCase()} ${x.bankSubAccId || ''}`.trim() };
}

/** Trả về các giao dịch từ ngày `from` (YYYY-MM-DD), cũ trước mới sau. */
export async function fetchBank(provider, token, from) {
  const rows = [];
  for (let page = 1; page <= 200; page++) {
    if (page > 1) await sleep(450); // SePay giới hạn 3 lượt/giây
    if (provider === 'sepay') {
      const u = new URL('https://userapi.sepay.vn/v2/transactions');
      u.search = new URLSearchParams({ transaction_date_from: from + ' 00:00:00', transaction_date_sort: 'asc', per_page: 100, page });
      const j = await getJson(u, { Authorization: 'Bearer ' + token });
      rows.push(...(j.data || []).map(parseSepay));
      if (!j.meta?.pagination?.has_more) break;
    } else if (provider === 'casso') {
      const u = new URL('https://oauth.casso.vn/v2/transactions');
      u.search = new URLSearchParams({ fromDate: from, sort: 'ASC', pageSize: 100, page });
      const j = await getJson(u, { Authorization: 'Apikey ' + token });
      if (j.error) throw new Error('Casso: ' + (j.message || j.error));
      rows.push(...(j.data?.records || []).map(parseCasso));
      if (page >= (j.data?.totalPages || 1)) break;
    } else throw new Error('Chưa chọn nơi kết nối ngân hàng');
  }
  return rows.filter(r => r.amount && r.date >= from);
}
