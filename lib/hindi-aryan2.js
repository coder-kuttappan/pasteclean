// Aryan2 (an old 8-bit Hindi font used in Government of India budget papers)
// to Unicode Devanagari. The PDF stores each piece of a letter as a Latin-1
// character: most consonants are a left half plus a stem ("É"), and the short i,
// long i and o signs are a stem plus a mark drawn above it.
//
// The table below was read from the font's own drawings of each character in
// public budget PDFs (tools/hindi/ARYAN2.md says how); it holds characters and
// letters only, nothing from the font file. New code, MIT licence.

const HALF = 'H'; // marks a half letter: the letter plus a virama until a stem completes it
const STEM = '\uE000';
const I_MARK = '\uE001'; // short i, written before the letters it follows
const I_ANUSVARA = '\uE002'; // short i with an anusvara
const REPH = '\uE003'; // र् written after the syllable it sits on
const HOOK = '\uE004'; // the hook that turns व into क and प into फ
const HALF_HOOK = '\uE005'; // the same hook on a half letter (क्)

// Half letters: a stem after them makes the whole letter
const HALVES = {
    'B': 'व', '´': 'व', 'i': 'त', 'º': 'स', 'x': 'न', 'à': 'म', 'ª': 'य', 'ã': 'ल',
    '{': 'प', '|': 'प्र', 'V': 'ज', '¤': 'ब', '¶': 'श', 'M': 'ग', 'v': 'ध', 'l': 'थ',
    '£': 'भ', 'h': 'ण', 'K': 'ष', 'S': 'च', 'J': 'ख', 'F': 'क्ष', 'j': 'त्र', 'P': 'घ',
    'k': 'त्त', 'O': 'ग्र', '#': 'व्र', '»': 'स्र', 'µ': 'व्र', 'μ': 'व्र', 'Y': 'ज्ञ',
    'g': 'श्र', '\\': 'ञ', '¥': 'ब्र', 'Á': 'ह्य', 'Q': 'घ्र', 'ÿ': 'ह', 'w': 'ध्र',
    'm': 'थ्र', 't': 'द्य', 'Z': 'झ',
};
// Whole letters and signs, needing no stem
const WHOLE = {
    '®': 'र', 'c': 'ह', 'n': 'द', 'b': 'ड', ']': 'ट', '~': 'ठ', 'f': 'ढ', 'R': 'ङ',
    '½': 'ड़', '¸': 'ढ़', 'U': 'छ', 'q': 'द्द', 'r': 'द्ध', 'u': 'द्व', 'p': 'द्र',
    '_': 'ट्ठ', 'o': 'दृ', '¿': 'ह्र', 'A': 'ए', '<': 'इ', '=': 'उ', '>': 'ऊ',
    'ä': 'े', 'è': 'ै', 'å': 'ें', 'é': 'ैं', 'ç': 'ें' + REPH, 'ì': 'ॅ',
    'Ç': REPH, 'È': REPH + 'ं', 'Ö': 'ु', 'Ú': 'ू', 'ß': 'ृ', 'Æ': 'ं', 'Ä': 'ँ',
    'Å': '्र', 'Â': '्', 'Ã': '़', '&': ':', '*': '।', 'E': HOOK, 'D': HALF_HOOK,
    'É': STEM, 'ô': '', 'ó': '',
    // Ordinary characters the font draws differently from their codes
    '¨': '+', '¼': '=', '±': '%', 'Þ': '"', '¬': 'V', '?': 'i',
};
// A stem with a mark above it is a vowel sign
const ON_STEM = {
    'Ê': I_MARK, 'Î': I_MARK, 'Ì': 'र्' + I_MARK, 'Ë': I_ANUSVARA,
    'Ò': 'ी', 'Ó': 'ीं', 'Ô': 'ी' + REPH,
    'ä': 'ो', 'è': 'ौ', 'å': 'ों', 'é': 'ौं', 'ç': 'ों' + REPH, 'ì': 'ॉ',
};
// Shapes made of several characters
const SEQUENCES = [
    ['jÉ@', 'ऋ'], ['°ô', 'रू'], ['âó', 'रु'], ['>ó', 'ऊ'], ['<Ç', 'ई'], ['<È', 'ईं'],
];
// Marks the PDF may put between a letter's stem and its hook (के as व, े, hook)
const MARKS_BEFORE_HOOK = /É([äåèéçìÈÇÖÚßÆÄ]+)([ED])/g;

