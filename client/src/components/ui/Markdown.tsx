import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { assetUrl } from "@/lib/api";
import { cn } from "./cn";
import { Children, isValidElement, type ReactNode } from "react";

/** Ancre stable d'un titre Markdown (table des matières du blog, v1.12). */
export function headingSlug(text: string): string {
  return (
    "h-" +
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60)
  );
}

function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) =>
      typeof child === "string" || typeof child === "number"
        ? String(child)
        : isValidElement<{ children?: ReactNode }>(child)
          ? textOf(child.props.children)
          : "",
    )
    .join("");
}

/** Titres h2/h3 d'un texte Markdown (hors blocs de code), pour la table des matières. */
export function markdownHeadings(source: string): { level: 2 | 3; text: string; id: string }[] {
  const out: { level: 2 | 3; text: string; id: string }[] = [];
  let fenced = false;
  for (const line of source.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const match = !fenced && /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const text = match[2].replace(/[*_`~]|\[([^\]]*)\]\([^)]*\)/g, (_, label: string | undefined) => label ?? "");
    out.push({ level: match[1].length as 2 | 3, text, id: headingSlug(text) });
  }
  return out;
}

/** Rendu Markdown assaini (aucun HTML brut exécuté). Liens externes ouverts dans un nouvel onglet. */
export function Markdown({
  children,
  className,
  size = "md",
}: {
  children: string;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div className={cn("prose-mac", size === "sm" && "prose-sm", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          a: ({ href, children: content }) => {
            const external = typeof href === "string" && /^https?:\/\//.test(href);
            return (
              <a
                href={href}
                target={external ? "_blank" : undefined}
                rel={external ? "noopener noreferrer" : undefined}
              >
                {content}
              </a>
            );
          },
          h2: ({ children: content }) => <h2 id={headingSlug(textOf(content))}>{content}</h2>,
          h3: ({ children: content }) => <h3 id={headingSlug(textOf(content))}>{content}</h3>,
          img: ({ src, alt }) =>
            typeof src === "string" ? <img src={assetUrl(src)} alt={alt ?? ""} loading="lazy" /> : null,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
