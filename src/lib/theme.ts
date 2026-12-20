import { useEffect } from 'react';
import type { SiteSettings } from '../types';

export const HEADING_FONTS: Record<string, string> = {
  sans: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
  grotesk: '"Inter", ui-sans-serif, system-ui, sans-serif',
  serif: '"Playfair Display", ui-serif, Georgia, serif',
};

function hexToHsl(hex?: string): { h: number; s: number; l: number } | null {
  let clean = String(hex || '').replace('#', '').trim();
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    clean = clean
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h =
      max === r
        ? ((g - b) / d + (g < b ? 6 : 0)) / 6
        : max === g
          ? ((b - r) / d + 2) / 6
          : ((r - g) / d + 4) / 6;
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function hslString(c: { h: number; s: number; l: number }): string {
  return `${c.h} ${c.s}% ${c.l}%`;
}

export function computeThemeVars(settings: Partial<SiteSettings> = {}): Record<string, string> {
  const primary = hexToHsl(settings.primary_color);
  const accent = hexToHsl(settings.accent_color);
  const bg = hexToHsl(settings.background_color);
  const surface = hexToHsl(settings.surface_color);
  const text = hexToHsl(settings.text_color);
  const vars: Record<string, string> = {};

  if (primary) {
    const pStr = hslString(primary);
    const pDeepStr = hslString({ ...primary, l: Math.max(primary.l - 8, 5) });
    const pSoftStr = hslString({ ...primary, s: Math.min(primary.s, 45), l: 96 });
    vars['--maroon'] = pStr;
    vars['--primary'] = pStr;
    vars['--ring'] = pStr;
    vars['--maroon-deep'] = pDeepStr;
    vars['--maroon-soft'] = pSoftStr;
    vars['--color-maroon'] = `hsl(${pStr})`;
    vars['--color-primary'] = `hsl(${pStr})`;
    vars['--color-ring'] = `hsl(${pStr})`;
    vars['--color-maroon-deep'] = `hsl(${pDeepStr})`;
    vars['--color-maroon-soft'] = `hsl(${pSoftStr})`;
  }
  if (accent) {
    const aStr = hslString(accent);
    const aSoftStr = hslString({ ...accent, l: 95 });
    const aBrightStr = hslString({
      ...accent,
      s: Math.min(Math.max(accent.s, 42), 92),
      l: Math.max(accent.l, 72),
    });
    vars['--gold'] = aStr;
    vars['--accent'] = aStr;
    vars['--gold-soft'] = aSoftStr;
    vars['--gold-bright'] = aBrightStr;
    vars['--color-gold'] = `hsl(${aStr})`;
    vars['--color-accent'] = `hsl(${aStr})`;
    vars['--color-gold-soft'] = `hsl(${aSoftStr})`;
  }
  if (bg) {
    const bgStr = hslString(bg);
    vars['--background'] = bgStr;
    vars['--card'] = bgStr;
    vars['--popover'] = bgStr;
    vars['--color-background'] = `hsl(${bgStr})`;
    vars['--color-card'] = `hsl(${bgStr})`;
    vars['--color-popover'] = `hsl(${bgStr})`;
  }
  if (surface) {
    const sStr = hslString(surface);
    vars['--bone'] = sStr;
    vars['--color-bone'] = `hsl(${sStr})`;
  }
  if (text) {
    const tStr = hslString(text);
    vars['--ink'] = tStr;
    vars['--foreground'] = tStr;
    vars['--color-ink'] = `hsl(${tStr})`;
    vars['--color-foreground'] = `hsl(${tStr})`;
  }
  const headingFont = HEADING_FONTS[settings.heading_font || 'sans'] || HEADING_FONTS.sans;
  vars['--font-heading'] = headingFont;
  vars['--font-display'] = headingFont;
  return vars;
}

export function ThemeStyle({ settings }: { settings: Partial<SiteSettings> }) {
  useEffect(() => {
    const root = document.documentElement;
    const vars = computeThemeVars(settings);
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    return () => {
      Object.keys(vars).forEach((k) => root.style.removeProperty(k));
    };
  }, [
    settings.primary_color,
    settings.accent_color,
    settings.background_color,
    settings.surface_color,
    settings.text_color,
    settings.heading_font,
  ]);
  return null;
}
