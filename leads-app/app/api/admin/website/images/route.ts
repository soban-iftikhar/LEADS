import type { Permission } from "@/lib/access/modules";
import { actorOf, mayInConsole } from "@/server/access";
import { forbidden } from "@/server/http/errors";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { mediaStore } from "@/server/integrations/media";
import { fileFrom, preparePhoto, SITE_IMAGE_MAX_BYTES } from "@/server/modules/listings/uploads";

/** Anyone who writes blogs or edits the website. */
const ANY_OF: Permission[] = ["blog:create", "blog:update", "website:update"];

// POST /api/admin/website/images multipart { file } -> 201 { url }
// Pictures of the website itself: blog covers, pictures inside a blog, page banners.
export const POST = route({
  auth: "session",
  limits: [{ key: "admin-site-image", limit: 60, windowSeconds: 3600 }],
  handler: async ({ request, auth }) => {
    const actor = await actorOf(auth);
    if (!ANY_OF.some((p) => mayInConsole(actor, p))) throw forbidden();
    const { file } = await fileFrom(request, SITE_IMAGE_MAX_BYTES);
    const { url } = await (await mediaStore()).putImage(await preparePhoto(file), "site");
    return ok({ url }, 201);
  },
});
