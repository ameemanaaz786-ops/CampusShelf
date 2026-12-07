# Campushelf — Engineering Academic Asset & Gear Exchange Platform

**"Share Resources. Save Money. Build Together."**

Campushelf is a full-stack, peer-to-peer engineering campus marketplace built with **HTML5, Tailwind CSS, Vanilla JavaScript, Node.js, Express.js, and SQLite**. Students can buy, sell, rent, reserve, donate, and exchange academic essentials within their college campus.

---

## Features Implemented

- **Authentication & Security**: Student registration (with unique USN & College Email), login by Email or USN, `bcryptjs` password hashing, JWT session management, password visibility toggle, and Forgot/Reset password flow.
- **Homepage**: Dynamic sections loaded from SQLite (Recently Added, Popular Engineering Essentials, Free Donations, Items for Rent, Browse by Branch, How It Works, Why Choose Campushelf).
- **Explore Marketplace**: Full-text search, multi-criteria filters (category, branch, semester, listing type, free items, min/max price, condition, available only), and sorting (newest, oldest, price low-high, price high-low, popular).
- **Sell / Edit Listing**: Multi-image upload (`multer` with file type & 5MB size validation), draft saving, edit/delete/toggle availability for owners.
- **Reservation System**: Atomic SQLite transactions (`BEGIN IMMEDIATE ... COMMIT`) for reservation approval that locks the item as `Reserved`, auto-rejects competing pending requests, and marks items `Unavailable` upon handover.
- **Student Dashboard & Reservations**: Live database stats, incoming request approvals/rejections, handover confirmation, inquiries, wishlist, and profile management.
- **Admin Dashboard**: Platform statistics, user search & suspension/activation, listing moderation, reservation records, report resolution, category management, and activity logs.

---

## Setup & Installation

1. **Prerequisites**: Install **Node.js (v22.5+ or v24/v26 LTS)** (uses Node's built-in `node:sqlite` module — no C++ build tools required).
2. **Install dependencies**:
   ```bash
   npm install
   ```

---

## Database Initialization

Initialize the SQLite database (`campushelf.db`) and seed default categories, admin account, and sample engineering items:

```bash
npm run init-db
npm run seed
```

*(Note: `server.js` also automatically initializes the database and seeds sample items on first startup if the database is empty.)*

### Demo Accounts
- **Admin**: `admin@campushelf.edu` / `Admin@123`
- **Student 1**: `arjun@campushelf.edu` (or USN `1CS22CS014`) / `Student@123`
- **Student 2**: `priya@campushelf.edu` (or USN `1CS22EC042`) / `Student@123`

---

## Running Locally

Start the Express server:
```bash
npm start
```
Open your browser at: **http://localhost:3000**

### Run Automated End-to-End Tests
Verify all 9 core scenarios against SQLite:
```bash
npm test
```

---

## Deployment Instructions

1. **Environment Variables**:
   - `PORT`: Port to listen on (default `3000`).
   - `JWT_SECRET`: Strong random secret key for signing JWT tokens.
   - `DB_PATH`: Persistent path for `campushelf.db` (e.g., `/data/campushelf.db` on a mounted persistent volume).
2. **Deploying to Render / Railway / VPS**:
   - Push the project to GitHub.
   - Set Build Command: `npm install`
   - Set Start Command: `npm start`
   - Attach a persistent disk for `DB_PATH` and `public/uploads` so SQLite records and uploaded images persist across restarts.
