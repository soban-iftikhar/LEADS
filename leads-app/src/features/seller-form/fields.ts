import { APPROVED_BY, FACT_TYPES, FURNISHING, hasFact, type TypedFact } from "@/lib/listing-facts";
import { propertyType } from "@/lib/property-types";

/** The questions of the seller's form (DR-63), in order. Which ones show depends on the kind of property. */
export type FormField = {
  key: string;
  label: string;
  kind: "money" | "number" | "text" | "area" | "select" | "type" | "size" | "place" | "long";
  hint?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  /** Needed before it can be sent. */
  required?: boolean;
};

const choices = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));
const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

const FIELDS: FormField[] = [
  { key: "subType", label: "Kind of property", kind: "type", required: true },
  { key: "pricePkr", label: "Price", kind: "money", required: true, placeholder: "1.5 Cr or 85 lakh" },
  { key: "sizeValue", label: "Size", kind: "size", required: true, placeholder: "5" },
  { key: "localityId", label: "Area", kind: "place", required: true },
  { key: "bedrooms", label: "Bedrooms", kind: "number", required: true, placeholder: "3" },
  { key: "bathrooms", label: "Bathrooms", kind: "number", required: true, placeholder: "3" },
  { key: "parkingSpaces", label: "Parking", kind: "number", hint: "How many cars fit in the garage or porch", placeholder: "1" },
  { key: "storeys", label: "Storeys", kind: "number", hint: "How many floors the building has", placeholder: "2" },
  { key: "floor", label: "Which floor is it on", kind: "number", hint: "0 is the ground floor", placeholder: "0" },
  { key: "totalFloors", label: "Floors in the building", kind: "number", placeholder: "5" },
  { key: "yearBuilt", label: "Year built", kind: "number", placeholder: "2018" },
  { key: "furnishing", label: "Furnishing", kind: "select", options: choices(FURNISHING) },
  { key: "possession", label: "Ready for possession", kind: "select", options: YES_NO },
  { key: "installments", label: "On installments", kind: "select", options: YES_NO },
  { key: "approvedBy", label: "Approved by", kind: "select", options: choices(APPROVED_BY) },
  { key: "addressText", label: "Street or block", kind: "text", hint: "Not the house number, if you'd rather not share it", placeholder: "Street 4, Block C" },
  { key: "description", label: "Anything else buyers should know", kind: "long", placeholder: "Gas, water, sun direction, recent work…" },
];

/** Fields for one kind of property, worded for it. Until a kind is picked only the common ones show. */
export function fieldsFor(subType: string): FormField[] {
  const form = propertyType(subType)?.form ?? "";
  return FIELDS.filter((f) => !(f.key in FACT_TYPES) || hasFact(form, f.key as TypedFact)).map((f) => (f.key === "bathrooms" && form === "COMMERCIAL" ? { ...f, label: "Washrooms", required: false } : f));
}

/** Fields the ad left empty come first; the rest are only there to be corrected. */
export function splitFields(fields: FormField[], initial: Record<string, string>): { missing: FormField[]; known: FormField[] } {
  const known = (f: FormField) => !!initial[f.key];
  return { missing: fields.filter((f) => !known(f)), known: fields.filter(known) };
}
