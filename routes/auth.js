const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { get, run } = require('../db/database');
const { signToken, sanitizeUser, requireAuth } = require('../middleware/auth');

const router = express.Router();

const VALID_BRANCHES = ['CSE', 'ISE', 'ECE', 'EEE', 'ME', 'CE', 'AIML', 'DS', 'BT', 'CH', 'AE', 'Other'];

router.post('/register', (req, res) => {
  try {
    const {
      full_name,
      usn,
      email,
      password,
      confirm_password,
      branch,
      semester,
      phone
    } = req.body || {};

    const nameTrim = String(full_name || '').trim();
    const usnNorm = String(usn || '').trim().toUpperCase();
    const emailNorm = String(email || '').trim().toLowerCase();
    const branchTrim = String(branch || '').trim();
    const semNum = Number(semester);
    const phoneTrim = String(phone || '').trim();

    if (!nameTrim || nameTrim.length < 2) {
      return res.status(400).json({ error: 'Full Name is required (at least 2 characters).' });
    }
    if (!usnNorm || usnNorm.length < 4) {
      return res.status(400).json({ error: 'Valid Student USN is required.' });
    }
    if (!emailNorm || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
      return res.status(400).json({ error: 'Valid College Email is required.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (confirm_password !== undefined && password !== confirm_password) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }
    if (!branchTrim) {
      return res.status(400).json({ error: 'Engineering Branch is required.' });
    }
    if (!Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
      return res.status(400).json({ error: 'Current Semester must be between 1 and 8.' });
    }

    const existingEmail = get('SELECT user_id FROM users WHERE LOWER(email) = ?', [emailNorm]);
    if (existingEmail) {
      return res.status(409).json({ error: 'An account with this college email already exists.' });
    }
    const existingUsn = get('SELECT user_id FROM users WHERE UPPER(usn) = ?', [usnNorm]);
    if (existingUsn) {
      return res.status(409).json({ error: 'An account with this Student USN already exists.' });
    }

    const passwordHash = bcrypt.hashSync(String(password), 10);
    const result = run(
      `INSERT INTO users (full_name, usn, email, password_hash, phone, branch, semester, role, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'student', 'active')`,
      [nameTrim, usnNorm, emailNorm, passwordHash, phoneTrim, branchTrim, semNum]
    );

    const newUser = get('SELECT * FROM users WHERE user_id = ?', [result.lastInsertRowid]);
    const token = signToken(newUser);

    // Welcome notification
    run(
      `INSERT INTO notifications (user_id, title, message, link)
       VALUES (?, ?, ?, ?)`,
      [
        newUser.user_id,
        'Welcome to Campus Shelf!',
        `Hi ${newUser.full_name}, your student account is ready. Start exploring or listing engineering essentials!`,
        '/explore.html'
      ]
    );

    res.status(201).json({
      message: 'Registration successful!',
      token,
      user: sanitizeUser(newUser)
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to register user.' });
  }
});

router.post('/login', (req, res) => {
  try {
    const { identifier, email, usn, password } = req.body || {};
    const loginId = String(identifier || email || usn || '').trim();

    if (!loginId || !password) {
      return res.status(400).json({ error: 'Email/USN and password are required.' });
    }

    const user = get(
      'SELECT * FROM users WHERE LOWER(email) = ? OR UPPER(usn) = ?',
      [loginId.toLowerCase(), loginId.toUpperCase()]
    );

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials. Please check your Email/USN and password.' });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended by an administrator.' });
    }

    const valid = bcrypt.compareSync(String(password), user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials. Please check your Email/USN and password.' });
    }

    const token = signToken(user);
    res.json({
      message: 'Login successful!',
      token,
      user: sanitizeUser(user)
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Failed to log in.' });
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/forgot-password', (req, res) => {
  try {
    const { identifier } = req.body || {};
    const loginId = String(identifier || '').trim();
    if (!loginId) {
      return res.status(400).json({ error: 'Please enter your College Email or Student USN.' });
    }

    const user = get(
      'SELECT user_id, email, full_name FROM users WHERE LOWER(email) = ? OR UPPER(usn) = ?',
      [loginId.toLowerCase(), loginId.toUpperCase()]
    );

    if (!user) {
      return res.status(404).json({ error: 'No account found with that Email or USN.' });
    }

    const resetCode = String(crypto.randomInt(100000, 999999));
    const expires = Date.now() + 15 * 60 * 1000;

    run('UPDATE users SET reset_token = ?, reset_expires = ? WHERE user_id = ?', [
      resetCode,
      expires,
      user.user_id
    ]);

    res.json({
      message: 'A 6-digit password reset code has been generated (valid for 15 minutes).',
      demo_reset_code: resetCode
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Failed to process password reset request.' });
  }
});

router.post('/reset-password', (req, res) => {
  try {
    const { identifier, reset_code, new_password, confirm_password } = req.body || {};
    const loginId = String(identifier || '').trim();

    if (!loginId || !reset_code || !new_password) {
      return res.status(400).json({ error: 'Identifier, reset code, and new password are required.' });
    }
    if (String(new_password).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    if (confirm_password !== undefined && new_password !== confirm_password) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const user = get(
      'SELECT * FROM users WHERE LOWER(email) = ? OR UPPER(usn) = ?',
      [loginId.toLowerCase(), loginId.toUpperCase()]
    );

    if (!user || !user.reset_token || user.reset_token !== String(reset_code).trim()) {
      return res.status(400).json({ error: 'Invalid reset code.' });
    }
    if (!user.reset_expires || Date.now() > user.reset_expires) {
      return res.status(400).json({ error: 'Reset code has expired. Please request a new one.' });
    }

    const newHash = bcrypt.hashSync(String(new_password), 10);
    run(
      'UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires = NULL WHERE user_id = ?',
      [newHash, user.user_id]
    );

    res.json({ message: 'Password reset successful! You can now log in with your new password.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});

module.exports = router;
