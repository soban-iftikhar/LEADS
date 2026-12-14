"use client";

import { useState, type ComponentProps } from "react";
import { ResourceTable } from "@/features/admin/resource-table/ResourceTable";
import { RowButton } from "@/features/admin/resource-table/RowButton";
import { saveListingAction } from "./actions";
import { MediaDialog } from "./MediaDialog";
import { listingReview } from "./review";

/** All listings and the review queue: the list engine plus the photos and files of each listing. */
export function ListingsScreen(list: Omit<ComponentProps<typeof ResourceTable>, "save" | "review" | "rowExtras">) {
  const [media, setMedia] = useState<string | null>(null);
  return (
    <>
      <ResourceTable {...list} save={saveListingAction} review={listingReview} rowExtras={(row) => <RowButton icon="img" label="Photos and files" onClick={() => setMedia(row.id)} />} />
      {media && <MediaDialog id={media} canEdit={list.can.update} onClose={() => setMedia(null)} />}
    </>
  );
}
