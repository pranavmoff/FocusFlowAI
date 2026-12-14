// Single source of truth for the deployed site URL used in auth redirects
// and canonical SEO metadata.
// Always set VITE_SITE_URL explicitly at build time — locally to
// http://localhost:8081 (or your dev server origin), in production to your real domain.

export const PRODUCTION_SITE_URL = "https://focus-flow-ai-main.vercel.app";

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url);
}

/** Canonical absolute production URL for Open Graph, Twitter cards, and canonical tags. */
export function getCanonicalSiteUrl(): string {
  const envUrl = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();
  if (envUrl && !isLocalhostUrl(envUrl)) {
    return envUrl.replace(/\/$/, "");
  }
  return PRODUCTION_SITE_URL;
}

export const CANONICAL_SITE_URL: string = getCanonicalSiteUrl();

export function getSiteUrl(): string {
  if (typeof window !== "undefined" && window.location.origin) {
    const envUrl = import.meta.env.VITE_SITE_URL as string | undefined;
    // In production or custom domains, use env URL if set and non-localhost.
    // In local development, use window.location.origin to match current dev server port automatically.
    if (envUrl && !isLocalhostUrl(envUrl)) {
      return envUrl.replace(/\/$/, "");
    }
    return window.location.origin.replace(/\/$/, "");
  }
  return getCanonicalSiteUrl();
}

export const SITE_URL: string = getSiteUrl();

export function getAuthRecoveryUrl(): string {
  return `${getSiteUrl()}/auth/recovery`;
}

export function getAuthCallbackUrl(): string {
  return `${getSiteUrl()}/auth/callback`;
}

export function getAuthSignupConfirmUrl(): string {
  return `${getSiteUrl()}/auth/confirm-email`;
}

export const AUTH_CALLBACK_URL = getAuthCallbackUrl();
export const AUTH_RECOVERY_URL = getAuthRecoveryUrl();
export const AUTH_SIGNUP_CONFIRM_URL = getAuthSignupConfirmUrl();

// Kept for backward compatibility: a direct code/access_token callback fallback
export const PASSWORD_RESET_URL = `${getSiteUrl()}/auth/callback?type=recovery`;
