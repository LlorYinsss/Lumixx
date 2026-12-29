import {
  auth,
  setAccessToken,
  setRefreshToken,
  setUser,
  handleAPIError,
} from "./api.js";
import { redirectIfAuthenticatedUser } from "./session.js";
import { showError, showSuccess } from "./ui.js";

await redirectIfAuthenticatedUser();

const form = document.getElementById("signupForm");
const container = document.querySelector(".container");
const password = document.getElementById("password");
const confirmPassword = document.getElementById("confirmPassword");
const termsAgreement = document.getElementById("termsAgreement");
const rulesBox = document.getElementById("text-rule");
const SIGNUP_DRAFT_KEY = "lumixSignupDraft";

const rules = {
  length: document.getElementById("rule-length"),
  uppercase: document.getElementById("rule-uppercase"),
  lowercase: document.getElementById("rule-lowercase"),
  special: document.getElementById("rule-special"),
};

function saveSignupDraft() {
  const draft = {
    fullName: document.getElementById("fullname")?.value || "",
    email: document.getElementById("email")?.value || "",
    phone: document.getElementById("phone")?.value || "",
    password: password?.value || "",
    confirmPassword: confirmPassword?.value || "",
    termsAgreement: Boolean(termsAgreement?.checked),
  };

  sessionStorage.setItem(SIGNUP_DRAFT_KEY, JSON.stringify(draft));
}

function restoreSignupDraft() {
  const rawDraft = sessionStorage.getItem(SIGNUP_DRAFT_KEY);
  if (!rawDraft) return;

  try {
    const draft = JSON.parse(rawDraft);
    const fullNameInput = document.getElementById("fullname");
    const emailInput = document.getElementById("email");
    const phoneInput = document.getElementById("phone");

    if (fullNameInput) fullNameInput.value = draft.fullName || "";
    if (emailInput) emailInput.value = draft.email || "";
    if (phoneInput) phoneInput.value = draft.phone || "";
    if (password) password.value = draft.password || "";
    if (confirmPassword) confirmPassword.value = draft.confirmPassword || "";
    if (termsAgreement) termsAgreement.checked = Boolean(draft.termsAgreement);
  } catch {
    sessionStorage.removeItem(SIGNUP_DRAFT_KEY);
  }
}

function clearSignupDraft() {
  sessionStorage.removeItem(SIGNUP_DRAFT_KEY);
}

function initPasswordToggles() {
  document.querySelectorAll(".eye-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;

      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";

      const openIcon = btn.querySelector(".icon-eye-open");
      const closedIcon = btn.querySelector(".icon-eye-closed");

      if (openIcon) openIcon.style.display = isHidden ? "none" : "block";
      if (closedIcon) closedIcon.style.display = isHidden ? "block" : "none";

      btn.setAttribute(
        "aria-label",
        isHidden ? "Hide password" : "Show password",
      );
    });
  });
}

function isPasswordValid(value) {
  return (
    value.length >= 8 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[^A-Za-z]/.test(value)
  );
}

password.addEventListener("input", () => {
  const value = password.value;
  rulesBox.classList.toggle("show", value.length > 0);
  toggle(rules.length, value.length >= 8);
  toggle(rules.uppercase, /[A-Z]/.test(value));
  toggle(rules.lowercase, /[a-z]/.test(value));
  toggle(rules.special, /[^A-Za-z]/.test(value));
});

function toggle(element, valid) {
  element.classList.toggle("valid", valid);
}

function validatePasswordMatch() {
  if (confirmPassword.value && password.value !== confirmPassword.value) {
    confirmPassword.setCustomValidity("Passwords must match.");
  } else {
    confirmPassword.setCustomValidity("");
  }
}

function validateTermsAgreement() {
  if (!termsAgreement.checked) {
    termsAgreement.setCustomValidity(
      "This checkbox is required before creating an account.",
    );
  } else {
    termsAgreement.setCustomValidity("");
  }
}

password.addEventListener("input", validatePasswordMatch);
confirmPassword.addEventListener("input", validatePasswordMatch);
termsAgreement.addEventListener("change", validateTermsAgreement);

Array.from(form.elements).forEach((element) => {
  if (!element.name && !element.id) return;
  const eventName =
    element.type === "checkbox" || element.tagName === "SELECT"
      ? "change"
      : "input";
  element.addEventListener(eventName, saveSignupDraft);
});

restoreSignupDraft();
validatePasswordMatch();
validateTermsAgreement();
rulesBox.classList.toggle("show", password.value.length > 0);
toggle(rules.length, password.value.length >= 8);
toggle(rules.uppercase, /[A-Z]/.test(password.value));
toggle(rules.lowercase, /[a-z]/.test(password.value));
toggle(rules.special, /[^A-Za-z]/.test(password.value));

// --- OTP WORKFLOW HANDLING ---

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  validatePasswordMatch();
  validateTermsAgreement();

  if (!form.reportValidity()) {
    return;
  }

  if (!isPasswordValid(password.value)) {
    showError("Please meet all 4 password requirements.", {
      title: "Password requirements",
    });
    return;
  }

  const emailVal = document.getElementById("email").value.trim();
  const fullNameVal = document.getElementById("fullname").value.trim();
  const phoneVal = "+63" + document.getElementById("phone").value.trim();
  const passwordVal = password.value;

  try {
    // 1. Tell backend to trigger OTP (We will update your auth.signup API wrapper next)
    await auth.signupIntent({
      fullName: fullNameVal,
      email: emailVal,
      phone: phoneVal,
      password: passwordVal,
    });

    // 2. If successful, replace the .container markup to show the OTP entry view
    // Note: Reusing your cards, form groups, input wrappers, and button styling classes!
    container.innerHTML = `
      <div class="signup-card">
        <h1>Verify your email</h1>
        <p class="subtitle">
          We sent a 6-digit verification code to <strong>${emailVal}</strong>.
        </p>

        <form id="otpForm">
          <div class="form-group">
            <label for="otp">One-Time Password</label>
            <div class="input-wrapper">
              <span class="input-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5M14 9l1.5-1.5M16.5 6.5L18 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </span>
              <input
                type="text"
                id="otp"
                inputmode="numeric"
                placeholder="Enter 6-digit code"
                maxlength="6"
                autocomplete="off"
                required
              />
            </div>
          </div>

          <button class="create-btn" type="submit">Verify & Create Account</button>
        </form>
      </div>
    `;

    showSuccess("We sent a verification code to your email.", {
      title: "OTP sent",
    });

    // 3. Attach fresh submission listener to the new dynamic OTP Form
    const otpForm = document.getElementById("otpForm");
    otpForm.addEventListener("submit", async (otpEvent) => {
      otpEvent.preventDefault();
      const otpVal = document.getElementById("otp").value.trim();

      try {
        // Complete the verification verification request
        const result = await auth.verifySignupOtp({
          email: emailVal,
          otp: otpVal,
        });

        // Save session data exactly like you did before
        setAccessToken(result.data.accessToken);
        setRefreshToken(result.data.refreshToken);
        setUser(result.data.user);
        clearSignupDraft();

        window.location.href = "/home.html";
      } catch (err) {
        const errorMessage = handleAPIError(err);
        showError(errorMessage);
      }
    });
  } catch (err) {
    const errorMessage = handleAPIError(err);
    showError(errorMessage);
  }
});

initPasswordToggles();
