import "server-only";
import { revealPhone, sealPhone } from "@/server/crypto/phone";

/** An agency's office details, as people type them. The phone is stored encrypted like any other number. */
export type Office = { officeAddress?: string; officePhone?: string; officeHours?: string };

export const officeColumns = (o: Office) => ({
  officeAddress: o.officeAddress || null,
  officePhoneEnc: o.officePhone ? sealPhone(o.officePhone) : null,
  officeHours: o.officeHours || null,
});

export const readOffice = (c: { officeAddress: string | null; officePhoneEnc: string | null; officeHours: string | null } | null | undefined) => ({
  officeAddress: c?.officeAddress ?? "",
  officePhone: revealPhone(c?.officePhoneEnc) ?? "",
  officeHours: c?.officeHours ?? "",
});
