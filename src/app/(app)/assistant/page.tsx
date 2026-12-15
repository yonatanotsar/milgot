import { asc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { assistantMessages } from "@/lib/db/schema";
import { PageHeader } from "@/components/ui";
import { AssistantChat } from "@/components/assistant-chat";
import { SubmitButton } from "@/components/submit-button";
import { clearAssistantAction } from "@/app/actions";
import { aiAvailable } from "@/lib/ai/claude";

export default async function AssistantPage() {
  const user = await requireUser();
  const msgs = await db.select().from(assistantMessages).where(eq(assistantMessages.userId, user.id)).orderBy(asc(assistantMessages.createdAt)).limit(100);
  return (
    <>
      <PageHeader
        title="עוזר אישי"
        description="העוזר משתמש בפרופיל ובמסמכים המאומתים שלך כמקור אמת. פרטים מזהים (ת״ז, טלפון, כתובת, בנק) אינם נשלחים לשירות ה-AI."
        actions={
          <form action={clearAssistantAction}>
            <SubmitButton variant="ghost" confirm="למחוק את היסטוריית השיחה?">
              ניקוי שיחה
            </SubmitButton>
          </form>
        }
      />
      <AssistantChat initial={msgs.map((m) => ({ role: m.role as "user" | "assistant", content: m.content }))} aiOn={aiAvailable()} />
    </>
  );
}
