import type { FontPresetId, ThemePresetId } from '../types/models';

export interface ThemePresetConfig {
  id: ThemePresetId;
  name: string;
  tagline: string;
  primaryHex: string;
  secondaryHex: string;
  bgBaseHex: string;
  surfaceTint: string;
  previewGradient: string;
}

export interface FontPresetConfig {
  id: FontPresetId;
  name: string;
  tagline: string;
  bodyFamily: string;
  headingFamily: string;
  sampleClass: string;
}

export const THEME_PRESETS: ThemePresetConfig[] = [
  {
    id: 'obsidian-cyan',
    name: 'Obsidian Cyan & Amber',
    tagline: 'Default signature command center blend',
    primaryHex: '#00F0FF',
    secondaryHex: '#F59E0B',
    bgBaseHex: '#06070C',
    surfaceTint: 'rgba(0, 240, 255, 0.14)',
    previewGradient: 'linear-gradient(135deg, #00F0FF 0%, #6366F1 50%, #F59E0B 100%)',
  },
  {
    id: 'indigo-violet',
    name: 'Astral Indigo & Rose Violet',
    tagline: 'Deep twilight lavender & electric violet mist',
    primaryHex: '#818CF8',
    secondaryHex: '#EC4899',
    bgBaseHex: '#070612',
    surfaceTint: 'rgba(129, 140, 248, 0.16)',
    previewGradient: 'linear-gradient(135deg, #818CF8 0%, #A855F7 55%, #EC4899 100%)',
  },
  {
    id: 'emerald-matrix',
    name: 'Emerald Aura & Mint Teal',
    tagline: 'Calming sage glow for marathon deep study',
    primaryHex: '#10B981',
    secondaryHex: '#2DD4BF',
    bgBaseHex: '#050B09',
    surfaceTint: 'rgba(16, 185, 129, 0.16)',
    previewGradient: 'linear-gradient(135deg, #10B981 0%, #2DD4BF 55%, #06B6D4 100%)',
  },
  {
    id: 'solar-gold',
    name: 'Solar Champagne & Bronze',
    tagline: 'Warm luxury amber & soft ivory contrast',
    primaryHex: '#FBBF24',
    secondaryHex: '#FB923C',
    bgBaseHex: '#0B0805',
    surfaceTint: 'rgba(251, 191, 36, 0.16)',
    previewGradient: 'linear-gradient(135deg, #FDE68A 0%, #F59E0B 55%, #EA580C 100%)',
  },
  {
    id: 'crimson-ember',
    name: 'Crimson Ember & Coral Gold',
    tagline: 'High-stakes exam sprint intensity',
    primaryHex: '#FB7185',
    secondaryHex: '#F59E0B',
    bgBaseHex: '#0C0608',
    surfaceTint: 'rgba(251, 113, 133, 0.16)',
    previewGradient: 'linear-gradient(135deg, #EF4444 0%, #FB7185 50%, #F59E0B 100%)',
  },
];

export const FONT_PRESETS: FontPresetConfig[] = [
  {
    id: 'spatial-sans',
    name: 'Spatial Modern',
    tagline: 'Plus Jakarta Sans + Space Grotesk',
    bodyFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
    headingFamily: "'Space Grotesk', 'Plus Jakarta Sans', system-ui, sans-serif",
    sampleClass: 'font-display',
  },
  {
    id: 'montega-editorial',
    name: 'Montega Royal',
    tagline: 'Classic Montega headings + crisp sans body',
    bodyFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
    headingFamily: "'Montaga', 'Montega', Georgia, serif",
    sampleClass: 'font-montega',
  },
  {
    id: 'cormorant-serif',
    name: 'Cormorant Editorial',
    tagline: 'Cormorant Garamond serif elegance across titles',
    bodyFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
    headingFamily: "'Cormorant Garamond', 'Playfair Display', Georgia, serif",
    sampleClass: 'font-elegant',
  },
  {
    id: 'mono-tech',
    name: 'Terminal Command',
    tagline: 'Precision JetBrains Mono cockpit typography',
    bodyFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
    headingFamily: "'JetBrains Mono', monospace",
    sampleClass: 'font-mono',
  },
];

export function applyThemeAndFontToDocument(
  themeId?: ThemePresetId,
  fontPreset?: FontPresetId
): void {
  const theme =
    THEME_PRESETS.find((t) => t.id === themeId) || THEME_PRESETS[0];
  const font =
    FONT_PRESETS.find((f) => f.id === fontPreset) || FONT_PRESETS[0];

  const root = document.documentElement;
  root.style.setProperty('--grind-primary', theme.primaryHex);
  root.style.setProperty('--grind-secondary', theme.secondaryHex);
  root.style.setProperty('--grind-bg', theme.bgBaseHex);
  root.style.setProperty('--grind-tint', theme.surfaceTint);
  root.style.setProperty('--grind-body-font', font.bodyFamily);
  root.style.setProperty('--grind-heading-font', font.headingFamily);
  root.setAttribute('data-theme-preset', theme.id);
  root.setAttribute('data-font-preset', font.id);
}
