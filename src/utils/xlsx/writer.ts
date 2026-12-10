// A small .xlsx writer: sheets with values, formulas and styles, merged cells, frozen panes, filters,
// drop-down lists and input checks, cell notes (comments), conditional formatting and native Excel charts. Pure TypeScript plus fflate for the
// zip, so it runs the same on the phone, on the desktop and in Node.
import { zipSync, strToU8 } from 'fflate';

export type CellValue = string | number | boolean | null | undefined | { date: string };

export interface StyleSpec {
  bold?: boolean;
  italic?: boolean;
  size?: number;
  color?: string;        // font colour, 'RRGGBB'
  fill?: string;         // background, 'RRGGBB'
  numFmt?: string;       // e.g. '#,##0', 'dd.mm.yyyy', '0%'
  h?: 'left' | 'center' | 'right';
  v?: 'top' | 'center' | 'bottom';
  wrap?: boolean;
  border?: 'all' | 'bottom' | 'top';
  borderColor?: string;
}

export interface DxfSpec { color?: string; fill?: string; bold?: boolean }

export interface ChartSeries {
  name: string;
  ref: string;
  color?: string;
  /** Diagonal hatching in this colour instead of a solid fill (e.g. «what is left»). */
  hatch?: boolean;
  /** Border around bars. */
  outline?: string;
  /** A colour for each bar of a bar/column series. */
  pointColors?: string[];
  /** Show the values on the bars, in spec.labelFmt. */
  labels?: boolean;
  /** In a column/bar chart: drawn as a line over the bars (e.g. an average), dashed if `dash`. */
  line?: boolean;
  dash?: boolean;
}
export interface ChartSpec {
  type: 'col' | 'bar' | 'line' | 'area' | 'pie' | 'doughnut';
  /** Empty: no title. */
  title: string;
  /** Light text and lines on a transparent background, for dark sheets. */
  dark?: boolean;
  /** Smooth lines (line and area charts). */
  smooth?: boolean;
  /** false hides the legend. */
  legend?: boolean;
  /** Pie/doughnut: show percentages on the slices (default true). */
  labels?: boolean;
  /** Doughnut hole, % of the size (default 55). */
  holeSize?: number;
  /** Colour of the lines between pie/doughnut slices. */
  sliceLine?: string;
  /** Plot data from hidden rows and columns too. */
  hiddenData?: boolean;
  /** No background or border, so the cells beneath show (with `ink` for the text). */
  transparent?: boolean;
  ink?: string;
  grid?: string;
  legendPos?: 't' | 'b' | 'r';
  /** Value axis bounds. */
  axisMin?: number;
  axisMax?: number;
  /** Hide both axes and the grid. */
  hideAxes?: boolean;
  /** Hide the category axis labels only. */
  hideCatLabels?: boolean;
  gapWidth?: number;
  overlap?: number;
  labelFmt?: string;
  /** The plot fills the whole chart (no padding), so bars can line up with the rows beside it. */
  fullPlot?: boolean;
  /** Bars stack to 100%. */
  percent?: boolean;
  /** Top-left and bottom-right cells as zero-based [col, row]. */
  from: [number, number];
  to: [number, number];
  categories: string;
  series: ChartSeries[];
  stacked?: boolean;
  /** Colours for each point of a pie/doughnut. */
  pointColors?: string[];
  numFmt?: string;
}

interface CellData { v?: CellValue; f?: string; s: number }

const esc = (s: string) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Control characters are not allowed in XML.
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

