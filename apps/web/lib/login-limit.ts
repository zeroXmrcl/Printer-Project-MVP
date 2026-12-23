import { hashPassword, verifyPassword } from "@printcast/contracts";
import { admitLoginFailure, clearLoginFailureRows, storedLoginAddress } from "@printcast/db";
import type { DatabaseSync } from "node:sqlite";

const dummyHash = hashPassword("printcast-dummy-password-value");

export function loginAddress(headerStore: { get(name: string): string | null }): string {
  const connecting = headerStore.get("cf-connecting-ip")?.trim() ?? "";
  const forwarded = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  return storedLoginAddress(connecting || forwarded);
}

export function signInAdmin(
  db: DatabaseSync,
  address: string,
  username: string,
  password: string,
  expectedUser: string,
  storedHash: string,
  secret: string,
): "ok" | "limited" | "refused" {
  if (!admitLoginFailure(db, address)) return "limited";
  const passwordOk = verifyPassword(password, storedHash || dummyHash);
  if (!expectedUser || !storedHash || secret.length < 32 || username !== expectedUser || !passwordOk) return "refused";
  clearLoginFailureRows(db, address);
  return "ok";
}
