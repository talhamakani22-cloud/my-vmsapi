
const Visitor = require('../models/Visitor');
const authMiddleware = require('../middleware/authMiddleware');
const { sendVisitorQrEmail, isValidEmail, EmailDeliveryError } = require('../services/visitorEmail');
const { QrCapacityError, QrGenerationError } = require('../services/visitorQr');
const mongoose = require('mongoose');
const express = require('express');
const router = express.Router();

// GET /api/visitors - Get all visitors for logged-in user
router.get('/', authMiddleware, async (req, res) => {
  try {
    const { search = '', startDate, endDate } = req.query;
    const query = { userId: req.userId }; // Filter by userId

    if (search) {
      query.$or = [
        { emiratesId: { $regex: search, $options: 'i' } },
        { fullNameEnglish: { $regex: search, $options: 'i' } },
        { fullNameArabic: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { nationality: { $regex: search, $options: 'i' } },
        { gender: { $regex: search, $options: 'i' } },
        { purposeOfVisit: { $regex: search, $options: 'i' } },
        { remark: { $regex: search, $options: 'i' } }
      ];
    }

    if (startDate || endDate) {
      query.dateOfBirth = {};
      if (startDate) query.dateOfBirth.$gte = startDate;
      if (endDate) query.dateOfBirth.$lte = endDate;
    }

    const visitors = await Visitor.find(query).sort({ createdAt: -1 });
    res.json({ success: true, visitors });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch visitors', error: err.message });
  }
});


// UAE Emirates ID format: 784-XXXX-XXXXXXX-X
const emiratesIdPattern = /^784-[0-9]{4}-[0-9]{7}-[0-9]{1}$/;

const EMAIL_ERROR_STATUS = {
  QR_CAPACITY_EXCEEDED: 422,
  SMTP_NOT_CONFIGURED: 503
};

// Sends the QR email and converts known failures into a safe { code, message } result.
async function deliverQrEmail(visitor) {
  try {
    await sendVisitorQrEmail(visitor);
    return { emailSent: true };
  } catch (err) {
    if (err instanceof EmailDeliveryError || err instanceof QrCapacityError || err instanceof QrGenerationError) {
      console.error('[Visitor QR Email Failed]', { visitorId: visitor.visitorId, code: err.code });
      return { emailSent: false, emailError: { code: err.code, message: err.message } };
    }
    console.error('[Visitor QR Email Failed]', { visitorId: visitor.visitorId, code: 'UNEXPECTED', name: err && err.name });
    return { emailSent: false, emailError: { code: 'EMAIL_DELIVERY_FAILED', message: 'Failed to deliver the QR email.' } };
  }
}

const emailFailureStatus = (code) => EMAIL_ERROR_STATUS[code] || 502;

// POST /api/visitors - Add a new visitor for logged-in user
router.post('/', authMiddleware, async (req, res) => {
  const {
    emiratesId,
    fullNameEnglish,
    fullNameArabic,
    email,
    phone,
    nationality,
    dateOfBirth,
    gender,
    issueDate,
    expiryDate,
    purposeOfVisit,
    visitDate,
    occupation,
    employer,
    remark,
    sendQrEmail
  } = req.body;

  // Emirates ID validation
  if (!emiratesIdPattern.test(emiratesId)) {
    return res.status(400).json({ success: false, message: 'Invalid Emirates ID format.' });
  }

  // Required fields validation
  if (!emiratesId || !fullNameEnglish || !nationality || !dateOfBirth || !gender || !issueDate || !expiryDate || !purposeOfVisit || !visitDate || !remark) {
    return res.status(400).json({ success: false, message: 'All fields are required.' });
  }

  const wantsQrEmail = sendQrEmail === true;
  if (wantsQrEmail && !isValidEmail(email)) {
    return res.status(400).json({ success: false, code: 'INVALID_EMAIL', message: 'A valid email address is required to send the QR code.' });
  }

  try {
    const visitor = new Visitor({
      userId: req.userId,
      emiratesId,
      fullNameEnglish,
      fullNameArabic: fullNameArabic || '',
      email: wantsQrEmail ? email.trim() : (email || ''),
      phone: phone || '',
      nationality,
      dateOfBirth,
      gender,
      issueDate,
      expiryDate,
      purposeOfVisit,
      visitDate,
      occupation,
      employer,
      remark
    });
    await visitor.save();
    console.log('[Visitor Added]', {
      userId: visitor.userId,
      id: visitor._id,
      emiratesId: visitor.emiratesId,
      fullNameEnglish: visitor.fullNameEnglish,
      nationality: visitor.nationality,
      dateOfBirth: visitor.dateOfBirth,
      gender: visitor.gender,
      purposeOfVisit: visitor.purposeOfVisit,
      visitDate: visitor.visitDate,
      remark: visitor.remark
    });
    if (!wantsQrEmail) {
      return res.status(201).json(visitor);
    }
    const delivery = await deliverQrEmail(visitor);
    return res.status(201).json({ success: true, saved: true, visitor, ...delivery });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// POST /api/visitors/:id/send-qr - Retry QR email for a stored visitor owned by the logged-in user
router.post('/:id/send-qr', authMiddleware, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid visitor id.' });
  }
  let visitor;
  try {
    visitor = await Visitor.findOne({ _id: req.params.id, userId: req.userId });
  } catch (err) {
    console.error('[Visitor QR Retry] lookup failed', { name: err && err.name });
    return res.status(500).json({ success: false, message: 'Failed to load visitor.' });
  }
  if (!visitor) {
    return res.status(404).json({ success: false, message: 'Visitor not found.' });
  }
  if (!isValidEmail(visitor.email)) {
    return res.status(400).json({ success: false, saved: true, code: 'INVALID_EMAIL', message: 'Stored visitor has no valid email address.' });
  }
  const delivery = await deliverQrEmail(visitor);
  if (!delivery.emailSent) {
    return res.status(emailFailureStatus(delivery.emailError.code)).json({ success: false, saved: true, ...delivery });
  }
  return res.json({ success: true, saved: true, ...delivery });
});

module.exports = router;