export function colName(col: number): string {
  let s = '';
  let n = col + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
/** Zero-based column and row to an A1 reference. */
export const ref = (col: number, row: number, abs = false) =>
  abs ? `$${colName(col)}$${row + 1}` : `${colName(col)}${row + 1}`;
export const range = (c1: number, r1: number, c2: number, r2: number, abs = true) =>
  `${ref(c1, r1, abs)}:${ref(c2, r2, abs)}`;
/** A reference on another sheet, quoted so any name works. */
export const sheetRef = (sheet: string, r: string) => `'${sheet.replace(/'/g, "''")}'!${r}`;

/** 'yyyy-MM-dd' to an Excel date serial (days since 1899-12-30), without time-zone surprises. */
export function dateSerial(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}

export class Styles {
  private xfs: string[] = [];
  private keys = new Map<string, number>();
  private fonts: string[] = [];
  private fills: string[] = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private borders: string[] = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  private numFmts: string[] = [];
  private dxfs: string[] = [];

  constructor() { this.add({}); }

  private index(list: string[], xml: string): number {
    const i = list.indexOf(xml);
    if (i >= 0) return i;
    list.push(xml);
    return list.length - 1;
  }

  /** Registers a cell style and returns its index for `s`. */
  add(spec: StyleSpec): number {
    const key = JSON.stringify(spec);
    const known = this.keys.get(key);
    if (known !== undefined) return known;
    const font = this.index(this.fonts,
      `<font>${spec.bold ? '<b/>' : ''}${spec.italic ? '<i/>' : ''}<sz val="${spec.size ?? 10}"/>` +
      `<color rgb="FF${spec.color ?? '1F2937'}"/><name val="Calibri"/><family val="2"/></font>`);
    const fill = spec.fill
      ? this.index(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${spec.fill}"/><bgColor indexed="64"/></patternFill></fill>`)
      : 0;
    let border = 0;
    if (spec.border) {
      const c = `<color rgb="FF${spec.borderColor ?? 'D1D5DB'}"/>`;
      const side = (name: string, on: boolean) => on ? `<${name} style="thin">${c}</${name}>` : `<${name}/>`;
      const all = spec.border === 'all';
      border = this.index(this.borders, `<border>${side('left', all)}${side('right', all)}` +
        `${side('top', all || spec.border === 'top')}${side('bottom', all || spec.border === 'bottom')}<diagonal/></border>`);
    }
    let numFmtId = 0;
    if (spec.numFmt) {
      const builtin: Record<string, number> = { '0': 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10 };
      numFmtId = builtin[spec.numFmt] ?? 164 + this.index(this.numFmts, spec.numFmt);
    }
    const align = spec.h || spec.v || spec.wrap
      ? `<alignment${spec.h ? ` horizontal="${spec.h}"` : ''}${spec.v ? ` vertical="${spec.v}"` : ''}${spec.wrap ? ' wrapText="1"' : ''}/>`
      : '';
    this.xfs.push(`<xf numFmtId="${numFmtId}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"` +
      `${numFmtId ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}` +
      `${border ? ' applyBorder="1"' : ''}${align ? ' applyAlignment="1">' + align + '</xf>' : '/>'}`);
    const id = this.xfs.length - 1;
    this.keys.set(key, id);
    return id;
  }

  /** Registers a format for conditional formatting and returns its dxfId. */
  dxf(spec: DxfSpec): number {
    return this.index(this.dxfs, `<dxf>${spec.color || spec.bold ? `<font>${spec.bold ? '<b/>' : ''}${spec.color ? `<color rgb="FF${spec.color}"/>` : ''}</font>` : ''}` +
      `${spec.fill ? `<fill><patternFill patternType="solid"><bgColor rgb="FF${spec.fill}"/></patternFill></fill>` : ''}</dxf>`);
  }

  xml(): string {
    const numFmts = this.numFmts.length
      ? `<numFmts count="${this.numFmts.length}">${this.numFmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts>`
      : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${numFmts}` +
      `<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts>` +
      `<fills count="${this.fills.length}">${this.fills.join('')}</fills>` +
      `<borders count="${this.borders.length}">${this.borders.join('')}</borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
      `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
      `<dxfs count="${this.dxfs.length}">${this.dxfs.join('')}</dxfs></styleSheet>`;
  }
}

export class Sheet {
  readonly cells = new Map<number, Map<number, CellData>>();
  colWidths: Record<number, number> = {};
  rowHeights: Record<number, number> = {};
  merges: string[] = [];
  freeze?: { col: number; row: number };
  autoFilter?: string;
  /** Input checks: a drop-down list, or a number/date range; prompt shows when the cell is selected. */
  validations: Validation[] = [];
  /** Notes (classic comments) by cell, shown on hover with a red corner mark. */
  notes = new Map<string, { col: number; row: number; title?: string; text: string }>();
  conditional: { sqref: string; rules: string[] }[] = [];
  charts: ChartSpec[] = [];
  hidden = false;
  /** Protects the sheet from changes (no password). */
  protect = false;
  tabColor?: string;
  gridLines = true;
  /** View zoom in percent (none = 100). */
  zoom?: number;
  /** Columns hidden from view (zero-based). */
  hiddenCols = new Set<number>();
  private priority = 1;

  constructor(public name: string) {}

  set(col: number, row: number, v: CellValue, s = 0): this {
    if (!this.cells.has(row)) this.cells.set(row, new Map());
    this.cells.get(row)!.set(col, { v, s });
    return this;
  }
  formula(col: number, row: number, f: string, s = 0): this {
    if (!this.cells.has(row)) this.cells.set(row, new Map());
    this.cells.get(row)!.set(col, { f: f.replace(/^=/, ''), s });
    return this;
  }
  /** Applies a style to a block, keeping values (fills empty cells too, for coloured panels). */
  style(c1: number, r1: number, c2: number, r2: number, s: number): this {
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
      if (!this.cells.has(r)) this.cells.set(r, new Map());
      const row = this.cells.get(r)!;
      const cell = row.get(c);
      if (cell) cell.s = s; else row.set(c, { s });
    }
    return this;
  }
  note(col: number, row: number, text: string, title?: string): this {
    this.notes.set(ref(col, row), { col, row, text, title });
    return this;
  }
  merge(c1: number, r1: number, c2: number, r2: number): this {
    this.merges.push(range(c1, r1, c2, r2, false));
    return this;
  }
  addRule(sqref: string, rule: string): this {
    const p = this.priority++;
    this.conditional.push({ sqref, rules: [rule.replace('PRIORITY', String(p))] });
    return this;
  }
  dataBar(sqref: string, color: string, min?: number, max?: number) {
    const lo = min === undefined ? '<cfvo type="min"/>' : `<cfvo type="num" val="${min}"/>`;
    const hi = max === undefined ? '<cfvo type="max"/>' : `<cfvo type="num" val="${max}"/>`;
    return this.addRule(sqref, `<cfRule type="dataBar" priority="PRIORITY"><dataBar>${lo}${hi}<color rgb="FF${color}"/></dataBar></cfRule>`);
  }
  colorScale(sqref: string, low: string, high: string) {
    return this.addRule(sqref, `<cfRule type="colorScale" priority="PRIORITY"><colorScale><cfvo type="min"/><cfvo type="max"/>` +
      `<color rgb="FF${low}"/><color rgb="FF${high}"/></colorScale></cfRule>`);
  }
  whenFormula(sqref: string, formula: string, dxfId: number) {
    return this.addRule(sqref, `<cfRule type="expression" dxfId="${dxfId}" priority="PRIORITY"><formula>${esc(formula)}</formula></cfRule>`);
  }

  xml(drawingRelId?: string, legacyRelId?: string): string {
    const rows = [...this.cells.keys()].sort((a, b) => a - b);
    let maxCol = 0;
    const body = rows.map(r => {
      const cols = [...this.cells.get(r)!.entries()].sort((a, b) => a[0] - b[0]);
      const cellsXml = cols.map(([c, d]) => {
        maxCol = Math.max(maxCol, c);
        const at = `r="${ref(c, r)}"${d.s ? ` s="${d.s}"` : ''}`;
        if (d.f !== undefined) return `<c ${at}><f>${esc(d.f)}</f></c>`;
        const v = d.v;
        if (v === null || v === undefined || v === '') return `<c ${at}/>`;
        if (typeof v === 'number') return Number.isFinite(v) ? `<c ${at}><v>${v}</v></c>` : `<c ${at}/>`;
        if (typeof v === 'boolean') return `<c ${at} t="b"><v>${v ? 1 : 0}</v></c>`;
        if (typeof v === 'object') return `<c ${at}><v>${dateSerial(v.date)}</v></c>`;
        return `<c ${at} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      }).join('');
      const ht = this.rowHeights[r] ? ` ht="${this.rowHeights[r]}" customHeight="1"` : '';
      return `<row r="${r + 1}"${ht}>${cellsXml}</row>`;
    }).join('');
    const lastRow = rows.length ? rows[rows.length - 1] : 0;

    const widthCols = Object.keys(this.colWidths).map(Number);
    const allCols = [...new Set([...widthCols, ...this.hiddenCols])].sort((a, b) => a - b);
    const cols = allCols.length
      ? `<cols>${allCols.map(c => `<col min="${c + 1}" max="${c + 1}" width="${this.colWidths[c] ?? 10}" customWidth="1"${this.hiddenCols.has(c) ? ' hidden="1"' : ''}/>`).join('')}</cols>`
      : '';
    let pane = '';
    if (this.freeze && (this.freeze.col || this.freeze.row)) {
      const { col, row } = this.freeze;
      const which = col && row ? 'bottomRight' : row ? 'bottomLeft' : 'topRight';
      pane = `<pane${col ? ` xSplit="${col}"` : ''}${row ? ` ySplit="${row}"` : ''} topLeftCell="${ref(col, row)}" activePane="${which}" state="frozen"/>` +
        `<selection pane="${which}" activeCell="${ref(col, row)}" sqref="${ref(col, row)}"/>`;
    }
    const views = `<sheetViews><sheetView workbookViewId="0"${this.gridLines ? '' : ' showGridLines="0"'}${this.zoom ? ` zoomScale="${this.zoom}" zoomScaleNormal="${this.zoom}"` : ''}>${pane}</sheetView></sheetViews>`;
    const merges = this.merges.length ? `<mergeCells count="${this.merges.length}">${this.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
    const cf = this.conditional.map(c => `<conditionalFormatting sqref="${c.sqref}">${c.rules.join('')}</conditionalFormatting>`).join('');
    const dv = this.validations.length
      ? `<dataValidations count="${this.validations.length}">${this.validations.map(v => {
        const type = v.type ?? 'list';
        const op = type !== 'list' && v.operator ? ` operator="${v.operator}"` : '';
        const f1 = type === 'list' ? v.list ?? '' : v.f1 ?? '';
        const err = v.error ? ` errorStyle="${v.errorStyle ?? 'stop'}" errorTitle="${esc(v.errorTitle ?? '')}" error="${esc(v.error)}"` : '';
        return `<dataValidation type="${type}"${op} allowBlank="1" showInputMessage="1" showErrorMessage="1"${err}` +
          `${v.prompt ? ` promptTitle="${esc((v.promptTitle ?? '').slice(0, 32))}" prompt="${esc(v.prompt.slice(0, 255))}"` : ''} sqref="${v.sqref}">` +
          `<formula1>${esc(f1)}</formula1>${v.f2 !== undefined ? `<formula2>${esc(v.f2)}</formula2>` : ''}</dataValidation>`;
      }).join('')}</dataValidations>`
      : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheetPr>${this.tabColor ? `<tabColor rgb="FF${this.tabColor}"/>` : ''}</sheetPr>` +
      `<dimension ref="A1:${ref(Math.max(maxCol, 0), lastRow)}"/>${views}<sheetFormatPr defaultRowHeight="15"/>${cols}` +
      `<sheetData>${body}</sheetData>${this.protect ? '<sheetProtection sheet="1" objects="1" scenarios="1"/>' : ''}${this.autoFilter ? `<autoFilter ref="${this.autoFilter}"/>` : ''}${merges}${cf}${dv}` +
      `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>` +
      `${drawingRelId ? `<drawing r:id="${drawingRelId}"/>` : ''}${legacyRelId ? `<legacyDrawing r:id="${legacyRelId}"/>` : ''}</worksheet>`;
  }
}

