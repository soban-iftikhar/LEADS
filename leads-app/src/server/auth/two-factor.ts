/**
 * Staff two-step sign-in (DR-38) is deferred: staff sign in with email and password only.
 * The TOTP step, secrets and screens stay in place; set this to true to require them again.
 */
export const STAFF_TWO_FACTOR: boolean = false;
