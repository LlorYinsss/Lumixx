import { handleAPIError, bookingRequests, getUser, venues } from './api.js';
import { requireAuthenticatedPage } from './session.js';
import {
  displayLocation,
  escapeHTML,
  getFirstMedia,
  hydrateMedia,
  renderEmptyState,
  renderMediaShell,
  showError,
  showSuccess,
} from './ui.js';

await requireAuthenticatedPage({
  allowAdmin: false,
  unauthorizedRedirectTo: '/admin.html',
});

const STATUS_LABEL = {
  open: 'Open',
  assigned: 'Assigned',
  cancelled: 'Cancelled',
};

let requestsData = [];
let venueOptions = [];
let searchTerm = '';
let currentUser = getUser();

// id -> full request object, so a tile click can look up its full detail
const requestIndex = new Map();

function getRequestBadgeTone(status) {
  const toneMap = {
    open: 'info',
    assigned: 'success',
    cancelled: 'danger',
  };

  return toneMap[status] || 'info';
}

function renderVenueOptions() {
  return venueOptions
    .map(
      (venue) => `
    <option value="${venue._id}">${escapeHTML(venue.name)} - ${escapeHTML(displayLocation(venue.location))} - $${Number(venue.pricePerHour || 0).toFixed(2)}/hr</option>
  `
    )
    .join('');
}

async function loadBookingRequests() {
  try {
    const [res, venueRes] = await Promise.all([
      bookingRequests.getAll(),
      venues.getAll(),
    ]);
    if (venueRes.success) {
      venueOptions = venueRes.data;
      const venueSelect = document.querySelector('[name="venueId"]');
      if (venueSelect) {
        venueSelect.innerHTML = `<option value="">No venue yet</option>${renderVenueOptions()}`;
      }
    }
    if (res.success) {
      requestsData = res.data;
    }
  } catch (error) {
    console.error('Error loading booking requests:', error);
    handleAPIError(error);
    requestsData = [];
  }
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// ============ COMPACT TILE ============

function tileTemplate(item) {
  const durationLabel =
    item.durationHours === 1 ? '1 hr' : `${item.durationHours} hrs`;
  const applicantsCount = item.applicants ? item.applicants.length : 0;
  const venueMedia = getFirstMedia(item.venueId?.photos);
  const mediaMarkup = renderMediaShell({
    mediaPath: venueMedia.rawPath,
    alt: item.activity,
    shellClass: 'card-media',
    assetClass: 'card-media-asset',
    videoClass: 'card-media-asset',
    loadingLabel: 'Loading request media',
    fallbackTitle: item.activity,
    fallbackSubtitle: item.venueId?.name
      ? `Venue: ${item.venueId.name}`
      : 'No venue media yet',
    overlayHTML: `
      <span class="card-badge ui-badge ui-badge--${getRequestBadgeTone(item.status)}">${STATUS_LABEL[item.status] || item.status}</span>
      <span class="card-media-activity">${escapeHTML(item.activity)}</span>
    `,
  });

  return `
    <article class="card" data-id="${item._id}">
      ${mediaMarkup}
      <div class="card-body">
        <h3 class="card-title">${escapeHTML(item.activity)}</h3>
        <div class="card-meta">
          <div class="card-meta-row"><span>${formatDate(item.date)}</span> &middot; <span>${durationLabel}</span></div>
        </div>
        <div class="card-footer">
          <div class="card-spots">${applicantsCount} ${applicantsCount === 1 ? 'applicant' : 'applicants'}</div>
          <div class="card-price">
            <span class="amount">$${item.budget}</span>
            <span class="unit">per hour</span>
          </div>
        </div>
      </div>
    </article>
  `;
}

function getFilteredRequests() {
  if (!searchTerm) return requestsData;
  const term = searchTerm.toLowerCase();
  return requestsData.filter(
    (r) =>
      r.activity.toLowerCase().includes(term) ||
      r.description.toLowerCase().includes(term) ||
      (r.preferredLocation && r.preferredLocation.toLowerCase().includes(term))
  );
}

function loadingCardTemplate() {
  return `
    <article class="card card--loading" aria-hidden="true">
      <div class="card-media">
        <div class="card-skeleton card-skeleton--media"></div>
      </div>
      <div class="card-body">
        <div class="card-skeleton card-skeleton--title"></div>
        <div class="card-skeleton card-skeleton--line"></div>
        <div class="card-skeleton card-skeleton--line short"></div>
      </div>
    </article>
  `;
}

async function renderCards() {
  const grid = document.getElementById('cardGrid');
  if (!grid) return;

  grid.innerHTML = Array.from({ length: 6 }, loadingCardTemplate).join('');
  await loadBookingRequests();
  const visible = getFilteredRequests();

  requestIndex.clear();
  visible.forEach((item) => requestIndex.set(item._id, item));

  if (visible.length === 0) {
    grid.innerHTML = renderEmptyState({
      icon: 'booking',
      title: searchTerm
        ? 'No booking requests match your search'
        : 'No booking requests yet',
      message: searchTerm
        ? 'Try a different keyword, location, or activity to see more results.'
        : 'Post your first request to start finding people to play with.',
    });
    return;
  }

  grid.innerHTML = visible.map(tileTemplate).join('');
  hydrateMedia(grid);
}

// ============ DETAIL MODAL ============

function detailModalContent(item) {
  const requesterName = item.requesterId?.fullName || 'Unknown';
  const isMine = currentUser && item.requesterId?._id === currentUser.id;
  const hasApplied =
    currentUser &&
    item.applicants &&
    item.applicants.some((a) => a.applicantId === currentUser.id);

  let btnText = 'Apply';
  let btnDisabled = false;

  if (isMine) {
    btnText = 'Your Request';
    btnDisabled = true;
  } else if (hasApplied) {
    btnText = 'Applied';
    btnDisabled = true;
  } else if (item.status !== 'open') {
    btnText = STATUS_LABEL[item.status] || item.status;
    btnDisabled = true;
  }

  return `
    <div class="detail-block">
      <h3>${escapeHTML(item.activity)}</h3>
      <p>Posted by ${escapeHTML(requesterName)}</p>
      ${item.description ? `<p>${escapeHTML(item.description)}</p>` : ''}
      <p>${formatDate(item.date)} &middot; ${item.durationHours === 1 ? '1 hr' : `${item.durationHours} hrs`}</p>
      ${item.preferredLocation ? `<p>Location: ${escapeHTML(item.preferredLocation)}</p>` : ''}
      ${item.venueId ? `<p>Venue: ${escapeHTML(item.venueId.name || '')} (${item.venueStatus})</p>` : ''}
      <p><strong>$${item.budget} / hour</strong></p>
    </div>
    <div class="modal-actions">
      <button type="button" class="btn-primary" data-apply-id="${item._id}" ${btnDisabled ? 'disabled' : ''}>
        ${btnText}
      </button>
    </div>
  `;
}

function openDetailModal(item) {
  document.getElementById('detailModalTitle').textContent = item.activity;
  document.getElementById('detailModalBody').innerHTML =
    detailModalContent(item);
  document.getElementById('detailModalOverlay').classList.add('open');
}

function closeDetailModal() {
  document.getElementById('detailModalOverlay')?.classList.remove('open');
}

function initDetailModalChrome() {
  const overlay = document.getElementById('detailModalOverlay');
  const closeBtn = document.getElementById('detailModalClose');
  if (!overlay || !closeBtn) return;

  closeBtn.addEventListener('click', closeDetailModal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeDetailModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('open'))
      closeDetailModal();
  });
}