export interface Validation {
  sqref: string;
  type?: 'list' | 'decimal' | 'whole' | 'date';
  /** For a list: the source range or a quoted, comma-separated list. */
  list?: string;
  operator?: 'between' | 'greaterThanOrEqual' | 'lessThanOrEqual';
  f1?: string;
  f2?: string;
  promptTitle?: string;
  prompt?: string;
  errorTitle?: string;
  error?: string;
  errorStyle?: 'stop' | 'warning' | 'information';
}

function commentsXml(notes: { col: number; row: number; title?: string; text: string }[]): string {
  const run = (t: string, bold: boolean) =>
    `<r><rPr>${bold ? '<b/>' : ''}<sz val="9"/><color rgb="FF1F2937"/><rFont val="Calibri"/><family val="2"/></rPr><t xml:space="preserve">${esc(t)}</t></r>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>Budget</author></authors><commentList>` +
    notes.map(n => `<comment ref="${ref(n.col, n.row)}" authorId="0"><text>${n.title ? run(n.title + '\n', true) : ''}${run(n.text, false)}</text></comment>`).join('') +
    `</commentList></comments>`;
}

function vmlXml(notes: { col: number; row: number; text: string }[], sheetNo: number): string {
  const shapes = notes.map((n, i) => {
    const lines = Math.min(14, Math.max(3, Math.ceil(n.text.length / 38) + 1));
    return `<v:shape id="_x0000_s${sheetNo * 1024 + i + 1}" type="#_x0000_t202" style="position:absolute;margin-left:80pt;margin-top:2pt;width:220pt;height:${lines * 13}pt;z-index:${i + 1};visibility:hidden" fillcolor="#FFFBEB" strokecolor="#F59E0B" o:insetmode="auto">` +
      `<v:fill color2="#FFFBEB"/><v:shadow on="t" color="black" obscured="t"/><v:path o:connecttype="none"/>` +
      `<v:textbox style="mso-direction-alt:auto"><div style="text-align:left"></div></v:textbox>` +
      `<x:ClientData ObjectType="Note"><x:MoveWithCells/><x:SizeWithCells/>` +
      `<x:Anchor>${n.col + 1}, 15, ${Math.max(0, n.row - 1)}, 2, ${n.col + 5}, 15, ${n.row + lines}, 4</x:Anchor>` +
      `<x:AutoFill>False</x:AutoFill><x:Row>${n.row}</x:Row><x:Column>${n.col}</x:Column></x:ClientData></v:shape>`;
  }).join('');
  return `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">` +
    `<o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${sheetNo}"/></o:shapelayout>` +
    `<v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/><v:path gradientshapeok="t" o:connecttype="rect"/></v:shapetype>` +
    `${shapes}</xml>`;
}

