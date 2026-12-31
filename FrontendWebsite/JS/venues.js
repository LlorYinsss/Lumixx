import { handleAPIError, venues } from './api.js';
import { requireAuthenticatedPage } from './session.js';
import {
  detectMediaKind,
  displayLocation,
  escapeHTML,
  getFirstMedia,
  hydrateMedia,
  renderEmptyState,
  renderMediaShell,
  showError,
  showImagePreview,
  showSuccess,
} from './ui.js';

await requireAuthenticatedPage({
  allowAdmin: false,
  unauthorizedRedirectTo: '/admin.html',
});

const ICONS = {
  pin: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="9.5" r="2.4" stroke="currentColor" stroke-width="1.6"/></svg>`,
  user: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="8.5" r="3.3" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 20c1.3-4 4.2-6.2 7.5-6.2s6.2 2.2 7.5 6.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
};

let venuesData = [];
let searchTerm = '';

const MAX_FILES = 20;
const MAX_PHOTO_SIZE = 15 * 1024 * 1024; // 15MB
const MAX_VIDEO_SIZE = 300 * 1024 * 1024; // 300MB

async function loadVenues() {
  try {
    const res = await venues.getAll();
    if (res.success) {
      venuesData = res.data;
    }
  } catch (error) {
    console.error('Error loading venues:', error);
    handleAPIError(error);
    venuesData = [];
  }
}

function cardTemplate(item) {
  const ownerName = item.ownerId?.fullName || 'Unknown';
  const location = displayLocation(item.location);
  const firstMedia = getFirstMedia(item.photos);
  const sportLabel =
    item.sport && String(item.sport).trim().toLowerCase() !== 'general'
      ? item.sport.trim()
      : '';
  const mediaMarkup = renderMediaShell({
    mediaPath: firstMedia.rawPath,
    alt: item.name,
    shellClass: 'card-media',
    assetClass: 'card-media-asset',
    videoClass: 'card-media-asset',
    loadingLabel: 'Loading venue media',
    fallbackTitle: item.name,
    fallbackSubtitle: 'No photos or videos yet',
    overlayHTML: `
      <span class="card-badge ui-badge ui-badge--success">Available</span>
      ${sportLabel ? `<span class="card-media-activity">${escapeHTML(sportLabel)}</span>` : ''}
    `,
  });

  return `
    <article class="card" data-id="${item._id}">
      ${mediaMarkup}
      <div class="card-body">
        <h3 class="card-title">${escapeHTML(item.name)}</h3>
        <p class="card-sport">${ICONS.user}<span>Listed by ${escapeHTML(ownerName)}</span></p>
        ${item.description ? `<p class="card-description">${escapeHTML(item.description)}</p>` : ''}
        <div class="card-meta">
          ${location ? `<div class="card-meta-row">${ICONS.pin}<span>${escapeHTML(location)}</span></div>` : ''}
        </div>
        <div class="card-footer">
          <div class="card-spots"></div>
          <div class="card-price">
            <span class="amount">$${item.pricePerHour}</span>
            <span class="unit">per hour</span>
          </div>
        </div>
      </div>
    </article>
  `;
}

function getFilteredVenues() {
  if (!searchTerm) return venuesData;
  const term = searchTerm.toLowerCase();
  return venuesData.filter(
    (v) =>
      v.name.toLowerCase().includes(term) ||
      (v.sport || '').toLowerCase().includes(term) ||
      displayLocation(v.location).toLowerCase().includes(term) ||
      (v.description || '').toLowerCase().includes(term)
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

let activeVenue = null;
let activeVenueImageIndex = 0;

function getVenueMediaItems(item) {
  return Array.isArray(item?.photos) ? item.photos.filter(Boolean) : [];
}

function getVenueBadgeTone(item) {
  return item.active === false ? 'warning' : 'success';
}

function getVenueAvailabilityLabel(item) {
  return item.active === false ? 'Pending' : 'Available';
}

function venueGalleryHtml(item, index) {
  const mediaItems = getVenueMediaItems(item);
  const count = mediaItems.length;
  const activeMediaPath = mediaItems[index] || '';
  const mediaKind = detectMediaKind(activeMediaPath);
  const galleryMedia = renderMediaShell({
    mediaPath: activeMediaPath,
    alt: item.name,
    shellClass: 'venue-gallery-media',
    assetClass: 'venue-gallery-asset',
    videoClass: 'venue-gallery-asset',
    loadingLabel: 'Loading venue media',
    fallbackTitle: item.name,
    fallbackSubtitle: 'No photos or videos yet',
    videoAttributes: 'controls playsinline preload="metadata"',
  });

  return `
    <div class="venue-gallery">
      ${
        count > 1
          ? `
            <button type="button" class="gallery-nav gallery-nav--prev" data-image-prev aria-label="Previous media">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="m14.5 6-6 6 6 6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
          `
          : ''
      }
      <div class="venue-gallery-image-wrapper">
        ${galleryMedia}
        ${
          mediaKind === 'image'
            ? `
              <button
                type="button"
                class="venue-gallery-preview"
                data-image-preview
                aria-label="Open image preview"
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M10 5H5v5M14 5h5v5M19 14v5h-5M10 19H5v-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                Preview
              </button>
            `
            : ''
        }
      </div>
      ${
        count > 1
          ? `
            <button type="button" class="gallery-nav gallery-nav--next" data-image-next aria-label="Next media">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="m9.5 6 6 6-6 6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
          `
          : ''
      }
      <div class="venue-gallery-footer">
        <div class="venue-gallery-counter">${count ? `${index + 1} / ${count}` : '0 / 0'}</div>
        <div class="venue-gallery-kind">${
          mediaKind === 'video'
            ? 'Video'
            : mediaKind === 'image'
              ? 'Image'
              : 'No media'
        }</div>
      </div>
    </div>
  `;
}

function detailModalContent(item, imageIndex = 0) {
  const ownerName = item.ownerId?.fullName || 'Unknown';
  const location = displayLocation(item.location);
  const sportLabel =
    item.sport && item.sport.trim() ? item.sport.trim() : 'Venue';
  const description =
    item.description?.trim() ||
    'No description yet. Add venue details, house rules, and access notes here.';
  const badgeTone = getVenueBadgeTone(item);
  const badgeLabel = getVenueAvailabilityLabel(item);

  return `
    <div class="venue-detail-layout">
      <section class="venue-detail-panel venue-detail-panel--media">
        ${venueGalleryHtml(item, imageIndex)}
      </section>
      <section class="venue-detail-panel venue-detail-panel--info">
        <div class="venue-detail-copy">
          <div class="venue-detail-copy-top">
            <span class="ui-badge ui-badge--${badgeTone}">${escapeHTML(badgeLabel)}</span>
            <span class="venue-detail-kicker">${escapeHTML(sportLabel)}</span>
          </div>
          <h3>${escapeHTML(item.name)}</h3>
          <p class="venue-detail-description">${escapeHTML(description)}</p>
        </div>

        <div class="venue-detail-grid">
          <article class="venue-detail-stat ui-card">
            <span class="venue-detail-stat-label">Price</span>
            <strong>$${Number(item.pricePerHour || 0).toFixed(2)} / hour</strong>
          </article>
          <article class="venue-detail-stat ui-card">
            <span class="venue-detail-stat-label">Host</span>
            <strong>${escapeHTML(ownerName)}</strong>
          </article>
          <article class="venue-detail-stat ui-card venue-detail-stat--wide">
            <span class="venue-detail-stat-label">Location</span>
            <strong>${escapeHTML(location || 'Location not specified')}</strong>
          </article>
        </div>

        <div class="venue-detail-notes ui-card">
          <span class="venue-detail-stat-label">Listing notes</span>
          <p>
            Use the details above to review the venue, pricing, and host
            information before reaching out or booking.
          </p>
        </div>
      </section>
    </div>
  `;
}

function openDetailModal(item, imageIndex = 0) {
  activeVenue = item;
  activeVenueImageIndex = imageIndex;
  document.getElementById('detailModalTitle').textContent = item.name;
  const modalBody = document.getElementById('detailModalBody');
  modalBody.innerHTML = detailModalContent(item, imageIndex);
  hydrateMedia(modalBody);
  document.getElementById('detailModalOverlay').classList.add('open');
}

function closeDetailModal() {
  document.getElementById('detailModalOverlay')?.classList.remove('open');
  activeVenue = null;
  activeVenueImageIndex = 0;
}

function updateDetailModalImage(direction) {
  if (!activeVenue) return;
  const mediaItems = getVenueMediaItems(activeVenue);
  if (!mediaItems.length) return;

  const count = mediaItems.length;
  if (direction === 'prev') {
    activeVenueImageIndex = (activeVenueImageIndex - 1 + count) % count;
  } else {
    activeVenueImageIndex = (activeVenueImageIndex + 1) % count;
  }

  const modalBody = document.getElementById('detailModalBody');
  modalBody.innerHTML = detailModalContent(activeVenue, activeVenueImageIndex);
  hydrateMedia(modalBody);
}

function openActiveVenuePreview() {
  if (!activeVenue) return;

  const mediaItems = getVenueMediaItems(activeVenue);
  const activeMediaPath = mediaItems[activeVenueImageIndex] || '';
  if (!activeMediaPath || detectMediaKind(activeMediaPath) !== 'image') return;

  showImagePreview({
    src: activeMediaPath,
    alt: activeVenue.name,
    title: activeVenue.name,
  });
}

async function renderCards() {
  const grid = document.getElementById('cardGrid');
  if (!grid) return;

  grid.innerHTML = Array.from({ length: 6 }, loadingCardTemplate).join('');
  await loadVenues();
  const visible = getFilteredVenues();

  if (visible.length === 0) {
    grid.innerHTML = renderEmptyState({
      icon: 'venue',
      title: searchTerm ? 'No venues match your search' : 'No venues listed yet',
      message: searchTerm
        ? 'Try a different sport, location, or venue keyword to see more results.'
        : 'List your first venue to make it available to other players.',
    });
    return;
  }

  grid.innerHTML = visible.map(cardTemplate).join('');
  hydrateMedia(grid);
}

async function createVenue(formData) {
  try {
    // formData already contains name, sport, location, pricePerHour,
    // description, and the raw File objects under 'photos' (multiple entries).
    // We pass it straight through — do NOT convert it to a plain object
    // or JSON.stringify it, since that would strip the File data.
    const res = await venues.create(formData);
    if (res.success) {
      await renderCards();
      showSuccess('Your venue is now listed.', {
        title: 'Venue created',
      });
    } else {
      showError(res?.message || 'Failed to list venue');
    }
  } catch (err) {
    showError(handleAPIError(err));
  }
}

function initDetailModalChrome() {
  const overlay = document.getElementById('detailModalOverlay');
  const closeBtn = document.getElementById('detailModalClose');
  if (!overlay || !closeBtn) return;

  const hasSharedModalOpen = () =>
    Boolean(document.getElementById('uiModalHost')?.children.length);

  closeBtn.addEventListener('click', closeDetailModal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeDetailModal();
  });

  document.addEventListener('keydown', (e) => {
    if (hasSharedModalOpen()) return;
    if (e.key === 'Escape' && overlay.classList.contains('open'))
      closeDetailModal();
    if (!overlay.classList.contains('open')) return;

    if (e.key === 'ArrowLeft') {
      updateDetailModalImage('prev');
    } else if (e.key === 'ArrowRight') {
      updateDetailModalImage('next');
    }
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-image-prev]')) {
      updateDetailModalImage('prev');
    } else if (event.target.closest('[data-image-next]')) {
      updateDetailModalImage('next');
    } else if (event.target.closest('[data-image-preview]')) {
      openActiveVenuePreview();
    }
  });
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

    const fileInput = form.querySelector('input[name="photos"]');
    const files = Array.from(fileInput?.files || []);

    if (files.length > MAX_FILES) {
      showError(`You can upload up to ${MAX_FILES} photos/videos.`, {
        title: 'Upload limit reached',
      });
      return;
    }

    const oversized = files.find((f) => {
      const limit = f.type.startsWith('video/')
        ? MAX_VIDEO_SIZE
        : MAX_PHOTO_SIZE;
      return f.size > limit;
    });

    if (oversized) {
      showError(
        `${oversized.name} is too large. Photos max 15MB, videos max 300MB.`,
        {
          title: 'File too large',
        }
      );
      return;
    }

    createVenue(new FormData(form));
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

function initCardClick() {
  document.addEventListener('click', (event) => {
    const cardEl = event.target.closest('#cardGrid .card');
    if (!cardEl) return;

    const venue = venuesData.find((v) => v._id === cardEl.dataset.id);
    if (!venue) return;

    openDetailModal(venue);
  });
}

initModal();
initDetailModalChrome();
initSearch();
initCardClick();
renderCards();
