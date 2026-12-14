// Buyer-site wording for prices, sizes, phones and listing numbers (DESIGN_GUIDE 7.4).

const CRORE = 10_000_000;
const LAC = 100_000;

const trim = (n: number, digits: number) => n.toFixed(digits).replace(/\.?0+$/, "");

/** "PKR 85 Lac" under one crore, "PKR 1.15 Crore" from one crore up. */
export function priceLong(pkr: number): string {
  if (pkr >= CRORE) return `PKR ${trim(pkr / CRORE, 2)} Crore`;
  if (pkr >= LAC) return `PKR ${trim(pkr / LAC, 1)} Lac`;
  return `PKR ${pkr.toLocaleString("en-US")}`;
}

/** Card and pin form: "1.15 Cr", "85 Lac". */
export function priceShort(pkr: number): string {
  if (pkr >= CRORE) return `${trim(pkr / CRORE, 2)} Cr`;
  if (pkr >= LAC) return `${trim(pkr / LAC, 1)} Lac`;
  return `${Math.round(pkr / 1000)}k`;
}

export type SizeFacts = { sizeValue: number | null; sizeUnit: string; sizeSqft: number | null };

/** Size in marla, from the listing's own unit (1 Kanal = 20 Marla). Null for sq ft listings. */
export function marlaOf(s: SizeFacts): number | null {
  if (s.sizeValue === null) return null;
  if (s.sizeUnit === "MARLA") return s.sizeValue;
  if (s.sizeUnit === "KANAL") return s.sizeValue * 20;
  return null;
}

/** "10 Marla", "1 Kanal", "1,650 sq ft". Whole kanals are shown as kanal. */
export function sizeText(s: SizeFacts): string {
  const m = marlaOf(s);
  if (m !== null) return m >= 20 && m % 20 === 0 ? `${m / 20} Kanal` : `${trim(m, 2)} Marla`;
  const sqft = s.sizeSqft ?? (s.sizeUnit === "SQFT" ? s.sizeValue : null);
  if (sqft !== null) return `${Math.round(sqft).toLocaleString("en-US")} sq ft`;
  if (s.sizeValue !== null && s.sizeUnit === "SQYD") return `${trim(s.sizeValue, 0)} sq yd`;
  return "";
}

/** "1 Kanal (4,500 sq ft)"; the sq ft figure comes from the database, never a fixed factor. */
export function sizeWithSqft(s: SizeFacts): string {
  const main = sizeText(s);
  if (s.sizeSqft === null || main.endsWith("sq ft")) return main;
  return `${main} (${Math.round(s.sizeSqft).toLocaleString("en-US")} sq ft)`;
}

/** "49.0 Lac / marla", or null when the listing is not sold by marla. */
export function perMarlaText(pkr: number, s: SizeFacts): string | null {
  const m = marlaOf(s);
  if (!m) return null;
  return `${(pkr / m / LAC).toFixed(1)} Lac / marla`;
}

/** "PKR 16,061 / sq ft" for flats and shops. */
export function perSqftText(pkr: number, s: SizeFacts): string | null {
  if (!s.sizeSqft) return null;
  return `PKR ${Math.round(pkr / s.sizeSqft).toLocaleString("en-US")} / sq ft`;
}

/** Public listing number from the id: "LDS-3F2A1". Stable, short, and not the database id itself. */
export function listingRef(id: string): string {
  return `LDS-${id.replace(/-/g, "").slice(0, 5).toUpperCase()}`;
}

/** "0300 1234567" from any Pakistani mobile form. */
export function phoneLocal(raw: string): string {
  const d = raw.replace(/\D/g, "");
  const core = d.startsWith("92") ? d.slice(2) : d.startsWith("0") ? d.slice(1) : d;
  return core.length === 10 ? `0${core.slice(0, 3)} ${core.slice(3)}` : raw;
}

/** "+923001234567" for tel: links. */
export function phoneE164(raw: string): string {
  const d = raw.replace(/\D/g, "");
  const core = d.startsWith("92") ? d.slice(2) : d.startsWith("0") ? d.slice(1) : d;
  return `+92${core}`;
}

export function whatsappDraft(title: string, locality: string, ref: string): string {
  return `Assalam o alaikum, I saw your ${title} in ${locality} on LEADS (${ref}). Is it still available?`;
}

export function whatsappHref(phone: string, text: string): string {
  return `https://wa.me/${phoneE164(phone).slice(1)}?text=${encodeURIComponent(text)}`;
}

/** "New", "1–5 years", "6–10 years", "10+ years". */
export function ageBucket(yearBuilt: number, now = new Date()): string {
  const age = now.getFullYear() - yearBuilt;
  if (age <= 1) return "New";
  if (age <= 5) return "1–5 years";
  if (age <= 10) return "6–10 years";
  return "10+ years";
}

/** "3rd" */
export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "14:00" -> "2 pm" */
export function slotText(slot: string): string {
  const [h = 0, m = 0] = slot.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}
