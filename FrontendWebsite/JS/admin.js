import { API_BASE_URL } from './config.js';
import { requireAuthenticatedPage } from './session.js';

await requireAuthenticatedPage({
  allowUser: false,
  unauthorizedRedirectTo: '/home.html',
});

function authHeaders() {
  return {
    Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
    'Content-Type': 'application/json',
  };
}

// ─────────────────────────────────────────
// Error banner
// ─────────────────────────────────────────
function showError(msg) {
  const banner = document.getElementById('error-banner');
  banner.textContent = msg;
  banner.classList.remove('hidden');
  setTimeout(() => banner.classList.add('hidden'), 4000);
}

// ─────────────────────────────────────────
// Section switching
// ─────────────────────────────────────────
const sections = ['dashboard', 'users', 'bookings', 'transactions'];

function showSection(name) {
  sections.forEach((s) => {
    document
      .getElementById(`section-${s}`)
      .classList.toggle('hidden', s !== name);
    document.getElementById(`nav-${s}`).classList.toggle('active', s === name);
  });

  if (name === 'dashboard') loadDashboard();
  if (name === 'users') loadUsers(1);
  if (name === 'bookings') loadBookings(1);
  if (name === 'transactions') loadTransactions(1);
}

document.querySelectorAll('.nav-link').forEach((link) => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    showSection(link.dataset.section);
  });
});

// ─────────────────────────────────────────
// Logout
// ─────────────────────────────────────────
function performLogout() {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  window.location.href = './index.html';
}

document.querySelectorAll('[data-admin-logout]').forEach((button) => {
  button.addEventListener('click', performLogout);
});

// ─────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────
function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatAmount(num) {
  if (num == null) return '—';
  return '₱' + Number(num).toFixed(2);
}

function truncateId(id) {
  return id ? '...' + String(id).slice(-8) : '—';
}

function formatSourceType(sourceType) {
  if (sourceType === 'friend') return 'Friend';
  if (sourceType === 'venue') return 'Venue';
  return '—';
}

// Escapes any value before it's interpolated into innerHTML, so a user-supplied
// name/note/email etc. can never be rendered as live HTML.
function escapeHtml(value) {
  if (value == null) return '';
  return String(value).replace(
    /[&<>"']/g,
    (ch) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[ch]
  );
}

const BADGE_CLASS = {
  pending: 'badge-pending',
  confirmed: 'badge-confirmed',
  completed: 'badge-completed',
  cancelled: 'badge-cancelled',
  failed: 'badge-failed',
};

function statusBadge(status) {
  if (!status) return '—';
  const cls = BADGE_CLASS[String(status).toLowerCase()] || 'badge-neutral';
  return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
}

function loadingRow(colspan, label) {
  return `<tr><td colspan="${colspan}"><div class="loading-row"><span class="spinner"></span>${escapeHtml(label)}</div></td></tr>`;
}

function renderPagination(containerId, pagination, onPage) {
  const el = document.getElementById(containerId);
  const { page, pages, total } = pagination;
  el.innerHTML = `
    <button id="${containerId}-prev" ${page <= 1 ? 'disabled' : ''}>Prev</button>
    <span>Page ${page} of ${pages} (${total} total)</span>
    <button id="${containerId}-next" ${page >= pages ? 'disabled' : ''}>Next</button>
  `;
  el.querySelector(`#${containerId}-prev`).addEventListener('click', () =>
    onPage(page - 1)
  );
  el.querySelector(`#${containerId}-next`).addEventListener('click', () =>
    onPage(page + 1)
  );
}

// ─────────────────────────────────────────
// Dashboard
// ─────────────────────────────────────────
async function loadDashboard() {
  const tbody = document.getElementById('dashboard-earnings-body');
  tbody.innerHTML = loadingRow(9, 'Loading platform earnings…');

  try {
    const res = await fetch(`${API_BASE_URL}/admin/dashboard/stats`, {
      headers: authHeaders(),
    });
    if (!res.ok) {
      if (res.status === 403) {
        showError('Access denied. You are not an admin.');
        return;
      }
      throw new Error('Failed to load dashboard');
    }
    const { data } = await res.json();

    document.getElementById('stat-active-bookings').textContent =
      data.activeBookings ?? '—';
    document.getElementById('stat-friend-revenue').textContent = formatAmount(
      data.friendRevenue
    );
    document.getElementById('stat-venue-revenue').textContent = formatAmount(
      data.venueRevenue
    );
    document.getElementById('stat-total-users').textContent =
      data.totalUsers ?? '—';
    document.getElementById('stat-pending').textContent =
      data.bookings?.pending ?? '—';
    document.getElementById('stat-confirmed').textContent =
      data.bookings?.confirmed ?? '—';
    document.getElementById('stat-completed').textContent =
      data.bookings?.completed ?? '—';
    document.getElementById('stat-cancelled').textContent =
      data.bookings?.cancelled ?? '—';

    if (
      !data.recentPlatformEarnings ||
      data.recentPlatformEarnings.length === 0
    ) {
      tbody.innerHTML =
        '<tr><td colspan="9">No platform earnings recorded yet.</td></tr>';
      return;
    }
    tbody.innerHTML = data.recentPlatformEarnings
      .map(
        (entry) => `
      <tr>
        <td>${escapeHtml(truncateId(entry._id))}</td>
        <td>${escapeHtml(entry.bookingActivity || truncateId(entry.bookingId))}</td>
        <td>${escapeHtml(formatSourceType(entry.sourceType))}</td>
        <td>${formatAmount(entry.grossAmount)}</td>
        <td>${formatAmount(entry.commissionAmount)}</td>
        <td>${formatAmount(entry.netAmount)}</td>
        <td>${escapeHtml(entry.recipient) || '—'}</td>
        <td>${statusBadge(entry.status)}</td>
        <td>${formatDate(entry.date)}</td>
      </tr>
    `
      )
      .join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML =
      '<tr><td colspan="9">Could not load platform earnings.</td></tr>';
    showError('Could not load dashboard data.');
  }
}

// ─────────────────────────────────────────
// Users
// ─────────────────────────────────────────
let usersSearchTimeout = null;

async function loadUsers(page = 1) {
  const search = document.getElementById('users-search').value.trim();
  const tbody = document.getElementById('users-table-body');
  tbody.innerHTML = loadingRow(5, 'Loading users…');

  try {
    const params = new URLSearchParams({ page, limit: 20, search });
    const res = await fetch(`${API_BASE_URL}/admin/users?${params}`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Failed to load users');
    const { data } = await res.json();

    if (!data.users || data.users.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5">No users found.</td></tr>';
    } else {
      tbody.innerHTML = data.users
        .map(
          (u) => `
        <tr>
          <td>${escapeHtml(u.fullName) || '—'}</td>
          <td>${escapeHtml(u.email) || '—'}</td>
          <td class="table-cell-bio">${u.bio ? escapeHtml(u.bio) : '<span class="table-cell-muted">—</span>'}</td>
          <td>${formatDate(u.createdAt)}</td>
          <td>
            <button class="btn-action" data-user-id="${escapeHtml(u._id)}">View</button>
          </td>
        </tr>
      `
        )
        .join('');
    }

    renderPagination('users-pagination', data.pagination, loadUsers);
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="5">Could not load users.</td></tr>';
    showError('Could not load users.');
  }
}

// Delegated click handler for "View" buttons in the users table
document.getElementById('users-table-body').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-user-id]');
  if (btn) viewUser(btn.dataset.userId);
});

