import "server-only";
import crypto from "node:crypto";
import path from "node:path";
import { v2 as cloudinary, type UploadApiOptions, type UploadApiResponse } from "cloudinary";
import type { MediaStore } from "./index";

type Keys = { cloudName: string; apiKey: string; apiSecret: string };

let configuredFor: string | undefined;

function sdk(keys: Keys) {
  if (configuredFor !== keys.cloudName) {
    cloudinary.config({ cloud_name: keys.cloudName, api_key: keys.apiKey, api_secret: keys.apiSecret, secure: true });
    configuredFor = keys.cloudName;
  }
  return cloudinary;
}

function upload(keys: Keys, data: Buffer, options: UploadApiOptions): Promise<UploadApiResponse> {
  return new Promise((resolve, reject) => {
    sdk(keys)
      .uploader.upload_stream(options, (error, result) => (error || !result ? reject(error ?? new Error("Cloudinary returned no result")) : resolve(result)))
      .end(data);
  });
}

export function cloudinaryStore(keys: Keys): MediaStore {
  return {
    async putImage(data, folder) {
      const r = await upload(keys, data, { folder: `leads/${folder}`, resource_type: "image" });
      return { id: r.public_id, url: r.secure_url };
    },
    async putPublicFile(data, folder, fileName, kind) {
      // raw files keep their extension in the id, so a PDF opens as a PDF
      const raw = kind === "file" ? { resource_type: "raw" as const, public_id: `${crypto.randomUUID()}${path.extname(fileName)}` } : { resource_type: "video" as const };
      const r = await upload(keys, data, { folder: `leads/${folder}`, ...raw });
      return { id: r.public_id, url: r.secure_url };
    },
    async putDocument(data, folder) {
      // "authenticated": not reachable by URL without a signed link
      const r = await upload(keys, data, { folder: `leads/${folder}`, resource_type: "auto", type: "authenticated" });
      return { id: r.public_id };
    },
    async remove(id, kind) {
      await sdk(keys).uploader.destroy(id, kind === "document" ? { type: "authenticated", resource_type: "image" } : { resource_type: kind === "file" ? "raw" : kind });
    },
  };
}
