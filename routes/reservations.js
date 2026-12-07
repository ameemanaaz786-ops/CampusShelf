const express = require('express');
const { all, get, run, transaction } = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function parseImageUrls(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

router.post('/', requireAuth, (req, res) => {
  try {
    const { item_id, note } = req.body || {};
    const itemId = Number(item_id);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({ error: 'Valid item_id is required.' });
    }

    const item = get("SELECT * FROM items WHERE item_id = ? AND availability_status != 'Removed'", [itemId]);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (item.seller_id === req.user.user_id) {
      return res.status(400).json({ error: 'You cannot reserve your own listing.' });
    }
    if (item.availability_status !== 'Available') {
      return res.status(400).json({ error: `This item is currently ${item.availability_status} and cannot be reserved.` });
    }

    const existing = get(
      `SELECT reservation_id, status FROM reservations
       WHERE item_id = ? AND buyer_id = ? AND status IN ('Pending', 'Approved')`,
      [itemId, req.user.user_id]
    );
    if (existing) {
      return res.status(409).json({
        error: `You already have a ${existing.status.toLowerCase()} reservation for this item.`
      });
    }

    const result = run(
      `INSERT INTO reservations (item_id, buyer_id, seller_id, note, status)
       VALUES (?, ?, ?, ?, 'Pending')`,
      [itemId, req.user.user_id, item.seller_id, String(note || '').trim()]
    );

    run(
      `INSERT INTO notifications (user_id, title, message, link)
       VALUES (?, ?, ?, ?)`,
      [
        item.seller_id,
        'New Reservation Request',
        `${req.user.full_name} (${req.user.usn}) requested to reserve "${item.item_name}".`,
        '/dashboard.html?tab=incoming'
      ]
    );

    const reservation = get('SELECT * FROM reservations WHERE reservation_id = ?', [result.lastInsertRowid]);
    res.status(201).json({
      message: 'Reservation request sent! The seller has been notified.',
      reservation
    });
  } catch (err) {
    console.error('Create reservation error:', err);
    res.status(500).json({ error: 'Failed to create reservation request.' });
  }
});

router.get('/my', requireAuth, (req, res) => {
  try {
    const { status } = req.query;
    const where = ['r.buyer_id = ?'];
    const params = [req.user.user_id];

    if (status && status !== 'All') {
      where.push('r.status = ?');
      params.push(status);
    }

    const rows = all(
      `SELECT r.*,
              i.item_name, i.image_urls, i.price, i.rental_price, i.listing_type, i.pickup_location, i.availability_status,
              s.full_name AS seller_name, s.usn AS seller_usn, s.branch AS seller_branch, s.semester AS seller_semester,
              s.email AS seller_email, s.phone AS seller_phone, i.contact_info AS item_contact_info
       FROM reservations r
       JOIN items i ON r.item_id = i.item_id
       JOIN users s ON r.seller_id = s.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY r.reservation_date DESC, r.reservation_id DESC`,
      params
    );

    const formatted = rows.map((row) => {
      const canSeeContact = row.status === 'Approved' || row.status === 'Handed Over';
      return {
        ...row,
        image_urls: parseImageUrls(row.image_urls),
        seller_email: canSeeContact ? row.seller_email : null,
        seller_phone: canSeeContact ? (row.item_contact_info || row.seller_phone) : null
      };
    });

    res.json({ reservations: formatted });
  } catch (err) {
    console.error('My reservations error:', err);
    res.status(500).json({ error: 'Failed to load your reservations.' });
  }
});

router.get('/incoming', requireAuth, (req, res) => {
  try {
    const rows = all(
      `SELECT r.*,
              i.item_name, i.image_urls, i.price, i.rental_price, i.listing_type, i.pickup_location, i.availability_status,
              b.full_name AS buyer_name, b.usn AS buyer_usn, b.branch AS buyer_branch, b.semester AS buyer_semester,
              b.email AS buyer_email, b.phone AS buyer_phone
       FROM reservations r
       JOIN items i ON r.item_id = i.item_id
       JOIN users b ON r.buyer_id = b.user_id
       WHERE r.seller_id = ?
       ORDER BY r.reservation_date DESC, r.reservation_id DESC`,
      [req.user.user_id]
    );

    res.json({
      reservations: rows.map((row) => ({
        ...row,
        image_urls: parseImageUrls(row.image_urls)
      }))
    });
  } catch (err) {
    console.error('Incoming reservations error:', err);
    res.status(500).json({ error: 'Failed to load incoming reservation requests.' });
  }
});

