import { describe, expect, it } from "vite-plus/test";

import { GRUVBOX_THEME_ID, OPENSTARS_THEME_ID } from "~/themePalette";
import { pixelCatsVariantForTheme } from "./PixelCatsBackground";

describe("pixelCatsVariantForTheme", () => {
  it("selects space cats for the OpenStars theme", () => {
    expect(pixelCatsVariantForTheme(OPENSTARS_THEME_ID)).toBe("space");
  });

  it("keeps classic cats for Gruvbox and other themes", () => {
    expect(pixelCatsVariantForTheme(GRUVBOX_THEME_ID)).toBe("classic");
    expect(pixelCatsVariantForTheme("ocean")).toBe("classic");
    expect(pixelCatsVariantForTheme(null)).toBe("classic");
  });
});
