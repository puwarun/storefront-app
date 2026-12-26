type Recipient = { name: string; phone: string; address: string; note?: string };

export function RecipientFields({ initial }: { initial?: Recipient }) {
  return (
    <div className="grid gap-4">
      <label className="grid gap-1 font-semibold">
        ชื่อผู้รับ
        <input className="field font-normal" name="name" required maxLength={100} autoComplete="name" defaultValue={initial?.name} />
      </label>
      <label className="grid gap-1 font-semibold">
        เบอร์โทร
        <input className="field font-normal" name="phone" type="tel" required maxLength={30} autoComplete="tel" placeholder="081-234-5678" defaultValue={initial?.phone} />
      </label>
      <label className="grid gap-1 font-semibold">
        ที่อยู่จัดส่ง
        <textarea className="field font-normal" name="address" required maxLength={500} rows={3} autoComplete="street-address" defaultValue={initial?.address} />
      </label>
      <label className="grid gap-1 font-semibold">
        <span>หมายเหตุถึงร้าน <span className="font-normal text-soft">(ไม่ใส่ก็ได้)</span></span>
        <textarea className="field font-normal" name="note" maxLength={500} rows={2} defaultValue={initial?.note} />
      </label>
    </div>
  );
}

export function readRecipient(form: FormData): Required<Recipient> {
  const text = (name: string) => String(form.get(name) ?? "");
  return { name: text("name"), phone: text("phone"), address: text("address"), note: text("note") };
}
