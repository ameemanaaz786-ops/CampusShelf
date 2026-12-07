const express = require('express');
const { all, get, run } = require('../db/database');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

const VALID_CONDITIONS = ['New', 'Like New', 'Good', 'Used'];
const VALID_LISTING_TYPES = ['For Sale', 'For Rent', 'Free Donation', 'Exchange'];

function parseItemRow(row, wishlistSet = new Set()) {
  if (!row) return null;
  let images = [];
  try {
    images = JSON.parse(row.image_urls || '[]');
  } catch {
    images = [];
  }
  return {
    ...row,
    image_urls: Array.isArray(images) ? images : [],
    in_wishlist: wishlistSet.has(row.item_id)
  };
}

router.get('/categories', (_req, res) => {
  try {
    const categories = all('SELECT * FROM categories ORDER BY category_id ASC');
    res.json({ categories });
  } catch (err) {
    console.error('Categories error:', err);
    res.status(500).json({ error: 'Failed to load categories.' });
  }
});

router.get('/my', requireAuth, (req, res) => {
  try {
    const rows = all(
      `SELECT i.*, u.full_name AS seller_name, u.branch AS seller_branch, u.semester AS seller_semester,
              (SELECT COUNT(*) FROM reservations r WHERE r.item_id = i.item_id AND r.status = 'Pending') AS pending_requests
       FROM items i
       JOIN users u ON i.seller_id = u.user_id
       WHERE i.seller_id = ? AND i.availability_status != 'Removed'
       ORDER BY i.created_at DESC`,
      [req.user.user_id]
    );
    res.json({ items: rows.map((r) => parseItemRow(r)) });
  } catch (err) {
    console.error('My items error:', err);
    res.status(500).json({ error: 'Failed to load your listings.' });
  }
});

router.get('/', optionalAuth, (req, res) => {
  try {
    const {
      q,
      category,
      branch,
      semester,
      listing_type,
      condition,
      min_price,
      max_price,
      free_only,
      available_only,
      sort = 'newest',
      limit = 50,
      offset = 0
    } = req.query;

    const where = ["i.availability_status NOT IN ('Draft', 'Removed')", "u.status = 'active'"];
    const params = [];

    if (q && String(q).trim()) {
      const term = `%${String(q).trim()}%`;
      where.push(
        '(i.item_name LIKE ? OR i.description LIKE ? OR i.category LIKE ? OR i.branch LIKE ? OR CAST(i.semester AS TEXT) LIKE ?)'
      );
      params.push(term, term, term, term, term);
    }

    if (category && category !== 'All') {
      where.push('i.category = ?');
      params.push(category);
    }

    if (branch && branch !== 'All') {
      where.push('i.branch = ?');
      params.push(branch);
    }

    if (semester && semester !== 'All') {
      where.push('i.semester = ?');
      params.push(Number(semester));
    }

    if (listing_type && listing_type !== 'All') {
      where.push('i.listing_type = ?');
      params.push(listing_type);
    }

    if (free_only === 'true' || free_only === '1') {
      where.push("i.listing_type = 'Free Donation'");
    }

    if (condition && condition !== 'All') {
      if (condition === 'new_group') {
        where.push("i.condition IN ('New', 'Like New')");
      } else if (condition === 'used_group') {
        where.push("i.condition IN ('Good', 'Used')");
      } else {
        where.push('i.condition = ?');
        params.push(condition);
      }
    }

    if (available_only === 'true' || available_only === '1') {
      where.push("i.availability_status = 'Available'");
    }

    if (min_price !== undefined && min_price !== '') {
      where.push('i.price >= ?');
      params.push(Number(min_price));
    }

    if (max_price !== undefined && max_price !== '') {
      where.push('i.price <= ?');
      params.push(Number(max_price));
    }

    let orderBy = 'i.created_at DESC, i.item_id DESC';
    if (sort === 'oldest') orderBy = 'i.created_at ASC, i.item_id ASC';
    else if (sort === 'price_asc') orderBy = 'i.price ASC, i.created_at DESC';
    else if (sort === 'price_desc') orderBy = 'i.price DESC, i.created_at DESC';
    else if (sort === 'popular') orderBy = 'i.views DESC, i.created_at DESC';

    const lim = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const off = Math.max(Number(offset) || 0, 0);

    const sql = `
      SELECT i.*, u.full_name AS seller_name, u.usn AS seller_usn, u.branch AS seller_branch, u.semester AS seller_semester, u.profile_image AS seller_profile_image
      FROM items i
      JOIN users u ON i.seller_id = u.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `;

    const rows = all(sql, [...params, lim, off]);

    let wishlistSet = new Set();
    if (req.user) {
      const wl = all('SELECT item_id FROM wishlist WHERE user_id = ?', [req.user.user_id]);
      wishlistSet = new Set(wl.map((w) => w.item_id));
    }

    res.json({ items: rows.map((r) => parseItemRow(r, wishlistSet)) });
  } catch (err) {
    console.error('List items error:', err);
    res.status(500).json({ error: 'Failed to load marketplace items.' });
  }
});

