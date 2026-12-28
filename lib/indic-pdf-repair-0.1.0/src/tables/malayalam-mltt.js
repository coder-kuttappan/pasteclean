// ML-TT (the old 8-bit Malayalam fonts ML-Revathi, ML-Indulekha, ML-Karthika
// and the like, in PageMaker files such as the Kerala PSC Bulletin) to Unicode
// Malayalam. The PDF stores one character per glyph: a letter, a conjunct, a
// vowel sign or a chillu. Three signs are drawn, and stored, before the letter
// they follow: the e and ee signs (െ, േ) and the ra sign (്ര).
//
// The table below was read from the fonts' own drawings of each character in
// public PSC Bulletin PDFs (tools/malayalam/ML-TT.md says how); it holds
// characters and letters only, nothing from the font files. New code, MIT
// licence.

// Signs drawn before their letter, marked until they are moved after it
const E = '\uE000', EE = '\uE001', RA = '\uE002';
const TABLE = {
    // Vowels
    'A': 'അ', 'B': 'ആ', 'C': 'ഇ', 'D': 'ഉ', 'E': 'ഋ', 'F': 'എ', 'G': 'ഏ', 'H': 'ഒ',
    // Consonants
    'I': 'ക', 'J': 'ഖ', 'K': 'ഗ', 'L': 'ഘ', 'M': 'ങ', 'N': 'ച', 'O': 'ഛ', 'P': 'ജ', 'Q': 'ഝ',
    'R': 'ഞ', 'S': 'ട', 'T': 'ഠ', 'U': 'ഡ', 'V': 'ഢ', 'W': 'ണ', 'X': 'ത', 'Y': 'ഥ', 'Z': 'ദ',
    '[': 'ധ', '\\': 'ന', ']': 'പ', '^': 'ഫ', '_': 'ബ', '`': 'ഭ', 'a': 'മ', 'b': 'യ', 'c': 'ര',
    'd': 'റ', 'e': 'ല', 'f': 'ള', 'g': 'ഴ', 'h': 'വ', 'i': 'ശ', 'j': 'ഷ', 'k': 'സ', 'l': 'ഹ',
    // Signs
    'm': 'ാ', 'n': 'ി', 'o': 'ീ', 'p': 'ു', 'q': 'ൂ', 'r': 'ൃ', 's': E, 't': EE, 'u': 'ൗ',
    'v': '്', 'w': 'ം', 'x': 'ഃ', 'y': '്യ', 'z': '്വ', '{': RA,
    // Chillus
    '≥': 'ൻ', '¨': 'ൺ', '¬': 'ൽ', '¿': 'ർ', 'ƒ': 'ൾ',
    // Conjuncts
    '\u2206': 'വ്വ', '\u0394': 'വ്വ', '\u2126': 'മ്മ', '\u03A9': 'മ്മ', '≈': 'ള്ള', '∞': 'ത്ഥ', '∏': 'പ്പ', '≠': 'ണ്ട',
    '∂': 'ന്ന', '≤': 'ദ്ധ', '√': 'ല്ല', '∑': 'ന്മ', '\u00A0': 'സ്സ', '∫': 'ബ്ബ', 'π': 'പ്ല',
    '◊': 'ണ്മ', '¡': 'റ്റ', '•': 'ഗ്ല', '‡': 'ക്ത', '…': 'സ്ല', '—': 'ച്ഛ', '⁄': 'ജ്ഞ',
    '‹': 'ശ്മ', '›': 'ശ്ച', '‰': 'റ്റ', '„': 'ഷ്ട', '“': 'ഹ്മ', '”': 'ഹ്ന', '‘': 'ന്ധ',
    '’': 'ത്സ', '‚': 'ന്റ', '™': 'ഞ്ഞ', 'ﬂ': 'ത്മ', 'Ÿ': 'ന്ഥ', '¢': 'ക്ല', '£': 'ക്ഷ',
    '¤': 'ത്ഭ', '¥': 'ന്ത', '©': 'ഞ്ച', 'ª': 'ബ്ല', '®': 'ച്ച', '°': 'ക്ക', '±': 'ദ്ദ',
    '´': 'ട്ട', '\u00B5': 'ന്ദ', '\u03BC': 'ന്ദ', '¶': 'ങ്ക', '·': 'ഗ്ന', 'º': 'മ്പ', '»': 'ശ്ശ',
    'Ã': 'സ്റ്റ', 'Æ': 'ണ്ണ', 'Õ': 'ഡ്ഡ', 'Ø': 'ത്ത', 'ß': 'ങ്ങ', '÷': 'ജ്ജ', 'ø': 'യ്യ',
    'ÿ': 'സ്ഥ', '–': 'ബ്ദ', 'ﬁ': 'ണ്ഡ', 'Œ': 'ക്ട', '§': 'ഗ്ഗ', 'æ': 'മ്ല', 'À': 'ബ്ധ', 'œ': 'ഹ്ല',
    '«': 'ശ്ല',
    // The font draws "-" as nothing (it only spaces letters) and "˛" as a dash
    '-': '', '˛': '-', '$': '•',
};
// A letter, with the signs written after it below or beside it (്യ, ്വ, ്ര)
const LETTER = '[\\u0D15-\\u0D3A](?:\\u0D4D[\\u0D15-\\u0D3A])*(?:\\u0D4D[\\u0D2F\\u0D35\\u0D30])*';
const BEFORE = new RegExp(`([${E}${EE}${RA}]+)(${LETTER})`, 'g');

// `rupee`: NCL-Rakhi draws ₹ where the others have a bullet
export function toUnicode(text, { rupee = false } = {}) {
    if (rupee) text = text.replaceAll('$', '₹');
    let s = '';
    for (const ch of text) s += TABLE[ch] ?? ch;
    // Signs drawn before a letter go after it, nearest the letter first
    s = s.replace(BEFORE, (m, signs, letter) => letter + [...signs].reverse().join(''));
    return s.replace(new RegExp(E + E, 'g'), '\u0D48') // two e signs make ai
        .replace(new RegExp(RA, 'g'), '\u0D4D\u0D30').replace(new RegExp(E, 'g'), '\u0D46').replace(new RegExp(EE, 'g'), '\u0D47')
        // Vowels drawn in two parts: ഐ (e sign + എ), ഈ (ഇ + au length), ഓ, ഔ
        .replace(/\u0D46\u0D0E/g, '\u0D10').replace(/\u0D07\u0D57/g, '\u0D08').replace(/\u0D12\u0D3E/g, '\u0D13').replace(/\u0D12\u0D57/g, '\u0D14')
        // NFC joins e + aa into o, and the like
        .normalize('NFC');
}
