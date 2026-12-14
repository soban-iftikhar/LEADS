"use client";

import { useState, useTransition, type DragEvent } from "react";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { addSiteImage, ApiError } from "@/lib/api";

export const IMAGE_TYPES = "image/png,image/jpeg,image/webp";
const FAILED = "The image couldn't be uploaded. Try again.";

/** Uploads one picture and gives back its address, or says what went wrong. */
export function useImageUpload(onDone: (url: string, file: File) => void) {
  const toast = useToast();
  const [busy, start] = useTransition();
  const upload = (file?: File) => {
    if (!file) return;
    start(async () => {
      try {
        onDone((await addSiteImage(file)).url, file);
      } catch (e) {
        toast(e instanceof ApiError ? (e.errors?.file ?? e.message) : FAILED);
      }
    });
  };
  return { busy, upload };
}

type Props = { id?: string; value: string; size?: string; invalid?: boolean; disabled?: boolean; onChange: (url: string) => void };

/** The large dashed box: click or drop a picture, see it, change it or take it off. */
export function ImagePicker({ id, value, size, invalid, disabled, onChange }: Props) {
  const { busy, upload } = useImageUpload(onChange);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) upload(e.dataTransfer.files[0]);
  };
  return (
    <div className={cx("pickr", invalid && "bad", over && "over", value && "has")} onDragOver={(e) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={drop}>
      <label>
        {value ? (
          // stored pictures can sit on any media host, so they can't go through next/image
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" />
        ) : (
          <span className="pickr-i">
            <Icon name="upload" size={22} />
          </span>
        )}
        <b>{busy ? "Uploading…" : value ? "Click to change the image" : "Click to upload image"}</b>
        <small>Allowed: PNG, JPEG, JPG, WEBP (Max: 5MB){size && ` • ${size}`}</small>
        <input
          id={id}
          type="file"
          className="sr-only"
          accept={IMAGE_TYPES}
          disabled={disabled || busy}
          onChange={(e) => {
            upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {value && !disabled && (
        <button type="button" className="ib sm" aria-label="Remove the image" onClick={() => onChange("")}>
          <Icon name="x" size={16} />
        </button>
      )}
    </div>
  );
}
