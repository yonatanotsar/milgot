// Where paid research participation is published in Israel. These are candidates, not facts: the runner
// opens every page, keeps only those that load and mention payment, and reads the audience from the page.
// Sign-up addresses are taken from the page itself (a *.sona-systems.com link), or from a candidate address
// that the runner checked is a live Sona sign-up site.

export interface PoolSource {
  slug: string;
  kind: "pool" | "lab" | "online";
  title: string;
  organization: string;
  /** The institution the pool belongs to (its students may be the only ones allowed: read from the page). */
  institution?: string;
  infoUrl: string;
  /** Sona sign-up sites to try when the page does not link to one. */
  sonaCandidates?: string[];
  online?: boolean;
}

export const POOL_SOURCES: PoolSource[] = [
  {
    slug: "tau-psychology",
    kind: "pool",
    title: "ניסויים בבית הספר למדעי הפסיכולוגיה",
    organization: "אוניברסיטת תל אביב",
    institution: "אוניברסיטת תל אביב",
    infoUrl: "https://social-sciences.tau.ac.il/psy-home/ethica",
    sonaCandidates: ["https://tau.sona-systems.com/", "https://tau-psy.sona-systems.com/"],
  },
  {
    slug: "tau-coller-lab",
    kind: "lab",
    title: "המעבדה ההתנהגותית של הפקולטה לניהול",
    organization: "אוניברסיטת תל אביב — הפקולטה לניהול ע\"ש קולר",
    institution: "אוניברסיטת תל אביב",
    infoUrl: "https://en-coller.tau.ac.il/node/6246?tab=2",
    sonaCandidates: ["https://tau-coller.sona-systems.com/", "https://coller.sona-systems.com/"],
  },
  {
    slug: "tau-econ-lab",
    kind: "lab",
    title: "המעבדה לכלכלה ניסויית",
    organization: "אוניברסיטת תל אביב — בית הספר לכלכלה",
    institution: "אוניברסיטת תל אביב",
    infoUrl: "https://econ.tau.ac.il/",
  },
  {
    slug: "huji",
    kind: "pool",
    title: "השתתפות בניסויים תמורת תשלום",
    organization: "האוניברסיטה העברית",
    institution: "האוניברסיטה העברית",
    infoUrl:
      "https://new.huji.ac.il/news/%D7%9B%D7%95%D7%AA%D7%A8%D7%AA-%D7%94%D7%A9%D7%AA%D7%AA%D7%A4%D7%95%D7%AA-%D7%91%D7%A0%D7%99%D7%A1%D7%95%D7%99%D7%99%D7%9D-%D7%AA%D7%9E%D7%95%D7%A8%D7%AA-%D7%AA%D7%A9%D7%9C%D7%95%D7%9D",
    sonaCandidates: ["https://huji.sona-systems.com/", "https://huji-psychology.sona-systems.com/"],
  },
  {
    slug: "technion-behavioral",
    kind: "pool",
    title: "המעבדה למחקר התנהגותי",
    organization: "הטכניון",
    institution: "הטכניון",
    infoUrl: "https://behavioral-lab.net.technion.ac.il/",
    sonaCandidates: ["https://technion.sona-systems.com/"],
  },
  {
    slug: "bgu-jdm",
    kind: "lab",
    title: "המעבדה לשיפוט וקבלת החלטות — ניסויים בתשלום",
    organization: "אוניברסיטת בן-גוריון — המחלקה לפסיכולוגיה",
    institution: "אוניברסיטת בן-גוריון",
    infoUrl: "https://in.bgu.ac.il/humsos/psych/yoellalab/Pages/Participate.aspx",
    sonaCandidates: ["https://bgu.sona-systems.com/", "https://bgu-psych.sona-systems.com/"],
  },
  {
    slug: "biu-sona",
    kind: "pool",
    title: "מערכת הניסויים (SONA)",
    organization: "אוניברסיטת בר-אילן",
    institution: "אוניברסיטת בר-אילן",
    infoUrl: "https://criminology.biu.ac.il/node/1486",
    sonaCandidates: ["https://biu.sona-systems.com/", "https://biu-psy.sona-systems.com/", "https://barilan.sona-systems.com/"],
  },
  {
    slug: "prolific",
    kind: "online",
    title: "Prolific — מחקרים מקוונים בתשלום",
    organization: "Prolific",
    infoUrl: "https://www.prolific.com/participants",
    online: true,
  },
];
