export function Message({ error, saved }: { error: string | null; saved?: boolean }) {
  if (error) return <p role="alert" className="note note-error">{error}</p>;
  return <p role="status" className="font-semibold text-leaf">{saved && "บันทึกแล้ว"}</p>;
}
