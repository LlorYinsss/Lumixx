import { auth, handleAPIError, logoutLocal, setUser } from './api.js';
import { normalizeSessionUser, requireAuthenticatedPage } from './session.js';
import {
  escapeHTML,
  getInitials,
  resolveMediaUrl,
  showConfirm,
  showError,
  showLoading,
  showModal,
  showSuccess,
  showToast,
} from './ui.js';

await requireAuthenticatedPage({
  allowAdmin: false,
  unauthorizedRedirectTo: '/admin.html',
});

const profileForm = document.getElementById('profileForm');
const passwordForm = document.getElementById('passwordForm');
const avatarPreview = document.getElementById('avatarPreview');
const avatarInput = document.getElementById('avatarInput');
const fullNameInput = document.getElementById('fullName');
const bioInput = document.getElementById('bio');
const bioCount = document.getElementById('bioCount');
const emailInput = document.getElementById('email');
const phoneInput = document.getElementById('phone');
const phoneError = document.getElementById('phoneError');
const avatarHelp = document.getElementById('avatarHelp');
const newEmailInput = document.getElementById('newEmail');
const newEmailError = document.getElementById('newEmailError');
const emailOtpInput = document.getElementById('emailOtp');
const emailOtpError = document.getElementById('emailOtpError');
const sendEmailOtpBtn = document.getElementById('sendEmailOtpBtn');
const verifyEmailOtpBtn = document.getElementById('verifyEmailOtpBtn');
const currentPasswordInput = document.getElementById('currentPassword');
const newPasswordInput = document.getElementById('newPassword');
const confirmNewPasswordInput = document.getElementById('confirmNewPassword');
const deleteOtpInput = document.getElementById('deleteOtp');
const deleteOtpError = document.getElementById('deleteOtpError');
const sendDeleteOtpBtn = document.getElementById('sendDeleteOtpBtn');
const deleteAccountBtn = document.getElementById('deleteAccountBtn');

const phoneRegex = /^(?:\+63|63|0)?9\d{9}$/;
const otpRegex = /^[0-9]{6}$/;

let currentUser = null;
let avatarPreviewUrl = '';
let avatarUploadFile = null;

function clearObjectPreviewUrl() {
  if (avatarPreviewUrl) {
    URL.revokeObjectURL(avatarPreviewUrl);
    avatarPreviewUrl = '';
  }
}

function renderAvatar({ fullName = '', avatarUrl = '' } = {}) {
  const safeName = escapeHTML(fullName || 'User');

  if (avatarUrl) {
    avatarPreview.innerHTML = `<img src="${escapeHTML(resolveMediaUrl(avatarUrl))}" alt="${safeName}" />`;
    return;
  }

  avatarPreview.textContent = getInitials(fullName || 'User');
}

function updateBioCounter() {
  bioCount.textContent = `${bioInput.value.length} / 280`;
}

function setFieldError(input, errorNode, message = '') {
  if (!input || !errorNode) return;
  input.classList.toggle('is-invalid', Boolean(message));
  errorNode.textContent = message;
}

function normalizeOtpInput(input) {
  input.value = input.value.replace(/\D/g, '').slice(0, 6);
}

function validatePhone() {
  const value = phoneInput.value.trim();

  if (!value) {
    setFieldError(phoneInput, phoneError, 'Phone number is required.');
    return false;
  }

  if (!phoneRegex.test(value)) {
    setFieldError(
      phoneInput,
      phoneError,
      'Use a valid Philippine mobile number, like +63'
    );
    return false;
  }

  setFieldError(phoneInput, phoneError, '');
  return true;
}

function validateNewEmail() {
  const value = newEmailInput.value.trim().toLowerCase();

  if (!value) {
    setFieldError(newEmailInput, newEmailError, 'New email is required.');
    return false;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    setFieldError(newEmailInput, newEmailError, 'Enter a valid email address.');
    return false;
  }

  if (
    value ===
    String(currentUser?.email || '')
      .trim()
      .toLowerCase()
  ) {
    setFieldError(
      newEmailInput,
      newEmailError,
      'Please enter a different email address.'
    );
    return false;
  }

  setFieldError(newEmailInput, newEmailError, '');
  return true;
}

function validateOtpField(input, errorNode, label = 'OTP') {
  const value = input.value.trim();
  if (!otpRegex.test(value)) {
    setFieldError(input, errorNode, `${label} must be a 6-digit code.`);
    return false;
  }

  setFieldError(input, errorNode, '');
  return true;
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error('Failed to read the selected image.'));
      image.src = String(reader.result || '');
    };
    reader.onerror = () =>
      reject(new Error('Failed to read the selected image.'));
    reader.readAsDataURL(file);
  });
}

