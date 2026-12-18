/**
 * Legacy browser-auth API kept for compatibility with existing imports.
 * It deliberately grants no access. Admin authentication is handled by the
 * server-side HttpOnly session in server/api/admin-session.js.
 */
export function hasValidAdminSession() {
  return false;
}

export async function verifyAdminPassword() {
  return false;
}

export function persistAdminSession() {
  throw new Error('Admin sessions can only be created by the server.');
}

export function clearAdminSession() {
  // No browser-side admin session is stored.
}

export default { hasValidAdminSession, verifyAdminPassword, persistAdminSession, clearAdminSession };
