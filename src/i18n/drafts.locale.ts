/** The steps between a complaint draft and a police unit. */
export const draftsText = {
  bn: {
    title: 'অভিযোগের খসড়া',
    draft: 'অভিযোগের খসড়া',
    none: 'এখন কোনো খসড়া নেই।',
    ready: 'পাঠানোর জন্য প্রস্তুত',
    readyNote: 'একজন প্রশাসক এগুলো পুলিশ ইউনিটে পাঠাতে পারবেন।',
    readyAdminNote: 'এগুলো পুলিশ ইউনিটে পাঠানো যাবে।',
    needs_phone: 'অনুমোদিত, ফোন যাচাই হয়নি',
    needs_phoneNote: 'অভিযোগকারী ফোন যাচাই না করা পর্যন্ত পাঠানো যাবে না। কেস থেকে বার্তা পাঠিয়ে তাঁকে জানান।',
    waiting: 'অভিযোগকারীর অনুমোদনের অপেক্ষায়',
    waitingNote: 'শুধু অভিযোগকারী খসড়া অনুমোদন করতে পারেন।',
    approvedAt: 'অনুমোদনের সময়',
    send: 'পুলিশ ইউনিটে পাঠান',
    more: (shown: string, total: string) => `${total}টির মধ্যে ${shown}টি দেখানো হচ্ছে।`,
    approvedReady: 'আপনার আর কিছু করতে হবে না। একজন প্রশাসক এখন এটি পুলিশ ইউনিটে পাঠাতে পারবেন।',
    approvedNeedsPhone:
      'আর একটি ধাপ বাকি: ‘পরিচয় উন্নীতকরণ’ অংশে ফোন যাচাই করুন। তা না হলে কেসটি পুলিশ ইউনিটে পাঠানো যাবে না।',
  },
  en: {
    title: 'Complaint drafts',
    draft: 'Complaint draft',
    none: 'There are no drafts now.',
    ready: 'Ready to send',
    readyNote: 'An administrator can send these to a police unit.',
    readyAdminNote: 'These can be sent to a police unit.',
    needs_phone: 'Approved, phone not verified',
    needs_phoneNote: 'This cannot be sent until the complainant verifies a phone. Send them a message from the case.',
    waiting: 'Waiting for the complainant’s approval',
    waitingNote: 'Only the complainant can approve a draft.',
    approvedAt: 'Approved',
    send: 'Send to a police unit',
    more: (shown: string, total: string) => `Showing ${shown} of ${total}.`,
    approvedReady: 'You do not need to do anything else. An administrator can now send this to a police unit.',
    approvedNeedsPhone:
      'One step left: verify a phone under Identity upgrade. Without it, the case cannot be sent to a police unit.',
  },
} as const;
