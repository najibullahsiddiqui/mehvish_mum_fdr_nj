import { existsSync } from "node:fs";
import path from "node:path";

export function resolvePgBin(name: string) {
  if (process.platform === "win32") {
    for (const version of ["18", "17", "16", "15", "14"]) {
      const candidate = path.join("C:\\Program Files\\PostgreSQL", version, "bin", `${name}.exe`);
      if (existsSync(candidate)) return candidate;
    }
  }
  return name;
}
