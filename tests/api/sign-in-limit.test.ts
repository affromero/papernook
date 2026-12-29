import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mockTestSession, testAccess } from "../helpers/access";

let directory: string;

beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "papernook-sign-in-"));
  vi.stubEnv("PAPERNOOK_DATA_DIR", directory);
  vi.resetModules();
  await testAccess();
  await mockTestSession(null);
});

afterEach(() => {
  vi.doUnmock("next/headers");
  vi.unstubAllEnvs();
  fs.rmSync(directory, { recursive: true, force: true });
});

async function login(name: string | null, address?: string) {
  const { POST } = await import("@/app/api/v1/access/[action]/route");
  const action = name === null ? "household" : "login";
  return POST(
    new Request(`http://localhost/api/v1/access/${action}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(address && { "X-Forwarded-For": `192.0.2.1, ${address}` }),
      },
      body: JSON.stringify({ name: name ?? undefined, password: "wrong" }),
    }),
    { params: Promise.resolve({ action }) },
  );
}

it("limits the eleventh sign-in from one address and still accepts attempts from another", async () => {
  for (let i = 0; i < 10; i++) {
    expect((await login(`reader${i}`, "203.0.113.1")).status).toBe(401);
  }
  const limited = await login("reader10", "203.0.113.1");
  expect(limited.status).toBe(429);
  expect(limited.headers.has("Retry-After")).toBe(true);
  expect((await login("reader10", "203.0.113.2")).status).toBe(401);
});

it("applies the same address limit to the household password form", async () => {
  for (let i = 0; i < 9; i++) {
    expect((await login(`reader${i}`, "203.0.113.1")).status).toBe(401);
  }
  expect((await login(null, "203.0.113.1")).status).toBe(401);
  const limited = await login(null, "203.0.113.1");
  expect(limited.status).toBe(429);
  expect(limited.headers.has("Retry-After")).toBe(true);
  expect((await login(null, "203.0.113.2")).status).toBe(401);
});

async function createProfile(address: string) {
  const { POST } = await import("@/app/api/v1/profiles/route");
  return POST(
    new Request("http://localhost/api/v1/profiles", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": address,
      },
      body: JSON.stringify({ displayName: "Reader", password: "wrong" }),
    }),
  );
}

it("counts the household sign-in of profile creation toward the same address limit", async () => {
  expect((await createProfile("203.0.113.1")).status).toBe(401);
  for (let i = 0; i < 9; i++) {
    expect((await login(`reader${i}`, "203.0.113.1")).status).toBe(401);
  }
  const limited = await createProfile("203.0.113.1");
  expect(limited.status).toBe(429);
  expect(limited.headers.has("Retry-After")).toBe(true);
});

it("uses only the global limit without a trusted address", async () => {
  for (let i = 0; i < 60; i++) {
    expect((await login(`reader${i}`)).status).toBe(401);
  }
  const limited = await login("reader60");
  expect(limited.status).toBe(429);
  expect(limited.headers.has("Retry-After")).toBe(true);
});

it("ignores the forwarded address when no proxy is trusted", async () => {
  vi.stubEnv("TRUSTED_PROXY_HOPS", "0");
  for (let i = 0; i < 11; i++) {
    expect((await login(`reader${i}`, "203.0.113.1")).status).toBe(401);
  }
});
