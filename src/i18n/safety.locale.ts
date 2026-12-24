export const safetyText = {
  bn: {
    title: 'নিরাপত্তা মোড',
    exit: 'দ্রুত বের হন',
    exitNote:
      '“দ্রুত বের হন” বোতাম প্রতিটি পাতায় আছে। চাপলে খোলা কেস বন্ধ হয়, ফোনে থাকা সাময়িক ফাইল মুছে যায় এবং অন্য একটি ওয়েবসাইট খোলে।',
    appLock: 'অ্যাপ লক',
    appLockNote: 'অ্যাপ খুলতে আঙুলের ছাপ, মুখ বা ফোনের পিন লাগবে।',
    noLock: 'আগে ফোনের সেটিংসে পিন, প্যাটার্ন বা আঙুলের ছাপ চালু করুন।',
    hideScreen: 'স্ক্রিন লুকান',
    hideScreenNote: 'সাম্প্রতিক অ্যাপের তালিকায় ভেতরের লেখা দেখা যাবে না। এই অ্যাপের স্ক্রিনশটও নেওয়া যাবে না।',
    device: 'ফোনে কী থাকে',
    deviceNote:
      'কেস আইডি, পাসফ্রেজ বা প্রমাণ অ্যাপে জমা থাকে না। অ্যাকাউন্টে সাইন ইন করলে সাইন আউট না করা পর্যন্ত ৩০ দিন খোলা থাকে। আপনি নিজে ডাউনলোড করে কোথাও রাখলে সেটি নিজেকেই মুছতে হবে।',
    clear: 'সাময়িক ফাইল এখনই মুছুন',
    cleared: 'মুছে ফেলা হয়েছে।',
    locked: 'অ্যাপটি লক করা আছে',
    unlock: 'আনলক করুন',
    failed: 'যাচাই করা যায়নি। আবার চেষ্টা করুন।',
    prompt: 'অ্যাপ খুলতে যাচাই করুন',
    bar: 'জরুরি সহায়তা',
  },
  en: {
    title: 'Safety mode',
    exit: 'Quick exit',
    exitNote:
      'The “Quick exit” button is on every screen. It closes the open case, deletes temporary files on this phone and opens another website.',
    appLock: 'App lock',
    appLockNote: 'Opening the app needs your fingerprint, face or phone PIN.',
    noLock: 'First turn on a PIN, pattern or fingerprint in the phone’s settings.',
    hideScreen: 'Hide the screen',
    hideScreenNote: 'The app’s content is hidden in the list of recent apps. Screenshots of this app are blocked too.',
    device: 'What stays on the phone',
    deviceNote:
      'Case IDs, passphrases and evidence are not kept in the app. An account stays signed in for 30 days unless you sign out. If you download a file and save it somewhere, you must delete it yourself.',
    clear: 'Delete temporary files now',
    cleared: 'Deleted.',
    locked: 'The app is locked',
    unlock: 'Unlock',
    failed: 'That did not work. Please try again.',
    prompt: 'Confirm it is you to open the app',
    bar: 'Emergency help',
  },
} as const;
