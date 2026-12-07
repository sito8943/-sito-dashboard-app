import { describe, expect, it } from "vitest";

import { getThemeBootScript } from "../src/lib/utils/theme/utils";

describe("getThemeBootScript", () => {
  it("escapes values that could break out of the inline <script>", () => {
    const script = getThemeBootScript({
      storageKey: '</script><script>alert("x")</script> ',
    });

    expect(script).not.toContain("</script>");
    expect(script).not.toContain("<");
    expect(script).not.toContain(" ");
    expect(script).toContain("\\u003C\\u002Fscript\\u003E");
  });

  it("keeps the storage key readable at runtime", () => {
    const key = "a</b>";
    const script = getThemeBootScript({ storageKey: key });
    const literal = script.match(/localStorage\.getItem\((.*?)\);/)?.[1];

    expect(literal && JSON.parse(literal)).toBe(key);
  });

  it("falls back to the default mode when given an invalid one", () => {
    const script = getThemeBootScript({
      defaultMode: '"+alert(1)+"' as never,
    });

    expect(script).not.toContain("alert");
    expect(script).toContain('m="system"');
  });
});
