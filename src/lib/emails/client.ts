/**
 * Dispatch for the transactional email family, through Postal
 * (./transport.ts); a refused send throws.
 */
import { sendEmail, type Attachment } from "./transport";

export type { Attachment };

export async function dispatch(opts: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: Attachment[];
}): Promise<void> {
  await sendEmail(opts);
}
