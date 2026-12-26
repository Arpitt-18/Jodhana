/**
 * जोधाणा - एक जगह पर सारे नाम और लेबल।
 * Everything a player reads that you might want to rename lives here.
 */

/** खेल का नाम / game title */
export const GAME_TITLE = 'जोधाणा';

/** दो मोड के नाम / the two modes */
export const MODE_NAMES = {
  classic: 'जोधाणा',
  bazaar: 'जोधाणा बाज़ार'
} as const;

/** छोटा वाक्य, टैब और मैनिफ़ेस्ट में / short tagline */
export const GAME_TAGLINE = 'राव जोधा का दरबार';

/**
 * मुहर का नाम / the seal you win two of.
 * बदलने के लिए सिर्फ़ ये दो पंक्तियाँ।
 * plural वही रखा गया है क्योंकि मारवाड़ी में "मुहर जोधा री" का बहुवचन
 * अलग नहीं होता - ज़रूरत हो तो बदल दें।
 */
export const SEAL = {
  name: 'मुहर जोधा री',
  plural: 'मुहर जोधा री'
};

/**
 * कंप्यूटर प्रतिद्वंद्वी के नाम / bot difficulty labels.
 * `value` कोड में इस्तेमाल होता है - उसे मत बदलें।
 */
export const BOT_LABELS = {
  apprentice: 'शागिर्द',
  maharaja: 'जनता वाला'
} as const;

/**
 * छह माल के नाम।
 * बाईं ओर वाली कुंजी (diamond, gold …) कोड का id है - उसे मत छेड़ें।
 * दाईं ओर का नाम जो खिलाड़ी को दिखेगा।
 * रंग src/theme.css में हैं, तस्वीरें static/components/ में।
 */
export const CARD_LABELS: Record<string, string> = {
  diamond: 'सोना',
  gold: 'चाँदी',
  silver: 'छित्तर',
  cloth: 'बंधेज',
  spice: 'मिर्ची',
  leather: 'नमकीन',
  ghee: 'घी की बरनी',
  lifafa: 'लिफ़ाफ़ा',
  mela: 'मेला',
  mandi: 'मंदी',
  chori: 'चोरी'
};

/** माल का लेबल / label for a card id */
export const goodLabel = (kind: string): string => CARD_LABELS[kind] ?? kind;

/**
 * तस्वीर की फ़ाइल / artwork filename.
 * कार्ड का id अब 'ghee' है, पर तस्वीर अभी भी camel.webp ही है।
 */
export const artFile = (kind: string): string => (kind === 'ghee' ? 'camel' : kind);
