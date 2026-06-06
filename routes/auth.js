const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const db = require('../db');
require('dotenv').config();

// ─── REGISTER STUDENT ───────────────────────────────────────
router.post('/register', async (req, res) => {
  const { full_name, email, password, matric_number } = req.body;

  if (!full_name || !email || !password || !matric_number) {
    return res.status(400).json({ message: 'All fields are required.' });
  }

  try {
    // Check if email or matric exists
    const [existing] = await db.query(
      'SELECT id FROM users WHERE email = ? OR matric_number = ?',
      [email, matric_number]
    );

    if (existing.length > 0) {
      return res.status(409).json({ message: 'Email or Matric Number already exists.' });
    }

    // Hash password
    const password_hash = await bcrypt.hash(password, 10);

    // Generate TOTP secret (for AB-Pin)
    const totpSecret = speakeasy.generateSecret({ length: 20 });

    // Save user
    await db.query(
      'INSERT INTO users (full_name, email, password_hash, matric_number, totp_secret, role, is_verified) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [full_name, email, password_hash, matric_number, totpSecret.base32, 'student', true]
    );

    res.status(201).json({
      message: '✅ Registration successful!',
      totp_secret: totpSecret.base32,
      totp_otpauth: totpSecret.otpauth_url
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error during registration.' });
  }
});

// ─── LOGIN STEP 1 (Email + Password) ────────────────────────
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required.' });
  }

  try {
    const [users] = await db.query(
      'SELECT * FROM users WHERE email = ?', [email]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const user = users[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);

    if (!isMatch) {
      return res.status(401).json({ message: 'Incorrect password.' });
    }

    // Step 1 passed — ask for OTP next
    res.status(200).json({
      message: 'Password verified. Please enter your 6-digit AB-Pin.',
      userId: user.id,
      step: 2
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error during login.' });
  }
});

// ─── LOGIN STEP 2 (Verify 6-digit TOTP PIN) ─────────────────
router.post('/verify-pin', async (req, res) => {
  const { userId, pin } = req.body;

  if (!userId || !pin) {
    return res.status(400).json({ message: 'User ID and PIN are required.' });
  }

  try {
    const [users] = await db.query(
      'SELECT * FROM users WHERE id = ?', [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const user = users[0];

    // Verify TOTP pin
   const isValid = speakeasy.totp.verify({
  secret: user.totp_secret,
  encoding: 'base32',
  token: pin,
  step: 60,
  window: 2
});
    if (!isValid) {
      return res.status(401).json({ message: 'Invalid or expired PIN. Check AB-Pin app.' });
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '2h' }
    );

    // Save session
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await db.query(
      'INSERT INTO login_sessions (user_id, token, expires_at) VALUES (?, ?, ?)',
      [user.id, token, expiresAt]
    );

    res.status(200).json({
      message: '✅ Login successful!',
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        matric_number: user.matric_number,
        role: user.role
      }
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error during PIN verification.' });
  }
});

module.exports = router;