import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { VolunteerRecord } from '../src/types.ts';
import type { DataRepository } from './repository.ts';

export const VOLUNTEER_NOTIFICATION_SUBJECT =
  'New Volunteer Application Received – Helping Hands Foundation';

export const DEFAULT_ADMIN_NOTIFICATION_EMAIL = 'ryyanali2007@gmail.com';

export interface NotificationDeliveryResult {
  status: 'sent' | 'failed' | 'duplicate' | 'skipped_unconfigured';
  recipient: string;
  messageId?: string;
  error?: string;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isValidHttpUrl(raw: string | null | undefined): raw is string {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function resolveAdminPanelUrl(input: {
  forwardedProto?: string | null;
  forwardedHost?: string | null;
  host?: string | null;
}): string | null {
  const explicitAdminUrl = process.env.ADMIN_PANEL_URL?.trim();
  if (isValidHttpUrl(explicitAdminUrl)) {
    return explicitAdminUrl;
  }

  const rawProto = String(input.forwardedProto || 'http')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = rawProto === 'https' ? 'https' : 'http';
  const rawHost = String(input.forwardedHost || input.host || '')
    .split(',')[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : '';
  const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(safeHost);

  const envAppUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
  const envIsLocal =
    !envAppUrl || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(envAppUrl);

  let baseOrigin: string | null = null;
  if (isValidHttpUrl(envAppUrl) && !envIsLocal) {
    baseOrigin = envAppUrl;
  } else if (safeHost && !isLocalHost) {
    baseOrigin = `${proto}://${safeHost}`;
  } else if (safeHost) {
    baseOrigin = `${proto}://${safeHost}`;
  } else if (isValidHttpUrl(envAppUrl)) {
    baseOrigin = envAppUrl;
  }

  if (!baseOrigin || !isValidHttpUrl(baseOrigin)) return null;
  const candidate = `${baseOrigin.replace(/\/+$/, '')}/admin`;
  return isValidHttpUrl(candidate) ? candidate : null;
}

function formatSubmissionTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  try {
    const pkt = new Intl.DateTimeFormat('en-PK', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Karachi',
    }).format(parsed);
    return `${pkt} (PKT) / ${parsed.toISOString()}`;
  } catch {
    return parsed.toISOString();
  }
}

export function buildVolunteerNotificationEmail(
  volunteer: VolunteerRecord,
  adminPanelUrl: string | null,
): { subject: string; text: string; html: string } {
  const volunteerId = (volunteer.volunteer_id || '').trim();
  const fullName = (volunteer.full_name || '').trim();
  const email = (volunteer.email || '').trim();
  const phone = (volunteer.phone || '').trim();
  const city = (volunteer.city || '').trim();
  const roleTitle = (volunteer.role_title || '').trim();
  const motivation = (volunteer.motivation || '').trim();
  const submittedAt = formatSubmissionTimestamp(volunteer.created_at || volunteer.member_since);
  const safeAdminUrl = isValidHttpUrl(adminPanelUrl) ? adminPanelUrl : null;

  const textLines: string[] = [
    'Helping Hands Foundation — New Volunteer Application',
    '',
    'A new volunteer has submitted an application on the Helping Hands Foundation website.',
    '',
    'Application Details:',
  ];
  if (volunteerId) textLines.push(`- Volunteer ID: ${volunteerId}`);
  textLines.push(
    `- Full Name: ${fullName}`,
    `- Email Address: ${email}`,
    `- Phone Number: ${phone}`,
    `- City: ${city}`,
    `- Selected Volunteer Role: ${roleTitle}`,
    `- Motivation / Message: ${motivation || '(Not provided)'}`,
    `- Submission Date & Time: ${submittedAt}`,
    '',
    'Please review this application in the Helping Hands Foundation Admin Panel to approve or manage the applicant.',
  );
  if (safeAdminUrl) {
    textLines.push(`Admin Panel URL: ${safeAdminUrl}`);
  }
  textLines.push('', 'This is an automated notification sent after the application was saved.');

  const rows: Array<[string, string]> = [];
  if (volunteerId) rows.push(['Volunteer ID', volunteerId]);
  rows.push(
    ['Full Name', fullName],
    ['Email Address', email],
    ['Phone Number', phone],
    ['City', city],
    ['Selected Volunteer Role', roleTitle],
    ['Submitted On', submittedAt],
  );

  const tableRowsHtml = rows
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e6dfd5;font-weight:600;color:#4a3f35;width:185px;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e6dfd5;color:#1c1917;vertical-align:top;">${escapeHtml(value)}</td>
        </tr>`,
    )
    .join('');

  const motivationHtml = motivation
    ? `
      <div style="margin-top:20px;padding:14px 16px;background:#faf7f2;border-left:4px solid #721c24;border-radius:4px;">
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#721c24;margin-bottom:6px;">Motivation / Message</div>
        <div style="font-size:14px;line-height:1.55;color:#1c1917;white-space:pre-wrap;">${escapeHtml(motivation)}</div>
      </div>`
    : '';

  const adminButtonHtml = safeAdminUrl
    ? `
      <div style="margin-top:24px;">
        <a href="${escapeHtml(safeAdminUrl)}" style="display:inline-block;background:#721c24;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:6px;">Review Application in Admin Panel</a>
        <div style="margin-top:8px;font-size:12px;color:#57534e;word-break:break-all;">Direct link: <a href="${escapeHtml(safeAdminUrl)}" style="color:#721c24;">${escapeHtml(safeAdminUrl)}</a></div>
      </div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(VOLUNTEER_NOTIFICATION_SUBJECT)}</title>
</head>
<body style="margin:0;padding:24px 12px;background:#f5f0e8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c1917;">
  <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e6dfd5;border-radius:10px;overflow:hidden;">
    <div style="background:#721c24;padding:20px 24px;border-bottom:3px solid #c59b27;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#f3e5ab;font-weight:600;">Helping Hands Foundation</div>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;color:#ffffff;font-weight:700;">New Volunteer Application Received</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#292524;">
        A new volunteer application has been successfully submitted and saved. Please review the applicant&rsquo;s details in the Admin Panel.
      </p>
      <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border:1px solid #e6dfd5;border-radius:6px;font-size:14px;">
        <tbody>
          ${tableRowsHtml}
        </tbody>
      </table>
      ${motivationHtml}
      ${adminButtonHtml}
      <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #ece5dc;font-size:12px;color:#78716c;">
        Please sign in to the Helping Hands Foundation Admin Panel to review, approve, or follow up with this volunteer.
      </p>
    </div>
  </div>
</body>
</html>`;

  return {
    subject: VOLUNTEER_NOTIFICATION_SUBJECT,
    text: textLines.join('\n'),
    html,
  };
}

interface ResolvedSmtpConfig {
  recipient: string;
  from: string;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}

function stripWrappingQuotes(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function resolveNotificationRecipient(): string {
  const configured = stripWrappingQuotes(process.env.ADMIN_NOTIFICATION_EMAIL);
  if (configured) {
    const validEmails = configured
      .split(',')
      .map((entry) => stripWrappingQuotes(entry).replace(/[\r\n]/g, ''))
      .filter((entry) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entry));
    if (validEmails.length > 0) {
      return validEmails.join(', ');
    }
  }
  return DEFAULT_ADMIN_NOTIFICATION_EMAIL;
}

function getSmtpConfig(): ResolvedSmtpConfig | null {
  const gmailUser = stripWrappingQuotes(process.env.GMAIL_USER);
  const smtpUser = stripWrappingQuotes(process.env.SMTP_USER);
  const user = gmailUser || smtpUser;

  const rawGmailPass = stripWrappingQuotes(process.env.GMAIL_APP_PASSWORD);
  const rawSmtpPass = stripWrappingQuotes(process.env.SMTP_PASS);
  const pass = rawGmailPass ? rawGmailPass.replace(/\s+/g, '') : rawSmtpPass;

  if (!user || !pass) {
    return null;
  }

  const host = (stripWrappingQuotes(process.env.SMTP_HOST) || 'smtp.gmail.com').replace(/[\r\n]/g, '');
  const parsedPort = Number(stripWrappingQuotes(process.env.SMTP_PORT));
  const port = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 465;

  const secureEnv = stripWrappingQuotes(process.env.SMTP_SECURE).toLowerCase();
  const secure =
    secureEnv === 'true' ? true : secureEnv === 'false' ? false : port === 465;

  const cleanUser = user.replace(/[\r\n]/g, '');
  const rawFrom = stripWrappingQuotes(process.env.SMTP_FROM).replace(/[\r\n]/g, '');
  const from = rawFrom
    ? rawFrom.includes('@')
      ? rawFrom
      : `${rawFrom} <${cleanUser}>`
    : `Helping Hands Foundation <${cleanUser}>`;

  return {
    recipient: resolveNotificationRecipient(),
    from,
    host,
    port,
    secure,
    user: cleanUser,
    pass,
  };
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown email delivery error');
  return raw
    .replace(/https?:\/\/[^\s'"]+/gi, '[REDACTED_URL]')
    .replace(/(AUTH\s+\S+\s+)[^\r\n]+/gi, '$1[REDACTED]')
    .replace(/(password|pass|secret|token)[=:\s]+\S+/gi, '$1=[REDACTED]')
    .slice(0, 300);
}

export async function notifyNewVolunteerApplication(params: {
  repo: DataRepository;
  volunteer: VolunteerRecord;
  adminPanelUrl: string | null;
  transporterOverride?: Transporter;
}): Promise<NotificationDeliveryResult> {
  const { repo, volunteer, adminPanelUrl, transporterOverride } = params;
  const recipient = resolveNotificationRecipient();

  const claim = await repo.claimVolunteerNotification(volunteer.id);
  if (!claim.claimed) {
    return {
      status: 'duplicate',
      recipient,
    };
  }

  const smtpConfig = transporterOverride ? null : getSmtpConfig();
  if (!transporterOverride && !smtpConfig) {
    const reason = 'Gmail/SMTP server credentials are not configured.';
    await repo.completeVolunteerNotification(volunteer.id, {
      status: 'failed',
      error: reason,
    });
    await repo.appendActivityLog({
      actorEmail: 'system',
      action: 'Volunteer email notification skipped (not configured)',
      category: 'volunteers',
      target: `${volunteer.full_name} (${volunteer.volunteer_id})`,
      details: 'Application saved. Configure GMAIL_USER and GMAIL_APP_PASSWORD to enable automated emails.',
    });
    console.warn(`[notifications] Volunteer ${volunteer.volunteer_id} saved, but email skipped: ${reason}`);
    return {
      status: 'skipped_unconfigured',
      recipient,
      error: reason,
    };
  }

  const { subject, text, html } = buildVolunteerNotificationEmail(volunteer, adminPanelUrl);

  const isLocalLoopback =
    smtpConfig && /^(localhost|127\.0\.0\.1|::1)$/i.test(smtpConfig.host);

  const transporter =
    transporterOverride ||
    nodemailer.createTransport({
      host: smtpConfig!.host,
      port: smtpConfig!.port,
      secure: smtpConfig!.secure,
      auth: {
        user: smtpConfig!.user,
        pass: smtpConfig!.pass,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(isLocalLoopback && !smtpConfig!.secure ? { ignoreTLS: true } : {}),
    });

  const fromHeader =
    smtpConfig?.from ||
    (process.env.SMTP_FROM?.trim().replace(/[\r\n]/g, '') ||
      `Helping Hands Foundation <${DEFAULT_ADMIN_NOTIFICATION_EMAIL}>`);

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: recipient,
      subject,
      text,
      html,
    });

    const accepted = Array.isArray(info.accepted) ? info.accepted : [];
    if (accepted.length === 0) {
      throw new Error('SMTP server did not accept the notification recipient.');
    }

    const sentAt = new Date().toISOString();
    const messageId = typeof info.messageId === 'string' ? info.messageId : undefined;

    await repo.completeVolunteerNotification(volunteer.id, {
      status: 'sent',
      sentAt,
      messageId,
    });
    await repo.appendActivityLog({
      actorEmail: 'system',
      action: 'Sent new volunteer email notification',
      category: 'volunteers',
      target: `${volunteer.full_name} (${volunteer.volunteer_id})`,
      details: `Notified ${recipient}`,
    });

    return {
      status: 'sent',
      recipient,
      messageId,
    };
  } catch (err) {
    const safeError = sanitizeErrorMessage(err);
    await repo.completeVolunteerNotification(volunteer.id, {
      status: 'failed',
      error: safeError,
    });
    await repo.appendActivityLog({
      actorEmail: 'system',
      action: 'Volunteer email notification failed',
      category: 'volunteers',
      target: `${volunteer.full_name} (${volunteer.volunteer_id})`,
      details: `Application saved, but email delivery failed: ${safeError}`,
    });
    console.error(
      `[notifications] Failed sending email for volunteer ${volunteer.volunteer_id}: ${safeError}`,
    );
    return {
      status: 'failed',
      recipient,
      error: safeError,
    };
  }
}

export async function sendPasswordResetEmail(params: {
  toEmail: string;
  resetUrl: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const smtpConfig = getSmtpConfig();
  if (!smtpConfig) {
    return { sent: false, reason: 'SMTP email delivery is not configured on this server.' };
  }
  const { toEmail, resetUrl } = params;
  if (!isValidHttpUrl(resetUrl)) {
    return { sent: false, reason: 'Invalid reset URL.' };
  }
  const isLocalLoopback = /^(localhost|127\.0\.0\.1|::1)$/i.test(smtpConfig.host);
  const transporter = nodemailer.createTransport({
    host: smtpConfig.host,
    port: smtpConfig.port,
    secure: smtpConfig.secure,
    auth: {
      user: smtpConfig.user,
      pass: smtpConfig.pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    ...(isLocalLoopback && !smtpConfig.secure ? { ignoreTLS: true } : {}),
  });

  const subject = 'Password Reset Request – Helping Hands Foundation';
  const text = [
    'Helping Hands Foundation — Password Reset',
    '',
    'We received a request to reset the password for your Helping Hands Foundation volunteer account.',
    'Use the single-use link below within 15 minutes to choose a new password:',
    '',
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f5f0e8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c1917;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e6dfd5;border-radius:10px;overflow:hidden;">
    <div style="background:#721c24;padding:18px 22px;border-bottom:3px solid #c59b27;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#f3e5ab;font-weight:600;">Helping Hands Foundation</div>
      <h1 style="margin:6px 0 0;font-size:19px;color:#ffffff;font-weight:700;">Reset Your Password</h1>
    </div>
    <div style="padding:22px;">
      <p style="margin:0 0 14px;font-size:14.5px;line-height:1.55;color:#292524;">
        We received a request to reset your Helping Hands Foundation volunteer account password. This link expires in 15 minutes and can only be used once.
      </p>
      <div style="margin:20px 0;">
        <a href="${escapeHtml(resetUrl)}" style="display:inline-block;background:#721c24;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:6px;">Choose New Password</a>
      </div>
      <p style="margin:18px 0 0;font-size:12px;color:#78716c;">
        If you did not ask to reset your password, no action is needed and your current password will remain unchanged.
      </p>
    </div>
  </div>
</body>
</html>`;

