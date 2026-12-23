import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, readSession, signSession } from "@printcast/contracts";
import { openDatabase, recentLoginFailureTotal, recentLoginFailures } from "@printcast/db";
import { loginAddress, signInAdmin } from "./login-limit";

const password = "correct-horse";
const stored = hashPassword(password);
const secret = "0123456789abcdef0123456789abcdef";

function headers(values: Record<string, string>) {
  return {
    get(name: string) {
      return values[name] ?? null;
    },
  };
}

test("Count failed sign-ins across all addresses", () => {
  const db = openDatabase(":memory:");
  for (let i = 0; i < 50; i += 1) {
    const address = loginAddress(headers({
      "cf-connecting-ip": `203.0.113.${i + 1}`,
      "x-forwarded-for": `198.51.100.${i + 1}`,
    }));
    assert.equal(signInAdmin(db, address, "admin", "wrong-password", "admin", stored, secret), "refused");
  }
  assert.equal(recentLoginFailureTotal(db), 50);
  const next = loginAddress(headers({
    "cf-connecting-ip": "203.0.113.200",
    "x-forwarded-for": "198.51.100.200",
  }));
  assert.equal(signInAdmin(db, next, "admin", password, "admin", stored, secret), "limited");
  assert.equal(recentLoginFailureTotal(db), 50);
  assert.equal(recentLoginFailures(db, next), 0);
});

test("A sign-in below the limit still succeeds", () => {
  const db = openDatabase(":memory:");
  const address = loginAddress(headers({ "cf-connecting-ip": "203.0.113.10" }));
  assert.equal(signInAdmin(db, address, "admin", "wrong-password", "admin", stored, secret), "refused");
  assert.equal(signInAdmin(db, address, "admin", password, "admin", stored, secret), "ok");
  assert.equal(recentLoginFailures(db, address), 0);
});

test("A successful sign-in leaves other addresses counted", () => {
  const db = openDatabase(":memory:");
  const first = loginAddress(headers({ "x-forwarded-for": "203.0.113.21" }));
  const second = loginAddress(headers({ "x-forwarded-for": "203.0.113.22" }));
  assert.equal(signInAdmin(db, first, "admin", "wrong-password", "admin", stored, secret), "refused");
  assert.equal(signInAdmin(db, second, "admin", "wrong-password", "admin", stored, secret), "refused");
  assert.equal(signInAdmin(db, first, "admin", password, "admin", stored, secret), "ok");
  assert.equal(recentLoginFailures(db, first), 0);
  assert.equal(recentLoginFailures(db, second), 1);
  assert.equal(recentLoginFailureTotal(db), 1);
});

test("An existing session stays valid while sign-in is limited", () => {
  const db = openDatabase(":memory:");
  for (let i = 0; i < 50; i += 1) {
    const address = loginAddress(headers({ "cf-connecting-ip": `203.0.113.${i + 1}` }));
    assert.equal(signInAdmin(db, address, "admin", "wrong-password", "admin", stored, secret), "refused");
  }
  const token = signSession("admin", secret);
  assert.deepEqual(readSession(token, secret), { u: "admin" });
  assert.equal(signInAdmin(db, "203.0.113.250", "admin", password, "admin", stored, secret), "limited");
  assert.deepEqual(readSession(token, secret), { u: "admin" });
});

test("A stored sign-in address is a literal IP or unknown", () => {
  assert.equal(loginAddress(headers({ "cf-connecting-ip": "203.0.113.8" })), "203.0.113.8");
  assert.equal(loginAddress(headers({ "x-forwarded-for": "2001:db8::8, 203.0.113.9" })), "2001:db8::8");
  assert.equal(loginAddress(headers({ "cf-connecting-ip": "not-an-address" })), "unknown");
  assert.equal(loginAddress(headers({ "cf-connecting-ip": "203.0.113.8".padEnd(80, "0") })), "unknown");
  assert.equal(loginAddress(headers({})), "unknown");
});