async function viewUser(id) {
  const modal = document.getElementById('user-modal');
  const body = document.getElementById('user-modal-body');
  body.innerHTML = `<tr><td>${loadingRow(1, 'Loading…')}</td></tr>`;
  modal.classList.remove('hidden');

  try {
    const res = await fetch(`${API_BASE_URL}/admin/users/${id}`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Failed to load user');
    const { data } = await res.json();

    body.innerHTML = `
      <tr><th>Name</th><td>${escapeHtml(data.fullName) || '—'}</td></tr>
      <tr><th>Email</th><td>${escapeHtml(data.email) || '—'}</td></tr>
      <tr><th>Phone</th><td>${escapeHtml(data.phone) || '—'}</td></tr>
      <tr><th>Bio</th><td>${data.bio ? escapeHtml(data.bio) : '—'}</td></tr>
      <tr><th>Wallet balance</th><td>${formatAmount(data.walletBalance)}</td></tr>
      <tr><th>Joined</th><td>${formatDate(data.createdAt)}</td></tr>
    `;
  } catch (err) {
    body.innerHTML = '<tr><td>Could not load user details.</td></tr>';
    showError('Could not load user details.');
  }
}

function closeUserModal() {
  document.getElementById('user-modal').classList.add('hidden');
}

document
  .getElementById('user-modal-close')
  .addEventListener('click', closeUserModal);
document.getElementById('user-modal').addEventListener('click', (e) => {
  if (e.target.id === 'user-modal') closeUserModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeUserModal();
});

document.getElementById('users-search').addEventListener('input', () => {
  clearTimeout(usersSearchTimeout);
  usersSearchTimeout = setTimeout(() => loadUsers(1), 350);
});

// ─────────────────────────────────────────
// Bookings
// ─────────────────────────────────────────
async function loadBookings(page = 1) {
  const status = document.getElementById('bookings-status-filter').value;
  const tbody = document.getElementById('bookings-table-body');
  tbody.innerHTML = loadingRow(7, 'Loading bookings…');

  try {
    const params = new URLSearchParams({ page, limit: 20, status });
    const res = await fetch(`${API_BASE_URL}/admin/bookings?${params}`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Failed to load bookings');
    const { data } = await res.json();

    if (!data.bookings || data.bookings.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7">No bookings found.</td></tr>';
    } else {
      tbody.innerHTML = data.bookings
        .map(
          (b) => `
        <tr>
          <td>${escapeHtml(truncateId(b._id))}</td>
          <td>${escapeHtml(b.hirer) || '—'}</td>
          <td>${escapeHtml(b.friend) || '—'}</td>
          <td>${escapeHtml(b.activity) || '—'}</td>
          <td>${formatDate(b.date)}</td>
          <td>${statusBadge(b.status)}</td>
          <td>
            <button class="btn-action" data-booking-id="${escapeHtml(b._id)}">View</button>
          </td>
        </tr>
      `
        )
        .join('');
    }

    renderPagination('bookings-pagination', data.pagination, loadBookings);
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="7">Could not load bookings.</td></tr>';
    showError('Could not load bookings.');
  }
}

document
  .getElementById('bookings-table-body')
  .addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-booking-id]');
    if (btn) viewBooking(btn.dataset.bookingId);
  });

