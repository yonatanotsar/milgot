import { DateInput } from "@/components/date-input";
import { requireUser } from "@/lib/auth";
import { getProfile, profileCompleteness } from "@/lib/profile";
import { PROFILE_FIELDS, SECTIONS, type SectionKey } from "@/lib/profile-fields";
import { Card, CardTitle, Flash, Input, Label, PageHeader, Progress, Select, Textarea, Badge } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { saveProfileAction } from "@/app/actions";
import { formatDate } from "@/lib/format";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const p = await getProfile(user.id);
  const comp = profileCompleteness(p);
  const sections = Object.keys(SECTIONS) as SectionKey[];
  return (
    <>
      <PageHeader
        title="הפרופיל שלי"
        description="מרכז המידע האישי: מזינים פעם אחת, והמערכת משתמשת במידע בכל הבקשות. שדות רגישים נשמרים מוצפנים ולא נשלחים לשירותי AI."
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Card className="mb-6">
        <div className="mb-2 flex justify-between text-sm">
          <span className="font-medium">שלמות הפרופיל</span>
          <span>{comp.percent}%</span>
        </div>
        <Progress value={comp.percent} tone={comp.percent === 100 ? "green" : "blue"} />
        <p className="mt-2 text-xs text-slate-500">המערכת לעולם לא משלימה מידע חסר בעצמה. שדה ריק יופיע כ&quot;מידע חסר&quot; בבקשות שדורשות אותו.</p>
      </Card>
      <form action={saveProfileAction} className="space-y-6">
        {sections.map((sec) => (
          <Card key={sec} id={sec} className="scroll-mt-20">
            <CardTitle>{SECTIONS[sec]}</CardTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              {PROFILE_FIELDS.filter((f) => f.section === sec).map((f) => {
                const value = p[f.key] ?? "";
                const wide = f.type === "textarea" || f.type === "multiselect";
                return (
                  <div key={f.key} className={wide ? "sm:col-span-2" : ""}>
                    <Label htmlFor={f.key}>
                      {f.label} {f.sensitive && <Badge tone="gray" className="mr-1">מוצפן</Badge>}
                    </Label>
                    {f.type === "textarea" ? (
                      <Textarea id={f.key} name={f.key} defaultValue={value} />
                    ) : f.type === "select" ? (
                      <Select id={f.key} name={f.key} defaultValue={value}>
                        <option value="">— לא נבחר —</option>
                        {Object.entries(f.options ?? {}).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </Select>
                    ) : f.type === "multiselect" ? (
                      <div className="grid grid-cols-1 gap-1 rounded-lg border border-slate-200 p-3 sm:grid-cols-3">
                        {Object.entries(f.options ?? {}).map(([k, l]) => (
                          <label key={k} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" name={f.key} value={k} defaultChecked={value.split(",").includes(k)} /> {l}
                          </label>
                        ))}
                      </div>
                    ) : f.type === "date" ? (
                      <DateInput id={f.key} name={f.key} defaultValue={value ? formatDate(value) : ""} />
                    ) : (
                      <>
                        <Input
                          id={f.key}
                          name={f.key}
                          type={f.type === "number" ? "number" : f.type}
                          inputMode={f.type === "number" ? "decimal" : undefined}
                          step={f.type === "number" ? "any" : undefined}
                          list={f.suggestions ? `${f.key}-list` : undefined}
                          autoComplete={f.suggestions ? "off" : undefined}
                          defaultValue={value}
                        />
                        {f.suggestions && (
                          <datalist id={`${f.key}-list`}>
                            {f.suggestions.map((o) => (
                              <option key={o} value={o} />
                            ))}
                          </datalist>
                        )}
                      </>
                    )}
                    {f.help && <p className="mt-1 text-xs text-slate-500">{f.help}</p>}
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
        <div className="sticky bottom-0 -mx-4 border-t border-slate-200 bg-white/90 p-4 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
          <SubmitButton className="w-full sm:w-auto" pendingText="שומר ומעדכן בקשות…">
            שמירת הפרופיל
          </SubmitButton>
        </div>
      </form>
    </>
  );
}
