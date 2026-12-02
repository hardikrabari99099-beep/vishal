// Browser-safe helpers for the sign-in / sign-up form.

/** Password rules shown as a live checklist on sign-up. */
export function passwordChecks(pw = "") {
  return [
    { label: "At least 8 characters", ok: pw.length >= 8 },
    { label: "A letter and a number", ok: /[a-z]/i.test(pw) && /\d/.test(pw) },
    { label: "A symbol (e.g. @ # ! $)", ok: /[^a-z0-9]/i.test(pw) },
  ];
}

/** Turn raw auth errors into clear, actionable messages. */
export function friendlyAuthError(message = "", isSignup = false) {
  const m = String(message || "").trim();
  if (/popup-blocked/i.test(m))
    return "Google sign-in popup was blocked by your browser. Please allow popups for this site and try again.";
  if (/unauthorized-domain/i.test(m))
    return "This domain is not authorized for Google sign-in yet. Sign in with email and password, or authorize the domain in Firebase Auth.";
  if (
    /operation-not-supported-in-this-environment|web-storage-unsupported/i.test(
      m,
    )
  )
    return "Your browser or embedded preview blocked storage for Google sign-in. Allow cookies/site data, open the app in a new tab, or sign in with email and password.";
  if (/operation-not-allowed/i.test(m))
    return "Google sign-in is not enabled yet. Please sign in with your email and password.";
  if (/account-exists-with-different-credential/i.test(m))
    return "An account already exists with this email using a different sign-in method. Sign in with email and password.";
  if (/uses Google Sign-In/i.test(m)) return m;
  if (/verified email is required/i.test(m))
    return "Please use a Google account with a verified email address.";
  if (/invalid firebase session/i.test(m))
    return "Google sign-in session could not be verified. Please try again.";
  if (/email not confirmed|confirm your email/i.test(m))
    return "Please confirm your email first — check your inbox (including spam).";
  if (/signup_disabled|signups not allowed/i.test(m))
    return "New sign-ups are currently disabled.";
  if (
    /rate limit|too many requests|too-many-requests|over_email_send_rate_limit/i.test(
      m,
    )
  )
    return "Too many attempts right now. Please wait a minute and try again.";
  if (/user-disabled/i.test(m))
    return "This account has been disabled. Please contact Support.";
  if (
    /invalid login credentials|wrong email or password|invalid-credential|wrong-password|user-not-found/i.test(
      m,
    )
  )
    return "Wrong email or password. No account yet? Tap Sign up.";
  if (/weak|easy to guess|pwned|leaked|weak-password/i.test(m))
    return "This password is too common and has appeared in data leaks. Please choose a different, stronger password.";
  if (/already exists|already registered|email-already-in-use/i.test(m))
    return "An account with this email already exists. Switch to Sign in, or use Forgot password.";
  if (/timeout|timed out|exceeded|econnaborted/i.test(m))
    return "Sign-in is taking longer than expected. Please check your connection and try again.";
  if (/network|failed to fetch|auth\/network-request-failed/i.test(m))
    return "Network problem — please check your internet and try again.";
  if (/auth\/internal-error/i.test(m))
    return "Google sign-in ran into a browser or connection error. Please try again or sign in with email and password.";
  if (/internal server error/i.test(m))
    return "Sign-in ran into a temporary server issue. Please try again in a moment.";
  if (/service temporarily unavailable|database is not configured/i.test(m))
    return "Database connection is not ready yet. Please try again shortly.";
  if (/invalid-email/i.test(m) || (/email/i.test(m) && /valid/i.test(m)))
    return "Please enter a valid email address.";
  return (
    m ||
    (isSignup
      ? "Sign up failed. Please try again."
      : "Sign in failed. Please try again.")
  );
}
