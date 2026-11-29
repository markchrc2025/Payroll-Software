/**
 * Email goes out through Postal only (Mark, 29 Nov 2026: "There should be no
 * trace of Resend in our repo!").
 *
 *   P1  a send is one POST to Postal's send API with this app's key: the From,
 *       the HTML, the Reply-To and base64 attachments with their type
 *       (fails on main: no Postal transport).
 *   P2  a refusal from Postal throws with Postal's own message.
 *   P3  without POSTAL_API_KEY nothing is sent and the caller gets an error.
 *   P4  no other email provider is left: no package, import, key or doc.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendEmail } from "@/lib/emails/transport";

const saved = { ...process.env };
const ok = () => new Response(JSON.stringify({ status: "success", data: { message_id: "m1", messages: {} } }), { status: 200 });

describe("email through Postal", () => {
  beforeEach(() => {
    process.env = { ...saved, POSTAL_API_KEY: "postal-test-key", EMAIL_FROM: "Sentire Payroll <no-reply@sentire.solutions>" };
    delete process.env.POSTAL_URL;
  });
  afterEach(() => {
    process.env = { ...saved };
    vi.unstubAllGlobals();
  });

  it("P1 one POST to Postal's send API with the app's key", async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    await sendEmail({
      to: "maria@example.test",
      subject: "Your payslip is ready",
      html: "<p>Hello</p>",
      replyTo: "support@sentire.solutions",
      attachments: [{ filename: "Payslip.pdf", content: Buffer.from("%PDF-1.7") }],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://postal.sentire.solutions/api/v1/send/message");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["X-Server-API-Key"]).toBe("postal-test-key");
    expect(JSON.parse(init.body as string)).toEqual({
      to: ["maria@example.test"],
      from: "Sentire Payroll <no-reply@sentire.solutions>",
      subject: "Your payslip is ready",
      html_body: "<p>Hello</p>",
      reply_to: "support@sentire.solutions",
      attachments: [{ name: "Payslip.pdf", content_type: "application/pdf", data: Buffer.from("%PDF-1.7").toString("base64") }],
    });

    process.env.POSTAL_URL = "https://postal.example.test/";
    await sendEmail({ to: "a@example.test", subject: "s", html: "h" });
    expect((fetchMock.mock.calls[1] as unknown as [string])[0]).toBe("https://postal.example.test/api/v1/send/message");
  });

  it("P2 a refusal from Postal throws with Postal's message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "error", data: { code: "UnauthenticatedFromAddress", message: "The From address is not authorised to send mail from this server" } }), { status: 200 })));
    await expect(sendEmail({ to: "a@example.test", subject: "Reset", html: "h" })).rejects.toThrow(
      'Postal rejected "Reset" to a@example.test [UnauthenticatedFromAddress]: The From address is not authorised to send mail from this server',
    );
    vi.stubGlobal("fetch", vi.fn(async () => new Response("bad gateway", { status: 502 })));
    await expect(sendEmail({ to: "a@example.test", subject: "Reset", html: "h" })).rejects.toThrow("HTTP 502");
  });

  it("P3 without POSTAL_API_KEY nothing is sent", async () => {
    delete process.env.POSTAL_API_KEY;
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    await expect(sendEmail({ to: "a@example.test", subject: "s", html: "h" })).rejects.toThrow("POSTAL_API_KEY is not set");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("P4 no other email provider is left in the repo", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect({ ...pkg.dependencies, ...pkg.devDependencies }).not.toHaveProperty("resend");
    expect(readFileSync("package-lock.json", "utf8")).not.toContain('"node_modules/resend"');
    // Only the decision log (append-only history) may still name it; the verb
    // "resend" (an invite) is fine everywhere.
    const hits = execSync(
      "git grep -n -I -e 'RESEND_' -e 'from \"resend\"' -e '\\bResend\\b' -- . ':!docs/DECISIONS.md' ':!src/__tests__/email-postal.test.ts' || true",
      { encoding: "utf8" },
    )
      .split("\n")
      .filter((l) => l && !/Resend invite|Resending invalidates/.test(l));
    expect(hits).toEqual([]);
  });
});