async function viewBooking(id) {
  const detailEl = document.getElementById('booking-detail');
  const tbody = document.getElementById('booking-detail-body');
  tbody.innerHTML = `<tr><td>${loadingRow(1, 'Loading…')}</td></tr>`;
  detailEl.classList.remove('hidden');
  detailEl.scrollIntoView({ behavior: 'smooth' });

  try {
    const res = await fetch(`${API_BASE_URL}/admin/bookings/${id}`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Failed to load booking');
    const { data: b } = await res.json();

    const hirer = b.requesterId
      ? `${escapeHtml(b.requesterId.fullName)} (${escapeHtml(b.requesterId.email)})`
      : '—';
    const friend = b.applicantId
      ? `${escapeHtml(b.applicantId.fullName)} (${escapeHtml(b.applicantId.email)})`
      : '—';

    tbody.innerHTML = `
      <tr><th>Booking ID</th><td>${escapeHtml(b._id)}</td></tr>
      <tr><th>Hirer</th><td>${hirer}</td></tr>
      <tr><th>Friend (applicant)</th><td>${friend}</td></tr>
      <tr><th>Activity</th><td>${escapeHtml(b.activity)}</td></tr>
      <tr><th>Date</th><td>${formatDate(b.date)}</td></tr>
      <tr><th>Duration</th><td>${escapeHtml(b.durationHours)} hour(s)</td></tr>
      <tr><th>Agreed amount</th><td>${formatAmount(b.agreedAmount)}</td></tr>
      <tr><th>Status</th><td>${statusBadge(b.status)}</td></tr>
      <tr><th>Payment status</th><td>${statusBadge(b.paymentStatus)}</td></tr>
      <tr><th>Notes</th><td>${escapeHtml(b.notes) || '—'}</td></tr>
      <tr><th>Created</th><td>${formatDate(b.createdAt)}</td></tr>
    `;
  } catch (err) {
    tbody.innerHTML = '<tr><td>Could not load booking details.</td></tr>';
    showError('Could not load booking details.');
  }
}

document
  .getElementById('close-booking-detail')
  .addEventListener('click', () => {
    document.getElementById('booking-detail').classList.add('hidden');
  });

document
  .getElementById('bookings-status-filter')
  .addEventListener('change', () => loadBookings(1));

// ─────────────────────────────────────────
// Transactions
// ─────────────────────────────────────────
async function loadTransactions(page = 1) {
  const type = document.getElementById('transactions-type-filter').value;
  const status = document.getElementById('transactions-status-filter').value;
  const tbody = document.getElementById('transactions-table-body');
  tbody.innerHTML = loadingRow(6, 'Loading transactions…');

  try {
    const params = new URLSearchParams({ page, limit: 20, type, status });
    const res = await fetch(`${API_BASE_URL}/admin/transactions?${params}`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Failed to load transactions');
    const { data } = await res.json();

    if (!data.transactions || data.transactions.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6">No transactions found.</td></tr>';
    } else {
      tbody.innerHTML = data.transactions
        .map(
          (t) => `
        <tr>
          <td>${escapeHtml(truncateId(t._id))}</td>
          <td>${escapeHtml(t.user) || '—'}</td>
          <td>${formatAmount(t.amount)}</td>
          <td>${escapeHtml(t.type) || '—'}</td>
          <td>${statusBadge(t.status)}</td>
          <td>${formatDate(t.date)}</td>
        </tr>
      `
        )
        .join('');
    }

    renderPagination(
      'transactions-pagination',
      data.pagination,
      loadTransactions
    );
  } catch (err) {
    console.error(err);
    tbody.innerHTML =
      '<tr><td colspan="6">Could not load transactions.</td></tr>';
    showError('Could not load transactions.');
  }
}

document
  .getElementById('transactions-type-filter')
  .addEventListener('change', () => loadTransactions(1));
document
  .getElementById('transactions-status-filter')
  .addEventListener('change', () => loadTransactions(1));

// ─────────────────────────────────────────
// Init: load dashboard on page open
// ─────────────────────────────────────────
loadDashboard();
