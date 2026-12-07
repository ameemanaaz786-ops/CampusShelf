const express = require('express');
const { all, get, run } = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/', requireAuth, (req, res) => {
  try {
    const { item_id, message } = req.body || {};
    const itemId = Number(item_id);
    const msgTrim = String(message || '').trim();

    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({ error: 'Valid item_id is required.' });
    }
    if (!msgTrim || msgTrim.length < 3) {
      return res.status(400).json({ error: 'Please enter a message (at least 3 characters).' });
    }

    const item = get("SELECT * FROM items WHERE item_id = ? AND availability_status != 'Removed'", [itemId]);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (item.seller_id === req.user.user_id) {
      return res.status(400).json({ error: 'You cannot send an inquiry to yourself.' });
    }

    const result = run(
      `INSERT INTO inquiries (item_id, sender_id, receiver_id, message)
       VALUES (?, ?, ?, ?)`,
      [itemId, req.user.user_id, item.seller_id, msgTrim]
    );

    run(
      `INSERT INTO notifications (user_id, title, message, link)
       VALUES (?, ?, ?, ?)`,
      [
        item.seller_id,
        'New Student Inquiry',
        `${req.user.full_name} asked about "${item.item_name}": "${msgTrim.slice(0, 80)}"`,
        `/item.html?id=${itemId}`
      ]
    );

    res.status(201).json({
      message: 'Your inquiry has been sent to the seller!',
      inquiry_id: result.lastInsertRowid
    });
  } catch (err) {
    console.error('Create inquiry error:', err);
    res.status(500).json({ error: 'Failed to send inquiry.' });
  }
});

router.get('/', requireAuth, (req, res) => {
  try {
    const rows = all(
      `SELECT q.*, i.item_name,
              s.full_name AS sender_name, s.usn AS sender_usn, s.email AS sender_email,
              r.full_name AS receiver_name, r.usn AS receiver_usn
       FROM inquiries q
       JOIN items i ON q.item_id = i.item_id
       JOIN users s ON q.sender_id = s.user_id
       JOIN users r ON q.receiver_id = r.user_id
       WHERE q.sender_id = ? OR q.receiver_id = ?
       ORDER BY q.created_at DESC`,
      [req.user.user_id, req.user.user_id]
    );
    res.json({ inquiries: rows });
  } catch (err) {
    console.error('Get inquiries error:', err);
    res.status(500).json({ error: 'Failed to load inquiries.' });
  }
});

router.post('/report', requireAuth, (req, res) => {
  try {
    const { item_id, reason } = req.body || {};
    const itemId = Number(item_id);
    const reasonTrim = String(reason || '').trim();

    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({ error: 'Valid item_id is required.' });
    }
    if (!reasonTrim || reasonTrim.length < 5) {
      return res.status(400).json({ error: 'Please describe the reason for reporting (at least 5 characters).' });
    }

    const item = get("SELECT item_id, item_name FROM items WHERE item_id = ? AND availability_status != 'Removed'", [
      itemId
    ]);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    run(
      `INSERT INTO reports (reporter_id, item_id, reason, status)
       VALUES (?, ?, ?, 'Pending')`,
      [req.user.user_id, itemId, reasonTrim]
    );

    res.status(201).json({ message: 'Report submitted. Our campus admin team will review it.' });
  } catch (err) {
    console.error('Report item error:', err);
    res.status(500).json({ error: 'Failed to submit report.' });
  }
});

module.exports = router;
