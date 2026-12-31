import { auth, logoutLocal, getRefreshToken, handleAPIError } from './api.js';

/* ------------------------------------------------------------------
   More menu: click the "More" row to open the popup panel above it.
   Click anywhere outside to close it again. Shared across all pages.
------------------------------------------------------------------- */
document.addEventListener('DOMContentLoaded', () => {
  const moreTrigger = document.getElementById('moreTrigger');
  const moreMenu = document.getElementById('moreMenu');
  const logoutBtn = document.getElementById('logoutBtn');

  if (!moreTrigger || !moreMenu) return;

  function closeMoreMenu() {
    moreMenu.classList.remove('open');
    moreTrigger.setAttribute('aria-expanded', 'false');
  }

  function toggleMoreMenu() {
    const isOpen = moreMenu.classList.toggle('open');
    moreTrigger.setAttribute('aria-expanded', String(isOpen));
  }

  moreTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMoreMenu();
  });

  document.addEventListener('click', (e) => {
    if (!moreMenu.contains(e.target) && e.target !== moreTrigger) {
      closeMoreMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMoreMenu();
  });

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        const refreshToken = getRefreshToken();
        if (refreshToken) {
          await auth.logout(refreshToken);
        }
      } catch (err) {
        const errorMessage = handleAPIError(err);
        console.error('Logout error:', errorMessage);
      } finally {
        logoutLocal();
        closeMoreMenu();
        window.location.href = '/index.html';
      }
    });
  }
});
