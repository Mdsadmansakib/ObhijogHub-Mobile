import type { ModuleKey, ServerService } from '@/api/types';

type Text = { bn: string; en: string };

export const moduleNames: Record<ModuleKey, Text> = {
  vault: { bn: 'ব্যক্তিগত প্রমাণ ভল্ট', en: 'Private evidence vault' },
  verified_camera: { bn: 'অ্যাপের ক্যামেরা', en: 'In-app camera' },
  guardian: { bn: 'অভিভাবক ও প্রতিষ্ঠানের অভিযোগ', en: 'Guardian and institution reports' },
  think_again: { bn: 'ভেবে দেখুন', en: 'Think again' },
  public_dashboard: { bn: 'সবার জন্য পরিসংখ্যান', en: 'Public statistics' },
  anti_corruption: { bn: 'ঘুষ ও সরকারি চাঁদাবাজির অভিযোগ', en: 'Bribery and official extortion reports' },
  connect_page: { bn: 'ফেসবুক পেজ সংযোগ', en: 'Connect your Page' },
};

export const serviceNames: Record<ServerService, Text> = {
  sms: { bn: 'এসএমএস পাঠানো', en: 'Sending SMS' },
  email: { bn: 'ইমেইল পাঠানো', en: 'Sending email' },
  trusted_timestamp: { bn: 'স্বাধীন সময়-সনদ', en: 'Independent timestamps' },
  malware_scan: { bn: 'ভাইরাস পরীক্ষা', en: 'Virus scan' },
  media_models: { bn: 'ছবি ও কণ্ঠের এআই মডেল', en: 'Image and voice AI models' },
  facebook: { bn: 'ফেসবুক অ্যাপ', en: 'Facebook app' },
};

export const modulesText = {
  bn: {
    title: 'মডিউল ও সেবা',
    intro: 'বন্ধ করা মডিউল অ্যাপে দেখা যায় না। আগের তথ্য মুছে যায় না।',
    services: 'সার্ভারের সেবা',
    servicesNote: 'এগুলো সার্ভারের .env ফাইলে ঠিক করা হয়।',
    ready: 'প্রস্তুত',
    notReady: 'সেট করা হয়নি',
  },
  en: {
    title: 'Modules and services',
    intro: 'A module that is off is hidden in the app. Existing data is kept.',
    services: 'Server services',
    servicesNote: 'These are set in the server’s .env file.',
    ready: 'Ready',
    notReady: 'Not set up',
  },
} as const;

export const pagesText = {
  bn: {
    title: 'ফেসবুক পেজ সংযোগ',
    intro: 'আপনার নিজের পেজের মন্তব্যে হয়রানি খুঁজুন এবং লুকান। পাসওয়ার্ড শুধু ফেসবুকেই দেবেন, আমরা তা দেখি না।',
    signIn: 'পেজ যুক্ত করতে আগে সাইন ইন করুন।',
    unavailable: 'এই সার্ভারে ফেসবুক সংযোগ এখনো চালু করা হয়নি।',
    connect: 'ফেসবুক পেজ যুক্ত করুন',
    refresh: 'তালিকা আবার দেখুন',
    none: 'কোনো পেজ যুক্ত নেই। ফেসবুকে অনুমতি দিয়ে এখানে ফিরে তালিকা আবার দেখুন।',
    autoHide: 'হয়রানিমূলক মন্তব্য নিজে থেকে লুকান',
    autoHideNote: 'ভুল হতে পারে। লুকানো মন্তব্য যেকোনো সময় ফিরিয়ে আনা যায়।',
    scan: 'মন্তব্য এখনই দেখুন',
    found: (count: string) => `${count}টি নতুন সন্দেহজনক মন্তব্য পাওয়া গেছে।`,
    lastScan: 'শেষ পরীক্ষা',
    problem: 'শেষ পরীক্ষাটি সফল হয়নি। দরকার হলে পেজটি আবার যুক্ত করুন।',
    pileOn: 'গত ২৪ ঘণ্টায় অনেকে একসঙ্গে আক্রমণাত্মক মন্তব্য করেছেন। প্রমাণ রাখুন এবং দরকার হলে সহায়তা নিন।',
    comments: 'সন্দেহজনক মন্তব্য',
    noComments: 'এখনো সন্দেহজনক মন্তব্য পাওয়া যায়নি।',
    hide: 'লুকান',
    unhide: 'আবার দেখান',
    hidden: 'লুকানো',
    disconnect: 'সংযোগ বিচ্ছিন্ন করুন',
    disconnectBody: 'পেজের অনুমতি ও এখানে রাখা মন্তব্য মুছে যাবে। ফেসবুকের মন্তব্য বদলাবে না।',
  },
  en: {
    title: 'Connect your Page',
    intro: 'Find and hide abusive comments on your own Facebook Page. You give your password only to Facebook; we never see it.',
    signIn: 'Sign in first to connect a Page.',
    unavailable: 'Facebook has not been set up on this server yet.',
    connect: 'Connect a Facebook Page',
    refresh: 'Refresh the list',
    none: 'No Page is connected. After allowing it on Facebook, come back and refresh the list.',
    autoHide: 'Hide abusive comments automatically',
    autoHideNote: 'It can make mistakes. A hidden comment can be shown again at any time.',
    scan: 'Check comments now',
    found: (count: string) => `${count} new suspicious comment(s) found.`,
    lastScan: 'Last checked',
    problem: 'The last check did not work. Connect the Page again if needed.',
    pileOn: 'Many people left hostile comments in the last 24 hours. Save evidence and ask for help if you need it.',
    comments: 'Suspicious comments',
    noComments: 'No suspicious comments found yet.',
    hide: 'Hide',
    unhide: 'Show again',
    hidden: 'Hidden',
    disconnect: 'Disconnect',
    disconnectBody: 'The Page’s permission and the comments kept here will be deleted. Comments on Facebook do not change.',
  },
} as const;