// The font draws the visarga and the colon alike, with either of two codes:
// a visarga between letters, or at the end of these common words
const VISARGA_WORDS = new Set(['अत', 'पुन', 'क्रमश', 'प्राय', 'सामान्यत', 'मुख्यत', 'विशेषत', 'संभवत', 'सम्भवत',
    'अंतत', 'अन्तत', 'अंशत', 'पूर्णत', 'मूलत', 'फलत', 'स्वत', 'वस्तुत', 'प्रात', 'प्रधानत', 'नम', 'साधारणत']);

const C = '[\\u0915-\\u0939\\u0958-\\u095F]';
const CLUSTER = `(?:${C}\\u093C?\\u094D)*${C}\\u093C?`;
const RE_SHORT_I = new RegExp(`([${I_MARK}${I_ANUSVARA}])(${CLUSTER})`, 'g');
const RE_REPH = new RegExp(`(${CLUSTER}[\\u093E-\\u094C\\u0901-\\u0903]*)${REPH}`, 'g');

export function toUnicode(input) {
    // A mark typed twice is drawn once
    let s = input.replace(/([äåèéÒÓÖÚßÆÄ])\1+/g, '$1').replace(/äå|åä/g, 'å').replace(/èé|éè/g, 'é').replace(MARKS_BEFORE_HOOK, 'É$2$1');
    for (const [find, to] of SEQUENCES) s = s.split(find).join(to);
    // Tokens: [text, kind], kind 'half' for half letters
    const tokens = [];
    for (const ch of s) {
        if (HALVES[ch]) tokens.push([HALVES[ch], 'half']);
        else if (ch === '+') tokens.push(['अ', 'a']);
        else if (ch in ON_STEM) tokens.push([ch, 'mark']);
        else if (ch in WHOLE) tokens.push([WHOLE[ch], WHOLE[ch] === STEM ? 'stem' : '']);
        else tokens.push([ch, '']);
    }
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
        const [t, kind] = tokens[i];
        const next = tokens[i + 1], after = tokens[i + 2];
        const iHook = tok => tok && tok[1] === 'mark' && /[ÊÎÌË]/.test(tok[0]);
        if (kind === 'half' || kind === 'a') {
            // A stem completes the letter, unless the stem carries a short i
            if (next?.[1] === 'stem' && !iHook(after)) { out.push(t); i++; }
            else out.push(kind === 'a' ? t : t + '्');
        } else if (kind === 'stem') {
            if (next?.[1] === 'mark') { out.push(ON_STEM[next[0]]); i++; }
            else out.push('ा');
        } else if (kind === 'mark') {
            out.push(WHOLE[t] ?? ON_STEM[t]);
        } else out.push(t);
    }
    let text = out.join('')
        .replace(new RegExp(`व्र${HOOK}`, 'g'), 'क्र')
        .replace(new RegExp(`व${HOOK}`, 'g'), 'क')
        .replace(new RegExp(`प${HOOK}`, 'g'), 'फ')
        .replace(new RegExp(`व${HALF_HOOK}`, 'g'), 'क्')
        .replace(new RegExp(`प${HALF_HOOK}`, 'g'), 'फ्')
        .replace(new RegExp(`[${HOOK}${HALF_HOOK}]`, 'g'), '');
    // Vowels written as अ or ए plus a sign
    text = text.replace(/अा/g, 'आ').replace(/आे|अो/g, 'ओ').replace(/आै|अौ/g, 'औ').replace(/आॅ|अॉ/g, 'ऑ').replace(/एे/g, 'ऐ');
    text = text.replace(RE_SHORT_I, (_, mark, cluster) => cluster + 'ि' + (mark === I_ANUSVARA ? 'ं' : ''));
    text = text.replace(new RegExp(`[${I_MARK}${I_ANUSVARA}]`, 'g'), 'ि');
    text = text.replace(RE_REPH, 'र्$1').replace(new RegExp(REPH, 'g'), 'र्');
    // A virama after a vowel sign joins nothing
    text = text.replace(/([\u093E-\u094C\u0901-\u0903])\u094D/g, '$1');
    text = text.replace(/:(?=[\u0900-\u097F])/g, (m, at) => /[\u0900-\u097F]/.test(text[at - 1] || '') ? 'ः' : m)
        .replace(/([\u0900-\u097F]+):(?![\u0900-\u097F])/g, (m, word) => VISARGA_WORDS.has(word.normalize('NFC')) ? word + 'ः' : m);
    return text.normalize('NFC');
}
