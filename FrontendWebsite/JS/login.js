import {
  auth,
  setAccessToken,
  setRefreshToken,
  setUser,
  handleAPIError,
} from './api.js';
import { redirectIfAuthenticatedUser } from './session.js';
import { showError } from './ui.js';

await redirectIfAuthenticatedUser();

const form = document.getElementById('loginForm');
const email = document.getElementById('email');
const password = document.getElementById('password');
const LOGIN_DRAFT_KEY = 'lumixLoginDraft';

function restoreLoginDraft() {
  const savedDraft = sessionStorage.getItem(LOGIN_DRAFT_KEY);
  if (!savedDraft) return;

  try {
    const draft = JSON.parse(savedDraft);
    email.value = draft.email || '';
    password.value = draft.password || '';
  } catch {
    sessionStorage.removeItem(LOGIN_DRAFT_KEY);
  }
}

function persistLoginDraft() {
  sessionStorage.setItem(
    LOGIN_DRAFT_KEY,
    JSON.stringify({
      email: email.value,
      password: password.value,
    })
  );
}

function initPasswordToggles() {
  document.querySelectorAll('.eye-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;

      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';

      const openIcon = btn.querySelector('.icon-eye-open');
      const closedIcon = btn.querySelector('.icon-eye-closed');

      if (openIcon) openIcon.style.display = isHidden ? 'none' : 'block';
      if (closedIcon) closedIcon.style.display = isHidden ? 'block' : 'none';

      btn.setAttribute(
        'aria-label',
        isHidden ? 'Hide password' : 'Show password'
      );
    });
  });
}

restoreLoginDraft();
email.addEventListener('input', persistLoginDraft);
password.addEventListener('input', persistLoginDraft);

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  try {
    const result = await auth.login({
      email: email.value.trim(),
      password: password.value,
    });

    setAccessToken(result.data.accessToken);
    setRefreshToken(result.data.refreshToken);
    setUser(result.data.user);
    sessionStorage.removeItem(LOGIN_DRAFT_KEY);

    if (result.data.user.isAdmin) {
      window.location.href = '/admin.html';
    } else {
      window.location.href = '/home.html';
    }
  } catch (err) {
    const errorMessage = handleAPIError(err);
    showError(errorMessage);
  }
});

initPasswordToggles();