router.patch('/:id/approve', requireAuth, (req, res) => {
  try {
    const resId = Number(req.params.id);

    const outcome = transaction(() => {
      const reservation = get('SELECT * FROM reservations WHERE reservation_id = ?', [resId]);
      if (!reservation) {
        return { error: 'Reservation not found.', status: 404 };
      }
      if (reservation.seller_id !== req.user.user_id) {
        return { error: 'Only the seller can approve this reservation.', status: 403 };
      }
      if (reservation.status !== 'Pending') {
        return { error: `Cannot approve a reservation that is already ${reservation.status}.`, status: 400 };
      }

      const item = get('SELECT * FROM items WHERE item_id = ?', [reservation.item_id]);
      if (!item || item.availability_status !== 'Available') {
        return { error: 'This item is no longer available for reservation.', status: 409 };
      }

      // Approve this reservation and mark item Reserved
      run(
        "UPDATE reservations SET status = 'Approved', updated_at = CURRENT_TIMESTAMP WHERE reservation_id = ?",
        [resId]
      );
      run("UPDATE items SET availability_status = 'Reserved' WHERE item_id = ?", [item.item_id]);

      // Reject other pending reservations for the same item
      const otherPending = all(
        "SELECT reservation_id, buyer_id FROM reservations WHERE item_id = ? AND reservation_id != ? AND status = 'Pending'",
        [item.item_id, resId]
      );
      for (const other of otherPending) {
        run(
          "UPDATE reservations SET status = 'Rejected', updated_at = CURRENT_TIMESTAMP WHERE reservation_id = ?",
          [other.reservation_id]
        );
        run(
          `INSERT INTO notifications (user_id, title, message, link)
           VALUES (?, ?, ?, ?)`,
          [
            other.buyer_id,
            'Reservation Update',
            `Your request for "${item.item_name}" was declined because another student's request was approved.`,
            '/reservations.html'
          ]
        );
      }

      // Notify approved buyer
      run(
        `INSERT INTO notifications (user_id, title, message, link)
         VALUES (?, ?, ?, ?)`,
        [
          reservation.buyer_id,
          'Reservation Approved!',
          `Your reservation for "${item.item_name}" was approved by ${req.user.full_name}. Pickup at: ${item.pickup_location}.`,
          '/reservations.html'
        ]
      );

      return { success: true };
    });

    if (outcome.error) {
      return res.status(outcome.status).json({ error: outcome.error });
    }
    res.json({ message: 'Reservation approved! Item is now reserved and other pending requests were closed.' });
  } catch (err) {
    console.error('Approve reservation error:', err);
    res.status(500).json({ error: 'Failed to approve reservation.' });
  }
});

router.patch('/:id/reject', requireAuth, (req, res) => {
  try {
    const resId = Number(req.params.id);
    const reservation = get(
      `SELECT r.*, i.item_name FROM reservations r
       JOIN items i ON r.item_id = i.item_id
       WHERE r.reservation_id = ?`,
      [resId]
    );
    if (!reservation) {
      return res.status(404).json({ error: 'Reservation not found.' });
    }
    if (reservation.seller_id !== req.user.user_id) {
      return res.status(403).json({ error: 'Only the seller can reject this reservation.' });
    }
    if (reservation.status !== 'Pending') {
      return res.status(400).json({ error: `Cannot reject a ${reservation.status} reservation.` });
    }

    run("UPDATE reservations SET status = 'Rejected', updated_at = CURRENT_TIMESTAMP WHERE reservation_id = ?", [
      resId
    ]);

    run(
      `INSERT INTO notifications (user_id, title, message, link)
       VALUES (?, ?, ?, ?)`,
      [
        reservation.buyer_id,
        'Reservation Declined',
        `Your reservation request for "${reservation.item_name}" was declined by the seller.`,
        '/reservations.html'
      ]
    );

    res.json({ message: 'Reservation request rejected.' });
  } catch (err) {
    console.error('Reject reservation error:', err);
    res.status(500).json({ error: 'Failed to reject reservation.' });
  }
});

