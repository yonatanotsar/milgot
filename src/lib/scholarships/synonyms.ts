// Bilingual (Hebrew ⇄ English) vocabulary used by search and by eligibility matching.
// Each group lists equivalent terms; matching any term matches the whole group.

export const SYNONYM_GROUPS: string[][] = [
  ["הנדסה", "engineering", "מהנדס", "engineer"],
  ["מדעי המחשב", "computer science", "cs", "מחשבים", "תוכנה", "software", "הנדסת תוכנה", "software engineering"],
  ["הייטק", "hi-tech", "high tech", "טכנולוגיה", "technology", "tech"],
  ["רפואה", "medicine", "medical", "רופא"],
  ["סיעוד", "nursing", "אחות", "אח"],
  ["משפטים", "law", "legal"],
  ["מנהל עסקים", "business administration", "business", "mba"],
  ["כלכלה", "economics"],
  ["חינוך", "education", "הוראה", "teaching"],
  ["פסיכולוגיה", "psychology"],
  ["עבודה סוציאלית", "social work"],
  ["מדעי החיים", "life sciences", "ביולוגיה", "biology"],
  ["פיזיקה", "physics"],
  ["כימיה", "chemistry"],
  ["מתמטיקה", "mathematics", "math"],
  ["מדעים מדויקים", "exact sciences", "stem", "מדעים"],
  ["אמנות", "art", "arts", "עיצוב", "design"],
  ["מדעי הרוח", "humanities"],
  ["מדעי החברה", "social sciences"],
  ["חקלאות", "agriculture"],
  ["חיילים משוחררים", "discharged soldiers", "veterans", "משוחרר", "משוחררת", "שחרור", "חייל משוחרר", "חיילת משוחררת", "idf veterans"],
  ["חייל בודד", "lone soldier", "חיילת בודדה"],
  ["לוחמים", "combat soldiers", "לוחם", "לוחמת", "קרבי", "combat"],
  ["מילואים", "reserve", "reservists", "מילואימניקים"],
  ["שירות לאומי", "national service", "שירות אזרחי"],
  ["התנדבות", "volunteering", "volunteer", "מעורבות חברתית", "community service"],
  ["מצב סוציו-אקונומי", "socioeconomic", "financial need", "מצב כלכלי", "סיוע כלכלי", "need-based"],
  ["הצטיינות", "excellence", "merit", "academic excellence", "מצטיינים"],
  ["פריפריה", "periphery", "נגב", "negev", "גליל", "galilee"],
  ["עולים חדשים", "new immigrants", "olim", "עולה חדש", "עלייה"],
  ["מלגה", "scholarship", "מלגות", "scholarships", "grant", "מענק"],
  ["סטודנטים", "students", "סטודנט", "student", "סטודנטית"],
  ["תואר ראשון", "bachelor", "ba", "bsc", "undergraduate"],
  ["תואר שני", "master", "ma", "msc", "graduate"],
  ["דוקטורט", "phd", "doctorate", "doctoral"],
  ["אוניברסיטה", "university", "מכללה", "college", "academic institution"],
  ["תל אביב", "tel aviv"],
  ["ירושלים", "jerusalem"],
  ["חיפה", "haifa"],
  ["באר שבע", "beer sheva", "be'er sheva", "beersheba"],
  ["טכניון", "technion", "הטכניון", "israel institute of technology"],
  ["האוניברסיטה העברית", "hebrew university", "העברית", "huji"],
  ["אוניברסיטת בן-גוריון", "ben-gurion university", "בן גוריון", "bgu", "אוניברסיטת בן גוריון בנגב"],
  ["אוניברסיטת בר-אילן", "bar-ilan university", "בר אילן"],
  ["אוניברסיטת תל אביב", "tel aviv university", "tau"],
  ["אוניברסיטת חיפה", "university of haifa"],
  ["מכון ויצמן", "weizmann institute"],
  ["האוניברסיטה הפתוחה", "open university", "הפתוחה"],
  ["רייכמן", "reichman university", "idc", "המרכז הבינתחומי"],
  ["אריאל", "ariel university"],
  ["ספיר", "sapir college"],
  ["עמק יזרעאל", "yezreel valley college", "max stern"],
  ["תל-חי", "tel-hai", "tel hai college"],
  ["אפקה", "afeka"],
  ["עזריאלי", "azrieli college", "jce"],
  ["סמי שמעון", "sce", "shamoon college"],
  ["בראודה", "braude"],
  ["מכון טכנולוגי חולון", "hit", "holon institute of technology"],
  ["שנקר", "shenkar"],
  ["בצלאל", "bezalel"],
  ["רופין", "ruppin"],
  ["אונו", "ono academic college"],
  ["המכללה למינהל", "college of management"],
  ["הנדסת חשמל", "electrical engineering"],
  ["הנדסת מכונות", "mechanical engineering"],
  ["הנדסה אזרחית", "civil engineering"],
  ["הנדסת תעשייה וניהול", "industrial engineering"],
  ["מדעי המדינה", "political science"],
  ["סוציולוגיה", "sociology"],
  ["תקשורת", "communications", "media"],
  ["אדריכלות", "architecture"],
  ["רוקחות", "pharmacy"],
  ["חשבונאות", "accounting", "ראיית חשבון"],
  ["סטטיסטיקה", "statistics"],
];

export function normalizeTerm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[֑-ׇ]/g, "")
    .replace(/[״"׳']/g, "")
    .replace(/[-–_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const groupIndex = new Map<string, number>();
SYNONYM_GROUPS.forEach((g, i) => g.forEach((t) => groupIndex.set(normalizeTerm(t), i)));

/** Returns the term plus all its bilingual synonyms (normalised). */
export function expandTerm(term: string): string[] {
  const n = normalizeTerm(term);
  const out = new Set<string>([n]);
  const gi = groupIndex.get(n);
  if (gi !== undefined) SYNONYM_GROUPS[gi].forEach((t) => out.add(normalizeTerm(t)));
  // Also expand on contained known terms (e.g. "סטודנטים להנדסה" → engineering).
  for (const [t, i] of groupIndex) {
    if ((/[\u0590-\u05FF]/.test(t) ? t.length >= 3 : t.length >= 4) && n.includes(t)) SYNONYM_GROUPS[i].forEach((x) => out.add(normalizeTerm(x)));
  }
  return [...out];
}

/** Broad fields of study and the specific fields they include (e.g. "הנדסה" includes "הנדסת חשמל"). */
const BROADER_FIELDS: [string, RegExp][] = [
  ["הנדסה", /^הנדסת |^הנדסה |engineering/],
  ["מדעים מדויקים", /^(פיזיקה|כימיה|מתמטיקה|מדעי המחשב|סטטיסטיקה)|physics|chemistry|math|computer science/],
  ["מדעי הטבע", /^(פיזיקה|כימיה|ביולוגיה|מדעי החיים|מדעי כדור הארץ|מתמטיקה)|physics|chemistry|biology/],
];

export function broaderMatch(broad: string, specific: string): boolean {
  return BROADER_FIELDS.some(([b, re]) => broad === b && re.test(specific));
}

/** True when two free-text values refer to the same thing (directly, by containment, or via synonyms). */
export function termsMatch(a: string, b: string): boolean {
  const na = normalizeTerm(a);
  const nb = normalizeTerm(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  if (broaderMatch(na, nb) || broaderMatch(nb, na)) return true;
  const ea = expandTerm(a);
  const eb = new Set(expandTerm(b));
  return ea.some((t) => eb.has(t));
}
