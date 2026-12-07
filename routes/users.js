const express = require('express');
const bcrypt = require('bcryptjs');
const { all, get, run } = require('../db/database');
const { requireAuth, sanitizeUser } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

router.get('/dashboard', requireAuth, (req, res) => {
  try {
    const uid = req.user.user_id;

    const totalListed = get(
      "SELECT COUNT(*) AS count FROM items WHERE seller_id = ? AND availability_status != 'Removed'",
      [uid]
    ).count;

    const activeListings = get(
      "SELECT COUNT(*) AS count FROM items WHERE seller_id = ? AND availability_status = 'Available'",
      [uid]
    ).count;

    const reservedByStudent = get(
      "SELECT COUNT(*) AS count FROM reservations WHERE buyer_id = ? AND status IN ('Pending', 'Approved')",
      [uid]
    ).count;

    const soldOrHandedOver = get(
      "SELECT COUNT(*) AS count FROM reservations WHERE seller_id = ? AND status = 'Handed Over'",
      [uid]
    ).count;

    const purchasedOrAcquired = get(
      "SELECT COUNT(*) AS count FROM reservations WHERE buyer_id = ? AND status = 'Handed Over'",
      [uid]
    ).count;

    const savedCount = get('SELECT COUNT(*) AS count FROM wishlist WHERE user_id = ?', [uid]).count;

    const pendingIncoming = get(
      "SELECT COUNT(*) AS count FROM reservations WHERE seller_id = ? AND status = 'Pending'",
      [uid]
    ).count;

    const recentActivity = all(
      `SELECT notification_id, title, message, link, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, notification_id DESC
       LIMIT 10`,
      [uid]
    );

    res.json({
      stats: {
        total_listed: totalListed,
        active_listings: activeListings,
        reserved_by_student: reservedByStudent,
        sold_or_handed_over: soldOrHandedOver,
        purchased_or_acquired: purchasedOrAcquired,
        saved_count: savedCount,
        pending_incoming: pendingIncoming
      },
      recent_activity: recentActivity
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard.' });
  }
});

router.get('/profile', requireAuth, (req, res) => {
  try {
    const uid = req.user.user_id;
    const user = get('SELECT * FROM users WHERE user_id = ?', [uid]);

    const purchases = all(
      `SELECT r.*, i.item_name, i.price, i.listing_type, s.full_name AS seller_name
       FROM reservations r
       JOIN items i ON r.item_id = i.item_id
       JOIN users s ON r.seller_id = s.user_id
       WHERE r.buyer_id = ? AND r.status = 'Handed Over'
       ORDER BY r.updated_at DESC`,
      [uid]
    );

    const sales = all(
      `SELECT r.*, i.item_name, i.price, i.listing_type, b.full_name AS buyer_name, b.usn AS buyer_usn
       FROM reservations r
       JOIN items i ON r.item_id = i.item_id
       JOIN users b ON r.buyer_id = b.user_id
       WHERE r.seller_id = ? AND r.status = 'Handed Over'
       ORDER BY r.updated_at DESC`,
      [uid]
    );

    res.json({
      user: sanitizeUser(user),
      purchases,
      sales
    });
  } catch (err) {
    console.error('Profile get error:', err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.put('/profile', requireAuth, upload.single('profile_image'), (req, res) => {
  try {
    const { full_name, phone, branch, semester } = req.body || {};
    const nameTrim = String(full_name || '').trim();
    const phoneTrim = String(phone || '').trim();
    const branchTrim = String(branch || '').trim();
    const semNum = Number(semester);

    if (!nameTrim || nameTrim.length < 2) {
      return res.status(400).json({ error: 'Full Name is required.' });
    }
    if (!branchTrim) {
      return res.status(400).json({ error: 'Engineering Branch is required.' });
    }
    if (!Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
      return res.status(400).json({ error: 'Semester must be between 1 and 8.' });
    }

    const profileImage = req.file ? `/uploads/${req.file.filename}` : req.user.profile_image;

    run(
      `UPDATE users SET full_name = ?, phone = ?, branch = ?, semester = ?, profile_image = ?
       WHERE user_id = ?`,
      [nameTrim, phoneTrim, branchTrim, semNum, profileImage || '', req.user.user_id]
    );

    const updated = get('SELECT * FROM users WHERE user_id = ?', [req.user.user_id]);
    res.json({ message: 'Profile updated successfully!', user: sanitizeUser(updated) });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

router.put('/password', requireAuth, (req, res) => {
  try {
    const { current_password, new_password, confirm_password } = req.body || {};
    if (!current_password || !new_password) {
      return res.status(400).json({ error: 'Current and new passwords are required.' });
    }
    if (String(new_password).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    if (confirm_password !== undefined && new_password !== confirm_password) {
      return res.status(400).json({ error: 'New passwords do not match.' });
    }

    const user = get('SELECT * FROM users WHERE user_id = ?', [req.user.user_id]);
    const valid = bcrypt.compareSync(String(current_password), user.password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const hash = bcrypt.hashSync(String(new_password), 10);
    run('UPDATE users SET password_hash = ? WHERE user_id = ?', [hash, req.user.user_id]);
    res.json({ message: 'Password changed successfully!' });
  } catch (err) {
    console.error('Password change error:', err);
    res.status(500).json({ error: 'Failed to change password.' });
  }
});

module.exports = router;
