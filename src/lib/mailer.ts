import { createTransport } from "nodemailer";

export type Mail = { subject: string; text: string };
export type Send = (mail: Mail) => Promise<void>;

/** Null when alerts are not set up. The shop still works, and the back office says so. */
export function mailerFromEnv(): Send | null {
  const { SMTP_USER: user, SMTP_APP_PASSWORD: password, NOTIFY_TO: to } = process.env;
  if (!user || !password || !to) return null;
  return async (mail) => {
    const transport = createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      // Google shows app passwords in groups of four, and people paste the spaces too.
      auth: { user, pass: password.replace(/\s/g, "") },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    try {
      await transport.sendMail({ from: user, to, ...mail });
    } finally {
      transport.close();
    }
  };
}
