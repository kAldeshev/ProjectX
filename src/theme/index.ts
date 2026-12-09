import { darkColors } from './ThemeContext';

// Static palette for the few legacy components that don't read the theme context.
export const colors = darkColors;

// 4-pt grid.
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 20,
  xl: 32,
  xxl: 48,
};

// Apple-style continuous-feeling corners: small controls ~8, list groups ~12, sheets ~16+.
export const radius = {
  xs: 4,
  sm: 8,
  md: 10,
  lg: 12,
  xl: 16,
  xxl: 24,
  round: 999,
};

// Sizes follow the iOS text styles (Caption … Large Title).
export const fontSize = {
  xs: 12,   // Caption 1
  sm: 13,   // Footnote
  md: 15,   // Subheadline
  lg: 17,   // Body / Headline
  xl: 20,   // Title 3
  xxl: 22,  // Title 2
  h2: 28,   // Title 1
  h1: 34,   // Large Title
};

// Text styles: size, weight, leading and tracking chosen as a set.
// Large type gets negative tracking and tight leading, small type a touch of positive tracking.
export const type = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700' as const, letterSpacing: -0.6 },
  title1: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const, letterSpacing: -0.5 },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '700' as const, letterSpacing: -0.35 },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: '600' as const, letterSpacing: -0.3 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const, letterSpacing: -0.2 },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400' as const, letterSpacing: -0.2 },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: '400' as const, letterSpacing: -0.15 },
  subhead: { fontSize: 15, lineHeight: 20, fontWeight: '400' as const, letterSpacing: -0.1 },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const, letterSpacing: 0 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' as const, letterSpacing: 0.1 },
  // Section header above a grouped list (uppercase, small, tracked out).
  sectionHeader: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const, letterSpacing: 0.3, textTransform: 'uppercase' as const },
};

// Apple describes a spring by damping ratio + response (seconds); RN's Animated.spring wants
// stiffness/damping/mass. With mass 1: stiffness = (2π / response)², damping = 2ζ·√stiffness.
export function spring(response: number, dampingRatio = 1) {
  const stiffness = Math.pow((2 * Math.PI) / response, 2);
  return { stiffness, damping: 2 * dampingRatio * Math.sqrt(stiffness), mass: 1 };
}

// Critically damped by default; a little bounce only where a gesture carried momentum.
export const motion = {
  default: spring(0.35, 1),
  snappy: spring(0.25, 1),
  bouncy: spring(0.4, 0.8),
  pressScale: 0.94,
};

// Soft, wide shadows; in dark mode depth comes mostly from lighter surfaces.
export const shadow = {
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 1,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 4,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 20,
    elevation: 8,
  },
};
