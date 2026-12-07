const Campushelf = (() => {
  const TOKEN_KEY = 'campushelf_token';
  const USER_KEY = 'campushelf_user';

  const BRANCHES = ['CSE', 'ISE', 'ECE', 'EEE', 'ME', 'CE', 'AIML', 'DS', 'BT', 'CH', 'AE', 'Other'];

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setAuth(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function updateStoredUser(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function logout(redirectTo = '/index.html') {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    window.location.href = redirectTo;
  }

  function requireLoginRedirect() {
    if (!getToken()) {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.href = `/auth.html?redirect=${next}`;
      return false;
    }
    return true;
  }

  async function apiFetch(url, options = {}) {
    const token = getToken();
    const headers = options.headers ? { ...options.headers } : {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, { ...options, headers });
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (res.status === 401 && token && !url.includes('/api/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }

    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type = 'success') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'fixed top-20 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none';
      document.body.appendChild(container);
    }
    const colors = {
      success: 'bg-teal-600 text-white',
      error: 'bg-red-600 text-white',
      info: 'bg-slate-800 text-white',
      warning: 'bg-amber-600 text-white'
    };
    const toast = document.createElement('div');
    toast.className = `toast-enter pointer-events-auto px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center justify-between gap-3 ${colors[type] || colors.info}`;
    toast.innerHTML = `<span>${escapeHtml(message)}</span><button class="opacity-80 hover:opacity-100 font-bold" onclick="this.parentElement.remove()">&times;</button>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 4200);
  }

  function formatPrice(item) {
    if (item.listing_type === 'Free Donation') return '<span class="text-teal-600 font-bold">FREE</span>';
    if (item.listing_type === 'Exchange') return '<span class="text-indigo-600 font-bold">EXCHANGE</span>';
    if (item.listing_type === 'For Rent') {
      const rp = Number(item.rental_price || item.price || 0);
      return `<span class="text-slate-900 font-bold">₹${rp.toLocaleString('en-IN')}</span><span class="text-xs text-slate-500 font-normal"> /sem</span>`;
    }
    return `<span class="text-slate-900 font-bold">₹${Number(item.price || 0).toLocaleString('en-IN')}</span>`;
  }

  function statusBadge(status) {
    const map = {
      Available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Reserved: 'bg-amber-50 text-amber-700 border-amber-200',
      Unavailable: 'bg-slate-100 text-slate-600 border-slate-200',
      'Handed Over': 'bg-teal-50 text-teal-700 border-teal-200',
      Draft: 'bg-purple-50 text-purple-700 border-purple-200',
      Pending: 'bg-amber-50 text-amber-700 border-amber-200',
      Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Rejected: 'bg-red-50 text-red-700 border-red-200',
      Cancelled: 'bg-slate-100 text-slate-600 border-slate-200'
    };
    const cls = map[status] || 'bg-slate-100 text-slate-700 border-slate-200';
    return `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}">${escapeHtml(status)}</span>`;
  }

  function listingTypeBadge(type) {
    const map = {
      'For Sale': 'bg-sky-600 text-white',
      'For Rent': 'bg-amber-500 text-white',
      'Free Donation': 'bg-teal-600 text-white',
      Exchange: 'bg-indigo-600 text-white'
    };
    return `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide shadow-sm ${map[type] || 'bg-slate-700 text-white'}">${escapeHtml(type)}</span>`;
  }

  function createItemCard(item, { onWishlistChange } = {}) {
    const imgSrc = (item.image_urls && item.image_urls.length > 0)
      ? item.image_urls[0]
      : '/assets/samples/calc.svg';

    const card = document.createElement('div');
    card.className = 'campus-card overflow-hidden flex flex-col justify-between';

    card.innerHTML = `
      <div>
        <div class="relative h-48 bg-slate-100 overflow-hidden group">
          <a href="/item.html?id=${item.item_id}" class="block w-full h-full">
            <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.item_name)}"
              class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              onerror="this.src='/assets/samples/calc.svg'">
          </a>
          <div class="absolute top-3 left-3 flex flex-wrap gap-1.5">
            ${listingTypeBadge(item.listing_type)}
          </div>
          <button type="button" data-wishlist-btn="${item.item_id}"
            title="${item.in_wishlist ? 'Remove from Wishlist' : 'Save to Wishlist'}"
            class="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 backdrop-blur shadow flex items-center justify-center transition hover:scale-110 ${item.in_wishlist ? 'text-rose-500' : 'text-slate-500 hover:text-rose-500'}">
            <svg class="w-5 h-5" fill="${item.in_wishlist ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/>
            </svg>
          </button>
        </div>

        <div class="p-4">
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="text-xs font-medium text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md">${escapeHtml(item.category)}</span>
            ${statusBadge(item.availability_status)}
          </div>

          <a href="/item.html?id=${item.item_id}" class="block font-bold text-slate-900 hover:text-teal-700 transition text-base mb-1 line-clamp-1">
            ${escapeHtml(item.item_name)}
          </a>

          <p class="text-xs text-slate-500 line-clamp-2 mb-3 min-h-[2rem]">${escapeHtml(item.description)}</p>

          <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 mb-3">
            <span class="px-2 py-0.5 bg-slate-100 rounded font-medium">${escapeHtml(item.branch)} • Sem ${escapeHtml(item.semester)}</span>
            <span class="px-2 py-0.5 bg-slate-100 rounded font-medium">${escapeHtml(item.condition)}</span>
          </div>
        </div>
      </div>

      <div class="px-4 pb-4 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
        <div>
          <div class="text-base leading-tight">${formatPrice(item)}</div>
          <div class="text-[11px] text-slate-500 truncate max-w-[130px]">by ${escapeHtml(item.seller_name || 'Student')}</div>
        </div>
        <a href="/item.html?id=${item.item_id}"
          class="btn-navy px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap">
          View Details
        </a>
      </div>
    `;

    const wlBtn = card.querySelector(`[data-wishlist-btn="${item.item_id}"]`);
    wlBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!getToken()) {
        showToast('Please log in to save items to your wishlist.', 'info');
        setTimeout(() => (window.location.href = '/auth.html'), 900);
        return;
      }
      const isSaved = wlBtn.classList.contains('text-rose-500');
      try {
        if (isSaved) {
          await apiFetch(`/api/wishlist/${item.item_id}`, { method: 'DELETE' });
          wlBtn.classList.remove('text-rose-500');
          wlBtn.classList.add('text-slate-500');
          wlBtn.querySelector('svg').setAttribute('fill', 'none');
          showToast('Removed from wishlist.', 'info');
          if (onWishlistChange) onWishlistChange(item.item_id, false);
        } else {
          await apiFetch(`/api/wishlist/${item.item_id}`, { method: 'POST' });
          wlBtn.classList.add('text-rose-500');
          wlBtn.classList.remove('text-slate-500');
          wlBtn.querySelector('svg').setAttribute('fill', 'currentColor');
          showToast('Saved to wishlist!', 'success');
          if (onWishlistChange) onWishlistChange(item.item_id, true);
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    return card;
  }

  function logoSvg() {
    return `
      <svg class="w-9 h-9" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="40" height="40" rx="10" fill="#0F2942"/>
        <path d="M9 13L20 8L31 13L20 18L9 13Z" fill="#14B8A6"/>
        <path d="M11 18V27C11 28.5 15 31 20 31C25 31 29 28.5 29 27V18" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M20 18V31" stroke="#5EEAD4" stroke-width="2" stroke-linecap="round"/>
      </svg>
    `;
  }

  async function loadNotificationsIntoDropdown() {
    const badge = document.getElementById('nav-notif-badge');
    const list = document.getElementById('nav-notif-list');
    if (!badge || !list || !getToken()) return;

    try {
      const data = await apiFetch('/api/notifications');
      const unread = data.unread_count || 0;
      if (unread > 0) {
        badge.textContent = unread > 9 ? '9+' : String(unread);
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }

      if (!data.notifications || data.notifications.length === 0) {
        list.innerHTML = '<div class="p-4 text-xs text-slate-500 text-center">No notifications yet.</div>';
        return;
      }

      list.innerHTML = data.notifications
        .slice(0, 8)
        .map(
          (n) => `
          <a href="${escapeHtml(n.link || '#')}" data-notif-id="${n.notification_id}"
            class="block px-4 py-3 border-b border-slate-100 hover:bg-slate-50 transition ${n.is_read ? 'opacity-70' : 'bg-teal-50/40'}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-slate-800">${escapeHtml(n.title || 'Update')}</span>
              ${!n.is_read ? '<span class="w-2 h-2 rounded-full bg-teal-500 shrink-0"></span>' : ''}
            </div>
            <p class="text-xs text-slate-600 mt-0.5">${escapeHtml(n.message)}</p>
          </a>
        `
        )
        .join('');

      list.querySelectorAll('[data-notif-id]').forEach((el) => {
        el.addEventListener('click', async () => {
          const id = el.getAttribute('data-notif-id');
          try {
            await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
          } catch (_) {}
        });
      });
    } catch (_) {}
  }

  function renderNavbar(active = '') {
    const header = document.getElementById('navbar-root');
    if (!header) return;
    const user = getUser();

    const navLink = (href, label, key) => {
      const isActive = active === key;
      return `<a href="${href}" class="px-3 py-2 rounded-lg text-sm font-medium transition ${
        isActive ? 'text-teal-600 bg-teal-50 font-semibold' : 'text-slate-700 hover:text-navy-800 hover:bg-slate-100'
      }">${label}</a>`;
    };

    header.innerHTML = `
      <nav class="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="flex items-center justify-between h-16">
            <div class="flex items-center gap-6">
              <a href="/index.html" class="flex items-center gap-2.5">
                ${logoSvg()}
                <div>
                  <span class="text-lg font-extrabold tracking-tight text-[#0F2942]">CAMPUS <span class="text-teal-600">SHELF</span></span>
                  <span class="hidden sm:block text-[10px] text-slate-500 -mt-1 font-medium">Share Resources. Save Money.</span>
                </div>
              </a>

              <div class="hidden lg:flex items-center gap-1">
                ${navLink('/index.html', 'Home', 'home')}
                ${navLink('/explore.html', 'Explore Items', 'explore')}
                ${navLink('/sell.html', 'Sell an Item', 'sell')}
                ${navLink('/reservations.html', 'My Reservations', 'reservations')}
                ${navLink('/index.html#how-it-works', 'How It Works', 'how')}
              </div>
            </div>

            <div class="flex items-center gap-2 sm:gap-3">
              ${
                user
                  ? `
                <a href="/wishlist.html" title="Saved Wishlist" class="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-rose-500 transition">
                  <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/>
                  </svg>
                </a>

                <div class="relative">
                  <button id="nav-notif-btn" type="button" title="Notifications" class="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/>
                    </svg>
                    <span id="nav-notif-badge" class="hidden absolute -top-0.5 -right-0.5 bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">0</span>
                  </button>
                  <div id="nav-notif-menu" class="hidden absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50">
                    <div class="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span class="text-xs font-bold text-slate-800">Notifications</span>
                      <button id="nav-mark-all-read" class="text-[11px] text-teal-600 hover:underline font-semibold">Mark all read</button>
                    </div>
                    <div id="nav-notif-list" class="max-h-72 overflow-y-auto"></div>
                  </div>
                </div>

                <div class="relative">
                  <button id="nav-profile-btn" type="button" class="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full border border-slate-200 hover:bg-slate-50 transition">
                    <div class="w-7 h-7 rounded-full bg-[#0F2942] text-white text-xs font-bold flex items-center justify-center overflow-hidden">
                      ${
                        user.profile_image
                          ? `<img src="${escapeHtml(user.profile_image)}" class="w-full h-full object-cover">`
                          : escapeHtml((user.full_name || 'U').charAt(0).toUpperCase())
                      }
                    </div>
                    <span class="hidden sm:inline text-xs font-semibold text-slate-800 max-w-[100px] truncate">${escapeHtml(user.full_name.split(' ')[0])}</span>
                    <svg class="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M19 9l-7 7-7-7"/></svg>
                  </button>
                  <div id="nav-profile-menu" class="hidden absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50">
                    <div class="px-4 py-2 border-b border-slate-100">
                      <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(user.full_name)}</div>
                      <div class="text-[11px] text-slate-500">${escapeHtml(user.usn)} • ${escapeHtml(user.branch)}</div>
                    </div>
                    <a href="/dashboard.html" class="block px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">Student Dashboard</a>
                    <a href="/reservations.html" class="block px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">My Reservations</a>
                    <a href="/wishlist.html" class="block px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">Saved Wishlist</a>
                    <a href="/profile.html" class="block px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">My Profile</a>
                    ${
                      user.role === 'admin'
                        ? '<a href="/admin.html" class="block px-4 py-2 text-xs font-bold text-teal-700 bg-teal-50/60 hover:bg-teal-50">Admin Dashboard</a>'
                        : ''
                    }
                    <div class="border-t border-slate-100 mt-1 pt-1">
                      <button id="nav-logout-btn" class="w-full text-left px-4 py-2 text-xs font-semibold text-red-600 hover:bg-red-50">Logout</button>
                    </div>
                  </div>
                </div>
              `
                  : `
                <a href="/auth.html" class="btn-navy px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold">Login / Register</a>
              `
              }

              <button id="mobile-menu-btn" type="button" class="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100">
                <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
                </svg>
              </button>
            </div>
          </div>

          <div id="mobile-menu" class="hidden lg:hidden pb-4 pt-2 border-t border-slate-100 space-y-1">
            <a href="/index.html" class="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">Home</a>
            <a href="/explore.html" class="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">Explore Items</a>
            <a href="/sell.html" class="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">Sell an Item</a>
            <a href="/reservations.html" class="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">My Reservations</a>
            <a href="/index.html#how-it-works" class="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">How It Works</a>
          </div>
        </div>
      </nav>
    `;

    const mobileBtn = document.getElementById('mobile-menu-btn');
    const mobileMenu = document.getElementById('mobile-menu');
    if (mobileBtn && mobileMenu) {
      mobileBtn.addEventListener('click', () => mobileMenu.classList.toggle('hidden'));
    }

    if (user) {
      const notifBtn = document.getElementById('nav-notif-btn');
      const notifMenu = document.getElementById('nav-notif-menu');
      const profileBtn = document.getElementById('nav-profile-btn');
      const profileMenu = document.getElementById('nav-profile-menu');
      const markAllBtn = document.getElementById('nav-mark-all-read');
      const logoutBtn = document.getElementById('nav-logout-btn');

      notifBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        notifMenu.classList.toggle('hidden');
        profileMenu?.classList.add('hidden');
      });

      profileBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        profileMenu.classList.toggle('hidden');
        notifMenu?.classList.add('hidden');
      });

      document.addEventListener('click', () => {
        notifMenu?.classList.add('hidden');
        profileMenu?.classList.add('hidden');
      });

      markAllBtn?.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          await apiFetch('/api/notifications/read-all', { method: 'PATCH' });
          loadNotificationsIntoDropdown();
        } catch (_) {}
      });

      logoutBtn?.addEventListener('click', () => logout('/index.html'));
      loadNotificationsIntoDropdown();
    }
  }

  function renderFooter() {
    const footer = document.getElementById('footer-root');
    if (!footer) return;
    footer.innerHTML = `
      <footer class="bg-[#0F2942] text-slate-300 mt-16">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div class="md:col-span-2">
            <div class="flex items-center gap-2.5 mb-3">
              ${logoSvg()}
              <span class="text-xl font-extrabold text-white">CAMPUS <span class="text-teal-400">SHELF</span></span>
            </div>
            <p class="text-sm text-slate-300 max-w-md mb-3">
              "Share Resources. Save Money. Build Together." — The peer-to-peer engineering campus marketplace to buy, sell, rent, reserve, donate, and exchange academic essentials.
            </p>
            <p class="text-xs text-slate-400">Campus Support: support@campushelf.edu • Student Union Block, Ground Floor</p>
          </div>

          <div>
            <h4 class="text-sm font-bold text-white uppercase tracking-wider mb-3">Marketplace</h4>
            <ul class="space-y-2 text-sm">
              <li><a href="/explore.html" class="hover:text-teal-400 transition">Explore All Items</a></li>
              <li><a href="/explore.html?free_only=true" class="hover:text-teal-400 transition">Free Donations</a></li>
              <li><a href="/explore.html?listing_type=For+Rent" class="hover:text-teal-400 transition">Items for Rent</a></li>
              <li><a href="/sell.html" class="hover:text-teal-400 transition">Sell or Donate Item</a></li>
            </ul>
          </div>

          <div>
            <h4 class="text-sm font-bold text-white uppercase tracking-wider mb-3">Student Portal</h4>
            <ul class="space-y-2 text-sm">
              <li><a href="/dashboard.html" class="hover:text-teal-400 transition">Student Dashboard</a></li>
              <li><a href="/reservations.html" class="hover:text-teal-400 transition">My Reservations</a></li>
              <li><a href="/wishlist.html" class="hover:text-teal-400 transition">Saved Wishlist</a></li>
              <li><a href="/auth.html" class="hover:text-teal-400 transition">Login / Register</a></li>
            </ul>
          </div>
        </div>
        <div class="border-t border-slate-800 py-4 text-center text-xs text-slate-400">
          &copy; ${new Date().getFullYear()} Campus Shelf • Engineering Academic Asset & Gear Exchange Platform
        </div>
      </footer>
    `;
  }

  return {
    BRANCHES,
    getToken,
    getUser,
    setAuth,
    updateStoredUser,
    logout,
    requireLoginRedirect,
    apiFetch,
    escapeHtml,
    showToast,
    formatPrice,
    statusBadge,
    listingTypeBadge,
    createItemCard,
    renderNavbar,
    renderFooter,
    loadNotificationsIntoDropdown
  };
})();
