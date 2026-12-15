export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-brand-50 to-white p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-600 text-2xl font-bold text-white">מ</div>
          <h1 className="text-2xl font-bold">מלגות</h1>
          <p className="text-sm text-slate-600">איתור מלגות, בדיקת זכאות והגשת בקשות — במקום אחד</p>
        </div>
        {children}
      </div>
    </main>
  );
}