router.get('/:id', optionalAuth, (req, res) => {
  try {
    const itemId = Number(req.params.id);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({ error: 'Invalid item ID.' });
    }

    const row = get(
      `SELECT i.*, u.full_name AS seller_name, u.usn AS seller_usn, u.email AS seller_email,
              u.phone AS seller_phone, u.branch AS seller_branch, u.semester AS seller_semester,
              u.profile_image AS seller_profile_image
       FROM items i
       JOIN users u ON i.seller_id = u.user_id
       WHERE i.item_id = ? AND i.availability_status != 'Removed'`,
      [itemId]
    );

    if (!row) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    // Drafts are only visible to owner or admin
    if (row.availability_status === 'Draft') {
      if (!req.user || (req.user.user_id !== row.seller_id && req.user.role !== 'admin')) {
        return res.status(404).json({ error: 'Item not found.' });
      }
    }

    // Increment view count
    run('UPDATE items SET views = views + 1 WHERE item_id = ?', [itemId]);
    row.views += 1;

    let inWishlist = false;
    let userReservation = null;
    if (req.user) {
      const wl = get('SELECT wishlist_id FROM wishlist WHERE user_id = ? AND item_id = ?', [
        req.user.user_id,
        itemId
      ]);
      inWishlist = !!wl;

      userReservation = get(
        `SELECT * FROM reservations
         WHERE item_id = ? AND buyer_id = ? AND status NOT IN ('Cancelled', 'Rejected')
         ORDER BY reservation_id DESC LIMIT 1`,
        [itemId, req.user.user_id]
      );
    }

    const isOwnerOrAdmin = req.user && (req.user.user_id === row.seller_id || req.user.role === 'admin');
    const isApprovedBuyer =
      userReservation && (userReservation.status === 'Approved' || userReservation.status === 'Handed Over');

    // Protect sensitive contact details for unauthenticated users
    const safeItem = parseItemRow(row);
    safeItem.in_wishlist = inWishlist;
    safeItem.user_reservation = userReservation || null;
    if (!req.user) {
      safeItem.seller_email = null;
      safeItem.seller_phone = null;
      safeItem.contact_info = null;
    } else if (!isOwnerOrAdmin && !isApprovedBuyer) {
      // Show email only after approval or inquiry, keep seller name/branch/semester visible
      safeItem.seller_phone = row.contact_info ? row.contact_info : 'Available upon reservation approval';
    }

    res.json({ item: safeItem });
  } catch (err) {
    console.error('Get item error:', err);
    res.status(500).json({ error: 'Failed to load item details.' });
  }
});

