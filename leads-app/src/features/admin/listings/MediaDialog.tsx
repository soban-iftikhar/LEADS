"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { addListingMediaAsAdmin, addListingPhotoAsAdmin, ApiError } from "@/lib/api";
import { useLoaded } from "@/lib/hooks/useLoaded";
import { listingGalleryAction, removeListingMediaAction, removeListingPhotoAction, type ListingGallery } from "./actions";

const PHOTO = "image/jpeg,image/png,image/webp";
const MEDIA = "video/mp4,video/webm,application/pdf,image/jpeg,image/png";

/** Everything buyers can open on a listing: photos (the first one is the cover), videos and documents. */
export function MediaDialog({ id, canEdit, onClose }: { id: string; canEdit: boolean; onClose: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const { data, error } = useLoaded(() => listingGalleryAction({ id }));
  const [changed, setChanged] = useState<ListingGallery | null>(null);
  const [pending, start] = useTransition();
  const now = changed ?? data;

  /** Uploads one after another, so each file shows as soon as it is stored. */
  const upload = (files: File[], one: (file: File, cur: ListingGallery) => Promise<ListingGallery>) =>
    start(async () => {
      let cur = now ?? { photos: [], files: [] };
      try {
        for (const f of files) {
          cur = await one(f, cur);
          setChanged(cur);
        }
      } catch (e) {
        toast(e instanceof ApiError ? e.message : "The file couldn't be uploaded. Try again.");
      }
      router.refresh();
    });
  const removePhoto = (g: ListingGallery, photoId: string) =>
    start(async () => {
      const r = await removeListingPhotoAction({ id, photoId });
      toast(r.ok ? r.message : r.error);
      if (r.ok) setChanged({ ...g, photos: g.photos.filter((p) => p.id !== photoId) });
    });
  const removeFile = (g: ListingGallery, mediaId: string) =>
    start(async () => {
      const r = await removeListingMediaAction({ id, mediaId });
      toast(r.ok ? r.message : r.error);
      if (r.ok) setChanged({ ...g, files: g.files.filter((f) => f.id !== mediaId) });
    });

  return (
    <Modal wide title="Photos, videos and documents" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      {error && <p role="alert">{error}</p>}
      {!error && !now && <p className="muted">Loading…</p>}
      {now && (
        <>
          {now.photos.length ? (
            <div className="rec-p">
              {now.photos.map((p, i) => (
                <figure key={p.id}>
                  {/* uploaded photos can sit on any media host, so they can't go through next/image */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={i === 0 ? "Cover photo" : `Photo ${i + 1}`} loading="lazy" />
                  {canEdit && (
                    <button type="button" className="mini" aria-label={`Remove photo ${i + 1}`} disabled={pending} onClick={() => removePhoto(now, p.id)}>
                      <Icon name="trash" size={15} />
                    </button>
                  )}
                </figure>
              ))}
            </div>
          ) : (
            <p className="muted">No photos yet.</p>
          )}
          {canEdit && (
            <Picker label="Add photos" accept={PHOTO} busy={pending} onPick={(files) => upload(files, async (f, cur) => ({ ...cur, photos: [...cur.photos, (await addListingPhotoAsAdmin(id, f)).image] }))} />
          )}

          <div className="rec-b">
            <h3>Videos and documents</h3>
            <p className="muted">Buyers can open these: a video, floor plan, brochure or payment plan. Never add ownership papers or ID cards here.</p>
            {now.files.length > 0 && (
              <ul className="rec-f">
                {now.files.map((f) => (
                  <li key={f.id}>
                    <Icon name={f.kind === "VIDEO" ? "play" : "doc"} size={16} />
                    <a href={f.url} target="_blank" rel="noopener noreferrer">
                      {f.title}
                    </a>
                    {canEdit && (
                      <button type="button" className="mini" aria-label={`Remove ${f.title}`} disabled={pending} onClick={() => removeFile(now, f.id)}>
                        <Icon name="trash" size={15} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canEdit && (
              <Picker label="Add videos or documents" accept={MEDIA} busy={pending} onPick={(files) => upload(files, async (f, cur) => ({ ...cur, files: [...cur.files, (await addListingMediaAsAdmin(id, f)).file] }))} />
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function Picker({ label, accept, busy, onPick }: { label: string; accept: string; busy: boolean; onPick: (files: File[]) => void }) {
  return (
    <label className="btn rec-add">
      <Icon name="plus" size={16} />
      {busy ? "Saving…" : label}
      <input
        type="file"
        accept={accept}
        multiple
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          onPick(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </label>
  );
}
