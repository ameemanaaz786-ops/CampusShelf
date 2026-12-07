const express = require('express');
const { all, get, run } = require('../db/database');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get('/stats', (_req, res) => {
  try {
    const total_students = get("SELECT COUNT(*) AS c FROM users WHERE role = 'student'").c;
    const total_listings = get("SELECT COUNT(*) AS c FROM items WHERE availability_status != 'Removed'").c;
    const available_items = get("SELECT COUNT(*) AS c FROM items WHERE availability_status = 'Available'").c;
    const reserved_items = get("SELECT COUNT(*) AS c FROM items WHERE availability_status = 'Reserved'").c;
    const completed_exchanges = get("SELECT COUNT(*) AS c FROM reservations WHERE status = 'Handed Over'").c;
    const pending_reports = get("SELECT COUNT(*) AS c FROM reports WHERE status = 'Pending'").c;

    res.json({
      stats: {
        total_students,
        total_listings,
        available_items,
        reserved_items,
        completed_exchanges,
        pending_reports
      }
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    res.status(500).json({ error: 'Failed to load admin statistics.' });
  }
});

router.get('/users', (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    let sql = `SELECT user_id, full_name, usn, email, phone, branch, semester, role, status, created_at
               FROM users`;
    const params = [];
    if (q) {
      const term = `%${q}%`;
      sql += ' WHERE full_name LIKE ? OR usn LIKE ? OR email LIKE ? OR branch LIKE ?';
      params.push(term, term, term, term);
    }
    sql += ' ORDER BY created_at DESC';
    const users = all(sql, params);
    res.json({ users });
  } catch (err) {
    console.error('Admin users error:', err);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

router.patch('/users/:id/status', (req, res) => {
  try {
    const userId = Number(req.params.id);
    const { status } = req.body || {};
    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Status must be active or suspended.' });
    }
    const target = get('SELECT user_id, role FROM users WHERE user_id = ?', [userId]);
    if (!target) {
      return res.status(404).json({ error: 'User not found.' });
    }
    if (target.role === 'admin') {
      return res.status(400).json({ error: 'Cannot suspend an administrator account.' });
    }
    run('UPDATE users SET status = ? WHERE user_id = ?', [status, userId]);
    res.json({ message: `User account ${status === 'suspended' ? 'suspended' : 'activated'}.` });
  } catch (err) {
    console.error('Admin user status error:', err);
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

router.get('/items', (_req, res) => {
  try {
    const items = all(
      `SELECT i.*, u.full_name AS seller_name, u.usn AS seller_usn
       FROM items i
       JOIN users u ON i.seller_id = u.user_id
       WHERE i.availability_status != 'Removed'
       ORDER BY i.created_at DESC`
    );
    res.json({
      items: items.map((i) => ({
        ...i,
        image_urls: (() => {
          try {
            return JSON.parse(i.image_urls || '[]');
          } catch {
            return [];
          }
        })()
      }))
    });
  } catch (err) {
    console.error('Admin items error:', err);
    res.status(500).json({ error: 'Failed to load listings.' });
  }
});

router.delete('/items/:id', (req, res) => {
  try {
    const itemId = Number(req.params.id);
    const item = get('SELECT item_id, seller_id, item_name FROM items WHERE item_id = ?', [itemId]);
    if (!item) {
      return res.status(404).json({ error: 'Listing not found.' });
    }
    run("UPDATE items SET availability_status = 'Removed' WHERE item_id = ?", [itemId]);
    run(
      `INSERT INTO notifications (user_id, title, message, link)
       VALUES (?, ?, ?, ?)`,
      [
        item.seller_id,
        'Listing Removed by Admin',
        `Your listing "${item.item_name}" was removed by an administrator for policy compliance.`,
        '/dashboard.html'
      ]
    );
    res.json({ message: 'Listing removed.' });
  } catch (err) {
    console.error('Admin remove item error:', err);
    res.status(500).json({ error: 'Failed to remove listing.' });
  }
});

router.get('/reservations', (_req, res) => {
  try {
    const reservations = all(
      `SELECT r.*, i.item_name, i.price, i.listing_type,
              b.full_name AS buyer_name, b.usn AS buyer_usn,
              s.full_name AS seller_name, s.usn AS seller_usn
       FROM reservations r
       JOIN items i ON r.item_id = i.item_id
       JOIN users b ON r.buyer_id = b.user_id
       JOIN users s ON r.seller_id = s.user_id
       ORDER BY r.reservation_date DESC`
    );
    res.json({ reservations });
  } catch (err) {
    console.error('Admin reservations error:', err);
    res.status(500).json({ error: 'Failed to load reservations.' });
  }
});

router.get('/reports', (_req, res) => {
  try {
    const reports = all(
      `SELECT rp.*, i.item_name, i.availability_status, i.seller_id,
              u.full_name AS reporter_name, u.usn AS reporter_usn,
              s.full_name AS seller_name
       FROM reports rp
       JOIN items i ON rp.item_id = i.item_id
       JOIN users u ON rp.reporter_id = u.user_id
       JOIN users s ON i.seller_id = s.user_id
       ORDER BY rp.created_at DESC`
    );
    res.json({ reports });
  } catch (err) {
    console.error('Admin reports error:', err);
    res.status(500).json({ error: 'Failed to load reports.' });
  }
});

router.patch('/reports/:id', (req, res) => {
  try {
    const reportId = Number(req.params.id);
    const { status, remove_item } = req.body || {};
    if (!['Pending', 'Reviewed', 'Resolved', 'Dismissed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid report status.' });
    }
    const report = get('SELECT * FROM reports WHERE report_id = ?', [reportId]);
    if (!report) {
      return res.status(404).json({ error: 'Report not found.' });
    }
    run('UPDATE reports SET status = ? WHERE report_id = ?', [status, reportId]);
    if (remove_item) {
      run("UPDATE items SET availability_status = 'Removed' WHERE item_id = ?", [report.item_id]);
    }
    res.json({ message: 'Report updated successfully.' });
  } catch (err) {
    console.error('Admin report update error:', err);
    res.status(500).json({ error: 'Failed to update report.' });
  }
});

router.post('/categories', (req, res) => {
  try {
    const name = String((req.body && req.body.name) || '').trim();
    const icon = String((req.body && req.body.icon) || 'tag').trim();
    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const existing = get('SELECT category_id FROM categories WHERE LOWER(name) = ?', [name.toLowerCase()]);
    if (existing) {
      return res.status(409).json({ error: 'Category already exists.' });
    }
    const result = run('INSERT INTO categories (name, icon) VALUES (?, ?)', [name, icon]);
    res.status(201).json({ message: 'Category added.', category_id: result.lastInsertRowid });
  } catch (err) {
    console.error('Admin add category error:', err);
    res.status(500).json({ error: 'Failed to add category.' });
  }
});

router.delete('/categories/:id', (req, res) => {
  try {
    const catId = Number(req.params.id);
    run('DELETE FROM categories WHERE category_id = ?', [catId]);
    res.json({ message: 'Category deleted.' });
  } catch (err) {
    console.error('Admin delete category error:', err);
    res.status(500).json({ error: 'Failed to delete category.' });
  }
});

router.get('/activity', (_req, res) => {
  try {
    const recentItems = all(
      `SELECT item_id, item_name, listing_type, availability_status, created_at
       FROM items ORDER BY created_at DESC LIMIT 10`
    );
    const recentReservations = all(
      `SELECT r.reservation_id, r.status, r.reservation_date, i.item_name, b.full_name AS buyer_name
       FROM reservations r
       JOIN items i ON r.item_id = i.item_id
       JOIN users b ON r.buyer_id = b.user_id
       ORDER BY r.reservation_date DESC LIMIT 10`
    );
    res.json({ recent_items: recentItems, recent_reservations: recentReservations });
  } catch (err) {
    console.error('Admin activity error:', err);
    res.status(500).json({ error: 'Failed to load platform activity.' });
  }
});

module.exports = router;
