export const theme = {
  color: {
    surface: '#FDFBF7',
    onSurface: '#111827',
    surfaceSecondary: '#FFFFFF',
    onSurfaceSecondary: '#111827',
    surfaceTertiary: '#F3F4F6',
    onSurfaceTertiary: '#374151',
    surfaceInverse: '#111827',
    onSurfaceInverse: '#FFFFFF',
    brand: '#FFD166',
    brandPrimary: '#3A86FF',
    onBrandPrimary: '#FFFFFF',
    brandSecondary: '#06D6A0',
    onBrandSecondary: '#111827',
    brandTertiary: '#FFD166',
    onBrandTertiary: '#111827',
    success: '#10B981',
    onSuccess: '#FFFFFF',
    warning: '#F59E0B',
    onWarning: '#FFFFFF',
    error: '#EF4444',
    onError: '#FFFFFF',
    info: '#3A86FF',
    onInfo: '#FFFFFF',
    border: '#E5E7EB',
    borderStrong: '#D1D5DB',
    divider: '#F3F4F6',
    muted: '#6B7280',
    paperYellow: '#FFF9C4',
    paperGreen: '#E8F5E9',
    paperBlue: '#E3F2FD',
    paperCream: '#FFF3E0',
    paperPink: '#FCE4EC',
    paperWhite: '#FFFFFF',
    paperStarry: '#1E293B',
  } as const,
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 },
  radius: { sm: 8, md: 16, lg: 24, pill: 999 },
  font: {
    display: 'System',
    text: 'System',
  },
  shadow: {
    card: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
      elevation: 3,
    },
    fab: {
      shadowColor: '#3A86FF',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.35,
      shadowRadius: 16,
      elevation: 8,
    },
  },
};

export const PAPER_THEMES: { key: string; label: string; bg: string; text: string; emoji: string }[] = [
  { key: 'paperCream', label: 'Cream', bg: '#FFF3E0', text: '#3E2723', emoji: '🍦' },
  { key: 'paperYellow', label: 'Sunny', bg: '#FFF9C4', text: '#5D4037', emoji: '🌞' },
  { key: 'paperGreen', label: 'Meadow', bg: '#E8F5E9', text: '#1B5E20', emoji: '🌿' },
  { key: 'paperBlue', label: 'Sky', bg: '#E3F2FD', text: '#0D47A1', emoji: '☁️' },
  { key: 'paperPink', label: 'Blush', bg: '#FCE4EC', text: '#880E4F', emoji: '🌸' },
  { key: 'paperWhite', label: 'Minimal', bg: '#FFFFFF', text: '#111827', emoji: '📄' },
  { key: 'paperStarry', label: 'Starry', bg: '#1E293B', text: '#F8FAFC', emoji: '✨' },
];

export function paperFor(key?: string) {
  return PAPER_THEMES.find(p => p.key === key) || PAPER_THEMES[0];
}

export const CAT_AVATARS: { key: string; emoji: string; bg: string }[] = [
  { key: 'cat_1', emoji: '🐱', bg: '#FFD166' },
  { key: 'cat_2', emoji: '😺', bg: '#06D6A0' },
  { key: 'cat_3', emoji: '😸', bg: '#3A86FF' },
  { key: 'cat_4', emoji: '😻', bg: '#FCE4EC' },
  { key: 'cat_5', emoji: '🐈', bg: '#FFF9C4' },
  { key: 'cat_6', emoji: '🐈‍⬛', bg: '#E5E7EB' },
  { key: 'cat_7', emoji: '🦁', bg: '#F59E0B' },
  { key: 'cat_8', emoji: '🐯', bg: '#EF4444' },
];

export function avatarFor(key?: string) {
  return CAT_AVATARS.find(a => a.key === key) || CAT_AVATARS[0];
}

export const FONT_FAMILIES = ['Nunito', 'Inter', 'Poppins', 'Playfair Display', 'Caveat', 'Dancing Script', 'Merriweather'];
