export const PLACEMENT: Record<string, string> = { HOME_TOP: 'Home page, top', HOME_MIDDLE: 'Home page, middle', CATEGORY: 'Category pages', SIDEBAR: 'Sidebar' };
/** The size each banner spot looks sharpest at, in pixels. Used for the preview, the editor frame and the hint. */
export const BANNER_SIZES: Record<string, { w: number; h: number; note: string }> = {
  HOME_TOP: { w: 1600, h: 640, note: 'Fills the width of the home page. Keep the main subject in the middle.' },
  HOME_MIDDLE: { w: 1600, h: 640, note: 'Fills the width of the home page, in the middle of it.' },
  CATEGORY: { w: 1600, h: 500, note: 'Sits above the products on category pages.' },
  SIDEBAR: { w: 600, h: 800, note: 'A tall banner beside the products.' },
};
export const dayOf = (s?: string | null) => (s ? s.slice(0, 10) : '');
