import { describe, expect, it } from "vitest";
import { canonicalTokens, cleanQuery, haystackHasToken, tokenVariants } from "@/modules/nutrition/domain/search-terms";

describe("food search terms", () => {
  it("cleans punctuation, case and spaces", () => {
    expect(cleanQuery("  Potato,  Sabji!! ")).toBe("potato sabji");
  });
  it.each([
    ["sabji", "sabzi"], ["subzi", "sabzi"], ["subji", "sabzi"], ["sabjee", "sabzi"],
    ["chapathi", "roti"], ["chapatti", "roti"], ["phulka", "roti"],
    ["parantha", "paratha"], ["prantha", "paratha"],
    ["daal", "dal"], ["dhal", "dal"],
    ["dahi", "curd"], ["yoghurt", "curd"], ["yogurt", "curd"],
    ["alu", "aloo"], ["potato", "aloo"],
    ["gobhi", "gobi"], ["cauliflower", "gobi"],
    ["panir", "paneer"], ["channa", "chana"], ["chole", "chana"],
    ["kidney beans", "rajma"], ["idly", "idli"], ["dosai", "dosa"], ["uppit", "upma"], ["pohe", "poha"], ["bhaji", "bhaji"],
  ])("%s -> %s", (input, canon) => {
    expect(canonicalTokens(input)).toEqual([canon]);
  });
  it("drops fillers when terms remain", () => {
    expect(canonicalTokens("potato sabji")).toEqual(["aloo", "sabzi"]);
    expect(canonicalTokens("wheat roti")).toEqual(["roti"]);
    expect(canonicalTokens("a bowl of homemade dal")).toEqual(["dal"]);
    expect(canonicalTokens("home made plain curd")).toEqual(["curd"]);
    expect(canonicalTokens("2 rotis with some dahi")).toEqual(["roti", "curd"]);
    expect(canonicalTokens("dahi rice")).toEqual(["curd", "rice"]);
  });
  it("keeps filler words when they are all there is", () => {
    expect(canonicalTokens("plain")).toEqual(["plain"]);
    expect(canonicalTokens("bowl")).toEqual(["bowl"]);
  });
  it("matches spellings in a haystack", () => {
    expect(haystackHasToken("aloo sabzi aloo sabji", "sabzi")).toBe(true);
    expect(haystackHasToken("roti (phulka) chapati", "roti")).toBe(true);
    expect(haystackHasToken("dal fry", "curd")).toBe(false);
    expect(tokenVariants("curd")).toContain("dahi");
  });
});
