// Ghi file Excel tối giản, không cần thư viện ngoài.
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const x = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };

function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0, dirLen = 0;
  const head = (size, u32, u16) => { const v = new DataView(new ArrayBuffer(size)); u32.forEach(([p, n]) => v.setUint32(p, n, true)); u16.forEach(([p, n]) => v.setUint16(p, n, true)); return new Uint8Array(v.buffer); };
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), crc = crc32(d);
    parts.push(head(30, [[0, 0x04034b50], [14, crc], [18, d.length], [22, d.length]], [[4, 20], [6, 0x0800], [12, 0x21], [26, n.length]]), n, d);
    dir.push(head(46, [[0, 0x02014b50], [16, crc], [20, d.length], [24, d.length], [42, off]], [[4, 20], [6, 20], [8, 0x0800], [14, 0x21], [28, n.length]]), n);
    off += 30 + n.length + d.length; dirLen += 46 + n.length;
  }
  return new Blob([...parts, ...dir, head(22, [[0, 0x06054b50], [12, dirLen], [16, off]], [[8, files.length], [10, files.length]])],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** sheets = [{ name, widths, rows }]; ô = số | chuỗi | null | { v, s: 'h' (đậm) | 'p' (một số lẻ) } */
export function xlsx(sheets) {
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const PK = 'http://schemas.openxmlformats.org/package/2006', OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const cell = (v, r, c) => {
    let s = 0;
    if (v && typeof v === 'object') { s = v.s === 'h' ? 1 : v.s === 'p' ? 3 : 0; v = v.v; }
    if (v == null || v === '') return '';
    const ref = col(c) + (r + 1);
    return typeof v === 'number' ? `<c r="${ref}" s="${s || 2}"><v>${v}</v></c>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  };
  const body = s => `${HEAD}<worksheet xmlns="${NS}"><cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${
    s.rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="${PK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="${PK}/relationships"><Relationship Id="rId1" Type="${OD}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${HEAD}<workbook xmlns="${NS}" xmlns:r="${OD}"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${PK}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${OD}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${OD}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${HEAD}<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, body(s)]),
  ]);
}
