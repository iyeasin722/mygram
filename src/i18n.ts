import type { AppLanguage, FolderId } from './types';

export interface Translations {
  appName: string;
  searchPlaceholder: string;
  folders: Record<FolderId, string>;
  noMatchingChats: string;
  selectChatPrompt: string;
  chatInfo: string;
  pinToTop: string;
  unpinChat: string;
  notifications: string;
  muted: string;
  active: string;
  on: string;
  off: string;
  clientTools: string;
  gramWallet: string;
  epk3Pack: string;
  openSourceTitle: string;
  openSourceSubtitle: string;
  freeAndOpenHeadline: string;
  freeAndOpenBody: string;
  verifyBuildBtn: string;
  verifyingBuildBtn: string;
  sourceChecksums: string;
  developerResources: string;
  settingsTitle: string;
  languageLabel: string;
  saveChanges: string;
  cancel: string;
  follow: string;
  following: string;
  followersLabel: string;
  discoverTitle: string;
  discoverSubtitle: string;
  realtimeConnected: string;
  realtimeReconnecting: string;
  typingSuffix: string;
  loginTitle: string;
  loginSubtitle: string;
  signInGoogleBtn: string;
  signingIn: string;
  signOut: string;
  accountLabel: string;
  telegramServerTitle: string;
  telegramServerSubtitle: string;
  telegramConnected: string;
  telegramDisconnected: string;
  telegramPhoneLabel: string;
  telegramSendCode: string;
  telegramCodeLabel: string;
  telegramVerifyCode: string;
  telegramTwoFactorLabel: string;
  telegramVerifyTwoFactor: string;
  telegramQrLoginBtn: string;
  telegramRefreshQrBtn: string;
  telegramSyncChatsBtn: string;
  telegramDisconnectBtn: string;
  telegramEnvNote: string;
  telegramApiStatusLabel: string;
  telegramReachable: string;
  telegramUnreachable: string;
  fileIdTitle: string;
  fileIdSubtitle: string;
  inspectFileIdBtn: string;
  attachFileIdBtn: string;
  copyFileId: string;
  copied: string;
  decodeTab: string;
  generateTab: string;
  chatFilesTab: string;
  sendToActiveChat: string;
  storiesLabel: string;
  addStoryBtn: string;
  pinnedMessageLabel: string;
  forwardedFromLabel: string;
  forwardTitle: string;
  createPollBtn: string;
  voiceNoteBtn: string;
  silentSendTitle: string;
  searchMessagesPlaceholder: string;
  passcodeLockTitle: string;
  setPasscodePrompt: string;
  unlockPrompt: string;
  showVideoBtn: string;
  hideVideoBtn: string;
  uploadVideoBtn: string;
  videoUnavailableNote: string;
  maxUploadNote: string;
  watchPublicVideosBtn: string;
  publicTheaterTitle: string;
  publicTheaterSubtitle: string;
  publishPublicBtn: string;
  publishedPublicBadge: string;
  copyPublicLinkBtn: string;
  publicBridgeLabel: string;
  publicBridgeDesc: string;
  backToLoginBtn: string;
  joinTelegramPlaceholder: string;
  joinTelegramBtn: string;
  telegramFollowHint: string;
}