router.patch('/:id/cancel', requireAuth, (req, res) => {
  try {
    const resId = Number(req.params.id);
    const outcome = transaction(() => {
      const reservation = get(
        `SELECT r.*, i.item_name FROM reservations r
         JOIN items i ON r.item_id = i.item_id
         WHERE r.reservation_id = ?`,
        [resId]
      );
      if (!reservation) {
        return { error: 'Reservation not found.', status: 404 };
      }
      if (reservation.buyer_id !== req.user.user_id) {
        return { error: 'Only the buyer can cancel this reservation.', status: 403 };
      }
      if (!['Pending', 'Approved'].includes(reservation.status)) {
        return { error: `Cannot cancel a reservation that is ${reservation.status}.`, status: 400 };
      }

      const wasApproved = reservation.status === 'Approved';
      run("UPDATE reservations SET status = 'Cancelled', updated_at = CURRENT_TIMESTAMP WHERE reservation_id = ?", [
        resId
      ]);

      if (wasApproved) {
        run("UPDATE items SET availability_status = 'Available' WHERE item_id = ?", [reservation.item_id]);
      }

      run(
        `INSERT INTO notifications (user_id, title, message, link)
         VALUES (?, ?, ?, ?)`,
        [
          reservation.seller_id,
          'Reservation Cancelled',
          `${req.user.full_name} cancelled their reservation for "${reservation.item_name}".`,
          '/dashboard.html?tab=incoming'
        ]
      );

      return { success: true };
    });

    if (outcome.error) {
      return res.status(outcome.status).json({ error: outcome.error });
    }
    res.json({ message: 'Reservation cancelled successfully.' });
  } catch (err) {
    console.error('Cancel reservation error:', err);
    res.status(500).json({ error: 'Failed to cancel reservation.' });
  }
});

router.patch('/:id/handover', requireAuth, (req, res) => {
  try {
    const resId = Number(req.params.id);
    const outcome = transaction(() => {
      const reservation = get(
        `SELECT r.*, i.item_name FROM reservations r
         JOIN items i ON r.item_id = i.item_id
         WHERE r.reservation_id = ?`,
        [resId]
      );
      if (!reservation) {
        return { error: 'Reservation not found.', status: 404 };
      }

      const isSeller = reservation.seller_id === req.user.user_id;
      const isBuyer = reservation.buyer_id === req.user.user_id;
      if (!isSeller && !isBuyer) {
        return { error: 'You are not authorized to update this handover.', status: 403 };
      }

      if (!['Approved', 'Handed Over'].includes(reservation.status)) {
        return { error: 'Only an approved reservation can be handed over.', status: 400 };
      }

      if (isSeller) {
        run(
          "UPDATE reservations SET status = 'Handed Over', seller_confirmed = 1, updated_at = CURRENT_TIMESTAMP WHERE reservation_id = ?",
          [resId]
        );
        run("UPDATE items SET availability_status = 'Unavailable' WHERE item_id = ?", [reservation.item_id]);

        run(
          `INSERT INTO notifications (user_id, title, message, link)
           VALUES (?, ?, ?, ?)`,
          [
            reservation.buyer_id,
            'Item Handed Over',
            `"${reservation.item_name}" has been marked as handed over by the seller. Please confirm receipt in My Reservations.`,
            '/reservations.html'
          ]
        );
        return { message: 'Item marked as handed over! Listing is now unavailable.' };
      }

      // Buyer confirms handover
      run(
        "UPDATE reservations SET buyer_confirmed = 1, status = 'Handed Over', updated_at = CURRENT_TIMESTAMP WHERE reservation_id = ?",
        [resId]
      );
      run("UPDATE items SET availability_status = 'Unavailable' WHERE item_id = ?", [reservation.item_id]);
      run(
        `INSERT INTO notifications (user_id, title, message, link)
         VALUES (?, ?, ?, ?)`,
        [
          reservation.seller_id,
          'Handover Confirmed by Buyer',
          `${req.user.full_name} confirmed receiving "${reservation.item_name}".`,
          '/dashboard.html?tab=sales'
        ]
      );
      return { message: 'Item handover confirmed! Thank you for using Campus Shelf.' };
    });

    if (outcome.error) {
      return res.status(outcome.status).json({ error: outcome.error });
    }
    res.json({ message: outcome.message });
  } catch (err) {
    console.error('Handover error:', err);
    res.status(500).json({ error: 'Failed to update handover status.' });
  }
});

module.exports = router;