const AX_CAT = 50010;
const AX_VAL = 50020;

function richTitle(text: string, color: string): string {
  if (!text) return `<c:autoTitleDeleted val="1"/>`;
  return `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr>` +
    `<a:r><a:rPr lang="ru-RU" sz="1200" b="1"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:rPr><a:t>${esc(text)}</a:t></a:r></a:p></c:rich></c:tx>` +
    `<c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>`;
}
const fill = (color?: string) => color ? `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr>` : '';
const lineFill = (color?: string) => color
  ? `<c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:round/></a:ln></c:spPr>`
  : '';
const solidOrHatch = (s: ChartSeries) => {
  const fillXml = s.hatch
    ? `<a:pattFill prst="wdUpDiag"><a:fgClr><a:srgbClr val="${s.color ?? 'BFBFBF'}"/></a:fgClr><a:bgClr><a:srgbClr val="FFFFFF"/></a:bgClr></a:pattFill>`
    : s.color ? `<a:solidFill><a:srgbClr val="${s.color}"/></a:solidFill>` : '';
  const ln = s.outline ? `<a:ln w="9525"><a:solidFill><a:srgbClr val="${s.outline}"/></a:solidFill></a:ln>` : '';
  return fillXml || ln ? `<c:spPr>${fillXml}${ln}</c:spPr>` : '';
};
const areaFill = (color?: string) => color
  ? `<c:spPr><a:solidFill><a:srgbClr val="${color}"><a:alpha val="28000"/></a:srgbClr></a:solidFill>` +
    `<a:ln w="25400" cap="rnd"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:round/></a:ln></c:spPr>`
  : '';

