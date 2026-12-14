/**
 * Staff two-step sign-in (DR-38) is deferred: staff sign in with email and password only.
 * To bring it back, uncomment the step in AdminLoginForm, lib/api, auth/service, api/admin/auth/2fa
 * and the two admin scripts, then set this to true.
 */
export const STAFF_TWO_FACTOR: boolean = false;