router.post('/', requireAuth, upload.array('images', 5), (req, res) => {
  try {
    const {
      item_name,
      description,
      category,
      branch,
      semester,
      condition,
      listing_type,
      price,
      rental_price,
      exchange_preference,
      contact_info,
      pickup_location,
      status
    } = req.body || {};

    const nameTrim = String(item_name || '').trim();
    const descTrim = String(description || '').trim();
    const catTrim = String(category || '').trim();
    const branchTrim = String(branch || '').trim();
    const semNum = Number(semester);
    const condTrim = String(condition || '').trim();
    const typeTrim = String(listing_type || '').trim();
    const pickupTrim = String(pickup_location || '').trim();

    if (!nameTrim || nameTrim.length < 2) {
      return res.status(400).json({ error: 'Item Name is required.' });
    }
    if (!descTrim || descTrim.length < 5) {
      return res.status(400).json({ error: 'Item Description is required (at least 5 characters).' });
    }
    if (!catTrim) {
      return res.status(400).json({ error: 'Category is required.' });
    }
    if (!branchTrim) {
      return res.status(400).json({ error: 'Engineering Branch is required.' });
    }
    if (!Number.isInteger(semNum) || semNum < 1 || semNum > 8) {
      return res.status(400).json({ error: 'Semester must be between 1 and 8.' });
    }
    if (!VALID_CONDITIONS.includes(condTrim)) {
      return res.status(400).json({ error: 'Invalid Item Condition.' });
    }
    if (!VALID_LISTING_TYPES.includes(typeTrim)) {
      return res.status(400).json({ error: 'Invalid Listing Type.' });
    }
    if (!pickupTrim) {
      return res.status(400).json({ error: 'Campus Pickup Location is required.' });
    }

    let finalPrice = Number(price) || 0;
    let finalRentalPrice = Number(rental_price) || 0;
    if (typeTrim === 'Free Donation') {
      finalPrice = 0;
      finalRentalPrice = 0;
    } else if (typeTrim === 'For Rent') {
      finalPrice = finalRentalPrice > 0 ? finalRentalPrice : finalPrice;
    }

    if (finalPrice < 0 || finalRentalPrice < 0) {
      return res.status(400).json({ error: 'Price cannot be negative.' });
    }

    const uploadedUrls = (req.files || []).map((f) => `/uploads/${f.filename}`);
    const availabilityStatus = status === 'Draft' ? 'Draft' : 'Available';

    const result = run(
      `INSERT INTO items (
        seller_id, item_name, description, image_urls, category, branch, semester,
        condition, listing_type, price, rental_price, exchange_preference,
        contact_info, pickup_location, availability_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.user_id,
        nameTrim,
        descTrim,
        JSON.stringify(uploadedUrls),
        catTrim,
        branchTrim,
        semNum,
        condTrim,
        typeTrim,
        finalPrice,
        finalRentalPrice,
        String(exchange_preference || '').trim(),
        String(contact_info || req.user.phone || req.user.email).trim(),
        pickupTrim,
        availabilityStatus
      ]
    );

    const created = get('SELECT * FROM items WHERE item_id = ?', [result.lastInsertRowid]);
    res.status(201).json({
      message: availabilityStatus === 'Draft' ? 'Listing saved as draft.' : 'Listing published successfully!',
      item: parseItemRow(created)
    });
  } catch (err) {
    console.error('Create item error:', err);
    res.status(500).json({ error: err.message || 'Failed to create listing.' });
  }
});

router.put('/:id', requireAuth, upload.array('images', 5), (req, res) => {
  try {
    const itemId = Number(req.params.id);
    const existing = get("SELECT * FROM items WHERE item_id = ? AND availability_status != 'Removed'", [itemId]);
    if (!existing) {
      return res.status(404).json({ error: 'Listing not found.' });
    }
    if (existing.seller_id !== req.user.user_id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You are not authorized to edit this listing.' });
    }

    const {
      item_name,
      description,
      category,
      branch,
      semester,
      condition,
      listing_type,
      price,
      rental_price,
      exchange_preference,
      contact_info,
      pickup_location,
      availability_status,
      existing_images
    } = req.body || {};

    let currentImages = [];
    if (existing_images !== undefined) {
      try {
        currentImages = Array.isArray(existing_images) ? existing_images : JSON.parse(existing_images);
      } catch {
        currentImages = [];
      }
    } else {
      try {
        currentImages = JSON.parse(existing.image_urls || '[]');
      } catch {
        currentImages = [];
      }
    }

    const newImages = (req.files || []).map((f) => `/uploads/${f.filename}`);
    const mergedImages = [...currentImages, ...newImages].slice(0, 5);

    const nextType = listing_type ? String(listing_type).trim() : existing.listing_type;
    let nextPrice = price !== undefined ? Number(price) || 0 : existing.price;
    let nextRental = rental_price !== undefined ? Number(rental_price) || 0 : existing.rental_price;
    if (nextType === 'Free Donation') {
      nextPrice = 0;
      nextRental = 0;
    }

    const allowedStatuses = ['Available', 'Unavailable', 'Draft'];
    const nextStatus =
      availability_status && allowedStatuses.includes(availability_status)
        ? availability_status
        : existing.availability_status;

    run(
      `UPDATE items SET
        item_name = ?, description = ?, image_urls = ?, category = ?, branch = ?,
        semester = ?, condition = ?, listing_type = ?, price = ?, rental_price = ?,
        exchange_preference = ?, contact_info = ?, pickup_location = ?, availability_status = ?
       WHERE item_id = ?`,
      [
        item_name ? String(item_name).trim() : existing.item_name,
        description ? String(description).trim() : existing.description,
        JSON.stringify(mergedImages),
        category ? String(category).trim() : existing.category,
        branch ? String(branch).trim() : existing.branch,
        semester ? Number(semester) : existing.semester,
        condition && VALID_CONDITIONS.includes(condition) ? condition : existing.condition,
        VALID_LISTING_TYPES.includes(nextType) ? nextType : existing.listing_type,
        nextPrice,
        nextRental,
        exchange_preference !== undefined ? String(exchange_preference).trim() : existing.exchange_preference,
        contact_info !== undefined ? String(contact_info).trim() : existing.contact_info,
        pickup_location ? String(pickup_location).trim() : existing.pickup_location,
        nextStatus,
        itemId
      ]
    );

    const updated = get('SELECT * FROM items WHERE item_id = ?', [itemId]);
    res.json({ message: 'Listing updated successfully.', item: parseItemRow(updated) });
  } catch (err) {
    console.error('Update item error:', err);
    res.status(500).json({ error: 'Failed to update listing.' });
  }
});

router.patch('/:id/status', requireAuth, (req, res) => {
  try {
    const itemId = Number(req.params.id);
    const { availability_status } = req.body || {};
    const existing = get("SELECT * FROM items WHERE item_id = ? AND availability_status != 'Removed'", [itemId]);
    if (!existing) {
      return res.status(404).json({ error: 'Listing not found.' });
    }
    if (existing.seller_id !== req.user.user_id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You are not authorized to modify this listing.' });
    }
    if (!['Available', 'Unavailable', 'Draft'].includes(availability_status)) {
      return res.status(400).json({ error: 'Invalid availability status.' });
    }
    run('UPDATE items SET availability_status = ? WHERE item_id = ?', [availability_status, itemId]);
    res.json({ message: `Listing marked as ${availability_status}.`, availability_status });
  } catch (err) {
    console.error('Status update error:', err);
    res.status(500).json({ error: 'Failed to update listing status.' });
  }
});

router.delete('/:id', requireAuth, (req, res) => {
  try {
    const itemId = Number(req.params.id);
    const existing = get("SELECT * FROM items WHERE item_id = ? AND availability_status != 'Removed'", [itemId]);
    if (!existing) {
      return res.status(404).json({ error: 'Listing not found.' });
    }
    if (existing.seller_id !== req.user.user_id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You are not authorized to delete this listing.' });
    }
    run('DELETE FROM items WHERE item_id = ?', [itemId]);
    res.json({ message: 'Listing deleted successfully.' });
  } catch (err) {
    console.error('Delete item error:', err);
    res.status(500).json({ error: 'Failed to delete listing.' });
  }
});

module.exports = router;
