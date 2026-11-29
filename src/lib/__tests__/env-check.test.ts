/**
 * Preflight env-var validation — catches the "works locally, 500s in prod"
 * class (e.g. a missing ENCRYPTION_KEY that only fails on the first encrypted
 * write).
 */
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { randomBytes } from "node:crypto";
import { checkCriticalEnv, checkEnvWarnings } from "@/lib/env-check";

const SAVED = { ...process.env };

beforeEach(() => {
  process.env.DATABASE_URL = "postgresql://u:p@h:6543/db";
  process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.EMAIL_ASSET_BASE_URL = "https://cdn.example.com/email-assets";
  // Unit 0.7: both URLs are required; neither stands in for the other.
  process.env.DIRECT_DATABASE_URL = "postgresql://o:p@h:5432/db";
});
afterEach(() => {
  process.env = { ...SAVED };
});

describe("checkCriticalEnv", () => {
  it("reports no problems when env is valid", () => {
    expect(checkCriticalEnv()).toEqual([]);
  });

  it("flags a missing ENCRYPTION_KEY", () => {
    delete process.env.ENCRYPTION_KEY;
    const problems = checkCriticalEnv();
    expect(problems.some((p) => p.name === "ENCRYPTION_KEY")).toBe(true);
  });

  it("flags an ENCRYPTION_KEY that isn't 32 bytes", () => {
    process.env.ENCRYPTION_KEY = randomBytes(16).toString("base64"); // too short
    const problems = checkCriticalEnv();
    expect(problems.some((p) => p.name === "ENCRYPTION_KEY")).toBe(true);
  });

  it("flags a missing database url", () => {
    delete process.env.DATABASE_URL;
    delete process.env.DIRECT_DATABASE_URL;
    const problems = checkCriticalEnv();
    expect(problems.some((p) => p.name === "DATABASE_URL")).toBe(true);
  });

  // Unit 0.7 replaced "accepts DIRECT_DATABASE_URL as the database url": that
  // fallback is the precedence bug that let the owner serve tenant traffic.
  it("does NOT accept DIRECT_DATABASE_URL in place of DATABASE_URL (unit 0.7)", () => {
    delete process.env.DATABASE_URL;
    process.env.DIRECT_DATABASE_URL = "postgresql://u:p@h:5432/db";
    expect(checkCriticalEnv().some((p) => p.name === "DATABASE_URL")).toBe(true);
  });

  it("flags a missing DIRECT_DATABASE_URL even when DATABASE_URL is set (unit 0.7)", () => {
    delete process.env.DIRECT_DATABASE_URL;
    expect(checkCriticalEnv().map((p) => p.name)).toEqual(["DIRECT_DATABASE_URL"]);
  });
});

describe("checkEnvWarnings", () => {
  it("warns (non-blocking) when POSTAL_API_KEY is missing", () => {
    delete process.env.POSTAL_API_KEY;
    const warnings = checkEnvWarnings();
    expect(warnings.some((w) => w.name === "POSTAL_API_KEY")).toBe(true);
    // A missing email key is NOT a critical problem (app still boots).
    expect(checkCriticalEnv().some((p) => p.name === "POSTAL_API_KEY")).toBe(false);
  });

  it("no warning when POSTAL_API_KEY is set", () => {
    process.env.POSTAL_API_KEY = "postal_test_key";
    // ALERT_EMAIL_TO joined the warning set in unit 0.6; this test asserts
    // "nothing warns once everything is configured", so it has to be set too.
    process.env.ALERT_EMAIL_TO = "ops@example.test";
    expect(checkEnvWarnings()).toEqual([]);
  });

  it("warns (non-blocking) when no email-asset base is resolvable", () => {
    process.env.POSTAL_API_KEY = "postal_test_key";
    delete process.env.EMAIL_ASSET_BASE_URL;
    delete process.env.R2_PUBLIC_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    const warnings = checkEnvWarnings();
    expect(warnings.some((w) => w.name === "EMAIL_ASSET_BASE_URL")).toBe(true);
    expect(checkCriticalEnv().some((p) => p.name === "EMAIL_ASSET_BASE_URL")).toBe(false);
  });

  it("no asset warning when R2_PUBLIC_URL is set", () => {
    process.env.POSTAL_API_KEY = "postal_test_key";
    delete process.env.EMAIL_ASSET_BASE_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    process.env.R2_PUBLIC_URL = "https://r2.example.com";
    expect(checkEnvWarnings().some((w) => w.name === "EMAIL_ASSET_BASE_URL")).toBe(false);
  });

  it("no asset warning when NEXT_PUBLIC_APP_URL is set (assets served from the app)", () => {
    process.env.POSTAL_API_KEY = "postal_test_key";
    delete process.env.EMAIL_ASSET_BASE_URL;
    delete process.env.R2_PUBLIC_URL;
    process.env.NEXT_PUBLIC_APP_URL = "https://payroll.example.com";
    expect(checkEnvWarnings().some((w) => w.name === "EMAIL_ASSET_BASE_URL")).toBe(false);
  });
});
