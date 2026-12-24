import type { Lang } from '../context/LanguageContext';

const statusMap: Record<string, [string, string]> = {
  Submitted: ['জমা হয়েছে', 'Submitted'],
  Reviewed: ['পর্যালোচিত', 'Reviewed'],
  'Draft ready': ['খসড়া প্রস্তুত', 'Draft ready'],
  'Sent to unit': ['ইউনিটে পাঠানো হয়েছে', 'Sent to unit'],
  Claimed: ['গৃহীত হয়েছে', 'Claimed'],
  'Investigation started': ['তদন্ত শুরু হয়েছে', 'Investigation started'],
  'Platform request sent': ['প্ল্যাটফর্মে অনুরোধ পাঠানো হয়েছে', 'Platform request sent'],
  'Action taken': ['পদক্ষেপ নেওয়া হয়েছে', 'Action taken'],
  Closed: ['বন্ধ', 'Closed'],
  Critical: ['সংকটজনক', 'Critical'],
  High: ['উচ্চ', 'High'],
  Medium: ['মাঝারি', 'Medium'],
  Low: ['নিম্ন', 'Low'],
  pending: ['অপেক্ষমান', 'Pending'],
  invited: ['আমন্ত্রিত', 'Invited'],
  submitted: ['জমা হয়েছে', 'Submitted'],
  cancelled: ['বাতিল', 'Cancelled'],
  expired: ['মেয়াদ শেষ', 'Expired'],
  confirmed: ['নিশ্চিত', 'Confirmed'],
  dismissed: ['বাতিল', 'Dismissed'],
  verified: ['যাচাইকৃত', 'Verified'],
  upheld: ['বহাল', 'Upheld'],
  overturned: ['সিদ্ধান্ত বাতিল', 'Overturned'],
  reviewer: ['পর্যালোচক', 'Reviewer'],
  officer: ['কর্মকর্তা', 'Officer'],
  supervisor: ['তত্ত্বাবধায়ক', 'Supervisor'],
  administrator: ['প্রশাসক', 'Administrator'],
  volunteer: ['স্বেচ্ছাসেবক', 'Volunteer'],
  corrected: ['সংশোধিত', 'Corrected'],
  victim: ['অভিযোগকারী', 'Complainant'],
  citizen: ['নাগরিক', 'Citizen'],
  witness: ['সাক্ষী', 'Witness'],
};

export function statusLabel(status: string, lang: Lang): string {
  const entry = statusMap[status];
  if (!entry) return status;
  return lang === 'bn' ? entry[0] : entry[1];
}

export function dateTime(iso: string, lang: Lang): string {
  try {
    return new Date(iso).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      timeZone: 'Asia/Dhaka',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}
