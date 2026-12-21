// Home-screen widgets (Android). They are drawn from JS by react-native-android-widget, also
// when the app is closed, so the data they show is read straight from storage here.
import React from 'react';
import { FlexWidget, IconWidget, TextWidget } from 'react-native-android-widget';
import { tr } from '../i18n';
import type { HexColor } from 'react-native-android-widget/lib/typescript/widgets/utils/style.props';

export type QuickMode = 'add' | 'voice' | 'line' | 'receipt' | 'step' | 'fav';

const GLYPH: Record<string, number> = {
  add: 57669, mic: 57385, 'short-text': 57953, 'receipt-long': 61294, 'touch-app': 59667,
  'account-balance-wallet': 59472, star: 59448,
};
const glyph = (name: string) => String.fromCodePoint(GLYPH[name]);

export const MODES: { mode: QuickMode; icon: string; label: string }[] = [
  { mode: 'add', icon: 'add', label: 'Добавить' },
  { mode: 'voice', icon: 'mic', label: 'Голосом' },
  { mode: 'line', icon: 'short-text', label: 'Строкой' },
  { mode: 'receipt', icon: 'receipt-long', label: 'Чек' },
  { mode: 'step', icon: 'touch-app', label: 'По шагам' },
  { mode: 'fav', icon: 'star', label: 'Избранное' },
];

export const SCHEME = 'moneycontrol';
export const quickUri = (mode: QuickMode) => `${SCHEME}://add/${mode}`;

interface Palette { bg: HexColor; card: HexColor; text: HexColor; sub: HexColor; primary: HexColor; onPrimary: HexColor; good: HexColor; bad: HexColor; track: HexColor }
export const DARK: Palette = { bg: '#1C1C1E', card: '#2C2C2E', text: '#FFFFFF', sub: '#A1A1A6', primary: '#5A97DC', onPrimary: '#FFFFFF', good: '#30D158', bad: '#FF453A', track: '#3A3A3C' };
export const LIGHT: Palette = { bg: '#FFFFFF', card: '#F2F2F7', text: '#1C1C1E', sub: '#6C6C70', primary: '#2F72C4', onPrimary: '#FFFFFF', good: '#248A3D', bad: '#D70015', track: '#E5E5EA' };

/** Every way of entering an operation in one strip: «+» first, then the methods turned on in
 *  settings, favourites last. The buttons grow with the widget; a taller widget adds labels. */
export function QuickAddWidget({ modes, p, width = 250, height = 60 }: { modes: QuickMode[]; p: Palette; width?: number; height?: number }) {
  const shown = MODES.filter(m => modes.includes(m.mode));
  const slot = (width - 16) / Math.max(1, shown.length);
  const withLabels = height >= 96 && slot >= 52;
  const btn = Math.round(Math.max(32, Math.min(height - (withLabels ? 34 : 12), slot - 8, 72)));
  const labelSize = Math.round(Math.max(10, Math.min(slot / 6.5, 13)));
  return (
    <FlexWidget style={{ height: 'match_parent', width: 'match_parent', backgroundColor: p.bg, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 8 }}>
      {shown.map(m => (
        <FlexWidget key={m.mode} clickAction="OPEN_URI" clickActionData={{ uri: quickUri(m.mode) }} accessibilityLabel={tr(m.label)}
          style={{ alignItems: 'center', justifyContent: 'center', flexGap: 4 }}>
          <FlexWidget
            clickAction="OPEN_URI"
            clickActionData={{ uri: quickUri(m.mode) }}
            style={{
              height: btn, width: btn, borderRadius: btn / 2, alignItems: 'center', justifyContent: 'center',
              backgroundColor: m.mode === 'add' ? p.primary : p.card,
            }}
          >
            <IconWidget font="MaterialIcons" icon={glyph(m.icon)} size={Math.round(btn * (m.mode === 'add' ? 0.62 : 0.54))}
              style={{ color: m.mode === 'add' ? p.onPrimary : m.mode === 'fav' ? '#FFCC02' : p.primary }} />
          </FlexWidget>
          {withLabels && <TextWidget text={tr(m.label)} style={{ fontSize: labelSize, color: p.sub }} maxLines={1} truncate="END" />}
        </FlexWidget>
      ))}
    </FlexWidget>
  );
}

