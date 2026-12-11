import type { ColorPalette } from '../theme/ThemeContext';

/** CSS variables for the desktop pages' plain HTML parts, from the app palette. */
export function cssVars(c: ColorPalette): Record<string, string> {
  const light = c.scheme === 'light';
  return {
    '--bg': c.bg,
    '--surface': c.surface,
    '--card': c.card,
    '--card-alt': c.cardAlt,
    '--border': c.border,
    '--sep': c.separator,
    '--text': c.text,
    '--text2': c.textSecondary,
    '--text3': c.textTertiary,
    '--primary': c.primary,
    '--primary-bg': c.primaryBg,
    '--income': c.income,
    '--expense': c.expense,
    '--transfer': c.transfer,
    '--hover': light ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.045)',
    '--sel': light ? 'rgba(229,72,62,0.10)' : 'rgba(240,87,77,0.16)',
    '--field': light ? '#FFFFFF' : '#2C2C2E',
    '--shadow': light ? '0 8px 28px rgba(0,0,0,0.16)' : '0 8px 28px rgba(0,0,0,0.6)',
    colorScheme: light ? 'light' : 'dark',
  } as Record<string, string>;
}

export const DESKTOP_CSS = `
.mmd { position:absolute; inset:0; display:flex; flex-direction:column; background:var(--bg); color:var(--text);
  font-family: -apple-system, "Segoe UI", system-ui, Roboto, sans-serif; font-size:13px; }
.mmd * { box-sizing:border-box; }
.mmd button { font:inherit; color:inherit; cursor:pointer; }
.mmd-top { display:flex; align-items:center; gap:12px; padding:14px 20px; border-bottom:1px solid var(--sep); }
.mmd-period { display:flex; align-items:center; gap:2px; }
.mmd-icon-btn { width:30px; height:30px; border-radius:8px; border:none; background:transparent; display:flex; align-items:center; justify-content:center; color:var(--text2); }
.mmd-icon-btn:hover { background:var(--hover); color:var(--text); }
.mmd-period-label { border:none; background:transparent; font-size:17px; font-weight:700; padding:4px 8px; border-radius:8px; min-width:150px; text-align:center; text-transform:capitalize; }
.mmd-period-label:hover { background:var(--hover); }
.mmd-seg { display:flex; background:var(--card-alt); border-radius:8px; padding:2px; }
.mmd-seg button { border:none; background:transparent; padding:4px 12px; border-radius:6px; font-size:12px; font-weight:600; color:var(--text2); }
.mmd-seg button.on { background:var(--field); color:var(--text); box-shadow:0 1px 2px rgba(0,0,0,0.2); }
.mmd-search { flex:1; max-width:420px; display:flex; align-items:center; gap:6px; background:var(--card-alt); border-radius:8px; padding:0 10px; height:32px; margin-left:auto; }
.mmd-search input { flex:1; border:none; outline:none; background:transparent; color:var(--text); font:inherit; }
.mmd-kbd { font-size:11px; color:var(--text3); border:1px solid var(--border); border-radius:4px; padding:0 4px; }
.mmd-primary { border:none; background:var(--primary); color:#fff !important; font-weight:600; padding:0 14px; height:32px; border-radius:8px; display:flex; align-items:center; gap:6px; white-space:nowrap; }
.mmd-primary:hover { filter:brightness(1.08); }
.mmd-primary:disabled { opacity:0.45; cursor:default; filter:none; }
.mmd-ghost { border:1px solid var(--border); background:transparent; padding:0 12px; height:30px; border-radius:8px; font-weight:500; display:inline-flex; align-items:center; gap:6px; white-space:nowrap; }
.mmd-ghost:hover { background:var(--hover); }
.mmd-danger { color:var(--expense) !important; }
.mmd-filters { display:flex; align-items:center; gap:10px; padding:10px 20px; border-bottom:1px solid var(--sep); flex-wrap:wrap; }
.mmd-select, .mmd-input { background:var(--field); color:var(--text); border:1px solid var(--border); border-radius:7px; height:30px; padding:0 8px; font:inherit; outline:none; }
.mmd-select:focus, .mmd-input:focus, .mmd-textarea:focus { border-color:var(--primary); }
.mmd-textarea { background:var(--field); color:var(--text); border:1px solid var(--border); border-radius:7px; padding:6px 8px; font:inherit; outline:none; resize:vertical; min-height:56px; width:100%; }
.mmd-link { border:none; background:transparent; color:var(--primary) !important; font-weight:600; padding:0 4px; }
.mmd-totals { display:flex; gap:24px; padding:10px 20px; border-bottom:1px solid var(--sep); align-items:baseline; flex-wrap:wrap; }
.mmd-total-label { color:var(--text2); font-size:12px; margin-right:6px; }
.mmd-total-value { font-weight:700; font-size:15px; font-variant-numeric:tabular-nums; }
.mmd-body { flex:1; display:flex; min-height:0; }
.mmd-table-wrap { flex:1; overflow:auto; min-width:0; outline:none; }
.mmd-table { width:100%; border-collapse:separate; border-spacing:0; table-layout:fixed; }
.mmd-table th { position:sticky; top:0; z-index:1; background:var(--bg); text-align:left; font-size:11px; font-weight:700; letter-spacing:0.4px;
  text-transform:uppercase; color:var(--text3); padding:8px 10px; border-bottom:1px solid var(--sep); user-select:none; white-space:nowrap; }
.mmd-table th.sortable { cursor:pointer; }
.mmd-table th.sortable:hover { color:var(--text); }
.mmd-table td { padding:0 10px; height:38px; border-bottom:1px solid var(--sep); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.mmd-table tr.row { cursor:default; }
.mmd-table tr.row:hover td { background:var(--hover); }
.mmd-table tr.row.sel td { background:var(--sel); }
.mmd-table .num { text-align:right; font-variant-numeric:tabular-nums; font-weight:600; }
.mmd-table .muted { color:var(--text2); }
.mmd-cat { display:flex; align-items:center; gap:8px; min-width:0; }
.mmd-cat-icon { width:22px; height:22px; border-radius:6px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.mmd-ellipsis { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mmd-check { width:15px; height:15px; accent-color:var(--primary); cursor:pointer; vertical-align:middle; }
.mmd-empty { padding:60px 20px; text-align:center; color:var(--text3); font-size:14px; }
.mmd-panel { width:340px; flex-shrink:0; border-left:1px solid var(--sep); overflow:auto; padding:18px; background:var(--surface); }
.mmd-panel h3 { margin:0 0 4px; font-size:16px; }
.mmd-field { display:flex; flex-direction:column; gap:5px; margin-top:12px; }
.mmd-field > span { font-size:11px; font-weight:700; letter-spacing:0.4px; text-transform:uppercase; color:var(--text3); }
.mmd-field .mmd-select, .mmd-field .mmd-input { width:100%; height:32px; }
.mmd-hint { color:var(--text3); font-size:12px; line-height:1.45; margin-top:6px; }
.mmd-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:16px; }
.mmd-pill { display:inline-block; font-size:11px; font-weight:700; padding:2px 8px; border-radius:10px; }
.mmd-keys { margin-top:14px; display:grid; grid-template-columns:auto 1fr; gap:6px 12px; font-size:12px; color:var(--text2); align-items:center; }
.mmd-menu { position:fixed; z-index:50; min-width:200px; background:var(--field); border:1px solid var(--border); border-radius:10px; box-shadow:var(--shadow); padding:4px; }
.mmd-menu button { display:flex; width:100%; align-items:center; justify-content:space-between; gap:16px; border:none; background:transparent; padding:7px 10px; border-radius:6px; text-align:left; }
.mmd-menu button:hover { background:var(--primary); color:#fff !important; }
.mmd-menu hr { border:none; border-top:1px solid var(--sep); margin:4px 0; }
.mmd-note { color:var(--text3); font-size:12px; padding:8px 20px; }
`;
