/**
 * What every admin server action returns. The client turns `ok: false` into a toast and puts
 * `fieldErrors` next to the inputs; `undo` tells the toast to offer Undo.
 */
/** Something shown once after an action (an invite's one-time password); never stored client-side. */
export type Reveal = { title: string; note: string; lines: { label: string; value: string }[] };

export type ActionResult<T = undefined> =
  | { ok: true; message: string; data?: T; undo?: boolean; reveal?: Reveal }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export const done = <T = undefined>(message: string, extra: { data?: T; undo?: boolean; reveal?: Reveal } = {}): ActionResult<T> => ({ ok: true, message, ...extra });
export const failed = (error: string, fieldErrors?: Record<string, string>): ActionResult<never> => ({ ok: false, error, fieldErrors });
