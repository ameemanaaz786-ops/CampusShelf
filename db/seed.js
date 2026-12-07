const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const { get, run } = require('./database');
const { initializeDatabase } = require('./init');

function createSampleSvg(filename, title, subtitle, bgHex, accentHex, symbol) {
  const dir = path.join(__dirname, '..', 'public', 'assets', 'samples');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bgHex}"/>
      <stop offset="100%" stop-color="#0F2942"/>
    </linearGradient>
  </defs>
  <rect width="640" height="420" fill="url(#g)" rx="16"/>
  <circle cx="520" cy="90" r="110" fill="${accentHex}" opacity="0.14"/>
  <circle cx="110" cy="340" r="90" fill="${accentHex}" opacity="0.12"/>
  <rect x="48" y="48" width="544" height="324" rx="18" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.16)"/>
  <text x="320" y="175" text-anchor="middle" font-size="68" fill="${accentHex}" font-family="Segoe UI, Arial, sans-serif">${symbol}</text>
  <text x="320" y="252" text-anchor="middle" font-size="26" font-weight="700" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif">${title}</text>
  <text x="320" y="290" text-anchor="middle" font-size="16" fill="#CBD5E1" font-family="Segoe UI, Arial, sans-serif">${subtitle}</text>
</svg>`;
  fs.writeFileSync(path.join(dir, filename), svg, 'utf8');
  return `/assets/samples/${filename}`;
}

function seedIfEmpty() {
  const itemCount = get('SELECT COUNT(*) AS count FROM items').count;
  if (itemCount > 0) return;

  const hash = bcrypt.hashSync('Student@123', 10);

  let student1 = get("SELECT user_id FROM users WHERE email = 'arjun@campushelf.edu'");
  if (!student1) {
    const r1 = run(
      `INSERT INTO users (full_name, usn, email, password_hash, phone, branch, semester, role, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'student', 'active')`,
      ['Arjun Mehta', '1CS22CS014', 'arjun@campushelf.edu', hash, '9876543210', 'CSE', 5]
    );
    student1 = { user_id: r1.lastInsertRowid };
  }

  let student2 = get("SELECT user_id FROM users WHERE email = 'priya@campushelf.edu'");
  if (!student2) {
    const r2 = run(
      `INSERT INTO users (full_name, usn, email, password_hash, phone, branch, semester, role, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'student', 'active')`,
      ['Priya Nair', '1CS22EC042', 'priya@campushelf.edu', hash, '9876501234', 'ECE', 4]
    );
    student2 = { user_id: r2.lastInsertRowid };
  }

  const imgCalc = createSampleSvg('calc.svg', 'Casio fx-991EX', 'Scientific Calculator', '#163A5F', '#14B8A6', 'fx');
  const imgDrafter = createSampleSvg('drafter.svg', 'Omega Mini Drafter', 'Engineering Drawing', '#1E3A5F', '#38BDF8', '∠');
  const imgArduino = createSampleSvg('arduino.svg', 'Arduino & Breadboard Kit', 'Electronic Components', '#0F3443', '#2DD4BF', '⚡');
  const imgApron = createSampleSvg('apron.svg', 'Cotton Lab Apron', 'Size M / L • Clean', '#1E293B', '#5EEAD4', '🥼');
  const imgBook = createSampleSvg('book.svg', 'Cormen CLRS Algorithms', '3rd Edition Textbook', '#172554', '#2DD4BF', '📘');
  const imgSheets = createSampleSvg('sheets.svg', 'A2 Drawing Sheets Pack', 'Free Donation • 18 Sheets', '#134E4A', '#99F6E4', '📐');
  const imgMulti = createSampleSvg('multimeter.svg', 'Digital Multimeter', 'Lab Equipment Rental', '#1E3A8A', '#34D399', 'Ω');
  const imgRef = createSampleSvg('refbook.svg', 'Sedra & Smith Microelectronics', 'Reference Book Exchange', '#0F2942', '#38BDF8', '📚');

  const sampleItems = [
    {
      seller_id: student1.user_id,
      item_name: 'Casio fx-991EX ClassWiz Scientific Calculator',
      description: 'Lightly used for 2 semesters. All solar & battery functions work perfectly. Includes protective slide cover.',
      image_urls: JSON.stringify([imgCalc]),
      category: 'Scientific Calculators',
      branch: 'CSE',
      semester: 2,
      condition: 'Like New',
      listing_type: 'For Sale',
      price: 750,
      rental_price: 0,
      exchange_preference: '',
      contact_info: '9876543210',
      pickup_location: 'CSE Block Ground Floor Lobby',
      views: 42
    },
    {
      seller_id: student2.user_id,
      item_name: 'Omega Mini Drafter with Carrying Case',
      description: 'Sturdy metal-arm mini drafter for 1st-year Engineering Graphics. Smooth scale rotation and clamp.',
      image_urls: JSON.stringify([imgDrafter]),
      category: 'Mini Drafters',
      branch: 'ME',
      semester: 1,
      condition: 'Good',
      listing_type: 'For Rent',
      price: 120,
      rental_price: 120,
      exchange_preference: '',
      contact_info: '9876501234',
      pickup_location: 'Mechanical Drawing Hall',
      views: 31
    },
    {
      seller_id: student2.user_id,
      item_name: 'Arduino Uno + 830-Point Breadboard + Jumper Kit',
      description: 'Complete prototyping bundle with USB cable, 40+ jumper wires, LEDs, and 220-ohm resistors.',
      image_urls: JSON.stringify([imgArduino]),
      category: 'Breadboards',
      branch: 'ECE',
      semester: 3,
      condition: 'Like New',
      listing_type: 'For Sale',
      price: 550,
      rental_price: 0,
      exchange_preference: '',
      contact_info: '9876501234',
      pickup_location: 'ECE Lab Corridor, 2nd Floor',
      views: 58
    },
    {
      seller_id: student1.user_id,
      item_name: 'White Cotton Engineering Lab Apron (Size L)',
      description: 'Washed and ironed, used only for Chemistry & Workshop labs in 1st semester.',
      image_urls: JSON.stringify([imgApron]),
      category: 'Lab Aprons',
      branch: 'CSE',
      semester: 1,
      condition: 'Good',
      listing_type: 'Free Donation',
      price: 0,
      rental_price: 0,
      exchange_preference: '',
      contact_info: '9876543210',
      pickup_location: 'Central Library Entrance',
      views: 27
    },
    {
      seller_id: student1.user_id,
      item_name: 'Introduction to Algorithms (CLRS 3rd Edition)',
      description: 'Clean pages, no torn sheets. Great for DAA & placement prep.',
      image_urls: JSON.stringify([imgBook]),
      category: 'Textbooks',
      branch: 'CSE',
      semester: 4,
      condition: 'Good',
      listing_type: 'For Sale',
      price: 420,
      rental_price: 0,
      exchange_preference: '',
      contact_info: '9876543210',
      pickup_location: 'Campus Cafeteria',
      views: 64
    },
    {
      seller_id: student2.user_id,
      item_name: 'A2 Engineering Drawing Sheets (18 Sheets + Tube)',
      description: 'Leftover uncreased A2 sheets with protective plastic roll tube. Free for 1st-year juniors!',
      image_urls: JSON.stringify([imgSheets]),
      category: 'Engineering Drawing Sheets',
      branch: 'CE',
      semester: 1,
      condition: 'New',
      listing_type: 'Free Donation',
      price: 0,
      rental_price: 0,
      exchange_preference: '',
      contact_info: '9876501234',
      pickup_location: 'Main Gate Student Kiosk',
      views: 19
    },
    {
      seller_id: student2.user_id,
      item_name: 'UNI-T Digital Multimeter (Rent per Semester)',
      description: 'Accurate voltage, current, and continuity tester with probes. Ideal for mini-projects.',
      image_urls: JSON.stringify([imgMulti]),
      category: 'Lab Equipment',
      branch: 'EEE',
      semester: 3,
      condition: 'Like New',
      listing_type: 'For Rent',
      price: 150,
      rental_price: 150,
      exchange_preference: '',
      contact_info: '9876501234',
      pickup_location: 'EEE Department Notice Board',
      views: 35
    },
    {
      seller_id: student1.user_id,
      item_name: 'Microelectronic Circuits by Sedra & Smith',
      description: 'Looking to exchange for Operating Systems Concepts (Silberschatz) or Computer Networks.',
      image_urls: JSON.stringify([imgRef]),
      category: 'Reference Books',
      branch: 'ECE',
      semester: 4,
      condition: 'Good',
      listing_type: 'Exchange',
      price: 0,
      rental_price: 0,
      exchange_preference: 'Operating Systems (Silberschatz) or DBMS book',
      contact_info: '9876543210',
      pickup_location: 'Central Library Reading Room',
      views: 24
    }
  ];

  for (const item of sampleItems) {
    run(
      `INSERT INTO items (
        seller_id, item_name, description, image_urls, category, branch, semester,
        condition, listing_type, price, rental_price, exchange_preference,
        contact_info, pickup_location, availability_status, views
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available', ?)`,
      [
        item.seller_id,
        item.item_name,
        item.description,
        item.image_urls,
        item.category,
        item.branch,
        item.semester,
        item.condition,
        item.listing_type,
        item.price,
        item.rental_price,
        item.exchange_preference,
        item.contact_info,
        item.pickup_location,
        item.views
      ]
    );
  }
}

if (require.main === module) {
  initializeDatabase();
  seedIfEmpty();
  console.log('Campushelf sample data seeded.');
}

module.exports = { seedIfEmpty };
