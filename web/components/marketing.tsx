export const PLACEMENT: Record<string, string> = { HOME_TOP: 'Home page, top', HOME_MIDDLE: 'Home page, middle', CATEGORY: 'Category pages', SIDEBAR: 'Sidebar' };
export const dayOf = (s?: string | null) => (s ? s.slice(0, 10) : '');
