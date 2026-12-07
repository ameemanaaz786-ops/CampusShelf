const bcrypt = require('bcryptjs');
const { exec, get, run } = require('./database');

const DEFAULT_CATEGORIES = [
  { name: 'Engineering Drawing Sheets', icon: 'drafting-compass' },
  { name: 'Mini Drafters', icon: 'ruler' },
  { name: 'Scientific Calculators', icon: 'calculator' },
  { name: 'Lab Aprons', icon: 'shirt' },
  { name: 'Breadboards', icon: 'cpu' },
  { name: 'Electronic Components', icon: 'zap' },
  { name: 'Textbooks', icon: 'book-open' },
  { name: 'Reference Books', icon: 'library' },
  { name: 'Lab Equipment', icon: 'microscope' },
  { name: 'Other Academic Materials', icon: 'package' }
];

function initializeDatabase() {
  exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      usn TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT,
      branch TEXT NOT NULL,
      semester INTEGER NOT NULL,
      profile_image TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      reset_token TEXT,
      reset_expires INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS categories (
      category_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      icon TEXT DEFAULT 'tag',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS items (
      item_id INTEGER PRIMARY KEY AUTOINCREMENT,
      seller_id INTEGER NOT NULL,
      item_name TEXT NOT NULL,
      description TEXT NOT NULL,
      image_urls TEXT NOT NULL DEFAULT '[]',
      category TEXT NOT NULL,
      branch TEXT NOT NULL,
      semester INTEGER NOT NULL,
      condition TEXT NOT NULL CHECK (condition IN ('New', 'Like New', 'Good', 'Used')),
      listing_type TEXT NOT NULL CHECK (listing_type IN ('For Sale', 'For Rent', 'Free Donation', 'Exchange')),
      price REAL NOT NULL DEFAULT 0,
      rental_price REAL DEFAULT 0,
      exchange_preference TEXT DEFAULT '',
      contact_info TEXT DEFAULT '',
      pickup_location TEXT NOT NULL,
      availability_status TEXT NOT NULL DEFAULT 'Available' CHECK (availability_status IN ('Available', 'Reserved', 'Unavailable', 'Handed Over', 'Draft', 'Removed')),
      views INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (seller_id) REFERENCES users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reservations (
      reservation_id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      buyer_id INTEGER NOT NULL,
      seller_id INTEGER NOT NULL,
      note TEXT DEFAULT '',
      reservation_date DATETIME DEFAULT CURRENT_TIMESTAMP,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled', 'Handed Over')),
      buyer_confirmed INTEGER NOT NULL DEFAULT 0,
      seller_confirmed INTEGER NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE,
      FOREIGN KEY (buyer_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (seller_id) REFERENCES users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wishlist (
      wishlist_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      item_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_id, item_id),
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT DEFAULT 'Notification',
      message TEXT NOT NULL,
      link TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS inquiries (
      inquiry_id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      message TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (receiver_id) REFERENCES users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reports (
      report_id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL,
      item_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Reviewed', 'Resolved', 'Dismissed')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (reporter_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_items_seller ON items(seller_id);
    CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
    CREATE INDEX IF NOT EXISTS idx_items_branch ON items(branch);
    CREATE INDEX IF NOT EXISTS idx_items_status ON items(availability_status);
    CREATE INDEX IF NOT EXISTS idx_reservations_item ON reservations(item_id);
    CREATE INDEX IF NOT EXISTS idx_reservations_buyer ON reservations(buyer_id);
    CREATE INDEX IF NOT EXISTS idx_reservations_seller ON reservations(seller_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
  `);

  for (const cat of DEFAULT_CATEGORIES) {
    run('INSERT OR IGNORE INTO categories (name, icon) VALUES (?, ?)', [cat.name, cat.icon]);
  }

  // Ensure default admin exists
  const adminEmail = 'admin@campushelf.edu';
  const existingAdmin = get('SELECT user_id FROM users WHERE email = ?', [adminEmail]);
  if (!existingAdmin) {
    const hash = bcrypt.hashSync('Admin@123', 10);
    run(
      `INSERT INTO users (full_name, usn, email, password_hash, phone, branch, semester, role, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'admin', 'active')`,
      ['Campushelf Administrator', 'ADMIN001', adminEmail, hash, '9000000000', 'CSE', 8]
    );
  }
}

if (require.main === module) {
  initializeDatabase();
  console.log('Campushelf SQLite database initialized successfully.');
}

module.exports = { initializeDatabase, DEFAULT_CATEGORIES };
