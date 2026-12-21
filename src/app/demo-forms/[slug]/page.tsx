import { notFound } from "next/navigation";
import { DEMO_FORMS } from "@/lib/demo-forms";

const field = "mt-1 block w-full rounded border border-slate-300 px-3 py-2";

export default async function DemoForm({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const def = DEMO_FORMS[slug];
  if (!def) notFound();
  return (
    <main className="mx-auto max-w-2xl p-6">
      {/* A site-search box like real scholarship sites have: the automation must ignore it. */}
      <form method="get" action="/demo-forms/search" className="mb-4 flex gap-2 text-sm">
        <input name="keys" aria-label="חיפוש באתר" className="flex-1 rounded border px-2 py-1" />
        <button type="submit" className="rounded border px-3">חיפוש</button>
      </form>
      <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        זהו טופס הדגמה פנימי לבדיקת מנגנון המילוי וההגשה של המערכת. הוא אינו שייך לגוף אמיתי.
      </div>
      <h1 className="mb-4 text-2xl font-bold">{def.title}</h1>
      <form method="post" action={`/api/demo-forms/${slug}`} encType="multipart/form-data" className="space-y-4 rounded-xl bg-white p-6 shadow">
        {def.login && (
          <>
            <label className="block">
              שם משתמש
              <input name="username" className={field} required />
            </label>
            <label className="block">
              סיסמה
              <input name="password" type="password" className={field} required />
            </label>
          </>
        )}
        <div>
          <label htmlFor="full_name">שם מלא *</label>
          <input id="full_name" name="full_name" required className={field} />
        </div>
        <div>
          <label htmlFor="tz">מספר תעודת זהות *</label>
          <input id="tz" name="tz" required className={field} />
        </div>
        <div>
          <label htmlFor="mail">דואר אלקטרוני *</label>
          <input id="mail" name="mail" type="email" required className={field} />
        </div>
        <div>
          <label htmlFor="mobile">טלפון נייד *</label>
          <input id="mobile" name="mobile" type="tel" required className={field} />
        </div>
        <div>
          <label htmlFor="uni">מוסד לימודים *</label>
          <input id="uni" name="uni" required className={field} />
        </div>
        <div>
          <label htmlFor="major">תחום לימודים *</label>
          <input id="major" name="major" required className={field} />
        </div>
        <div>
          <label htmlFor="avg">ממוצע ציונים</label>
          <input id="avg" name="avg" className={field} />
        </div>
        <div>
          <label htmlFor="grades">גיליון ציונים *</label>
          <input id="grades" name="grades" type="file" required className={field} />
        </div>
        <div>
          <label htmlFor="enroll">אישור לימודים *</label>
          <input id="enroll" name="enroll" type="file" required className={field} />
        </div>
        <div>
          <label htmlFor="essay">ספר/י על עצמך ועל מטרותיך האקדמיות *</label>
          <textarea id="essay" name="essay" required data-max-words="300" rows={6} className={field} />
        </div>
        {def.captcha && <div className="g-recaptcha rounded border border-dashed p-4 text-center text-sm text-slate-500" data-sitekey="demo">אימות שאינך רובוט (CAPTCHA)</div>}
        <label className="flex items-center gap-2">
          <input id="declare" name="declare" type="checkbox" required /> אני מצהיר/ה שכל הפרטים נכונים
        </label>
        <button id="send" type="submit" className="rounded bg-blue-700 px-6 py-2 text-white">
          שליחת הבקשה
        </button>
      </form>
    </main>
  );
}
