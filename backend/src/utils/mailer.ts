import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';

interface MailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

export async function sendMail(input: MailInput): Promise<boolean> {
  const t = getTransporter();
  if (!t) {
    if (env.NODE_ENV === 'production') {
      throw new Error('Chưa cấu hình SMTP_HOST trên môi trường production');
    }
    // Dev: chưa có SMTP thì in nội dung ra console để lấy liên kết xác thực
    console.log(`[mail:dev] Gửi tới ${input.to} | ${input.subject}\n${input.text}`);
    return false;
  }
  await t.sendMail({ from: env.MAIL_FROM, ...input });
  return true;
}

export async function sendPasswordResetEmail(to: string, name: string, token: string): Promise<void> {
  const link = `${env.CLIENT_URL}/reset-password?token=${token}`;
  await sendMail({
    to,
    subject: 'Vinrent – Đặt lại mật khẩu',
    text: `Chào ${name},\n\nBấm vào liên kết sau để đặt lại mật khẩu (hiệu lực 30 phút):\n${link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.`,
    html: `<p>Chào ${escapeHtml(name)},</p><p>Bấm vào liên kết sau để đặt lại mật khẩu (hiệu lực 30 phút):</p><p><a href="${link}">${link}</a></p><p>Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`,
  });
}

export async function sendVerificationEmail(to: string, name: string, token: string): Promise<boolean> {
  const link = `${env.CLIENT_URL}/verify-email?token=${token}`;
  return sendMail({
    to,
    subject: 'Vinrent – Xác thực email của bạn',
    text: `Chào ${name},\n\nBấm vào liên kết sau để xác thực email (hiệu lực ${env.EMAIL_VERIFY_EXPIRES_HOURS} giờ):\n${link}\n\nNếu bạn không đăng ký Vinrent, hãy bỏ qua email này.`,
    html: `<p>Chào ${escapeHtml(name)},</p><p>Bấm vào liên kết sau để xác thực email (hiệu lực ${env.EMAIL_VERIFY_EXPIRES_HOURS} giờ):</p><p><a href="${link}">${link}</a></p><p>Nếu bạn không đăng ký Vinrent, hãy bỏ qua email này.</p>`,
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}
