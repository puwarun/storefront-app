/** Asks for a password without showing it. Needs a real terminal, so it cannot end up in shell history. */
export async function askSecret(label: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error("ต้องรันคำสั่งนี้ใน terminal เพื่อพิมพ์รหัสผ่าน");
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (settle: () => void) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      settle();
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return finish(() => resolve(value));
        if (char === "\u0003") return finish(() => reject(new Error("ยกเลิกแล้ว")));
        if (char === "\u007f" || char === "\b") value = [...value].slice(0, -1).join("");
        else if (char >= " ") value += char;
      }
    };
    stdin.on("data", onData);
  });
}

export async function askNewPassword(): Promise<string> {
  const first = await askSecret("รหัสผ่านใหม่ (อย่างน้อย 12 ตัวอักษร): ");
  if ((await askSecret("พิมพ์อีกครั้ง: ")) !== first) throw new Error("รหัสผ่านสองครั้งไม่ตรงกัน");
  return first;
}

/** Shows the reason without a stack trace. */
export async function run(main: () => Promise<void>): Promise<void> {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