/** One entry method as an icon; it can be stretched, and the icon and label grow with it. */
export function SingleActionWidget({ mode, p, width = 60, height = 60 }: { mode: QuickMode; p: Palette; width?: number; height?: number }) {
  const m = MODES.find(x => x.mode === mode)!;
  const main = mode === 'add';
  const side = Math.min(width, height);
  const icon = Math.round(Math.max(20, Math.min(side * 0.42, 72)));
  const withLabel = side >= 64;
  const label = Math.round(Math.max(10, Math.min(side * 0.14, 16)));
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: quickUri(mode) }}
      accessibilityLabel={tr(m.label)}
      style={{ height: 'match_parent', width: 'match_parent', borderRadius: 24, backgroundColor: main ? p.primary : p.bg, alignItems: 'center', justifyContent: 'center', flexGap: 2 }}
    >
      <IconWidget font="MaterialIcons" icon={glyph(m.icon)} size={icon} style={{ color: main ? p.onPrimary : p.primary }} />
      {withLabel && <TextWidget text={tr(m.label)} style={{ fontSize: label, color: main ? p.onPrimary : p.sub }} maxLines={1} />}
    </FlexWidget>
  );
}

export interface FreeMoneyData {
  configured: boolean;
  free: string;
  freeNegative: boolean;
  until: string;
  perDay: string;
  limitLine: string | null;
  used: number;   // 0..1 of the month's limit
}

/** «Свободно до …»: what can be spent until the next income, and the month's limit. */
export function FreeMoneyWidget({ d, p, width, height = 110 }: { d: FreeMoneyData; p: Palette; width: number; height?: number }) {
  if (!d.configured) {
    return (
      <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: `${SCHEME}://budgets` }}
        style={{ height: 'match_parent', width: 'match_parent', backgroundColor: p.bg, borderRadius: 24, padding: 14, justifyContent: 'center', flexGap: 4 }}>
        <IconWidget font="MaterialIcons" icon={glyph('account-balance-wallet')} size={24} style={{ color: p.primary }} />
        <TextWidget text={tr('Задайте лимит и дату дохода')} style={{ fontSize: 13, color: p.text }} maxLines={3} />
      </FlexWidget>
    );
  }
  const barWidth = Math.max(40, width - 24);
  const fill = Math.round(barWidth * Math.min(1, Math.max(0, d.used)));
  const barColor = d.used >= 1 ? p.bad : d.used >= 0.8 ? '#FF9F0A' : p.good;
  // Low widget (one row of the home screen): everything in three tight lines, no empty space.
  if (height < 100) {
    return (
      <FlexWidget clickAction="OPEN_APP"
        style={{ height: 'match_parent', width: 'match_parent', backgroundColor: p.bg, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, justifyContent: 'center', flexGap: 1 }}>
        <TextWidget text={tr('Свободно {until}', { until: d.until })} style={{ fontSize: 11, color: p.sub }} maxLines={1} truncate="END" />
        <TextWidget text={d.free} style={{ fontSize: 20, fontWeight: '700', color: d.freeNegative ? p.bad : p.text, adjustsFontSizeToFit: true }} maxLines={1} />
        <TextWidget text={tr('≈ {perDay} в день', { perDay: d.perDay })} style={{ fontSize: 10, color: p.sub }} maxLines={1} truncate="END" />
        {d.limitLine && height >= 80 && (
          <FlexWidget style={{ height: 4, width: barWidth, borderRadius: 2, backgroundColor: p.track, flexDirection: 'row', marginTop: 2 }}>
            {fill > 0 && <FlexWidget style={{ height: 4, width: fill, borderRadius: 2, backgroundColor: barColor }} />}
          </FlexWidget>
        )}
      </FlexWidget>
    );
  }
  return (
    <FlexWidget clickAction="OPEN_APP"
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: p.bg, borderRadius: 24, padding: 12, justifyContent: 'center', flexGap: 8 }}>
      <FlexWidget style={{ flexGap: 2, width: 'match_parent' }}>
        <TextWidget text={tr('Свободно {until}', { until: d.until })} style={{ fontSize: 12, color: p.sub }} maxLines={1} truncate="END" />
        <TextWidget text={d.free} style={{ fontSize: 24, fontWeight: '700', color: d.freeNegative ? p.bad : p.text, adjustsFontSizeToFit: true }} maxLines={1} />
        <TextWidget text={tr('≈ {perDay} в день', { perDay: d.perDay })} style={{ fontSize: 12, color: p.sub }} maxLines={1} />
      </FlexWidget>
      {d.limitLine && (
        <FlexWidget style={{ flexGap: 4, width: 'match_parent' }}>
          <FlexWidget style={{ height: 6, width: barWidth, borderRadius: 3, backgroundColor: p.track, flexDirection: 'row' }}>
            {fill > 0 && <FlexWidget style={{ height: 6, width: fill, borderRadius: 3, backgroundColor: barColor }} />}
          </FlexWidget>
          <TextWidget text={d.limitLine} style={{ fontSize: 11, color: p.sub }} maxLines={1} truncate="END" />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
