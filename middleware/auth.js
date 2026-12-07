const jwt = require('jsonwebtoken');
const { get } = require('../db/database');

const JWT_SECRET = process.env.JWT_SECRET || 'campushelf_dev_secret_key_change_in_prod';

function signToken(user) {
  return jwt.sign(
    {
      user_id: user.user_id,
      email: user.email,
      usn: user.usn,
      role: user.role
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, reset_token, reset_expires, ...safe } = user;
  return safe;
}

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = get('SELECT * FROM users WHERE user_id = ?', [decoded.user_id]);
    if (user && user.status === 'active') {
      req.user = sanitizeUser(user);
    } else {
      req.user = null;
    }
  } catch {
    req.user = null;
  }
  next();
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = get('SELECT * FROM users WHERE user_id = ?', [decoded.user_id]);
    if (!user) {
      return res.status(401).json({ error: 'Account no longer exists.' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended. Please contact the administrator.' });
    }
    req.user = sanitizeUser(user);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required.' });
  }
  next();
}

module.exports = {
  JWT_SECRET,
  signToken,
  sanitizeUser,
  optionalAuth,
  requireAuth,
  requireAdmin
};
