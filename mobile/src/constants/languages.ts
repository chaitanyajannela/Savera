import type { LanguageCapability, TranslationMode } from "@/types/api";

export const FALLBACK_LANGUAGES: LanguageCapability[] = [
  {
    code: "en",
    name: "English",
    native_name: "English",
    flag_emoji: "🇺🇸",
    release_tier: "initial",
    profile_selectable: true,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
  {
    code: "id",
    name: "Indonesian",
    native_name: "Bahasa Indonesia",
    flag_emoji: "🇮🇩",
    release_tier: "initial",
    profile_selectable: true,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
  {
    code: "hi",
    name: "Hindi",
    native_name: "हिन्दी",
    flag_emoji: "🇮🇳",
    release_tier: "planned",
    profile_selectable: false,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
  {
    code: "te",
    name: "Telugu",
    native_name: "తెలుగు",
    flag_emoji: "🇮🇳",
    release_tier: "planned",
    profile_selectable: false,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
  {
    code: "es",
    name: "Spanish",
    native_name: "Español",
    flag_emoji: "🇪🇸",
    release_tier: "planned",
    profile_selectable: false,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
  {
    code: "fr",
    name: "French",
    native_name: "Français",
    flag_emoji: "🇫🇷",
    release_tier: "planned",
    profile_selectable: false,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
  {
    code: "de",
    name: "German",
    native_name: "Deutsch",
    flag_emoji: "🇩🇪",
    release_tier: "planned",
    profile_selectable: false,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
  {
    code: "ja",
    name: "Japanese",
    native_name: "日本語",
    flag_emoji: "🇯🇵",
    release_tier: "planned",
    profile_selectable: false,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
  {
    code: "ko",
    name: "Korean",
    native_name: "한국어",
    flag_emoji: "🇰🇷",
    release_tier: "planned",
    profile_selectable: false,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
  {
    code: "pt",
    name: "Portuguese",
    native_name: "Português",
    flag_emoji: "🇧🇷",
    release_tier: "planned",
    profile_selectable: false,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  },
];

export function getLanguageDisplay(code: string, catalog: LanguageCapability[] = FALLBACK_LANGUAGES) {
  const found = catalog.find((l) => l.code === code.toLowerCase());
  if (found) {
    return found;
  }
  return {
    code,
    name: code.toUpperCase(),
    native_name: code.toUpperCase(),
    flag_emoji: "🌐",
    release_tier: "planned" as const,
    profile_selectable: false,
    stt_verified: false,
    mt_verified: false,
    tts_verified: false,
    is_live_translation_ready: false,
  };
}

export const TRANSLATION_MODE_DETAILS: Array<{
  mode: TranslationMode;
  badge: string;
  title: string;
  description: string;
}> = [
  {
    mode: "voice_translation",
    badge: "MODE A",
    title: "Voice Translation",
    description: "Automatically translate incoming speech and play translated speech aloud with minimal interaction.",
  },
  {
    mode: "voice_and_subtitles",
    badge: "MODE B",
    title: "Voice + Live Subtitles",
    description: "Play translated speech aloud while displaying synchronized original and translated subtitles.",
  },
  {
    mode: "original_and_subtitles",
    badge: "MODE C",
    title: "Original Voice + Translated Subtitles",
    description: "Preserve the speaker's natural voice with live translated subtitles and on-demand audio replay.",
  },
];
