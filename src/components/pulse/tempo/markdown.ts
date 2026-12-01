/** Tiny safe markdown tokenizer for Tempo answers: paragraphs, line breaks, - / * / 1. lists, **bold** and allowlisted training links. No HTML. */

export type Inline = { text: string; bold: boolean; href?: string };
export type Block =
  | { type: "paragraph"; lines: Inline[][] }
  | { type: "ul" | "ol"; items: Inline[][] };

/** Unclosed emphasis and links stay as literal text while streaming. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*(.+?)\*\*|\[([^\]\n]+)\]\((\/train\/(?:coach(?:#(?:profile|build|log))?|programme\/templates\/[\da-fA-F]{8}(?:-[\da-fA-F]{4}){3}-[\da-fA-F]{12}))\)/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), bold: false });
    out.push(m[3] ? { text: m[2], bold: false, href: m[3] } : { text: m[1], bold: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), bold: false });
  return out;
}

const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;

/** Safe to call on every streamed delta with the whole accumulated text. */
export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  for (const line of src.replace(/\r\n?/g, "\n").split("\n")) {
    if (line.trim() === "") {
      blocks.push({ type: "paragraph", lines: [] }); // separator, dropped below
      continue;
    }
    const bullet = BULLET.exec(line);
    const number = bullet ? null : NUMBER.exec(line);
    const prev = blocks[blocks.length - 1];
    if (bullet || number) {
      const type = bullet ? "ul" : "ol";
      const item = parseInline((bullet ?? number)![1]);
      if (prev && prev.type === type) prev.items.push(item);
      else blocks.push({ type, items: [item] });
    } else if (prev && prev.type === "paragraph" && prev.lines.length > 0) {
      prev.lines.push(parseInline(line.trim()));
    } else {
      blocks.push({ type: "paragraph", lines: [parseInline(line.trim())] });
    }
  }
  return blocks.filter((b) => b.type !== "paragraph" || b.lines.length > 0);
}
