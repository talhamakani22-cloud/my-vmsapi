const nodemailer = require('nodemailer');
const { generateQrPng } = require('./visitorQr');

class EmailDeliveryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.code = code;
  }
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isValidEmail = (value) => typeof value === 'string' && emailPattern.test(value.trim());

function getSmtpConfig(env = process.env) {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM } = env;
  if (!SMTP_HOST || !SMTP_FROM || (SMTP_USER && !SMTP_PASS)) {
    throw new EmailDeliveryError('SMTP_NOT_CONFIGURED', 'Email service is not configured.');
  }
  const port = Number(SMTP_PORT || 587);
  return {
    transport: {
      host: SMTP_HOST,
      port,
      secure: SMTP_SECURE ? SMTP_SECURE === 'true' : port === 465,
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000
    },
    from: SMTP_FROM
  };
}

// Maps transport errors to safe codes; raw SMTP messages may contain credentials/addresses.
function classifySmtpError(err) {
  const code = err && err.code;
  if (code === 'EAUTH') return new EmailDeliveryError('SMTP_AUTH_FAILED', 'Email server rejected the credentials.');
  if (code === 'EENVELOPE') return new EmailDeliveryError('SMTP_RECIPIENT_REJECTED', 'Email server rejected the recipient address.');
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNREFUSED', 'EDNS', 'ENOTFOUND'].includes(code)) {
    return new EmailDeliveryError('SMTP_CONNECTION_FAILED', 'Could not connect to the email server.');
  }
  return new EmailDeliveryError('SMTP_SEND_FAILED', 'Failed to send the email.');
}

async function sendVisitorQrEmail(visitor, { env = process.env, createTransport = nodemailer.createTransport } = {}) {
  const config = getSmtpConfig(env);
  const png = await generateQrPng(visitor);
  try {
    const transporter = createTransport(config.transport);
    await transporter.sendMail({
      from: config.from,
      to: visitor.email,
      subject: `Your visitor QR code (${visitor.visitorId})`,
      text: `Your visitor QR code is attached (ID ${visitor.visitorId}). It contains your submitted details; keep it private.`,
      attachments: [{ filename: `visitor-${visitor.visitorId}.png`, content: png, contentType: 'image/png' }]
    });
  } catch (err) {
    throw classifySmtpError(err);
  }
}

module.exports = { sendVisitorQrEmail, getSmtpConfig, classifySmtpError, isValidEmail, EmailDeliveryError };