function chartXml(spec: ChartSpec): string {
  const dark = !!spec.dark;
  const ink = spec.ink ?? (dark ? 'A9BCDB' : '4B5563');
  const grid = spec.grid ?? (dark ? '1F3B66' : 'EEF0F3');
  const axisLine = spec.grid ?? (dark ? '1F3B66' : 'D1D5DB');
  const clear = dark || !!spec.transparent;
  const cat = `<c:cat><c:strRef><c:f>${esc(spec.categories)}</c:f></c:strRef></c:cat>`;
  const val = (r: string) => `<c:val><c:numRef><c:f>${esc(r)}</c:f></c:numRef></c:val>`;
  const name = (s: ChartSeries) => `<c:tx><c:v>${esc(s.name)}</c:v></c:tx>`;
  const fmt = esc(spec.numFmt ?? '#,##0');
  const txt = (sz = 900) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}"><a:solidFill><a:srgbClr val="${ink}"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="ru-RU"/></a:p></c:txPr>`;
  const round = spec.type === 'pie' || spec.type === 'doughnut';
  let plot: string;
  if (round) {
    const s = spec.series[0];
    const edge = spec.sliceLine ?? (dark ? '102A54' : 'FFFFFF');
    const points = (spec.pointColors ?? []).map((c, i) =>
      `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${c}"/></a:solidFill>` +
      `<a:ln w="12700"><a:solidFill><a:srgbClr val="${edge}"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join('');
    const labels = spec.labels === false ? '' : `<c:dLbls><c:numFmt formatCode="0%" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>` +
      `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="ru-RU"/></a:p></c:txPr>` +
      `<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="0"/></c:dLbls>`;
    const ser = `<c:ser><c:idx val="0"/><c:order val="0"/>${name(s)}${points}${labels}${cat}${val(s.ref)}</c:ser>`;
    plot = spec.type === 'pie'
      ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`
      : `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="${spec.holeSize ?? 55}"/></c:doughnutChart>`;
  } else {
    const axes = `<c:axId val="${AX_CAT}"/><c:axId val="${AX_VAL}"/>`;
    const smooth = `<c:smooth val="${spec.smooth ? 1 : 0}"/>`;
    if (spec.type === 'line') {
      const sers = spec.series.map((s, i) =>
        `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${name(s)}${lineFill(s.color)}` +
        `<c:marker><c:symbol val="circle"/><c:size val="5"/>${fill(s.color)}</c:marker>${cat}${val(s.ref)}${smooth}</c:ser>`).join('');
      plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}<c:marker val="1"/>${axes}</c:lineChart>`;
    } else if (spec.type === 'area') {
      // Drawn as lines with a translucent fill under them.
      const sers = spec.series.map((s, i) =>
        `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${name(s)}${areaFill(s.color)}${cat}${val(s.ref)}</c:ser>`).join('');
      plot = `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}${axes}</c:areaChart>`;
    } else {
      const lblFmt = esc(spec.labelFmt ?? '#,##0');
      const lineSers = spec.series.map((s, i) => ({ s, i })).filter(x => x.s.line);
      const sers = spec.series.map((s, i) => {
        if (s.line) return '';
        const pts = (s.pointColors ?? []).map((c, k) =>
          `<c:dPt><c:idx val="${k}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/>${solidOrHatch({ ...s, color: c, hatch: false })}</c:dPt>`).join('');
        const lbls = s.labels
          ? `<c:dLbls><c:numFmt formatCode="${lblFmt}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>` +
            `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="${ink}"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="ru-RU"/></a:p></c:txPr>` +
            `<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
          : '';
        return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${name(s)}${solidOrHatch(s)}<c:invertIfNegative val="0"/>${pts}${lbls}${cat}${val(s.ref)}</c:ser>`;
      }).join('');
      const overlap = spec.overlap ?? (spec.stacked ? 100 : -10);
      const grouping = spec.percent ? 'percentStacked' : spec.stacked ? 'stacked' : 'clustered';
      plot = `<c:barChart><c:barDir val="${spec.type === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${grouping}"/>` +
        `<c:varyColors val="0"/>${sers}<c:gapWidth val="${spec.gapWidth ?? 70}"/><c:overlap val="${spec.percent ? 100 : overlap}"/>${axes}</c:barChart>`;
      if (lineSers.length) {
        const ls = lineSers.map(({ s, i }) =>
          `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${name(s)}<c:spPr><a:ln w="19050"><a:solidFill><a:srgbClr val="${s.color ?? 'C0392B'}"/></a:solidFill>` +
          `${s.dash ? '<a:prstDash val="dash"/>' : ''}</a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>${cat}${val(s.ref)}<c:smooth val="0"/></c:ser>`).join('');
        plot += `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ls}<c:marker val="1"/>${axes}</c:lineChart>`;
      }
    }
    const isBar = spec.type === 'bar';
    const hide = !!spec.hideAxes;
    const bounds = `${spec.axisMax !== undefined ? `<c:max val="${spec.axisMax}"/>` : ''}${spec.axisMin !== undefined ? `<c:min val="${spec.axisMin}"/>` : ''}`;
    plot += `<c:catAx><c:axId val="${AX_CAT}"/><c:scaling><c:orientation val="${isBar ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="${hide || spec.hideCatLabels ? 1 : 0}"/>` +
      `<c:axPos val="${isBar ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/>` +
      `<c:tickLblPos val="low"/><c:spPr><a:ln><a:solidFill><a:srgbClr val="${axisLine}"/></a:solidFill></a:ln></c:spPr>${txt()}<c:crossAx val="${AX_VAL}"/><c:crosses val="autoZero"/>` +
      `<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
      `<c:valAx><c:axId val="${AX_VAL}"/><c:scaling><c:orientation val="minMax"/>${bounds}</c:scaling><c:delete val="${hide ? 1 : 0}"/><c:axPos val="${isBar ? 'b' : 'l'}"/>` +
      `${hide ? '' : `<c:majorGridlines><c:spPr><a:ln><a:solidFill><a:srgbClr val="${grid}"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>`}` +
      `<c:numFmt formatCode="${fmt}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>` +
      `<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txt()}<c:crossAx val="${AX_CAT}"/><c:crosses val="${isBar ? 'max' : 'autoZero'}"/><c:crossBetween val="${spec.type === 'area' ? 'midCat' : 'between'}"/></c:valAx>`;
  }
  const showLegend = spec.legend ?? (spec.series.length > 1 || round);
  const legend = showLegend
    ? `<c:legend><c:legendPos val="${spec.legendPos ?? (round ? 'r' : 'b')}"/><c:overlay val="0"/>${txt()}</c:legend>`
    : '';
  const space = clear
    ? `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>`
    : `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:roundedCorners val="0"/><c:chart>${richTitle(spec.title, dark ? 'E6EEFF' : '1F2937')}<c:plotArea>${spec.fullPlot
      ? '<c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="0"/><c:y val="0"/><c:w val="1"/><c:h val="1"/></c:manualLayout></c:layout>'
      : '<c:layout/>'}${plot}` +
    `${clear ? '<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>' : ''}</c:plotArea>${legend}` +
    `<c:plotVisOnly val="${spec.hiddenData ? 0 : 1}"/><c:dispBlanksAs val="gap"/></c:chart>${space}</c:chartSpace>`;
}

