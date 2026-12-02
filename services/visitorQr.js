const QRCode = require('qrcode');

const PAYLOAD_FIELDS = [
  'visitorId',
  'emiratesId',
  'fullNameEnglish',
  'fullNameArabic',
  'email',
  'phone',
  'nationality',
  'dateOfBirth',
  'gender',
  'issueDate',
  'expiryDate',
  'purposeOfVisit',
  'visitDate',
  'occupation',
  'employer',
  'remark'
];

class QrCapacityError extends Error {
  constructor() {
    super('Visitor details are too large to fit in a QR code.');
    this.name = 'QrCapacityError';
    this.code = 'QR_CAPACITY_EXCEEDED';
  }
}

class QrGenerationError extends Error {
  constructor() {
    super('Failed to generate the QR code.');
    this.name = 'QrGenerationError';
    this.code = 'QR_GENERATION_FAILED';
  }
}

// Only textual visitor details; image fields are intentionally never included.
function buildQrPayload(visitor) {
  const payload = {};
  for (const field of PAYLOAD_FIELDS) {
    const value = visitor[field];
    if (value !== undefined && value !== null && String(value) !== '') {
      payload[field] = String(value);
    }
  }
  return JSON.stringify(payload);
}

// Generated locally; no data leaves the server.
async function generateQrPng(visitor) {
  const text = buildQrPayload(visitor);
  try {
    return await QRCode.toBuffer(text, {
      type: 'png',
      errorCorrectionLevel: 'M',
      width: 1024,
      margin: 4
    });
  } catch (err) {
    if (/too big|capacity/i.test(err && err.message)) {
      throw new QrCapacityError();
    }
    throw new QrGenerationError();
  }
}

module.exports = { buildQrPayload, generateQrPng, QrCapacityError, QrGenerationError, PAYLOAD_FIELDS };
