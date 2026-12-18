import { describe, expect, it } from "vitest";
import { cleanAdText } from "./ad-text";
import { adSize, adType, photoUrls, pickType, privateAddress, sellerName } from "./rules";

describe("adType", () => {
  it("maps portal categories to the form type and property type", () => {
    expect(adType("residential_plot", "")).toEqual({ form: "PLOT", type: "residential-plot" });
    expect(adType("office", "")).toEqual({ form: "COMMERCIAL", type: "office" });
    expect(adType("commercial_other", "")).toEqual({ form: "COMMERCIAL", type: "other-commercial" });
  });
  it("reads a lower portion from the ad's words", () => {
    expect(adType("portion", "Upper portion for sale")?.type).toBe("upper-portion");
    expect(adType("portion", "Lower portion with separate gate")?.type).toBe("lower-portion");
  });
  it("refuses kinds we don't list", () => expect(adType("hostel", "")).toBeNull());
});

describe("pickType", () => {
  it("takes the AI's type only when it belongs to the same form type", () => {
    expect(pickType("PLOT", "residential-plot", "plot-file")).toBe("plot-file");
    expect(pickType("PLOT", "residential-plot", "shop")).toBe("residential-plot");
    expect(pickType("HOUSE", "house", null)).toBe("house");
  });
});

describe("adSize", () => {
  it("keeps the form's own units", () => {
    expect(adSize(10, "marla", 2250)).toEqual({ value: 10, unit: "MARLA" });
    expect(adSize(1, "kanal", 4500)).toEqual({ value: 1, unit: "KANAL" });
  });
  it("turns square metres into kanal, marla or sq ft", () => {
    expect(adSize(418.06, "sqm", 4500)).toEqual({ value: 1, unit: "KANAL" });
    expect(adSize(104.52, "sqm", 1125)).toEqual({ value: 5, unit: "MARLA" });
    expect(adSize(92.9, "sqm", 1000)).toEqual({ value: 1000, unit: "SQFT" });
  });
  it("has nothing without a size", () => expect(adSize(0, "sqm", 0)).toBeNull());
});

describe("photoUrls", () => {
  const ad = "https://www.graana.com/property/123";
  it("keeps https addresses in order, without repeats, up to the limit", () => {
    const urls = ["https://images.olx.com.pk/a.jpg", "https://images.olx.com.pk/a.jpg", "https://mk.ilaan.com/b.jpg", "https://mk.ilaan.com/c.jpg"];
    expect(photoUrls(urls, ad, 2)).toEqual(["https://images.olx.com.pk/a.jpg", "https://mk.ilaan.com/b.jpg"]);
  });
  it("reads relative paths against the ad's page", () => {
    expect(photoUrls(["/images/original/abc"], ad, 5)).toEqual(["https://www.graana.com/images/original/abc"]);
  });
  it("refuses anything that could reach our own network", () => {
    const bad = [
      "http://images.olx.com.pk/a.jpg",
      "https://127.0.0.1/a.jpg",
      "https://2130706433/a.jpg",
      "https://[::1]/a.jpg",
      "https://localhost/a.jpg",
      "https://db.internal/a.jpg",
      "https://images.olx.com.pk:8443/a.jpg",
      "https://user:pw@images.olx.com.pk/a.jpg",
      "file:///etc/passwd",
      "//127.0.0.1/a.jpg",
    ];
    expect(photoUrls(bad, "https://www.olx.com.pk/item/1", 10)).toEqual([]);
  });
  it("finds no relative photos for an ad page that isn't https", () => {
    expect(photoUrls(["/images/a.jpg"], "http://www.graana.com/p/1", 5)).toEqual([]);
  });
});

describe("privateAddress", () => {
  it("knows private, loopback and link-local ranges", () => {
    for (const a of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "172.20.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0", "224.0.0.1"]) expect(privateAddress(a, 4)).toBe(true);
    for (const a of ["::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "ff02::1"]) expect(privateAddress(a, 6)).toBe(true);
  });
  it("lets public addresses through", () => {
    expect(privateAddress("104.18.2.3", 4)).toBe(false);
    expect(privateAddress("172.32.0.1", 4)).toBe(false);
    expect(privateAddress("2606:4700::1", 6)).toBe(false);
  });
});

describe("sellerName", () => {
  it("drops numbers and links, and falls back in order", () => {
    expect(sellerName("Ali Khan 0300-1234567", "Other")).toBe("Ali Khan");
    expect(sellerName("Ali Khan - +92 300 1234567")).toBe("Ali Khan");
    expect(sellerName("0300 1234567", null, "Star Estate")).toBe("Star Estate");
    expect(sellerName(null, "")).toBe("Property owner");
  });
});

describe("cleanAdText", () => {
  it("removes numbers, links and calls to reach the advertiser", () => {
    const text = cleanAdText("Brand new 5 marla house near park. Call 0300-1234567 for details. www.example.com");
    expect(text).toContain("Brand new 5 marla house near park.");
    expect(text).not.toMatch(/0300|www|Call/);
  });
});
