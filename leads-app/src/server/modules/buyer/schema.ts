import { z } from "zod";
import { NEARBY_KEYS } from "@/features/buyer/types";
import { phone } from "@/server/modules/auth/schema";

// Request bodies of the buyer-site API (DESIGN_GUIDE 5.12, 5.13, 8).

const uuid = z.string().uuid("Not found.");

export const otpStartSchema = z.object({ phone });
export const otpVerifySchema = z.object({
  phone,
  otp: z.string().trim().regex(/^\d{6}$/, "Enter all 6 digits."),
  name: z.string().trim().max(80).optional(),
});

export const savedSchema = z.object({ listingId: uuid, saved: z.boolean() });
export const contactSchema = z.object({ listingId: uuid, kind: z.enum(["number", "whatsapp", "email"]) });

export const SLOTS = ["10:00", "12:00", "14:00", "16:00", "18:00"] as const;
export const visitSchema = z.object({
  listingId: uuid,
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a day."),
  slot: z.enum(SLOTS, { message: "Pick a time." }),
  note: z.string().trim().max(300).optional(),
});

/** Topics and reasons, A to Z; "Something else" stays last. */
export const TOPICS = ["A listing", "Buying a property", "My account", "Selling on LEADS", "Something else"] as const;
export const REASONS = ["Property already sold", "Seller asked for advance money", "Seller was rude or misleading", "Website or app problem", "Wrong details on a listing", "Something else"] as const;

const pkMobile = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, "").replace(/^0092/, "").replace(/^92(?=3\d{9}$)/, "").replace(/^0(?=3\d{9}$)/, ""))
  .refine((v) => /^3\d{9}$/.test(v), "Enter a Pakistani mobile number, like 0300 1234567.")
  .transform((v) => `0${v}`);

const base = {
  name: z.string().trim().min(1, "Please add your name.").max(80),
  phone: pkMobile,
};

export const supportSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("MESSAGE"),
    ...base,
    email: z.union([z.literal(""), z.string().trim().email("Enter a valid email or leave it empty.").max(120)]).optional(),
    topic: z.enum(TOPICS, { message: "Pick a topic." }),
    body: z.string().trim().min(5, "Please write your message.").max(2000),
  }),
  z.object({
    kind: z.literal("COMPLAINT"),
    ...base,
    topic: z.enum(REASONS, { message: "Pick what the complaint is about." }),
    listingRef: z.string().trim().max(20).optional(),
    body: z.string().trim().min(15, "Tell us a little more about what happened.").max(4000),
    consent: z.literal(true, { message: "Please allow us to share this with the seller." }),
  }),
]);
export type SupportInput = z.infer<typeof supportSchema>;

export const nearbyQuerySchema = z
  .object({
    listing: uuid,
    cat: z.enum(NEARBY_KEYS).optional(),
    q: z.string().trim().min(2).max(40).optional(),
  })
  .refine((v) => v.cat || v.q, { message: "Pick a category or type a place." });

export const placesQuerySchema = z.object({ city: z.string().trim().min(1).max(60), q: z.string().trim().min(2).max(60) });
