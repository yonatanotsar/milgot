"use client";
import { useRef, useState, useTransition } from "react";
import { sendAssistantMessage } from "@/app/actions";
import { Button, Textarea } from "./ui";

type Msg = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "על אילו מלגות כדאי לי להגיש קודם?",
  "מה המשימות הפתוחות שלי?",
  "כתוב/י לי מכתב מוטיבציה כללי על סמך הפרופיל שלי",
  "האם יש מלגות שאני עלול/ה לפספס?",
];

export function AssistantChat({ initial, aiOn }: { initial: Msg[]; aiOn: boolean }) {
  const [messages, setMessages] = useState<Msg[]>(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  function send(content: string) {
    if (!content.trim() || pending) return;
    setError(null);
    setMessages((m) => [...m, { role: "user", content }]);
    setText("");
    start(async () => {
      try {
        const r = await sendAssistantMessage(content);
        if (r.error) setError(`שירות ה-AI אינו זמין כרגע (${r.error}). הוצגה תשובה בסיסית.`);
        setMessages((m) => [...m, { role: "assistant", content: r.reply }]);
      } catch {
        setError("שליחת ההודעה נכשלה. נסו שוב.");
      }
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    });
  }

  return (
    <div className="flex h-[70vh] flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="text-center text-sm text-slate-500">
            <p className="mb-3">שלום! אני העוזר האישי שלך למלגות{aiOn ? "" : " (מצב בסיסי ללא AI)"}. אפשר לשאול אותי:</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-full border border-slate-200 px-3 py-1 hover:bg-slate-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}>
            <div className={`max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2 text-sm leading-7 ${m.role === "user" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-900"}`}>{m.content}</div>
          </div>
        ))}
        {pending && <p className="text-end text-sm text-slate-500">העוזר כותב…</p>}
        <div ref={endRef} />
      </div>
      {error && <p className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">{error}</p>}
      <form
        className="flex gap-2 border-t border-slate-200 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(text);
            }
          }}
          placeholder="כתבו שאלה… (Enter לשליחה, Shift+Enter לשורה חדשה)"
          className="min-h-12 flex-1 resize-none"
          aria-label="הודעה לעוזר"
        />
        <Button type="submit" disabled={pending || !text.trim()}>
          שליחה
        </Button>
      </form>
    </div>
  );
}
