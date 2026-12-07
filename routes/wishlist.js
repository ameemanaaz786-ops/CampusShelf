const express = require('express');
const { all, get, run } = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  try {
    const rows = all(
      `SELECT w.wishlist_id, w.created_at AS saved_at,
              i.*, u.full_name AS seller_name, u.branch AS seller_branch, u.semester AS seller_semester
       FROM wishlist w
       JOIN items i ON w.item_id = i.item_id
       JOIN users u ON i.seller_id = u.user_id
       WHERE w.user_id = ? AND i.availability_status != 'Removed'
       ORDER BY w.created_at DESC`,
      [req.user.user_id]
    );
    const items = rows.map((r) => {
      let imgs = [];
      try {
        imgs = JSON.parse(r.image_urls || '[]');
      } catch {
        imgs = [];
      }
      return { ...r, image_urls: Array.isArray(imgs) ? imgs : [], in_wishlist: true };
    });
    res.json({ items });
  } catch (err) {
    console.error('Get wishlist error:', err);
    res.status(500).json({ error: 'Failed to load wishlist.' });
  }
});

router.post('/:itemId', requireAuth, (req, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const item = get("SELECT item_id FROM items WHERE item_id = ? AND availability_status != 'Removed'", [itemId]);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    run('INSERT OR IGNORE INTO wishlist (user_id, item_id) VALUES (?, ?)', [req.user.user_id, itemId]);
    res.json({ message: 'Added to wishlist.', in_wishlist: true });
  } catch (err) {
    console.error('Add wishlist error:', err);
    res.status(500).json({ error: 'Failed to add to wishlist.' });
  }
});

router.delete('/:itemId', requireAuth, (req, res) => {
  try {
    const itemId = Number(req.params.itemId);
    run('DELETE FROM wishlist WHERE user_id = ? AND item_id = ?', [req.user.user_id, itemId]);
    res.json({ message: 'Removed from wishlist.', in_wishlist: false });
  } catch (err) {
    console.error('Remove wishlist error:', err);
    res.status(500).json({ error: 'Failed to remove from wishlist.' });
  }
});

module.exports = router;
