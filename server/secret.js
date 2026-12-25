// Token ngân hàng và cookie Roblox được Windows mã hoá (DPAPI):
// chỉ đúng tài khoản Windows này trên đúng máy này mới mở lại được.
import { spawnSync } from 'node:child_process';

function dpapi(op, input) {
  const script = `$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;` +
    `$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());` +
    `$r=[Security.Cryptography.ProtectedData]::${op}($b,$null,'CurrentUser');[Console]::Out.Write([Convert]::ToBase64String($r))`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { input, encoding: 'utf8', windowsHide: true, timeout: 20000 });
  if (r.status !== 0 || !r.stdout) throw new Error('Windows không mã hoá/giải mã được khoá kết nối trên máy này');
  return r.stdout.trim();
}
export const seal = text => dpapi('Protect', Buffer.from(text, 'utf8').toString('base64'));
export const unseal = b64 => Buffer.from(dpapi('Unprotect', b64), 'base64').toString('utf8');
