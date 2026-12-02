/** @jest-environment node */
const { buildQrPayload, generateQrPng, QrCapacityError } = require('../services/visitorQr');
const { sendVisitorQrEmail, EmailDeliveryError } = require('../services/visitorEmail');

jest.mock('../models/Visitor', () => {
  const Model = jest.fn();
  Model.findOne = jest.fn();
  return Model;
});
jest.mock('../services/visitorEmail', () => {
  const actual = jest.requireActual('../services/visitorEmail');
  return { ...actual, sendVisitorQrEmail: jest.fn() };
});

const Visitor = require('../models/Visitor');
const router = require('../api/visitors');
const QRCode = require('qrcode');
const { PNG } = require('pngjs');

jest.setTimeout(30000);

const visitor = {
  visitorId: 'VIS00001', emiratesId: '784-1990-1234567-1', fullNameEnglish: 'Ali Test', email: 'ali@example.com',
  phone: '+971500000000', nationality: 'UAE', dateOfBirth: '1990-01-01', gender: 'Male', issueDate: '2020-01-01',
  expiryDate: '2030-01-01', purposeOfVisit: 'Meeting', visitDate: '2026-12-01', occupation: '', employer: '',
  remark: 'ok', scannedImageUri: 'file://secret.jpg', fullNameArabic: ''
};

const smtpEnv = { SMTP_HOST: 'smtp.example.com', SMTP_FROM: 'vms@example.com', SMTP_USER: 'u', SMTP_PASS: 'topsecret' };

function retryHandler() {
  const layer = router.stack.find(l => l.route && l.route.path === '/:id/send-qr');
  return layer.route.stack[layer.route.stack.length - 1].handle;
}
function createHandler() {
  const layer = router.stack.find(l => l.route && l.route.path === '/' && l.route.methods.post);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}
function mockRes() {
  const res = { statusCode: 200 };
  res.status = jest.fn(c => { res.statusCode = c; return res; });
  res.json = jest.fn(b => { res.body = b; return res; });
  return res;
}

describe('QR payload', () => {
  test('contains all submitted text and visitorId but no image or empty values', () => {
    const payload = JSON.parse(buildQrPayload(visitor));
    expect(payload.visitorId).toBe('VIS00001');
    expect(payload.remark).toBe('ok');
    expect(payload.email).toBe('ali@example.com');
    expect(payload).not.toHaveProperty('scannedImageUri');
    expect(payload).not.toHaveProperty('fullNameArabic');
    expect(payload).not.toHaveProperty('occupation');
  });
  test('generates a 1024px PNG with a four-module quiet zone and M error correction', async () => {
    const text = buildQrPayload(visitor);
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const png = await generateQrPng(visitor);
    expect(png.slice(1, 4).toString()).toBe('PNG');
    const image = PNG.sync.read(png);
    expect([image.width, image.height]).toEqual([1024, 1024]);
    const scale = 1024 / (qr.modules.size + 8);
    const pixel = (x, y) => image.data[(y * image.width + x) * 4];
    expect(pixel(0, 0)).toBe(255);
    let mismatches = 0;
    for (let y = -4; y < qr.modules.size + 4; y++) {
      for (let x = -4; x < qr.modules.size + 4; x++) {
        const expected = x >= 0 && y >= 0 && x < qr.modules.size && y < qr.modules.size
          ? (qr.modules.get(y, x) ? 0 : 255) : 255;
        if (pixel(Math.floor((x + 4.5) * scale), Math.floor((y + 4.5) * scale)) !== expected) mismatches++;
      }
    }
    expect(mismatches).toBe(0);
  });
  test('reports capacity failure explicitly', async () => {
    await expect(generateQrPng({ ...visitor, remark: 'x'.repeat(5000) })).rejects.toBeInstanceOf(QrCapacityError);
  });
});

