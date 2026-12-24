import type { SafetySignal } from '../api/types';
import type { Lang } from '../context/LanguageContext';

export const safetySignals: [SafetySignal, string, string][] = [
  ['threat_to_life', 'জীবনের হুমকি', 'Threat to life'],
  ['sextortion', 'যৌন ব্ল্যাকমেইল (সেক্সটরশন)', 'Sextortion'],
  ['intimate_image', 'ব্যক্তিগত/অন্তরঙ্গ ছবি ছড়ানো হয়েছে', 'Intimate image shared without consent'],
  ['sexual_deepfake', 'যৌন ডিপফেক/এডিট করা ছবি', 'Sexual deepfake or edited image'],
  ['under_18', 'ভুক্তভোগীর বয়স ১৮ এর নিচে', 'Victim is under 18'],
  ['self_harm', 'আত্মহত্যা/আত্মক্ষতির ইঙ্গিত', 'Self-harm or suicide risk signals'],
  ['repeated_harassment', 'বারবার হয়রানি', 'Repeated harassment'],
  ['doxxing', 'ব্যক্তিগত তথ্য প্রকাশ (ডক্সিং)', 'Personal details exposed (doxxing)'],
  ['account_hacking', 'অ্যাকাউন্ট হ্যাকিং', 'Account hacking'],
];

/** Found by the automatic check only, so the report form does not offer it. */
const THREATENING: [string, string] = ['হুমকিমূলক বার্তা', 'Threatening message'];

export function safetySignalLabel(signal: string, lang: Lang): string {
  if (signal === 'threatening_message') return THREATENING[lang === 'bn' ? 0 : 1];
  const entry = safetySignals.find(([value]) => value === signal);
  if (!entry) return signal;
  return lang === 'bn' ? entry[1] : entry[2];
}

/** The server sends these lists as JSON text. Returns their labels, or an empty string. */
export function signalList(json: string, lang: Lang): string {
  return (JSON.parse(json || '[]') as string[]).map((signal) => safetySignalLabel(signal, lang)).join(', ');
}
