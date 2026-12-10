import nodemailer from "nodemailer";
import { pool } from "./db";
import { RESET_TOKEN_MINUTES } from "./resetTokens";
import { VERIFY_TOKEN_HOURS } from "./verificationTokens";

interface Sender { host: string; port: number; user: string; pass: string }

/** SMTP_* settings if set, else the user's own Gmail sender account, else any active one. */
async function pickSender(userId?: number): Promise<Sender | null> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    return { host: SMTP_HOST, port: Number(SMTP_PORT || 587), user: SMTP_USER, pass: SMTP_PASS };
  }
  if (userId == null) return null;
  const { rows } = await pool.query<{ email: string; app_password: string }>(
    "SELECT a.email, a.app_password FROM accounts a JOIN campaigns c ON c.id = a.campaign_id " +
    "WHERE a.active = true ORDER BY (c.user_id = $1) DESC, a.sort_order, a.id LIMIT 1",
    [userId]
  );
  if (!rows[0]) return null;
  return { host: "smtp.gmail.com", port: 587, user: rows[0].email, pass: rows[0].app_password };
}

function makeTransport(sender: Sender) {
  return nodemailer.createTransport({
    host: sender.host,
    port: sender.port,
    secure: sender.port === 465,
    auth: { user: sender.user, pass: sender.pass },
  });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function sendVerificationEmail(to: string, name: string, verifyUrl: string): Promise<void> {
  const sender = await pickSender();
  if (!sender) throw new Error("No sender: set SMTP_HOST/SMTP_USER/SMTP_PASS, or add a Gmail account in Accounts.");
  const transport = makeTransport(sender);
  await transport.sendMail({
    from: `"Power Automation" <${process.env.SMTP_FROM || sender.user}>`,
    to,
    subject: "Confirm your email address",
    text: `Hi ${name},\n\nConfirm your email address to activate your Power Automation account.\n\nOpen this link (valid for ${VERIFY_TOKEN_HOURS} hours):\n${verifyUrl}\n\nIf you did not create this account, ignore this email.`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px">
        <h2 style="margin:0 0 8px;font-size:20px;color:#111">Confirm your email</h2>
        <p style="margin:0 0 24px;color:#555;font-size:14px">Hi ${esc(name)}, click the button below to activate your Power Automation account. This link is valid for <strong>${VERIFY_TOKEN_HOURS} hours</strong>.</p>
        <a href="${verifyUrl}" style="display:inline-block;background:#f97316;color:#fff;padding:12px 28px;border-radius:8px;font-weight:700;font-size:14px;text-decoration:none">Confirm email</a>
        <p style="margin:24px 0 0;color:#999;font-size:12px">If you did not create this account, ignore this email.</p>
      </div>
    `,
  });
}

export async function sendPasswordResetEmail(userId: number, to: string, resetUrl: string): Promise<void> {
  const sender = await pickSender(userId);
  if (!sender) throw new Error("No sender: add a Gmail account in Accounts, or set SMTP_HOST/SMTP_USER/SMTP_PASS.");

  const transport = makeTransport(sender);

  await transport.sendMail({
    from: `"Power Automation" <${process.env.SMTP_FROM || sender.user}>`,
    to,
    subject: "Reset your password",
    text: `You asked to reset your Power Automation password.\n\nOpen this link to set a new password (valid for ${RESET_TOKEN_MINUTES} minutes):\n${resetUrl}\n\nIf you did not ask for this, ignore this email. Your password will not change.`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px">
        <h2 style="margin:0 0 8px;font-size:20px;color:#111">Reset your password</h2>
        <p style="margin:0 0 24px;color:#555;font-size:14px">Click the button below to set a new password. This link works once and is valid for <strong>${RESET_TOKEN_MINUTES} minutes</strong>.</p>
        <a href="${resetUrl}" style="display:inline-block;background:#f97316;color:#fff;padding:12px 28px;border-radius:8px;font-weight:700;font-size:14px;text-decoration:none">Reset password</a>
        <p style="margin:24px 0 0;color:#999;font-size:12px">If you did not ask for this, ignore this email. Your password will not change.</p>
      </div>
    `,
  });
}
