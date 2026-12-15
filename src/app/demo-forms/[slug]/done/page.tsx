export default async function Done({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { ref } = await searchParams;
  return (
    <main className="mx-auto max-w-xl p-10 text-center">
      <h1 className="text-2xl font-bold text-emerald-700">הבקשה התקבלה בהצלחה</h1>
      <p className="mt-2">מספר פנייה: {ref}</p>
      <p className="mt-4 text-sm text-slate-500">(טופס הדגמה פנימי)</p>
    </main>
  );
}
