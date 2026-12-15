import Link from "next/link";
import { registerAction } from "@/app/actions";
import { Card, Flash, Input, Label } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  return (
    <Card className="p-6">
      <h2 className="mb-4 text-xl font-semibold">יצירת חשבון</h2>
      <Flash ok={sp.ok} err={sp.err} />
      <form action={registerAction} className="space-y-4">
        <div>
          <Label htmlFor="name">שם מלא</Label>
          <Input id="name" name="name" required autoComplete="name" />
        </div>
        <div>
          <Label htmlFor="email">דואר אלקטרוני</Label>
          <Input id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div>
          <Label htmlFor="password">סיסמה (לפחות 10 תווים)</Label>
          <Input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" />
        </div>
        <div>
          <Label htmlFor="password2">אימות סיסמה</Label>
          <Input id="password2" name="password2" type="password" required minLength={10} autoComplete="new-password" />
        </div>
        <SubmitButton className="w-full" pendingText="יוצר חשבון…">
          הרשמה
        </SubmitButton>
        <p className="text-xs text-slate-500">המידע האישי והמסמכים נשמרים מוצפנים. המערכת לעולם לא תגיש בקשה בשמך ללא אישורך המפורש.</p>
      </form>
      <p className="mt-4 text-center text-sm text-slate-600">
        כבר רשום/ה?{" "}
        <Link href="/login" className="font-medium text-brand-700 underline">
          התחברות
        </Link>
      </p>
    </Card>
  );
}
