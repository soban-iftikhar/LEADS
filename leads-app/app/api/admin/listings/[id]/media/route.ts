import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { requireAdminActor } from "@/server/modules/admin/guard";
import { addListingMedia } from "@/server/modules/admin/listings";
import { fileFrom, VIDEO_MAX_BYTES } from "@/server/modules/listings/uploads";
import { pageId } from "@/server/pages";

// POST /api/admin/listings/:id/media multipart { file } -> 201 { file: { id, kind, title, url } }
// A video or a document buyers may open. Ownership papers go through the listing's own document upload.
export const POST = route({
  auth: "session",
  limits: [{ key: "admin-listing-media", limit: 60, windowSeconds: 3600 }],
  handler: async ({ request, params }) => {
    const actor = await requireAdminActor("listings:update");
    const { file } = await fileFrom(request, VIDEO_MAX_BYTES);
    return ok({ file: await addListingMedia(actor, pageId(String(params.id)), file) }, 201);
  },
});
