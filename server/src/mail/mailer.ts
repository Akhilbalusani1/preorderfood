import type { Email, PageMeta } from '@pof/shared';
import { ObjectId } from 'mongodb';
import nodemailer from 'nodemailer';
import type { Logger } from 'pino';
import type { Config } from '../config.ts';
import type { Database, EmailDoc } from '../db/collections.ts';
import { conflict, notFound } from '../errors.ts';
import { noBackground, type Background } from '../services/live.ts';

const PAGE_SIZE = 30;
export type Deliver = (mail: { to: string; subject: string; text: string }) => Promise<unknown>;

/** Null when no mail server is configured; emails are then only kept in the database for the admin to read. */
export function smtpDelivery({ SMTP_URL, MAIL_FROM }: Pick<Config, 'SMTP_URL' | 'MAIL_FROM'>): Deliver | null {
  if (!SMTP_URL) return null;
  const transport = nodemailer.createTransport(SMTP_URL, { from: MAIL_FROM });
  return (mail) => transport.sendMail(mail);
}

/** Demo accounts use reserved addresses that no mail server can reach. */
const isReserved = (address: string) => /[@.](example|test|invalid|localhost)$|@example\.(com|net|org)$/i.test(address);

/** A delivery that never reported back was cut off, for example by a restart. */
const CUT_OFF_MS = 10 * 60_000;
const cutOffBefore = () => new Date(Date.now() - CUT_OFF_MS);

const toEmail = (d: EmailDoc): Email => ({
  id: d._id.toHexString(),
  at: d.at.toISOString(),
  to: d.to,
  subject: d.subject,
  body: d.body,
  state: d.state === 'sending' && d.at < cutOffBefore() ? 'failed' : d.state,
});

export function createMailer(
  { emails, users }: Database,
  logger: Logger,
  deliver: Deliver | null,
  adminEmail: string,
  background: Background = noBackground,
) {
  async function attempt(email: EmailDoc) {
    if (!deliver) return;
    try {
      await deliver({ to: email.to, subject: email.subject, text: email.body });
      await emails.updateOne({ _id: email._id }, { $set: { state: 'sent' } });
    } catch (error) {
      logger.error(
        { emailId: email._id.toHexString(), reason: (error as { code?: string }).code ?? (error as Error).name },
        'Email was not delivered',
      );
      await emails.updateOne({ _id: email._id }, { $set: { state: 'failed' } }).catch(() => {});
    }
  }

  /** Stores the email first, then delivers in the background: a slow mail server never holds up a request. */
  async function send(to: string, subject: string, body: string) {
    const state = deliver && !isReserved(to) ? 'sending' : 'kept';
    const doc: EmailDoc = { _id: new ObjectId(), at: new Date(), to, subject, body, state };
    await emails.insertOne(doc);
    if (state === 'sending') background(attempt(doc));
  }

  return {
    send,
    /** To ADMIN_EMAIL when set, otherwise to every admin account. */
    async sendToAdmins(subject: string, body: string) {
      const to = adminEmail
        ? [adminEmail]
        : (await users.find({ role: 'admin' }).project<{ email: string }>({ email: 1 }).toArray()).map((u) => u.email);
      await Promise.all(to.map((address) => send(address, subject, body)));
    },
    async list(page: number) {
      const [docs, total] = await Promise.all([
        emails
          .find()
          .sort({ at: -1, _id: -1 })
          .skip((page - 1) * PAGE_SIZE)
          .limit(PAGE_SIZE)
          .toArray(),
        emails.estimatedDocumentCount(),
      ]);
      const meta: PageMeta & { delivering: boolean } = { page, pageSize: PAGE_SIZE, total, delivering: deliver !== null };
      return { data: docs.map(toEmail), meta };
    },
    async resend(id: ObjectId) {
      if (!deliver) throw conflict('CONFLICT', 'No mail server is set up. Add SMTP_URL to .env and restart.');
      const doc = await emails.findOne({ _id: id });
      if (!doc) throw notFound('That email');
      if (isReserved(doc.to)) throw conflict('CONFLICT', 'This is a demo address that cannot receive email.');
      const claimed = await emails.findOneAndUpdate(
        { _id: id, $or: [{ state: { $in: ['failed', 'kept'] } }, { state: 'sending', at: { $lt: cutOffBefore() } }] },
        { $set: { state: 'sending' } },
        { returnDocument: 'after' },
      );
      if (!claimed) throw conflict('CONFLICT', 'This email has already been sent.');
      await attempt(claimed);
      return toEmail((await emails.findOne({ _id: id }))!);
    },
  };
}
export type Mailer = ReturnType<typeof createMailer>;