function drawingXml(charts: ChartSpec[], firstChart: number): string {
  const anchors = charts.map((c, i) => {
    const [c1, r1] = c.from;
    const [c2, r2] = c.to;
    return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${c1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
      `<xdr:to><xdr:col>${c2}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r2}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
      `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${firstChart + i + 1}" name="Chart ${firstChart + i}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
      `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
      `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors}</xdr:wsDr>`;
}

export class Workbook {
  readonly styles = new Styles();
  readonly sheets: Sheet[] = [];
  /** Index of the sheet shown when the file opens. */
  activeSheet = 0;

  addSheet(name: string): Sheet {
    const s = new Sheet(name);
    this.sheets.push(s);
    return s;
  }

  toBytes(): Uint8Array {
    const files: Record<string, Uint8Array> = {};
    const put = (path: string, xml: string) => { files[path] = strToU8(xml); };
    const rel = (id: string, type: string, target: string) =>
      `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
    const rels = (items: string[]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`;

    const overrides: string[] = [];
    let chartNo = 0;
    this.sheets.forEach((sheet, i) => {
      const n = i + 1;
      let drawingRel: string | undefined;
      let legacyRel: string | undefined;
      const sheetRels: string[] = [];
      if (sheet.charts.length) {
        drawingRel = 'rId1';
        sheetRels.push(rel('rId1', 'drawing', `../drawings/drawing${n}.xml`));
        put(`xl/drawings/drawing${n}.xml`, drawingXml(sheet.charts, chartNo + 1));
        overrides.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
        const chartRels: string[] = [];
        sheet.charts.forEach((spec, k) => {
          chartNo++;
          put(`xl/charts/chart${chartNo}.xml`, chartXml(spec));
          overrides.push(`<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
          chartRels.push(rel(`rId${k + 1}`, 'chart', `../charts/chart${chartNo}.xml`));
        });
        put(`xl/drawings/_rels/drawing${n}.xml.rels`, rels(chartRels));
      }
      if (sheet.notes.size) {
        const notes = [...sheet.notes.values()];
        put(`xl/comments${n}.xml`, commentsXml(notes));
        put(`xl/drawings/vmlDrawing${n}.vml`, vmlXml(notes, n));
        overrides.push(`<Override PartName="/xl/comments${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>`);
        legacyRel = 'rId3';
        sheetRels.push(rel('rId2', 'comments', `../comments${n}.xml`), rel('rId3', 'vmlDrawing', `../drawings/vmlDrawing${n}.vml`));
      }
      if (sheetRels.length) put(`xl/worksheets/_rels/sheet${n}.xml.rels`, rels(sheetRels));
      put(`xl/worksheets/sheet${n}.xml`, sheet.xml(drawingRel, legacyRel));
      overrides.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    });

    // Filters need a hidden name per sheet so Excel shows the filter buttons.
    const names = this.sheets.map((s, i) => s.autoFilter
      ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(sheetRef(s.name, s.autoFilter))}</definedName>`
      : '').join('');
    put('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<bookViews><workbookView activeTab="${this.activeSheet}" firstSheet="0"/></bookViews><sheets>` +
      this.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('') +
      `</sheets>${names ? `<definedNames>${names}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
    put('xl/_rels/workbook.xml.rels', rels([
      ...this.sheets.map((_, i) => rel(`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)),
      rel(`rId${this.sheets.length + 1}`, 'styles', 'styles.xml'),
    ]));
    put('xl/styles.xml', this.styles.xml());
    put('_rels/.rels', rels([rel('rId1', 'officeDocument', 'xl/workbook.xml')]));
    put('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      `${overrides.join('')}</Types>`);
    return zipSync(files, { level: 6 });
  }
}