  try {
    await transporter.sendMail({
      from: smtpConfig.from,
      to: toEmail.replace(/[\r\n]/g, ''),
      subject,
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: sanitizeErrorMessage(err) };
  }
}

export async function sendVolunteerOtpEmail(params: {
  toEmail: string;
  code: string;
  expiresMinutes?: number;
}): Promise<{ sent: boolean; reason?: string }> {
  const smtpConfig = getSmtpConfig();
  if (!smtpConfig) {
    return {
      sent: false,
      reason: 'Email verification service is not configured on this server (missing GMAIL_USER / GMAIL_APP_PASSWORD).',
    };
  }
  const { toEmail, code, expiresMinutes = 10 } = params;
  const cleanCode = String(code || '').replace(/\D/g, '').slice(0, 6);
  if (cleanCode.length !== 6) {
    return { sent: false, reason: 'Invalid verification code.' };
  }

  const isLocalLoopback = /^(localhost|127\.0\.0\.1|::1)$/i.test(smtpConfig.host);
  const transporter = nodemailer.createTransport({
    host: smtpConfig.host,
    port: smtpConfig.port,
    secure: smtpConfig.secure,
    auth: {
      user: smtpConfig.user,
      pass: smtpConfig.pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    ...(isLocalLoopback && !smtpConfig.secure ? { ignoreTLS: true } : {}),
  });

  const subject = 'Your Volunteer Login Verification Code – Helping Hands Foundation';
  const text = [
    'Helping Hands Foundation — Volunteer Portal Verification Code',
    '',
    `Your 6-digit verification code is: ${cleanCode}`,
    '',
    `This code expires in ${expiresMinutes} minutes and can only be used once.`,
    'If you did not try to sign in, you can safely ignore this email and consider changing your password.',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f5f0e8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c1917;">
  <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e6dfd5;border-radius:12px;overflow:hidden;">
    <div style="background:#721c24;padding:18px 22px;border-bottom:3px solid #c59b27;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#f3e5ab;font-weight:600;">Helping Hands Foundation</div>
      <h1 style="margin:6px 0 0;font-size:19px;color:#ffffff;font-weight:700;">Verify Your Sign-In</h1>
    </div>
    <div style="padding:22px;">
      <p style="margin:0 0 14px;font-size:14.5px;line-height:1.55;color:#292524;">
        Enter the 6-digit verification code below to finish signing in to your Helping Hands Foundation Volunteer Portal:
      </p>
      <div style="margin:20px 0;padding:16px;border:1px solid #e6dfd5;border-radius:10px;background:#faf7f2;text-align:center;">
        <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:30px;font-weight:800;letter-spacing:0.28em;color:#721c24;">${escapeHtml(cleanCode)}</span>
      </div>
      <p style="margin:0;font-size:12.5px;line-height:1.5;color:#57534e;">
        This code expires in ${expiresMinutes} minutes and works once. Do not share it with anyone.
      </p>
    </div>
  </div>
</body>
</html>`;

  try {
    await transporter.sendMail({
      from: smtpConfig.from,
      to: toEmail.replace(/[\r\n]/g, ''),
      subject,
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: sanitizeErrorMessage(err) };
  }
}

export interface GoogleSheetsSyncResult {
  status: 'sent' | 'failed' | 'skipped_unconfigured';
  httpStatus?: number;
  error?: string;
}

export interface GoogleSheetsVolunteerPayload {
  volunteer_id: string;
  full_name: string;
  email: string;
  phone: string;
  city: string;
  role_title: string;
  status: string;
  photo_url?: string;
}

function getGoogleSheetsWebhookUrl(): string | null {
  const raw = stripWrappingQuotes(process.env.GOOGLE_SHEETS_WEBHOOK_URL);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const isProd = process.env.NODE_ENV === 'production' || process.env.CONTEXT === 'production';
    const isLoopback = /^(localhost|127\.0\.0\.1|::1)$/i.test(parsed.hostname);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (!isProd && parsed.protocol === 'http:' && isLoopback) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildGoogleSheetsVolunteerPayload(
  volunteer: VolunteerRecord,
  siteOrigin?: string | null,
): GoogleSheetsVolunteerPayload {
  const rawPhoto = (volunteer.photo_url || '').trim();
  let resolvedPhoto = '';
  if (rawPhoto) {
    if (/^https?:\/\//i.test(rawPhoto)) {
      resolvedPhoto = rawPhoto;
    } else if (rawPhoto.startsWith('/') && isValidHttpUrl(siteOrigin)) {
      resolvedPhoto = `${siteOrigin.replace(/\/+$/, '')}${rawPhoto}`;
    } else {
      resolvedPhoto = rawPhoto;
    }
  }

  return {
    volunteer_id: volunteer.volunteer_id,
    full_name: volunteer.full_name,
    email: volunteer.email,
    phone: volunteer.phone,
    city: volunteer.city,
    role_title: volunteer.role_title,
    status: volunteer.status,
    ...(resolvedPhoto ? { photo_url: resolvedPhoto } : {}),
  };
}

export async function syncVolunteerToGoogleSheets(params: {
  volunteer: VolunteerRecord;
  siteOrigin?: string | null;
  timeoutMs?: number;
}): Promise<GoogleSheetsSyncResult> {
  const webhookUrl = getGoogleSheetsWebhookUrl();
  if (!webhookUrl) {
    return { status: 'skipped_unconfigured' };
  }

  const payload = buildGoogleSheetsVolunteerPayload(params.volunteer, params.siteOrigin);
  const controller = new AbortController();
  const timeoutMs = params.timeoutMs ?? 8000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errMsg = `Google Sheets webhook returned HTTP ${res.status}`;
      console.error(
        `[sheets-webhook] Sync failed for ${params.volunteer.volunteer_id}: ${errMsg}`,
      );
      return { status: 'failed', httpStatus: res.status, error: errMsg };
    }

    return { status: 'sent', httpStatus: res.status };
  } catch (err) {
    const safeError = sanitizeErrorMessage(err);
    console.error(
      `[sheets-webhook] Failed syncing volunteer ${params.volunteer.volunteer_id}: ${safeError}`,
    );
    return { status: 'failed', error: safeError };
  } finally {
    clearTimeout(timer);
  }
}
