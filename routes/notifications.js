const express = require('express');
const { all, get, run } = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  try {
    const notifications = all(
      `SELECT * FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, notification_id DESC
       LIMIT 50`,
      [req.user.user_id]
    );
    const unreadRow = get(
      'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0',
      [req.user.user_id]
    );
    res.json({ notifications, unread_count: unreadRow ? unreadRow.count : 0 });
  } catch (err) {
    console.error('Get notifications error:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

router.patch('/:id/read', requireAuth, (req, res) => {
  try {
    const notifId = Number(req.params.id);
    run('UPDATE notifications SET is_read = 1 WHERE notification_id = ? AND user_id = ?', [
      notifId,
      req.user.user_id
    ]);
    res.json({ message: 'Notification marked as read.' });
  } catch (err) {
    console.error('Read notification error:', err);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

router.patch('/read-all', requireAuth, (req, res) => {
  try {
    run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.user_id]);
    res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    console.error('Read all notifications error:', err);
    res.status(500).json({ error: 'Failed to mark notifications as read.' });
  }
});

module.exports = router;
