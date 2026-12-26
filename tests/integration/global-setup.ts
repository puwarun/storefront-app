import "./env";
import { runMigrations } from "@/db/migrate";

export default function setup() {
  return runMigrations(process.env.DATABASE_URL!);
}
