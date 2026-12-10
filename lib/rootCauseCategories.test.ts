import { describe, expect, it } from "vitest";
import { categoryValueFromLabel, rootCauseLabel, type RootCauseCategoryOption } from "./rootCauseCategories";

describe("categoryValueFromLabel", () => {
  it("lowercases and joins words with single underscores", () => {
    expect(categoryValueFromLabel("Network / DNS")).toBe("network_dns");
    expect(categoryValueFromLabel("  Third-party   Vendor ")).toBe("third_party_vendor");
  });
  it("spells out &", () => {
    expect(categoryValueFromLabel("Credentials & Expiration")).toBe("credentials_and_expiration");
  });
  it("is empty when there is nothing to keep", () => {
    expect(categoryValueFromLabel(" / & ")).toBe("and");
    expect(categoryValueFromLabel(" --- ")).toBe("");
  });
});

describe("rootCauseLabel", () => {
  const cats: RootCauseCategoryOption[] = [
    { value: "change", label: "Change", description: "", sortOrder: 10, active: true },
  ];
  it("returns the label for a known value", () => {
    expect(rootCauseLabel("change", cats)).toBe("Change");
  });
  it("falls back to the value when the list doesn't have it", () => {
    expect(rootCauseLabel("network", cats)).toBe("network");
    expect(rootCauseLabel("change", [])).toBe("change");
  });
});
