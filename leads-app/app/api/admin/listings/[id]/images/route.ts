import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { requireAdminActor } from "@/server/modules/admin/guard";
import { addListingPhoto } from "@/server/modules/admin/listings";
import { pageId } from "@/server/pages";
import { fileFrom, PHOTO_MAX_BYTES } from "@/server/modules/listings/uploads";

// POST /api/admin/listings/:id/images multipart { file } -> 201 { image: { id, url } }
export const POST = route({
  auth: "session",
  limits: [{ key: "admin-listing-photo", limit: 300, windowSeconds: 3600 }],
  handler: async ({ request, params }) => {
    const actor = await requireAdminActor("listings:update");
    const { file } = await fileFrom(request, PHOTO_MAX_BYTES);
    return ok({ image: await addListingPhoto(actor, pageId(String(params.id)), file) }, 201);
  },
});
