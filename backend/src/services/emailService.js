import nodemailer from "nodemailer";

const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = Number(process.env.SMTP_PORT) || 587;
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const EMAIL_FROM = process.env.EMAIL_FROM || SMTP_USER || "LinguaLive AI <no-reply@lingualive.ai>";

const isSmtpConfigured = Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);

let transporter = null;
if (isSmtpConfigured) {
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });
}

/**
 * Sends a password reset email.
 * Returns { sent: true } on success.
 * In development without SMTP configured, returns { sent: true, devResetUrl }
 * so the flow can be tested locally without real email credentials.
 * Returns { sent: false, error } when delivery fails.
 */
export async function sendPasswordResetEmail({ to, resetUrl }) {
  const expiresInMinutes = 60;

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
      <h2 style="color: #1e293b;">Reset your LinguaLive AI password</h2>
      <p style="color: #475569; font-size: 14px;">
        We received a request to reset the password for your account.
        Click the button below to choose a new password. This link expires in ${expiresInMinutes} minutes.
      </p>
      <p style="margin: 24px 0;">
        <a href="${resetUrl}"
           style="background: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold; display: inline-block;">
          Reset Password
        </a>
      </p>
      <p style="color: #94a3b8; font-size: 12px;">
        If you didn't request this, you can safely ignore this email — your password won't change.
      </p>
      <p style="color: #94a3b8; font-size: 12px; word-break: break-all;">
        Or paste this link in your browser:<br/>${resetUrl}
      </p>
    </div>
  `;

  const text = `Reset your LinguaLive AI password\n\nOpen this link to choose a new password (expires in ${expiresInMinutes} minutes):\n${resetUrl}\n\nIf you didn't request this, ignore this email.`;

  if (!isSmtpConfigured) {
    if (process.env.NODE_ENV === "production") {
      console.error("[Email] SMTP is not configured — cannot send password reset email.");
      return { sent: false, error: "Email service not configured" };
    }
    // Dev fallback: no real email is sent, but the reset link is returned so
    // the flow can be tested locally. Never log the URL/token itself.
    console.log(`[Email] SMTP not configured (dev mode). Reset email for ${to} was not sent.`);
    return { sent: true, devResetUrl: resetUrl };
  }

  try {
    await transporter.sendMail({
      from: EMAIL_FROM,
      to,
      subject: "Reset your LinguaLive AI password",
      text,
      html,
    });
    console.log(`[Email] Password reset email sent to ${to}`);
    return { sent: true };
  } catch (err) {
    // Log the failure without exposing the token or credentials.
    console.error(`[Email] Failed to send password reset email to ${to}:`, err.message);
    return { sent: false, error: err.message };
  }
}
