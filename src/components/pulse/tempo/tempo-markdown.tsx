import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { parseMarkdown, type Inline } from "./markdown";

const inline = (parts: Inline[]): ReactNode =>
  parts.map((p, i) => {
    if (p.href) return <Link key={i} href={p.href} className="font-medium text-primary underline underline-offset-2">{p.text}</Link>;
    return p.bold ? <strong key={i} className="font-semibold">{p.text}</strong> : <Fragment key={i}>{p.text}</Fragment>;
  });

/** Renders Tempo's answer text as safe minimal markdown (React escapes all text; nothing is parsed as HTML). */
export function TempoMarkdown({ text }: { text: string }) {
  return (
    <>
      {parseMarkdown(text).map((b, i) => {
        if (b.type === "paragraph")
          return (
            <p key={i}>
              {b.lines.map((line, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(line)}
                </Fragment>
              ))}
            </p>
          );
        const Tag = b.type;
        return (
          <Tag key={i} className={`flex flex-col gap-1 pl-5 ${b.type === "ul" ? "list-disc" : "list-decimal"}`}>
            {b.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </Tag>
        );
      })}
    </>
  );
}
