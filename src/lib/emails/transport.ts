/**
 * How the app sends email: through Postal, Sentire's own sending service
 * (postal.sentire.solutions), by its HTTP API with this app's credential
 * (Mark, 29 Nov 2026: every Sentire app sends through Postal, with no other
 * provider).
 *
 *   POSTAL_API_KEY  the app's API credential from Postal (secret, set in Dokploy)
 *   POSTAL_URL      default https://postal.sentire.solutions
 *   EMAIL_FROM      the From address; its domain must be verified in Postal
 *
 * A refused send always throws, so no caller reports "sent" for an email that
 * did not go.
 */

export type Attachment = { filename: string; content: Buffer | string };
export type OutgoingEmail = { to: string; subject: string; html: string; replyTo?: string; attachments?: Attachment[] };

export const DEFAULT_POSTAL_URL = "https://postal.sentire.solutions";

export const emailConfigured = () => Boolean(process.env.POSTAL_API_KEY);

const CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  zip: "application/zip",
};
export const contentTypeOf = (filename: string) => CONTENT_TYPES[filename.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

export async function sendEmail(m: OutgoingEmail, defaultFrom = "Sentire <no-reply@sentire.solutions>"): Promise<void> {
  const key = process.env.POSTAL_API_KEY;
  if (!key) throw new Error("[email] POSTAL_API_KEY is not set — cannot send email.");
  const url = `${(process.env.POSTAL_URL || DEFAULT_POSTAL_URL).replace(/\/+$/, "")}/api/v1/send/message`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Server-API-Key": key },
    body: JSON.stringify({
      to: [m.to],
      from: process.env.EMAIL_FROM || defaultFrom,
      subject: m.subject,
      html_body: m.html,
      ...(m.replyTo ? { reply_to: m.replyTo } : {}),
      ...(m.attachments?.length
        ? {
            attachments: m.attachments.map((a) => ({
              name: a.filename,
              content_type: contentTypeOf(a.filename),
              data: (typeof a.content === "string" ? Buffer.from(a.content) : a.content).toString("base64"),
            })),
          }
        : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => null)) as { status?: string; data?: { code?: string; message?: string } } | null;
  if (!res.ok || body?.status !== "success") {
    const why = body?.data?.message ?? body?.data?.code ?? `HTTP ${res.status}`;
    throw new Error(`Postal rejected "${m.subject}" to ${m.to} [${body?.data?.code ?? body?.status ?? res.status}]: ${why}`);
  }
}
