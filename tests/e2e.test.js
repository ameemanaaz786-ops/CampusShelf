const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const testDbPath = path.join(__dirname, 'test-campushelf.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

process.env.DB_PATH = testDbPath;
process.env.SKIP_SEED = '1';

const app = require('../server');

async function runTests() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function req(url, options = {}) {
    const res = await fetch(`${baseUrl}${url}`, options);
    const data = await res.json();
    return { status: res.status, data };
  }

  try {
    console.log('Running Campushelf E2E Tests against SQLite...');

    // Scenario 1: Student A registers and logs in
    const regA = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'Student A',
        usn: '1CS22CS101',
        email: 'studenta@campushelf.edu',
        password: 'Password123',
        confirm_password: 'Password123',
        branch: 'CSE',
        semester: 5,
        phone: '9876500001'
      })
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.token);

    const loginA = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: '1CS22CS101', password: 'Password123' })
    });
    assert.equal(loginA.status, 200);
    const tokenA = loginA.data.token;
    console.log('✓ Scenario 1: Student A registered and logged in');

    // Scenario 2: Student A uploads an unused scientific calculator for sale (with real image upload)
    const fd = new FormData();
    fd.append('item_name', 'Casio fx-991EX Scientific Calculator');
    fd.append('description', 'Unused scientific calculator in mint box condition.');
    fd.append('category', 'Scientific Calculators');
    fd.append('branch', 'CSE');
    fd.append('semester', '2');
    fd.append('condition', 'New');
    fd.append('listing_type', 'For Sale');
    fd.append('price', '850');
    fd.append('pickup_location', 'CSE Block Lobby');
    fd.append('contact_info', '9876500001');
    const tinyPng = new Blob([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')], { type: 'image/png' });
    fd.append('images', tinyPng, 'calc.png');

    const createItem = await req('/api/items', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: fd
    });
    assert.equal(createItem.status, 201);
    const itemId = createItem.data.item.item_id;
    assert.equal(createItem.data.item.image_urls.length, 1);
    console.log('✓ Scenario 2: Student A uploaded scientific calculator with image');

    // Register Student B and Student C
    const regB = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'Student B',
        usn: '1CS22EC202',
        email: 'studentb@campushelf.edu',
        password: 'Password123',
        confirm_password: 'Password123',
        branch: 'ECE',
        semester: 4
      })
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.data.token;

    const regC = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'Student C',
        usn: '1CS22ME303',
        email: 'studentc@campushelf.edu',
        password: 'Password123',
        confirm_password: 'Password123',
        branch: 'ME',
        semester: 3
      })
    });
    assert.equal(regC.status, 201);
    const tokenC = regC.data.token;

    // Scenario 3: Student B searches for a scientific calculator
    const searchRes = await req('/api/items?q=scientific+calculator', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.equal(searchRes.status, 200);
    assert.ok(searchRes.data.items.some((i) => i.item_id === itemId));
    console.log('✓ Scenario 3: Student B searched and found scientific calculator');

    // Scenario 4: Student B opens the listing and reserves the calculator
    const detailB = await req(`/api/items/${itemId}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.equal(detailB.status, 200);
    assert.equal(detailB.data.item.item_name, 'Casio fx-991EX Scientific Calculator');

    const reserveB = await req('/api/reservations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenB}`
      },
      body: JSON.stringify({ item_id: itemId, note: 'Can pick up tomorrow at 1 PM' })
    });
    assert.equal(reserveB.status, 201);
    const reservationId = reserveB.data.reservation.reservation_id;
    console.log('✓ Scenario 4: Student B reserved the calculator');

    // Scenario 5: Student A receives notification and approves the request
    const notifA = await req('/api/notifications', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(notifA.status, 200);
    assert.ok(notifA.data.unread_count >= 1);
    assert.ok(notifA.data.notifications.some((n) => n.message.includes('Casio fx-991EX')));

    const approveA = await req(`/api/reservations/${reservationId}/approve`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(approveA.status, 200);
    console.log('✓ Scenario 5: Student A received notification and approved reservation');

    // Scenario 6: Student B sees the approved reservation in their dashboard / reservations
    const myResB = await req('/api/reservations/my?status=Approved', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.equal(myResB.status, 200);
    assert.equal(myResB.data.reservations.length, 1);
    assert.equal(myResB.data.reservations[0].status, 'Approved');

    const dashB = await req('/api/users/dashboard', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.equal(dashB.status, 200);
    assert.equal(dashB.data.stats.reserved_by_student, 1);
    console.log('✓ Scenario 6: Student B sees approved reservation in dashboard & reservations');

    // Scenario 7: Student A marks the calculator as handed over
    const handoverA = await req(`/api/reservations/${reservationId}/handover`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(handoverA.status, 200);
    console.log('✓ Scenario 7: Student A marked calculator as handed over');

    // Scenario 8: Item status changes to Unavailable and cannot be reserved by another student
    const detailAfter = await req(`/api/items/${itemId}`, {
      headers: { Authorization: `Bearer ${tokenC}` }
    });
    assert.equal(detailAfter.data.item.availability_status, 'Unavailable');

    const reserveC = await req('/api/reservations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenC}`
      },
      body: JSON.stringify({ item_id: itemId })
    });
    assert.equal(reserveC.status, 400);
    console.log('✓ Scenario 8: Item is Unavailable and Student C cannot reserve it');

    // Scenario 9: Administrator views listing and reservation records
    const loginAdmin = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin@campushelf.edu', password: 'Admin@123' })
    });
    assert.equal(loginAdmin.status, 200);
    const adminToken = loginAdmin.data.token;

    const adminItems = await req('/api/admin/items', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminItems.status, 200);
    assert.ok(adminItems.data.items.some((i) => i.item_id === itemId));

    const adminRes = await req('/api/admin/reservations', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminRes.status, 200);
    assert.ok(adminRes.data.reservations.some((r) => r.reservation_id === reservationId && r.status === 'Handed Over'));
    console.log('✓ Scenario 9: Admin verified listing and Handed Over reservation records');

    console.log('\nALL 9 E2E TEST SCENARIOS PASSED SUCCESSFULLY!');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('E2E Test Failed:', err);
  process.exit(1);
});
