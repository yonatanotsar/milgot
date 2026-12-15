import Link from "next/link";
import { loginAction } from "@/app/actions";
import { Card, Flash, Input, Label } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  return (
    <Card className="p-6">
      <h2 className="mb-4 text-xl font-semibold">התחברות</h2>
      <Flash ok={sp.ok} err={sp.err} />
      <form action={loginAction} className="space-y-4">
        <div>
          <Label htmlFor="email">דואר אלקטרוני</Label>
          <Input id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div>
          <Label htmlFor="password">סיסמה</Label>
          <Input id="password" name="password" type="password" required autoComplete="current-password" />
        </div>
        <SubmitButton className="w-full" pendingText="מתחבר…">
          כניסה
        </SubmitButton>
      </form>
      <p className="mt-4 text-center text-sm text-slate-600">
        אין לך חשבון?{" "}
        <Link href="/register" className="font-medium text-brand-700 underline">
          הרשמה
        </Link>
      </p>
    </Card>
  );
}