// Tile click -> open modal with full detail
document.addEventListener('click', (event) => {
  const cardEl = event.target.closest('#cardGrid .card');
  if (!cardEl) return;

  const item = requestIndex.get(cardEl.dataset.id);
  if (!item) return;

  openDetailModal(item);
});

// Apply button inside the modal
document.addEventListener('click', async (event) => {
  const requestId = event.target.dataset.applyId;
  if (!requestId) return;

  const buttonEl = event.target;

  try {
    buttonEl.disabled = true;
    buttonEl.textContent = 'Applying...';

    const res = await bookingRequests.apply(requestId);
    if (res.success) {
      buttonEl.textContent = 'Applied';
      await renderCards();
      showSuccess('Your application has been submitted.', {
        title: 'Application sent',
      });
    } else {
      buttonEl.disabled = false;
      buttonEl.textContent = 'Apply';
      showError(res?.message || 'Failed to apply.');
    }
  } catch (error) {
    buttonEl.disabled = false;
    buttonEl.textContent = 'Apply';
    showError(handleAPIError(error));
  }
});

// ============ POST REQUEST MODAL (unchanged) ============

async function createRequest(formData) {
  try {
    const payload = {
      activity: formData.get('activity').trim(),
      date: formData.get('date'),
      time: formData.get('time'),
      durationHours: Number(formData.get('duration')),
      budget: Number(formData.get('budget')),
      description: formData.get('description').trim(),
      preferredLocation: formData.get('location').trim(),
      venueId: formData.get('venueId') || undefined,
    };

    if (payload.time) {
      payload.date = payload.date + 'T' + payload.time;
    }

    const res = await bookingRequests.create(payload);
    if (res.success) {
      await renderCards();
      showSuccess('Your booking request is now live.', {
        title: 'Booking created',
      });
    } else {
      showError(res?.message || 'Failed to create request');
    }
  } catch (err) {
    showError(handleAPIError(err));
  }
}

function initModal() {
  const overlay = document.getElementById('requestModalOverlay');
  const openBtn = document.getElementById('postRequestBtn');
  const closeBtn = document.getElementById('requestModalClose');
  const cancelBtn = document.getElementById('requestModalCancel');
  const form = document.getElementById('requestForm');

  if (!overlay || !openBtn || !form) return;

  function openModal() {
    overlay.classList.add('open');
  }

  function closeModal() {
    overlay.classList.remove('open');
    form.reset();
  }

  openBtn.addEventListener('click', openModal);
  closeBtn.addEventListener('click', closeModal);
  cancelBtn.addEventListener('click', closeModal);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    createRequest(new FormData(form));
    closeModal();
  });
}

function initSearch() {
  const input = document.getElementById('searchInput');
  if (!input) return;
  input.addEventListener('input', (e) => {
    searchTerm = e.target.value;
    renderCards();
  });
}

initDetailModalChrome();
initModal();
initSearch();
renderCards();
