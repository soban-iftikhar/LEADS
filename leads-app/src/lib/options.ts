/** One choice of a dropdown. */
export type Option = { value: string; label: string };

const order = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** Every dropdown lists its choices A to Z ("2" before "10"). A placeholder is drawn separately, on top. */
export const byLabel = <T extends { label: string }>(options: readonly T[]): T[] => [...options].sort((a, b) => order.compare(a.label, b.label));

export const YES_NO: Option[] = [
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
];
