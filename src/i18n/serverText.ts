import type { Lang } from '@/context/LanguageContext';
import { statusLabel } from './statusLabels';

/** The server's own fixed sentences. What people wrote themselves is shown as it is. */
const fixed: Record<string, string> = {
  'Possible offences only; this is not legal advice.': 'শুধু সম্ভাব্য অপরাধ; এটি আইনি পরামর্শ নয়।',
  'Draft prepared for victim review': 'অভিযোগকারীর দেখার জন্য খসড়া তৈরি হয়েছে',
  'Your case has an update.': 'আপনার কেসে নতুন তথ্য আছে।',
  'Your case has a new message.': 'আপনার কেসে নতুন বার্তা এসেছে।',
  'A case needs review.': 'একটি কেস পর্যালোচনা করতে হবে।',
  'Anonymous report submitted': 'বেনামি অভিযোগ জমা হয়েছে',
  'Registered citizen report submitted': 'অ্যাকাউন্ট থেকে অভিযোগ জমা হয়েছে',
  'Case claimed by partner pilot officer': 'একজন পাইলট ইউনিট কর্মকর্তা কেসটি গ্রহণ করেছেন',
  'Merged with a related case under review': 'পর্যালোচনায় থাকা একটি সম্পর্কিত কেসের সঙ্গে যুক্ত করা হয়েছে',
  'Internal pilot queue only; no external police submission occurred':
    'শুধু অভ্যন্তরীণ পাইলট তালিকায় গেছে; বাইরের পুলিশের কাছে কিছু পাঠানো হয়নি',
  'Describe only what you personally saw or received. You are not being asked to support any outcome, and you may decline to take part.':
    'শুধু যা আপনি নিজে দেখেছেন বা পেয়েছেন, তা-ই লিখুন। কোনো পক্ষ নিতে আপনাকে বলা হচ্ছে না, এবং আপনি চাইলে অংশ না-ও নিতে পারেন।',
};

export function serverText(text: string, lang: Lang): string {
  if (lang === 'en') return text;
  if (fixed[text]) return fixed[text];
  const raised = /^Severity raised from (\w+) to (\w+)( by an automatic safety check\. A reviewer will confirm it\.|: ([\s\S]+))$/.exec(text);
  if (raised) {
    const change = `গুরুত্ব ${statusLabel(raised[1], lang)} থেকে ${statusLabel(raised[2], lang)} করা হয়েছে`;
    return raised[4]
      ? `${change}: ${raised[4]}`
      : `স্বয়ংক্রিয় নিরাপত্তা পরীক্ষায় ${change}। একজন পর্যালোচক এটি নিশ্চিত করবেন।`;
  }
  const reassigned = /^Reassigned within the unit: ([\s\S]+)$/.exec(text);
  return reassigned ? `ইউনিটের ভেতরে অন্য কর্মকর্তাকে দেওয়া হয়েছে: ${reassigned[1]}` : text;
}
