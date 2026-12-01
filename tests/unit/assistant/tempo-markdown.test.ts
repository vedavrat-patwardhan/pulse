import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "@/components/pulse/tempo/markdown";

const flat = (parts: { text: string }[]) => parts.map((p) => p.text).join("");

describe("tempo markdown", () => {
  it("parses bold and leaves an unclosed ** literal", () => {
    expect(parseInline("a **b** c")).toEqual([{ text: "a ", bold: false }, { text: "b", bold: true }, { text: " c", bold: false }]);
    expect(parseInline("a **b")).toEqual([{ text: "a **b", bold: false }]);
  });
  it("splits paragraphs and keeps single line breaks", () => {
    const b = parseMarkdown("one\ntwo\n\nthree");
    expect(b).toHaveLength(2);
    expect(b[0]).toMatchObject({ type: "paragraph" });
    expect(b[0].type === "paragraph" && b[0].lines.map(flat)).toEqual(["one", "two"]);
  });
  it("parses bullet and numbered lists after a lead-in line", () => {
    const b = parseMarkdown("Logged:\n- 2 roti\n* 1 katori dal\n1. first\n2) second");
    expect(b.map((x) => x.type)).toEqual(["paragraph", "ul", "ol"]);
    expect(b[1].type === "ul" && b[1].items.map(flat)).toEqual(["2 roti", "1 katori dal"]);
    expect(b[2].type === "ol" && b[2].items.map(flat)).toEqual(["first", "second"]);
  });
  it("keeps HTML and external links as literal text", () => {
    const b = parseMarkdown("<script>alert(1)</script> [x](http://e.com)");
    expect(b[0].type === "paragraph" && flat(b[0].lines[0])).toBe("<script>alert(1)</script> [x](http://e.com)");
  });
  it("renders training links and keeps arbitrary internal destinations as text", () => {
    expect(parseInline("[Open trainer](/train/coach#profile)")).toEqual([{ text: "Open trainer", bold: false, href: "/train/coach#profile" }]);
    expect(parseInline("[Open](/train/coach/../../me)")).toEqual([{ text: "[Open](/train/coach/../../me)", bold: false }]);
  });
  it("is stable on partial streamed text", () => {
    expect(() => ["", "-", "- ", "- **", "1.", "**a"].forEach(parseMarkdown)).not.toThrow();
    expect(parseMarkdown("")).toEqual([]);
  });
});
