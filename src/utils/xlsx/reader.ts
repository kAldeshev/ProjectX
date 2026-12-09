import { tr } from '../../i18n';
// Reads the cell values of one sheet from an .xlsx file (as saved by Excel, Google Sheets or LibreOffice).
import { unzipSync, strFromU8 } from 'fflate';

export type Row = (string | number | null)[];

const decode = (s: string) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&amp;/g, '&');

/** Text of all <t> runs inside a piece of XML (rich text is split into several). */
const texts = (xml: string) => [...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => decode(m[1])).join('');

function colIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

/** Names of the sheets, in order. */
export function listSheets(bytes: Uint8Array): string[] {
  const files = unzipSync(bytes, { filter: f => f.name === 'xl/workbook.xml' });
  const wb = files['xl/workbook.xml'];
  if (!wb) throw new Error(tr('Это не файл Excel (.xlsx)'));
  return [...strFromU8(wb).matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)].map(m => decode(attr(m[0], 'name') ?? ''));
}

/**
 * Rows of the sheet with this name (or of the first sheet when it is missing), as plain values:
 * text as strings, numbers and dates as numbers.
 */
export function readSheet(bytes: Uint8Array, preferred?: string): Row[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error(tr('Это не файл Excel (.xlsx)'));
  }
  const wbXml = files['xl/workbook.xml'] && strFromU8(files['xl/workbook.xml']);
  const relsXml = files['xl/_rels/workbook.xml.rels'] && strFromU8(files['xl/_rels/workbook.xml.rels']);
  if (!wbXml || !relsXml) throw new Error(tr('Это не файл Excel (.xlsx)'));

  const sheets = [...wbXml.matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)].map(m => ({
    name: decode(attr(m[0], 'name') ?? ''),
    rid: attr(m[0], 'r:id') ?? attr(m[0], 'id'),
  }));
  const wanted = sheets.find(s => preferred && s.name.toLowerCase() === preferred.toLowerCase()) ?? sheets[0];
  if (!wanted) return [];
  const relTag = [...relsXml.matchAll(/<Relationship\s[^>]*>/g)].map(m => m[0]).find(t => attr(t, 'Id') === wanted.rid);
  let target = relTag ? attr(relTag, 'Target') ?? '' : '';
  target = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  const sheetFile = files[target];
  if (!sheetFile) return [];

  const shared = files['xl/sharedStrings.xml']
    ? [...strFromU8(files['xl/sharedStrings.xml']).matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map(m => texts(m[1]))
    : [];

  const rows: Row[] = [];
  const xml = strFromU8(sheetFile);
  for (const rowMatch of xml.matchAll(/<(?:\w+:)?row\s([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const r = Number(attr(` ${rowMatch[1]}`, 'r') ?? rows.length + 1) - 1;
    const row: Row = [];
    for (const c of rowMatch[2].matchAll(/<(?:\w+:)?c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const tag = ` ${c[1]}`;
      const col = colIndex(attr(tag, 'r') ?? '');
      const type = attr(tag, 't');
      const inner = c[2] ?? '';
      const v = inner.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
      let value: string | number | null = null;
      if (type === 's' && v !== undefined) value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = texts(inner);
      else if (type === 'str' || type === 'e') value = v !== undefined ? decode(v) : null;
      else if (type === 'b') value = v === '1' ? 1 : 0;
      else if (v !== undefined) value = Number(v);
      row[col] = value;
    }
    for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = null;
    rows[r] = row;
  }
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
  return rows;
}
