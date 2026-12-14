"use server";

import { decisionSchema, reasonSchema } from "@/features/admin/decision";
import { done } from "@/lib/admin/action-result";
import { adminAction } from "@/server/modules/admin/action";
import { listingMedia, listingPhotos, removeListingMedia, removeListingPhoto, saveListing, type ListingFile, type ListingPhoto } from "@/server/modules/admin/listings";
import { refreshAdminViews } from "@/server/modules/admin/refresh";
import { reviewListing } from "@/server/modules/admin/service";
import { listingSchema, mediaSchema, photoSchema } from "./schema";

export const saveListingAction = adminAction(listingSchema, (i) => (i.id ? "listings:update" : "listings:create"), async (input, actor) => {
  await saveListing(actor, input);
  refreshAdminViews();
  return done(input.id ? "Listing saved" : "Listing added. Add its photos, then approve it with Review.");
});

export type ListingGallery = { photos: ListingPhoto[]; files: ListingFile[] };
export const listingGalleryAction = adminAction<typeof decisionSchema, ListingGallery>(decisionSchema, "listings:view", async ({ id }) => {
  const [photos, files] = await Promise.all([listingPhotos(id), listingMedia(id)]);
  return done("", { data: { photos, files } });
});

export const removeListingPhotoAction = adminAction(photoSchema, "listings:update", async ({ id, photoId }, actor) => {
  await removeListingPhoto(actor, id, photoId);
  refreshAdminViews();
  return done("Photo removed");
});

export const removeListingMediaAction = adminAction(mediaSchema, "listings:update", async ({ id, mediaId }, actor) => {
  await removeListingMedia(actor, id, mediaId);
  refreshAdminViews();
  return done("File removed");
});

/** Live, and the customer gets the usual notification. */
export const approveListingAction = adminAction(decisionSchema, "listings:approve", async ({ id }, actor) => {
  await reviewListing(actor, id, "APPROVE", undefined);
  refreshAdminViews();
  return done("Listing approved");
});

export const askListingInfoAction = adminAction(reasonSchema, "listings:approve", async ({ id, note }, actor) => {
  await reviewListing(actor, id, "NEED_INFO", note);
  refreshAdminViews();
  return done("Sent back to the customer");
});

export const rejectListingAction = adminAction(reasonSchema, "listings:approve", async ({ id, note }, actor) => {
  await reviewListing(actor, id, "REJECT", note);
  refreshAdminViews();
  return done("Listing rejected");
});
