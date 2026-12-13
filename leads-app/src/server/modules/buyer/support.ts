import "server-only";
import crypto from "node:crypto";
import { protectPhone } from "@/server/crypto/phone";
import { prisma } from "@/server/db";
import { isUniqueViolation } from "@/server/http/errors";
import type { SupportInput } from "./schema";

/** Saves a contact-page message or complaint for the admin console and returns its reference. */
export async function createSupportRequest(input: SupportInput, userId: string | null): Promise<{ ref: string }> {
  const { phoneHash, phoneEnc } = protectPhone(input.phone);
  const prefix = input.kind === "COMPLAINT" ? "CMP" : "MSG";
  for (let attempt = 0; attempt < 5; attempt++) {
    const ref = `${prefix}-${crypto.randomInt(10_000, 100_000)}`;
    try {
      await prisma.supportRequest.create({
        data: {
          ref,
          kind: input.kind,
          name: input.name,
          phoneHash,
          phoneEnc,
          email: input.kind === "MESSAGE" ? input.email || null : null,
          topic: input.topic,
          listingRef: input.kind === "COMPLAINT" ? input.listingRef?.toUpperCase() || null : null,
          body: input.body,
          consent: input.kind === "COMPLAINT" ? input.consent : false,
          userId,
        },
      });
      return { ref };
    } catch (e) {
      if (!isUniqueViolation(e)) throw e; // reference taken: draw another
    }
  }
  throw new Error("could not draw a free support reference");
}
