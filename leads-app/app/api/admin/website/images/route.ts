import { can } from "@/lib/access/modules";
import { forbidden } from "@/server/http/errors";
import { ok } from "@/server/http/response";
import { route } from "@/server/http/route";
import { mediaStore } from "@/server/integrations/media";
import { requireAdminActor } from "@/server/modules/admin/guard";
import { fileFrom, preparePhoto, SITE_IMAGE_MAX_BYTES } from "@/server/modules/listings/uploads";

// POST /api/admin/website/images multipart { file } -> 201 { url }
// Pictures of the website itself: blog covers, pictures inside a blog, page banners.
export const POST = route({
  auth: "session",
  limits: [{ key: "admin-site-image", limit: 60, windowSeconds: 3600 }],
  handler: async ({ request }) => {
    const { grants } = await requireAdminActor("website:view");
    if (!can(grants, "website", "create") && !can(grants, "website", "update")) throw forbidden();
    const { file } = await fileFrom(request, SITE_IMAGE_MAX_BYTES);
    const { url } = await (await mediaStore()).putImage(await preparePhoto(file), "site");
    return ok({ url }, 201);
  },
});
