/** A notification can be read by anybody near the phone, so it never mentions a case or abuse. */
export const newsText = {
  bn: {
    channel: 'নতুন খবর',
    title: 'নতুন আপডেট আছে',
    caseBody: 'দেখতে অ্যাপ খুলুন।',
    staffBody: 'আপনার তালিকায় নতুন কিছু এসেছে।',
    onPhone: 'এই ফোনে বিজ্ঞপ্তি',
    caseNote:
      'নতুন খবর এলে ফোন জানাবে। বিজ্ঞপ্তিতে কেসের কথা থাকে না, তবে অ্যাপের নাম দেখা যায়। খবর আসতে ১৫ মিনিট বা বেশি লাগতে পারে।',
    staffNote: 'নতুন কেস এলে ফোন জানাবে। খবর আসতে ১৫ মিনিট বা বেশি লাগতে পারে।',
    refused: 'ফোনের সেটিংসে এই অ্যাপের বিজ্ঞপ্তি চালু করুন, তারপর আবার চেষ্টা করুন।',
    offAll: 'এই ফোনের সব বিজ্ঞপ্তি বন্ধ করুন',
    offAllDone: 'সব বিজ্ঞপ্তি বন্ধ করা হয়েছে।',
  },
  en: {
    channel: 'Updates',
    title: 'You have a new update',
    caseBody: 'Open the app to see it.',
    staffBody: 'Something new is in your list.',
    onPhone: 'Notify me on this phone',
    caseNote:
      'Your phone tells you when there is news. The notification never mentions the case, but it shows the app’s name. It can take 15 minutes or longer.',
    staffNote: 'Your phone tells you when a new case arrives. It can take 15 minutes or longer.',
    refused: 'Turn on notifications for this app in the phone’s settings, then try again.',
    offAll: 'Turn off all notifications on this phone',
    offAllDone: 'All notifications are off.',
  },
} as const;