export const COPY: Record<AppLanguage, Translations> = {
  en: {
    appName: 'mygram',
    searchPlaceholder: 'Search chats or handles...',
    folders: {
      all: 'All',
      following: 'Following',
      unread: 'Unread',
      secret: 'Secret',
      groups: 'Groups',
      channels: 'Channels',
    },
    noMatchingChats: 'No conversations match this filter.',
    selectChatPrompt: 'Select a chat to start messaging.',
    chatInfo: 'Chat Info',
    pinToTop: 'Pin to Top',
    unpinChat: 'Unpin Chat',
    notifications: 'Notifications',
    muted: 'Muted',
    active: 'Active',
    on: 'On',
    off: 'Off',
    clientTools: 'Client Tools',
    gramWallet: 'Gram Wallet',
    epk3Pack: 'EPK3 Emoji Pack',
    openSourceTitle: 'Open Source & Verifiable Builds',
    openSourceSubtitle: 'Open API · Reproducible Source Verification · GPL v2',
    freeAndOpenHeadline: '100% Free and Open',
    freeAndOpenBody:
      'Telegram provides a fully documented, free API for developers, open-source client apps, and verifiable builds so anyone can prove the running app matches the published source code.',
    verifyBuildBtn: 'Verify Live Source Checksums',
    verifyingBuildBtn: 'Computing SHA-256...',
    sourceChecksums: 'Published Source Checksums (SHA-256)',
    developerResources: 'Developer API & Build Documentation',
    settingsTitle: 'mygram Settings',
    languageLabel: 'Interface Language',
    saveChanges: 'Save Changes',
    cancel: 'Cancel',
    follow: 'Follow',
    following: 'Following',
    followersLabel: 'followers',
    discoverTitle: 'Discover & Follow',
    discoverSubtitle: 'Real-time channels, communities, and contacts',
    realtimeConnected: 'Live Sync',
    realtimeReconnecting: 'Reconnecting',
    typingSuffix: 'is typing...',
    loginTitle: 'Sign in to mygram',
    loginSubtitle:
      'Fast, pitch-black messenger with Firebase identity and direct Telegram MTProto server sync.',
    signInGoogleBtn: 'Continue with Google',
    signingIn: 'Signing in...',
    signOut: 'Sign Out',
    accountLabel: 'Account',
    telegramServerTitle: 'Telegram Server (MTProto)',
    telegramServerSubtitle: 'Connect directly to official Telegram DC servers for live chats',
    telegramConnected: 'Connected to Telegram Server',
    telegramDisconnected: 'Not linked to Telegram Server',
    telegramPhoneLabel: 'Telegram Phone Number',
    telegramSendCode: 'Send Login Code',
    telegramCodeLabel: 'Verification Code',
    telegramVerifyCode: 'Verify & Sign In',
    telegramTwoFactorLabel: 'Two-Step Verification Password',
    telegramVerifyTwoFactor: 'Unlock Account',
    telegramQrLoginBtn: 'Sign in with QR Code',
    telegramRefreshQrBtn: 'Check / Refresh QR',
    telegramSyncChatsBtn: 'Sync Telegram Chats',
    telegramDisconnectBtn: 'Disconnect Telegram',
    telegramEnvNote:
      'To connect your live Telegram account directly to MTProto servers, configure TELEGRAM_API_ID and TELEGRAM_API_HASH (from my.telegram.org) in server Secrets.',
    telegramApiStatusLabel: 'Telegram Server Reachability',
    telegramReachable: 'Online',
    telegramUnreachable: 'Offline',
    fileIdTitle: 'Telegram file_id Inspector',
    fileIdSubtitle: 'Decode, generate, copy, and share MTProto / Bot API file_ids',
    inspectFileIdBtn: 'Inspect',
    attachFileIdBtn: 'Attach file_id',
    copyFileId: 'Copy file_id',
    copied: 'Copied',
    decodeTab: 'Decode file_id',
    generateTab: 'Create / Register',
    chatFilesTab: 'Chat Files',
    sendToActiveChat: 'Send to Active Chat',
    storiesLabel: 'Stories',
    addStoryBtn: 'Add Story',
    pinnedMessageLabel: 'Pinned Message',
    forwardedFromLabel: 'Forwarded from',
    forwardTitle: 'Forward Message',
    createPollBtn: 'Create Poll',
    voiceNoteBtn: 'Voice Note',
    silentSendTitle: 'Send silently (no notification sound)',
    searchMessagesPlaceholder: 'Search in this chat...',
    passcodeLockTitle: 'Passcode Lock',
    setPasscodePrompt: 'Set a 4-digit passcode to lock mygram',
    unlockPrompt: 'Enter your 4-digit passcode to unlock mygram',
    showVideoBtn: 'Show Video',
    hideVideoBtn: 'Hide Video',
    uploadVideoBtn: 'Upload / Link Video (Max 2 GB)',
    videoUnavailableNote:
      'No video stream cached for this file_id yet. Upload a video file (up to 2 GB) or connect Telegram Server.',
    maxUploadNote: 'Supports large video/media files up to 2 GB via streaming',
    watchPublicVideosBtn: 'Watch Channel Videos (No Login)',
    publicTheaterTitle: 'Public Telegram Channel Theater',
    publicTheaterSubtitle: 'Watch channel videos via file_id without logging in',
    publishPublicBtn: 'Publish Publicly (No Login)',
    publishedPublicBadge: 'Public (No Login)',
    copyPublicLinkBtn: 'Copy Public Watch Link',
    publicBridgeLabel: 'Public Website Stream Bridge',
    publicBridgeDesc: 'Allow website visitors to stream your connected channel file_ids without logging in',
    backToLoginBtn: 'Sign in to mygram',
    joinTelegramPlaceholder: 'Follow @channel, t.me/link, or private invite t.me/+...',
    joinTelegramBtn: 'Follow Channel',
    telegramFollowHint: 'Connect Telegram Server (MTProto) to follow live Telegram @channels & invite links',
  },
  bn: {
    appName: 'mygram',
    searchPlaceholder: 'চ্যাট বা ইউজারনেম খুঁজুন...',
    folders: {
      all: 'সব',
      following: 'ফলোয়িং',
      unread: 'অপঠিত',
      secret: 'সিক্রেট',
      groups: 'গ্রুপ',
      channels: 'চ্যানেল',
    },
    noMatchingChats: 'এই ফিল্টারে কোনো চ্যাট পাওয়া যায়নি।',
    selectChatPrompt: 'মেসেজ শুরু করতে একটি চ্যাট নির্বাচন করুন।',
    chatInfo: 'চ্যাট তথ্য',
    pinToTop: 'উপরে পিন করুন',
    unpinChat: 'পিন সরান',
    notifications: 'নোটিফিকেশন',
    muted: 'মিউট',
    active: 'চালু',
    on: 'চালু',
    off: 'বন্ধ',
    clientTools: 'ক্লায়েন্ট টুলস',
    gramWallet: 'গ্রাম ওয়ালেট',
    epk3Pack: 'EPK3 ইমোজি প্যাক',
    openSourceTitle: 'ওপেন সোর্স ও যাচাইযোগ্য বিল্ড',
    openSourceSubtitle: 'উন্মুক্ত API · সোর্স কোড যাচাই · GPL v2',
    freeAndOpenHeadline: '100% বিনামূল্যে এবং উন্মুক্ত',
    freeAndOpenBody:
      'Telegram-এ ডেভেলপারদের জন্য সম্পূর্ণ নথিভুক্ত এবং বিনামূল্যের API রয়েছে, ওপেন সোর্স অ্যাপস এবং যাচাইযোগ্য বিল্ডগুলি প্রমাণ করার জন্য যে অ্যাপটি আপনি ডাউনলোড করেন সেটি প্রকাশ করা ঠিক একই সোর্স কোড থেকে তৈরি।',
    verifyBuildBtn: 'সোর্স কোড চেকসাম যাচাই করুন',
    verifyingBuildBtn: 'SHA-256 যাচাই হচ্ছে...',
    sourceChecksums: 'চলমান সোর্স ফাইলের SHA-256 চেকসাম',
    developerResources: 'ডেভেলপার API এবং যাচাইযোগ্য বিল্ড নথি',
    settingsTitle: 'mygram সেটিংস',
    languageLabel: 'ইন্টারফেসের ভাষা',
    saveChanges: 'সংরক্ষণ করুন',
    cancel: 'বাতিল',
    follow: 'ফলো করুন',
    following: 'ফলোয়িং',
    followersLabel: 'ফলোয়ার',
    discoverTitle: 'খুঁজুন ও ফলো করুন',
    discoverSubtitle: 'রিয়েল-টাইম চ্যানেল, গ্রুপ এবং পরিচিতি',
    realtimeConnected: 'লাইভ সিঙ্ক',
    realtimeReconnecting: 'পুনঃসংযোগ হচ্ছে',
    typingSuffix: 'টাইপ করছেন...',
    loginTitle: 'mygram-এ লগইন করুন',
    loginSubtitle:
      'Firebase অ্যাকাউন্ট এবং সরাসরি Telegram MTProto সার্ভার সিঙ্কসহ দ্রুত ও নিরাপদ মেসেঞ্জার।',
    signInGoogleBtn: 'Google দিয়ে লগইন করুন',
    signingIn: 'লগইন হচ্ছে...',
    signOut: 'লগ আউট',
    accountLabel: 'অ্যাকাউন্ট',
    telegramServerTitle: 'Telegram সার্ভার (MTProto)',
    telegramServerSubtitle: 'লাইভ চ্যাটের জন্য সরাসরি অফিসিয়াল Telegram DC সার্ভারে যুক্ত হন',
    telegramConnected: 'Telegram সার্ভারে সংযুক্ত',
    telegramDisconnected: 'Telegram সার্ভার সংযুক্ত নয়',
    telegramPhoneLabel: 'Telegram ফোন নম্বর',
    telegramSendCode: 'কোড পাঠান',
    telegramCodeLabel: 'ভেরিফিকেশন কোড',
    telegramVerifyCode: 'যাচাই ও লগইন করুন',
    telegramTwoFactorLabel: 'টু-স্টেপ ভেরিফিকেশন পাসওয়ার্ড',
    telegramVerifyTwoFactor: 'অ্যাকাউন্ট আনলক করুন',
    telegramQrLoginBtn: 'QR কোড দিয়ে লগইন',
    telegramRefreshQrBtn: 'QR রিফ্রেশ / যাচাই',
    telegramSyncChatsBtn: 'Telegram চ্যাট সিঙ্ক করুন',
    telegramDisconnectBtn: 'সংযোগ বিচ্ছিন্ন করুন',
    telegramEnvNote:
      'লাইভ Telegram অ্যাকাউন্ট MTProto সার্ভারে যুক্ত করতে সার্ভারের Secrets-এ TELEGRAM_API_ID ও TELEGRAM_API_HASH (my.telegram.org থেকে) সেট করুন।',
    telegramApiStatusLabel: 'Telegram সার্ভার স্ট্যাটাস',
    telegramReachable: 'অনলাইন',
    telegramUnreachable: 'অফলাইন',
    fileIdTitle: 'Telegram file_id ইন্সপেক্টর',
    fileIdSubtitle: 'MTProto / Bot API file_id ডিকোড, তৈরি, কপি এবং শেয়ার করুন',
    inspectFileIdBtn: 'যাচাই করুন',
    attachFileIdBtn: 'file_id সংযুক্ত করুন',
    copyFileId: 'file_id কপি',
    copied: 'কপি হয়েছে',
    decodeTab: 'file_id ডিকোড',
    generateTab: 'তৈরি / রেজিস্টার',
    chatFilesTab: 'চ্যাটের ফাইল',
    sendToActiveChat: 'সক্রিয় চ্যাটে পাঠান',
    storiesLabel: 'স্টোরিজ',
    addStoryBtn: 'স্টোরি দিন',
    pinnedMessageLabel: 'পিন করা মেসেজ',
    forwardedFromLabel: 'ফরোয়ার্ড করা হয়েছে:',
    forwardTitle: 'মেসেজ ফরোয়ার্ড করুন',
    createPollBtn: 'পোল তৈরি করুন',
    voiceNoteBtn: 'ভয়েস মেসেজ',
    silentSendTitle: 'নীরবে পাঠান (শব্দ ছাড়া)',
    searchMessagesPlaceholder: 'এই চ্যাটে খুঁজুন...',
    passcodeLockTitle: 'পাসকোড লক',
    setPasscodePrompt: 'mygram লক করতে ৪-সংখ্যার পাসকোড দিন',
    unlockPrompt: 'আনলক করতে আপনার ৪-সংখ্যার পাসকোড দিন',
    showVideoBtn: 'ভিডিও দেখুন',
    hideVideoBtn: 'ভিডিও লুকান',
    uploadVideoBtn: 'ভিডিও আপলোড / যুক্ত করুন (সর্বোচ্চ ২ GB)',
    videoUnavailableNote:
      'এই file_id-এর সাথে এখনো কোনো ভিডিও যুক্ত নেই। সর্বোচ্চ ২ GB পর্যন্ত ভিডিও আপলোড করুন অথবা Telegram সার্ভার সংযুক্ত করুন।',
    maxUploadNote: 'স্ট্রিমিংয়ের মাধ্যমে ২ GB পর্যন্ত বড় ভিডিও ও মিডিয়া সাপোর্টেড',
    watchPublicVideosBtn: 'লগইন ছাড়াই চ্যানেল ভিডিও দেখুন',
    publicTheaterTitle: 'পাবলিক টেলিগ্রাম ভিডিও প্লেয়ার',
    publicTheaterSubtitle: 'লগইন ছাড়াই file_id দিয়ে সরাসরি চ্যানেলের ভিডিও দেখুন',
    publishPublicBtn: 'পাবলিক করুন (লগইন ছাড়া দেখা যাবে)',
    publishedPublicBadge: 'পাবলিক (লগইন ছাড়া)',
    copyPublicLinkBtn: 'পাবলিক ওয়াচ লিংক কপি করুন',
    publicBridgeLabel: 'ওয়েবসাইট পাবলিক স্ট্রিম ব্রিজ',
    publicBridgeDesc: 'ভিজিটরদের লগইন ছাড়াই আপনার সংযুক্ত চ্যানেলের file_id ভিডিও দেখার অনুমতি দিন',
    backToLoginBtn: 'mygram-এ লগইন করুন',
    joinTelegramPlaceholder: '@channel, t.me/লিংক বা প্রাইভেট ইনভাইট t.me/+... দিন',
    joinTelegramBtn: 'ফলো / যুক্ত হন',
    telegramFollowHint: 'লাইভ Telegram @চ্যানেল ও ইনভাইট লিংক ফলো করতে Telegram সার্ভার সংযুক্ত করুন',
  },
};