describe('POST /api/visitors', () => {
  const body = {
    emiratesId: visitor.emiratesId, fullNameEnglish: visitor.fullNameEnglish,
    email: '  ali@example.com  ', nationality: visitor.nationality, dateOfBirth: visitor.dateOfBirth,
    gender: visitor.gender, issueDate: visitor.issueDate, expiryDate: visitor.expiryDate,
    purposeOfVisit: visitor.purposeOfVisit, visitDate: visitor.visitDate, remark: visitor.remark
  };
  beforeEach(() => {
    jest.clearAllMocks();
    Visitor.mockImplementation(function (data) {
      Object.assign(this, data, { _id: '507f1f77bcf86cd799439011', visitorId: 'VIS00001' });
      this.save = jest.fn().mockResolvedValue(this);
    });
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  test('requires a session and derives the owner from it', async () => {
    const layer = router.stack.find(l => l.route && l.route.path === '/' && l.route.methods.post);
    const middleware = layer.route.stack[0].handle;
    const denied = mockRes();
    const next = jest.fn();
    middleware({ body }, denied, next);
    expect(denied.statusCode).toBe(401);
    expect(denied.body).toEqual({ success: false, message: 'Unauthorized: Please login first' });
    expect(next).not.toHaveBeenCalled();
    expect(Visitor).not.toHaveBeenCalled();

    const req = { body: { ...body, userId: 'other' }, session: { user: { id: 'owner' } } };
    const res = mockRes();
    middleware(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    await createHandler()(req, res);
    expect(Visitor.mock.instances[0].userId).toBe('owner');
  });

  test('saves for the authenticated owner before sending and returns the opt-in success shape', async () => {
    sendVisitorQrEmail.mockImplementation(async saved => {
      expect(saved.save).toHaveBeenCalledTimes(1);
    });
    const res = mockRes();
    await createHandler()({ body: { ...body, userId: 'other', sendQrEmail: true }, userId: 'owner' }, res);
    const saved = Visitor.mock.instances[0];
    expect(saved.userId).toBe('owner');
    expect(saved.email).toBe('ali@example.com');
    expect(saved.phone).toBe('');
    expect(sendVisitorQrEmail).toHaveBeenCalledWith(saved);
    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({ success: true, saved: true, visitor: saved, emailSent: true });
  });

  test('returns a saved visitor and safe error when SMTP delivery fails', async () => {
    sendVisitorQrEmail.mockRejectedValue(new EmailDeliveryError('SMTP_AUTH_FAILED', 'Email server rejected the credentials.'));
    const res = mockRes();
    await createHandler()({ body: { ...body, sendQrEmail: true }, userId: 'owner' }, res);
    const saved = Visitor.mock.instances[0];
    expect(saved.userId).toBe('owner');
    expect(saved.save).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({
      success: true, saved: true, visitor: saved, emailSent: false,
      emailError: { code: 'SMTP_AUTH_FAILED', message: 'Email server rejected the credentials.' }
    });
  });

  test('rejects invalid email before constructing or saving a visitor', async () => {
    const res = mockRes();
    await createHandler()({ body: { ...body, email: 'invalid', sendQrEmail: true }, userId: 'owner' }, res);
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ success: false, code: 'INVALID_EMAIL', message: 'A valid email address is required to send the QR code.' });
    expect(Visitor).not.toHaveBeenCalled();
    expect(sendVisitorQrEmail).not.toHaveBeenCalled();
  });

  test('preserves the legacy visitor-only response when email is not requested', async () => {
    const { email, ...withoutEmail } = body;
    const res = mockRes();
    await createHandler()({ body: withoutEmail, userId: 'owner' }, res);
    const saved = Visitor.mock.instances[0];
    expect(saved.userId).toBe('owner');
    expect(saved.email).toBe('');
    expect(saved.save).toHaveBeenCalledTimes(1);
    expect(sendVisitorQrEmail).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(201);
    expect(res.body).toBe(saved);
  });
});

describe('SMTP delivery', () => {
  const actualSend = jest.requireActual('../services/visitorEmail').sendVisitorQrEmail;
  test('sends PNG attachment to the visitor', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    await actualSend(visitor, { env: smtpEnv, createTransport: () => ({ sendMail }) });
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe('ali@example.com');
    expect(mail.attachments[0].contentType).toBe('image/png');
  });
  test('fails clearly when SMTP is not configured', async () => {
    await expect(actualSend(visitor, { env: {}, createTransport: jest.fn() })).rejects.toMatchObject({ code: 'SMTP_NOT_CONFIGURED' });
  });
  test('does not leak credentials in SMTP errors', async () => {
    const err = Object.assign(new Error('Invalid login u:topsecret'), { code: 'EAUTH' });
    const rejected = actualSend(visitor, { env: smtpEnv, createTransport: () => ({ sendMail: jest.fn().mockRejectedValue(err) }) });
    await expect(rejected).rejects.toBeInstanceOf(EmailDeliveryError);
    await expect(rejected).rejects.toMatchObject({ code: 'SMTP_AUTH_FAILED', message: expect.not.stringContaining('topsecret') });
  });
});

describe('POST /:id/send-qr', () => {
  const id = '507f1f77bcf86cd799439011';
  beforeEach(() => { jest.clearAllMocks(); jest.spyOn(console, 'error').mockImplementation(() => {}); });

  test('scopes lookup to the authenticated user and returns 404 otherwise', async () => {
    Visitor.findOne.mockResolvedValue(null);
    const res = mockRes();
    await retryHandler()({ params: { id }, userId: 'u1' }, res);
    expect(Visitor.findOne).toHaveBeenCalledWith({ _id: id, userId: 'u1' });
    expect(res.statusCode).toBe(404);
  });
  test('retries delivery for stored record', async () => {
    Visitor.findOne.mockResolvedValue(visitor);
    sendVisitorQrEmail.mockResolvedValue();
    const res = mockRes();
    await retryHandler()({ params: { id }, userId: 'u1' }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ success: true, saved: true, emailSent: true });
  });
  test('reports email failure as saved-but-not-sent without details', async () => {
    Visitor.findOne.mockResolvedValue(visitor);
    sendVisitorQrEmail.mockRejectedValue(new EmailDeliveryError('SMTP_AUTH_FAILED', 'Email server rejected the credentials.'));
    const res = mockRes();
    await retryHandler()({ params: { id }, userId: 'u1' }, res);
    expect(res.statusCode).toBe(502);
    expect(res.body).toEqual({ success: false, saved: true, emailSent: false, emailError: { code: 'SMTP_AUTH_FAILED', message: 'Email server rejected the credentials.' } });
  });
  test('rejects stored record without a valid email', async () => {
    Visitor.findOne.mockResolvedValue({ ...visitor, email: '' });
    const res = mockRes();
    await retryHandler()({ params: { id }, userId: 'u1' }, res);
    expect(res.statusCode).toBe(400);
    expect(sendVisitorQrEmail).not.toHaveBeenCalled();
  });
});
