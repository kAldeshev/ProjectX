import { useWindowDimensions } from 'react-native';

// From this window width on (desktop app, tablet, wide browser) the app switches to the wide layout:
// navigation in a left sidebar and content in a centred column.
export const WIDE_BREAKPOINT = 900;
export const CONTENT_MAX_WIDTH = 1040; // main tabs
export const FORM_MAX_WIDTH = 760;     // forms and secondary screens
export const SHEET_MAX_WIDTH = 720;    // bottom sheets

export const useIsWide = () => useWindowDimensions().width >= WIDE_BREAKPOINT;

// Spread into a bottom sheet's style: no change on a phone, a centred sheet on a wide window.
export const sheetWidth = { width: '100%', maxWidth: SHEET_MAX_WIDTH, alignSelf: 'center' } as const;
