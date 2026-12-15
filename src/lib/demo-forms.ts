// Built-in sample application forms that simulate an external scholarship provider.
// They exist only to test the autofill / submission flow end-to-end and are clearly labelled as demos.

export interface DemoFormDef {
  slug: string;
  title: string;
  captcha?: boolean;
  login?: boolean;
}

export const DEMO_FORMS: Record<string, DemoFormDef> = {
  "sample-excellence": { slug: "sample-excellence", title: "טופס הדגמה — מלגת הצטיינות לדוגמה" },
  "sample-community": { slug: "sample-community", title: "טופס הדגמה — מלגת מעורבות חברתית לדוגמה" },
  "sample-captcha": { slug: "sample-captcha", title: "טופס הדגמה עם CAPTCHA", captcha: true },
  "sample-login": { slug: "sample-login", title: "טופס הדגמה הדורש התחברות", login: true },
};