async function compressAvatarImage(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') {
    return file;
  }

  const image = await loadImageFromFile(file);
  const maxSize = 1200;
  const scale = Math.min(maxSize / image.width, maxSize / image.height, 1);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  if (!context) return file;
  context.drawImage(image, 0, 0, width, height);

  const blob = await new Promise((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.82);
  });

  if (!blob || blob.size >= file.size) {
    return file;
  }

  const baseName = file.name.replace(/\.[^/.]+$/, '');
  return new File([blob], `${baseName}.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  });
}

function populateForm(user) {
  currentUser = user;
  fullNameInput.value = user.fullName || '';
  bioInput.value = user.bio || '';
  emailInput.value = user.email || '';
  phoneInput.value = user.phone || '';
  newEmailInput.value = '';
  emailOtpInput.value = '';
  deleteOtpInput.value = '';
  avatarUploadFile = null;
  avatarInput.value = '';
  clearObjectPreviewUrl();
  updateBioCounter();
  setFieldError(phoneInput, phoneError, '');
  setFieldError(newEmailInput, newEmailError, '');
  setFieldError(emailOtpInput, emailOtpError, '');
  setFieldError(deleteOtpInput, deleteOtpError, '');
  avatarHelp.textContent =
    'JPG, PNG, WebP, or GIF. Large still images are compressed before upload.';
  renderAvatar({
    fullName: user.fullName,
    avatarUrl: user.avatarUrl,
  });
}

async function loadProfile() {
  try {
    const response = await auth.me();
    if (!response.success) {
      throw new Error(response.message || 'Failed to load profile.');
    }

    populateForm(response.data);
  } catch (error) {
    showError(handleAPIError(error), {
      title: 'Unable to load profile',
    });
  }
}

avatarInput?.addEventListener('change', () => {
  const [file] = avatarInput.files || [];
  if (!file) {
    avatarUploadFile = null;
    clearObjectPreviewUrl();
    renderAvatar(currentUser || {});
    return;
  }

  (async () => {
    try {
      avatarUploadFile = await compressAvatarImage(file);
      clearObjectPreviewUrl();
      avatarPreviewUrl = URL.createObjectURL(avatarUploadFile);
      avatarPreview.innerHTML = `<img src="${escapeHTML(avatarPreviewUrl)}" alt="Selected profile preview" />`;
      avatarHelp.textContent =
        avatarUploadFile !== file
          ? 'Image optimized before upload to keep the profile update lightweight.'
          : 'Image ready to upload.';
    } catch (error) {
      avatarUploadFile = null;
      showError(error.message || 'Unable to prepare that image.', {
        title: 'Image upload issue',
      });
      avatarInput.value = '';
      clearObjectPreviewUrl();
      renderAvatar(currentUser || {});
    }
  })();
});

bioInput?.addEventListener('input', updateBioCounter);
phoneInput?.addEventListener('input', validatePhone);
newEmailInput?.addEventListener('input', validateNewEmail);
emailOtpInput?.addEventListener('input', () => {
  normalizeOtpInput(emailOtpInput);
  if (emailOtpInput.value.length === 6) {
    validateOtpField(emailOtpInput, emailOtpError, 'Email OTP');
  } else {
    setFieldError(emailOtpInput, emailOtpError, '');
  }
});
deleteOtpInput?.addEventListener('input', () => {
  normalizeOtpInput(deleteOtpInput);
  if (deleteOtpInput.value.length === 6) {
    validateOtpField(deleteOtpInput, deleteOtpError, 'Delete account OTP');
  } else {
    setFieldError(deleteOtpInput, deleteOtpError, '');
  }
});

profileForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!validatePhone()) return;

  const formData = new FormData();
  formData.append('fullName', fullNameInput.value.trim());
  formData.append('bio', bioInput.value.trim());
  formData.append('phone', phoneInput.value.trim());

  if (avatarUploadFile) {
    formData.append('avatar', avatarUploadFile);
  }

  const loadingModal = showLoading({
    title: 'Saving profile',
    message: 'Uploading your image and updating your settings.',
  });

  try {
    const response = await auth.updateProfile(formData);
    const nextUser = normalizeSessionUser(response.data);
    currentUser = nextUser;
    setUser(nextUser);
    populateForm(nextUser);
    loadingModal.close();
    showToast('Profile updated.', {
      tone: 'success',
      duration: 2600,
    });
  } catch (error) {
    loadingModal.close();
    showError(handleAPIError(error), {
      title: 'Unable to save profile',
    });
  }
});

sendEmailOtpBtn?.addEventListener('click', async () => {
  if (!validateNewEmail()) return;

  const loadingModal = showLoading({
    title: 'Sending verification code',
    message: 'Sending a Gmail OTP to your new email address.',
  });

  try {
    await auth.requestEmailChangeOtp({
      email: newEmailInput.value.trim().toLowerCase(),
    });
    loadingModal.close();
    showSuccess('A Gmail OTP was sent to your new email address.', {
      title: 'Code sent',
    });
  } catch (error) {
    loadingModal.close();
    showError(handleAPIError(error), {
      title: 'Unable to send code',
    });
  }
});

verifyEmailOtpBtn?.addEventListener('click', async () => {
  const isEmailValid = validateNewEmail();
  const isOtpValid = validateOtpField(
    emailOtpInput,
    emailOtpError,
    'Email OTP'
  );
  if (!isEmailValid || !isOtpValid) return;

  const loadingModal = showLoading({
    title: 'Verifying email',
    message: 'Confirming your new email with the Gmail OTP.',
  });

  try {
    const response = await auth.verifyEmailChangeOtp({
      email: newEmailInput.value.trim().toLowerCase(),
      otp: emailOtpInput.value.trim(),
    });
    const nextUser = normalizeSessionUser(response.data);
    currentUser = nextUser;
    setUser(nextUser);
    populateForm(nextUser);
    loadingModal.close();
    showSuccess('Your email has been updated.', {
      title: 'Email verified',
    });
  } catch (error) {
    loadingModal.close();
    showError(handleAPIError(error), {
      title: 'Unable to verify email',
    });
  }
});

passwordForm?.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (newPasswordInput.value !== confirmNewPasswordInput.value) {
    showError('New password and confirmation do not match.', {
      title: 'Password mismatch',
    });
    return;
  }

  const loadingModal = showLoading({
    title: 'Updating password',
    message: 'Saving your new password securely.',
  });

  try {
    await auth.changePassword({
      currentPassword: currentPasswordInput.value,
      newPassword: newPasswordInput.value,
    });
    loadingModal.close();
    passwordForm.reset();
    showSuccess('Your password was updated.', {
      title: 'Password changed',
    });
  } catch (error) {
    loadingModal.close();
    showError(handleAPIError(error), {
      title: 'Unable to change password',
    });
  }
});

document.getElementById('twoFactorInfoBtn')?.addEventListener('click', () => {
  showModal({
    kind: 'info',
    title: 'Two-factor authentication',
    message: 'This is a future feature placeholder only. Coming Soon!',
    actions: [{ label: 'Close', variant: 'secondary' }],
  });
});

sendDeleteOtpBtn?.addEventListener('click', async () => {
  const loadingModal = showLoading({
    title: 'Sending deletion code',
    message: 'Sending a Gmail OTP to your current email address.',
  });

  try {
    await auth.requestDeleteAccountOtp();
    loadingModal.close();
    showSuccess('A Gmail OTP was sent to your current email.', {
      title: 'Deletion code sent',
    });
  } catch (error) {
    loadingModal.close();
    showError(handleAPIError(error), {
      title: 'Unable to send deletion code',
    });
  }
});

deleteAccountBtn?.addEventListener('click', async () => {
  if (!validateOtpField(deleteOtpInput, deleteOtpError, 'Delete account OTP')) {
    return;
  }

  const confirmed = await showConfirm({
    title: 'Delete account?',
    message:
      'This will remove your account only if it has no linked records that would break bookings, venues, chats, or transaction history.',
    confirmLabel: 'Delete account',
    cancelLabel: 'Keep account',
    kind: 'danger',
  });

  if (!confirmed) return;

  const loadingModal = showLoading({
    title: 'Deleting account',
    message: 'Checking your account history and processing the request.',
  });

  try {
    await auth.deleteAccount({
      otp: deleteOtpInput.value.trim(),
    });
    loadingModal.close();
    logoutLocal();
    showSuccess('Your account has been deleted.', {
      title: 'Account deleted',
      duration: 1600,
    });
    window.setTimeout(() => {
      window.location.replace('/index.html');
    }, 500);
  } catch (error) {
    loadingModal.close();
    showError(handleAPIError(error), {
      title: 'Unable to delete account',
      duration: 5200,
    });
  }
});

await loadProfile();
