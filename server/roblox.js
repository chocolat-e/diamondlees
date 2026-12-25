// Đọc số dư và lịch sử Robux. Chỉ dùng lệnh GET nên không thể gửi Robux đi đâu.
// Roblox chưa có API chính thức cho quỹ group, đây là các địa chỉ mà trang web Roblox dùng;
// Roblox đổi thì chỉ cần sửa file này.
import { createHash } from 'node:crypto';
import { stamp } from '../web/core.js';

const ECO = 'https://economy.roblox.com', USERS = 'https://users.roblox.com';

async function get(url, cookie) {
  const r = await fetch(url, { headers: { Cookie: '.ROBLOSECURITY=' + cookie, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (r.status === 401) throw Object.assign(new Error('Phiên đăng nhập Roblox hết hạn, cần dán cookie mới'), { auth: true });
  if (r.status === 403) throw new Error('Tài khoản này không có quyền xem quỹ của group');
  if (r.status === 429) throw new Error('Roblox báo gọi quá nhanh, sẽ tự thử lại');
  if (!r.ok) throw new Error(`Roblox trả lỗi ${r.status}`);
  return r.json();
}
export const whoAmI = cookie => get(USERS + '/v1/users/authenticated', cookie);

/** Chiều Robux suy từ loại giao dịch, không tin vào dấu của số. */
export function parseTx(x, scope, type) {
  const amount = Math.abs(Math.round(Number(x.currency?.amount) || 0));
  const sign = type === 'Sale' ? 1 : type === 'Purchase' ? -1 : scope === 'group' ? -1 : 1; // GroupPayout: group chi ra, cá nhân nhận vào
  const who = String(x.agent?.name || '');
  const id = x.idHash || (x.id ? String(x.id) : createHash('sha1').update([x.created, who, amount, type].join('|')).digest('hex'));
  const label = { Sale: 'Bán gamepass/vật phẩm', Purchase: 'Mua gamepass/vật phẩm', GroupPayout: 'Group payout' }[type];
  return { source: 'roblox', ext_id: `${scope}:${type}:${id}`, date: stamp(new Date(x.created)), qty: sign * amount, who,
    note: [label, x.details?.name].filter(Boolean).join(': ') };
}

export async function fetchRoblox(cookie, { group, personal, from, known }) {
  const me = await whoAmI(cookie);
  const out = { me: me.name, robux: null, groupRobux: null, rows: [] };
  const jobs = [];
  if (personal) {
    out.robux = (await get(ECO + '/v1/user/currency', cookie)).robux ?? null;
    for (const t of ['Sale', 'GroupPayout', 'Purchase']) jobs.push(['user', `${ECO}/v2/users/${me.id}/transactions`, t]);
  }
  if (group) {
    out.groupRobux = (await get(`${ECO}/v1/groups/${group}/currency`, cookie)).robux ?? null;
    for (const t of ['GroupPayout', 'Sale']) jobs.push(['group', `${ECO}/v2/groups/${group}/transactions`, t]);
  }
  for (const [scope, url, type] of jobs) {
    let cursor = '';
    for (let page = 0; page < 10; page++) {
      const j = await get(`${url}?${new URLSearchParams({ transactionType: type, limit: 100, cursor })}`, cookie);
      const rows = (j.data || []).map(x => parseTx(x, scope, type));
      const fresh = rows.filter(r => r.qty && r.date >= from && !known(r.ext_id));
      out.rows.push(...fresh);
      cursor = j.nextPageCursor;
      if (!cursor || !fresh.length) break; // hết trang mới
      await new Promise(r => setTimeout(r, 600));
    }
  }
  out.rows.sort((a, b) => a.date < b.date ? -1 : 1);
  return out;
}
