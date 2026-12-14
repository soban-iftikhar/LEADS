import type { Decision } from "@/features/admin/resource-table/ReviewDialog";
import { approveListingAction, askListingInfoAction, rejectListingAction } from "./actions";

/** The three answers to a listing waiting for review, on both listing screens. */
export const listingReview: { title: string; decisions: Decision[] } = {
  title: "Review listing",
  decisions: [
    { label: "Reject", ask: "Why is it rejected? The customer reads this.", run: rejectListingAction },
    { label: "Ask for info", ask: "What should the customer add?", run: askListingInfoAction },
    { label: "Approve", run: approveListingAction },
  ],
};
