import { describe, expect, it } from "vitest";
import { templateSchema } from "./schema";

const base = { key: "buyer_first", purpose: "BUYER_CAMPAIGN", language: "EN", body: "Hello {{buyer_name}}, see {{ link }}", metaStatus: "PENDING" } as const;
const paths = (v: unknown) => templateSchema.safeParse(v).error?.issues.map((i) => i.path.join(".")) ?? [];

describe("message template form", () => {
  it("takes placeholders the worker can fill", () => {
    expect(paths(base)).toEqual([]);
    expect(paths({ ...base, purpose: "PROSPECT_SELLER", body: "Salam {{seller_name}}, {{listing_title}}" })).toEqual([]);
  });

  it("refuses ones it can't, per message kind", () => {
    expect(paths({ ...base, body: "Hello {{name}}, how are you" })).toEqual(["body"]);
    expect(paths({ ...base, purpose: "PROSPECT_SELLER", body: "Salam {{seller_name}}, {{link}}" })).toEqual(["body"]);
  });

  it("an approved template names itself", () => {
    expect(paths({ ...base, metaStatus: "APPROVED" })).toEqual(["waTemplateName"]);
    expect(paths({ ...base, metaStatus: "APPROVED", waTemplateName: "buyer_first" })).toEqual([]);
  });
});
