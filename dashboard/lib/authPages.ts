/** Signed-in users are sent from these to the dashboard. */
export const GUEST_ONLY_PAGES = ["/login", "/signup"];
/** Open to everyone: these links arrive by email and may be opened while signed in to another account. */
export const EMAIL_LINK_PAGES = ["/forgot-password", "/reset-password", "/check-email", "/verify-email"];
/** Pages drawn without the dashboard navigation. */
export const AUTH_PAGES = [...GUEST_ONLY_PAGES, ...EMAIL_LINK_PAGES];
