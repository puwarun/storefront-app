import { hash, verify } from "@node-rs/argon2";
import { UserError } from "@/lib/errors";

// OWASP's Argon2id baseline. The library's default algorithm is Argon2id.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export async function hashPassword(plain: string): Promise<string> {
  // The upper bound stops huge inputs from being used to burn CPU.
  if (plain.length < 12 || plain.length > 200) throw new UserError("WEAK_PASSWORD", "รหัสผ่านต้องยาว 12 ถึง 200 ตัวอักษร");
  return hash(plain, OPTIONS);
}

export async function verifyPassword(hashed: string, plain: string): Promise<boolean> {
  return plain.length <= 200 && (await verify(hashed, plain));
}

let decoy: Promise<string> | undefined;
/** Spends the same time as a real check, so response time does not reveal which emails exist. */
export async function verifyDecoy(plain: string): Promise<false> {
  await verifyPassword(await (decoy ??= hash("decoy password, never matches", OPTIONS)), plain);
  return false;
}
