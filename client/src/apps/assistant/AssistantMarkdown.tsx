import { useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { assetUrl } from "@/lib/api";
import { EXTERNAL_LINK } from "@/lib/openUrl";
import { cn } from "@/components/ui";

/** Nœud hast minimal (évite une dépendance directe aux types `hast`). */
type HastNode = { type: string; value?: string; children?: HastNode[] };

/**
 * Effet de frappe sûr (R-44) : le Markdown complet est analysé et assaini, puis seuls les `limit` premiers
 * caractères des nœuds texte sont conservés. Jamais de source tronquée, jamais d'innerHTML.
 */
function rehypeReveal(limit: number) {
  return () => (tree: HastNode) => {
    let remaining = limit;
    const walk = (node: HastNode): boolean => {
      if (node.type === "text" && typeof node.value === "string") {
        if (remaining <= 0) return false;
        if (node.value.length > remaining) node.value = node.value.slice(0, remaining);
        remaining -= node.value.length;
        return true;
      }
      if (!node.children) return remaining > 0;
      const kept: HastNode[] = [];
      for (const child of node.children) {
        if (remaining <= 0) break;
        if (walk(child)) kept.push(child);
      }
      node.children = kept;
      return kept.length > 0 || node.type === "root";
    };
    walk(tree);
  };
}

/** R-43 : liens `https:`, `mailto:` et fichiers du site (`/assets/`, `/uploads/`) ; images du site uniquement. */
const SITE_FILE = /^\/(assets|uploads)\/[^\s]*$/;
function safeHref(href: string | undefined): string | null {
  if (!href) return null;
  if (SITE_FILE.test(href)) return href;
  try {
    const url = new URL(href);
    return url.protocol === "https:" || url.protocol === "mailto:" ? url.href : null;
  } catch {
    return null;
  }
}

const components: Components = {
  a: ({ href, children }) => {
    const safe = safeHref(href);
    if (!safe) return <span>{children}</span>;
    const external = safe.startsWith("https:");
    return (
      <a
        href={SITE_FILE.test(safe) ? assetUrl(safe) : safe}
        {...(external ? EXTERNAL_LINK : {})}
        className="cursor-pointer"
      >
        {children}
      </a>
    );
  },
  img: ({ src, alt }) =>
    typeof src === "string" && SITE_FILE.test(src) ? <img src={assetUrl(src)} alt={alt ?? ""} loading="lazy" /> : null,
};

/** Markdown de l'Assistant : schéma `rehype-sanitize` par défaut, jamais `rehype-raw`. `reveal` = caractères visibles. */
export function AssistantMarkdown({
  children,
  reveal,
  className,
}: {
  children: string;
  reveal?: number;
  className?: string;
}) {
  const rehypePlugins = useMemo(
    () => (reveal === undefined ? [rehypeSanitize] : [rehypeSanitize, rehypeReveal(reveal)]),
    [reveal],
  );
  return (
    <div className={cn("prose-mac prose-sm", className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={rehypePlugins} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
