import { expect, test } from "vitest";
import { myntraAdapter } from "../src/content/adapters/myntra";

// Myntra tee charts list Chest, Front Length, Across Shoulder, Sleeve Length.
// Sleeve Length used to overwrite Front Length on the length axis.
test("Myntra Sleeve Length does not replace Front Length", () => {
  const pdpData = {
    id: 1, name: "Tee", brand: { name: "B" },
    analytics: { gender: "Men", subCategory: "Topwear", articleType: "Tshirts" },
    sizes: [{
      label: "M",
      measurements: [
        { name: "Chest", value: "40", unit: "Inches" },
        { name: "Front Length", value: "28.7", unit: "Inches" },
        { name: "Across Shoulder", value: "17", unit: "Inches" },
        { name: "Sleeve Length", value: "8", unit: "Inches" },
      ],
    }],
  };
  const doc = {
    querySelectorAll: () => [{ textContent: `window.__myx = ${JSON.stringify({ pdpData })};` }],
  } as unknown as Document;

  const r = myntraAdapter.parse(doc, "https://www.myntra.com/tshirts/b/tee/1/buy");
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.product.measurements.M.length).toBe(28.7);
});
