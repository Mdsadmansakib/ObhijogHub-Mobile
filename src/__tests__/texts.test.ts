import fs from 'fs';
import path from 'path';
import { paperTheme } from '@/theme/paperTheme';
import { colors, severityColor } from '@/theme/colors';
import { dateTime, statusLabel } from '@/i18n/statusLabels';
import { count } from '@/i18n/features.locale';
import { serverText } from '@/i18n/serverText';
import { signalList } from '@/i18n/safetySignals';

const folder = path.join(__dirname, '..', 'i18n');
const files = fs.readdirSync(folder).filter((name) => name.endsWith('.locale.ts') || name === 'common.ts');

function leaves(value: unknown, at = ''): Record<string, string> {
  if (typeof value === 'function') return { [at]: String((value as (x: string, y: string) => string)('1', '2')) };
  if (value && typeof value === 'object')
    return Object.assign({}, ...Object.entries(value).map(([key, item]) => leaves(item, `${at}.${key}`)));
  return { [at]: String(value) };
}

describe('texts in both languages', () => {
  it.each(files)('%s has the same texts in Bangla and English', (name) => {
    const module = jest.requireActual(path.join(folder, name)) as Record<string, { bn?: unknown; en?: unknown }>;
    const texts = Object.values(module).filter(
      (item) => item && typeof item === 'object' && typeof item.bn === 'object' && typeof item.en === 'object',
    );
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) {
      const bn = leaves(text.bn);
      const en = leaves(text.en);
      expect(Object.keys(bn).sort()).toEqual(Object.keys(en).sort());
      for (const value of [...Object.values(bn), ...Object.values(en)]) expect(value.trim()).not.toBe('');
      const englishOnly = Object.entries(en).filter(([, value]) => /[\u0980-\u09ff]/.test(value));
      expect(englishOnly.map(([key]) => key).filter((key) => key !== '.switchLang')).toEqual([]);
    }
  });
});

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('contrast is at least 4.5:1', () => {
  const pairs: [string, string, string][] = [
    ['text on surface', colors.text, colors.surface],
    ['text on background', colors.text, colors.background],
    ['muted on surface', colors.textMuted, colors.surface],
    ['muted on background', colors.textMuted, colors.background],
    ['muted on blue', colors.textMuted, colors.primaryLight],
    ['link on surface', colors.primary, colors.surface],
    ['link on background', colors.primary, colors.background],
    ['dark blue on blue', colors.primaryDark, colors.primaryLight],
    ['white on primary', '#FFFFFF', colors.primary],
    ['success', colors.success, colors.tealLight],
    ['warning', colors.warning, colors.warningLight],
    ['error', colors.critical, colors.criticalLight],
    ['error on surface', colors.critical, colors.surface],
    ['hero', colors.onMidnight, colors.midnight],
    ['hero button', colors.aqua, colors.midnight],
    ['white on critical', '#FFFFFF', colors.critical],
    ['paper muted', paperTheme.colors.onSurfaceVariant, paperTheme.colors.surfaceVariant],
    ...['Critical', 'High', 'Medium', 'Low'].map(
      (level): [string, string, string] => [`severity ${level}`, '#FFFFFF', severityColor(level)],
    ),
  ];
  it.each(pairs)('%s', (_name, front, back) => expect(contrast(front, back)).toBeGreaterThanOrEqual(4.5));
});

describe('numbers, dates and labels', () => {
  it('shows Dhaka time whatever the phone is set to', () => {
    expect(dateTime('2026-12-24T19:30:00Z', 'en')).toMatch(/25 Dec 2026.*01:30/);
    expect(dateTime('2026-12-24T19:30:00Z', 'bn')).toMatch(/২৫/);
  });
  it('uses Bangla digits in Bangla', () => {
    expect(count(1234, 'bn')).toBe('১,২৩৪');
    expect(count(1234, 'en')).toBe('1,234');
  });
  it('names statuses and signals in both languages', () => {
    expect(statusLabel('Critical', 'bn')).not.toBe('Critical');
    expect(signalList('["sextortion","threatening_message"]', 'en')).toBe('Sextortion, Threatening message');
    expect(signalList('', 'bn')).toBe('');
  });
  it('translates every fixed sentence the server sends', () => {
    const services = path.join(__dirname, '..', '..', 'backend', 'app', 'services');
    const source = ['workflow.py', 'triage.py', 'cases.py', 'witnesses.py']
      .map((name) => fs.readFileSync(path.join(services, name), 'utf8'))
      .join('\n')
      .replace(/"\n\s+"/g, '');
    const sentences = [
      ...source.matchAll(/(?:notify_victim\(db, case, |text=|WITNESS_GUIDANCE = \(\s*)"([^"]+)"/g),
      ...source.matchAll(/"((?:Anonymous|Registered)[^"]+submitted)"/g),
    ].map((match) => match[1]);
    expect(sentences.length).toBeGreaterThanOrEqual(6);
    for (const sentence of sentences) expect(serverText(sentence, 'bn')).not.toBe(sentence);
    expect(serverText('Severity raised from Medium to High: He found my address', 'bn')).toBe(
      'গুরুত্ব মাঝারি থেকে উচ্চ করা হয়েছে: He found my address',
    );
    expect(serverText('A sentence I wrote', 'bn')).toBe('A sentence I wrote');
  });
});
