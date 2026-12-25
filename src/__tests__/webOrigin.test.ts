import { isFromSite } from '@/utils/webOrigin';

const page = 'https://api.example.test/capture/';

describe('messages from the screenshot page', () => {
  it('accepts what Android reports (the site) and what iPhones report (the page)', () => {
    expect(isFromSite('https://api.example.test', page)).toBe(true);
    expect(isFromSite('https://api.example.test/capture/?lang=bn', page)).toBe(true);
    expect(isFromSite('http://192.168.0.5:8010', 'http://192.168.0.5:8010/capture/')).toBe(true);
  });

  it('refuses every other site', () => {
    for (const other of [
      'https://api.example.test.evil.test/capture/',
      'https://evil.test/https://api.example.test',
      'http://api.example.test',
      'https://api.example.test:444',
      'about:blank',
      'null',
      '',
    ]) {
      expect(isFromSite(other, page)).toBe(false);
    }
    expect(isFromSite('', '')).toBe(false);
  });
});
