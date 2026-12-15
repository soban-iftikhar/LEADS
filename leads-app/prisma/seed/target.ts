import { mediaStore, type MediaStore } from "@/server/integrations/media";

/** True when DATABASE_URL is this machine's own database, not the one behind the live sites. */
export const isLocalDb = () => ["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL ?? "").hostname);

/** Where seeded pictures go, or null: files on this disk would be broken images on the live sites. */
export async function seedStore(): Promise<MediaStore | null> {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!isLocalDb() && !(CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET)) return null;
  return mediaStore();
}
