import { useState, type CSSProperties, type ReactNode } from "react";
import { Check, Copy, Play } from "lucide-react";
import {
  headingAnchor,
  isExternalHref,
  isMediaUrl,
  isSafeHref,
  type Background,
  type Block,
  type Inline,
  type MediaItem,
  type Width,
} from "@/api/blocks";
import type { ImageVariantsMap } from "@/api/types";
import { assetUrl } from "@/lib/api";
import { variantsOf } from "@/lib/imageVariants";
import { cn } from "../ui/cn";
import { ResponsiveImage } from "../ui/ResponsiveImage";

/** Largeurs du contrat (client) : texte limité à la colonne de lecture (≈ 700 px), médias plus larges. */
const WIDTHS: Record<Width, string> = {
  narrow: "max-w-[640px]",
  normal: "max-w-[760px]",
  wide: "max-w-[1100px]",
  full: "max-w-none",
};
const TEXT_TYPES = new Set(["paragraph", "heading", "list", "quote", "code", "divider", "spacer", "cta"]);

/** Texte enrichi : marques imbriquées en éléments React (jamais de HTML), liens filtrés par la règle URL. */
export function InlineContent({ content }: { content: Inline[] }) {
  return (
    <>
      {content.map((part, index) => {
        let node: ReactNode = part.text;
        for (const mark of part.marks ?? []) {
          if (mark.type === "bold") node = <strong className="font-semibold text-white">{node}</strong>;
          else if (mark.type === "italic") node = <em>{node}</em>;
          else if (mark.type === "underline") node = <u className="underline-offset-2">{node}</u>;
          else if (mark.type === "strike") node = <s>{node}</s>;
          else if (mark.type === "code")
            node = <code className="rounded-[4px] bg-white/[0.09] px-1 py-px font-mono text-[0.88em]">{node}</code>;
        }
        const link = part.marks?.find((mark) => mark.type === "link");
        if (link && link.type === "link" && isSafeHref(link.href)) {
          const external = isExternalHref(link.href);
          node = (
            <a
              href={link.href}
              target={external ? "_blank" : undefined}
              rel={external ? "noopener noreferrer" : undefined}
              className="text-mac-blue underline decoration-mac-blue/40 underline-offset-2 hover:decoration-mac-blue"
            >
              {node}
            </a>
          );
        }
        return <span key={index}>{node}</span>;
      })}
    </>
  );
}

function backgroundStyle(background: Background | undefined): { className: string; style?: CSSProperties } {
  if (!background || background.kind === "none") return { className: "" };
  if (background.kind === "color") {
    const colors = {
      gray: "bg-white/[0.06]",
      accent: "bg-mac-accent/15",
      dark: "bg-black/45",
      light: "bg-[#f5f5f7] text-[#1d1d1f] [&_*]:text-inherit",
    };
    return { className: cn("rounded-[14px] px-6 py-5", colors[background.color]) };
  }
  // R-54 : `background-image` construit uniquement à partir d'une MediaUrl validée.
  if (!isMediaUrl(background.url)) return { className: "rounded-[14px] px-6 py-8 bg-black/45" };
  const dim = Math.min(0.8, Math.max(0, Number(background.dim) || 0));
  return {
    className: "rounded-[14px] px-6 py-8 bg-cover bg-center",
    style: {
      backgroundImage: `linear-gradient(rgb(0 0 0 / ${dim}), rgb(0 0 0 / ${dim})), url("${assetUrl(background.url)}")`,
    },
  };
}

function Figure({ item, variants, sizes }: { item: MediaItem; variants?: ImageVariantsMap; sizes: string }) {
  return (
    <figure className="min-w-0">
      <ResponsiveImage
        src={item.url}
        variants={variantsOf(variants, item.url)}
        alt={item.alt}
        sizes={sizes}
        className="w-full rounded-[10px] bg-white/[0.04] object-cover"
      />
      {item.caption && <figcaption className="mt-2 text-center text-[12.5px] text-white/55">{item.caption}</figcaption>}
    </figure>
  );
}

/** YouTube en click-to-load (youtube-nocookie) : aucune requête vers Google avant le clic. */
function YoutubeEmbed({ videoId, title }: { videoId: string; title: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="relative aspect-video overflow-hidden rounded-[10px] bg-black">
      {loaded ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
          title={title}
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="h-full w-full"
        />
      ) : (
        <button
          type="button"
          onClick={() => setLoaded(true)}
          data-testid="block-youtube-load"
          className="group grid h-full w-full place-items-center bg-[radial-gradient(circle_at_50%_40%,#2a2a2e,#0b0b0c)] text-white outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70"
        >
          <span className="flex flex-col items-center gap-2">
            <span className="grid h-14 w-20 place-items-center rounded-[14px] bg-[#ff0033] transition-transform group-hover:scale-105 motion-reduce:transition-none">
              <Play size={26} fill="currentColor" aria-hidden="true" />
            </span>
            <span className="text-[12.5px] text-white/75">Charger la vidéo YouTube</span>
            <span className="max-w-[80%] text-[11px] text-white/45">
              En cliquant, la vidéo est chargée depuis youtube-nocookie.com.
            </span>
          </span>
        </button>
      )}
    </div>
  );
}

function CodeBlock({ code, language }: { code: string; language: string | null }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Presse-papiers refusé : rien à faire.
    }
  };
  return (
    <div className="group relative overflow-hidden rounded-[10px] bg-[#1e1e20] shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.08)] [color-scheme:dark]">
      <div className="flex h-8 items-center justify-between border-b border-[#ffffff14] px-3 text-[11px] text-[#ffffff80]">
        <span>{language ?? "texte"}</span>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label="Copier le code"
          className="grid h-6 w-6 place-items-center rounded-[5px] text-[#ffffff8c] outline-none hover:bg-[#ffffff1a] hover:text-[#fff] focus-visible:ring-2 focus-visible:ring-mac-blue/70"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-[1.6] text-[#e6e6e6]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const SPACES = { sm: "h-4", md: "h-8", lg: "h-14", xl: "h-24" };
const RATIOS = {
  "1-1": "md:grid-cols-2",
  "1-2": "md:grid-cols-[1fr_2fr]",
  "2-1": "md:grid-cols-[2fr_1fr]",
  "1-1-1": "md:grid-cols-3",
  "1-1-1-1": "md:grid-cols-2 lg:grid-cols-4",
};

function BlockBody({ block, variants, title }: { block: Block; variants?: ImageVariantsMap; title: string }) {
  switch (block.type) {
    case "paragraph":
      return (
        <p className="min-h-[1em]">
          <InlineContent content={block.content} />
        </p>
      );
    case "heading": {
      const Tag = `h${block.level}` as "h2" | "h3" | "h4";
      const size = { 2: "text-[1.55em] mt-[1.4em]", 3: "text-[1.25em] mt-[1.2em]", 4: "text-[1.08em] mt-[1em]" }[
        block.level
      ];
      return (
        <Tag
          id={headingAnchor(block.id)}
          className={cn("scroll-mt-6 leading-tight font-bold tracking-tight text-white", size)}
        >
          <InlineContent content={block.content} />
        </Tag>
      );
    }
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag className={cn("space-y-1.5 pl-6", block.ordered ? "list-decimal" : "list-disc", "marker:text-white/45")}>
          {block.items.map((item, index) => (
            <li key={index}>
              <InlineContent content={item} />
            </li>
          ))}
        </Tag>
      );
    }
    case "quote":
      return (
        <blockquote className="border-l-[3px] border-mac-accent/80 pl-4 text-[1.06em] text-white/85 italic">
          <p>
            <InlineContent content={block.content} />
          </p>
          {block.cite && <cite className="mt-2 block text-[0.85em] text-white/55 not-italic">— {block.cite}</cite>}
        </blockquote>
      );
    case "code":
      return <CodeBlock code={block.code} language={block.language} />;
    case "image":
      return (
        <Figure
          item={block}
          variants={variants}
          sizes={
            block.width === "full"
              ? "100vw"
              : block.width === "wide"
                ? "(max-width: 1100px) 100vw, 1100px"
                : "(max-width: 760px) 100vw, 760px"
          }
        />
      );
    case "gallery": {
      if (block.layout === "carousel") {
        return (
          <div
            className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2"
            role="list"
            aria-label="Galerie"
          >
            {block.images.map((image, index) => (
              <div key={index} role="listitem" className="w-[80%] shrink-0 snap-center sm:w-[60%]">
                <Figure item={image} variants={variants} sizes="(max-width: 760px) 80vw, 460px" />
              </div>
            ))}
          </div>
        );
      }
      const cols = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 md:grid-cols-4" }[block.columns];
      if (block.layout === "masonry") {
        const masonry = { 2: "sm:columns-2", 3: "sm:columns-3", 4: "sm:columns-2 md:columns-4" }[block.columns];
        return (
          <div className={cn("columns-1 gap-3 [&>figure]:mb-3 [&>figure]:break-inside-avoid", masonry)}>
            {block.images.map((image, index) => (
              <Figure
                key={index}
                item={image}
                variants={variants}
                sizes={`(max-width: 640px) 100vw, ${Math.round(1100 / block.columns)}px`}
              />
            ))}
          </div>
        );
      }
      return (
        <div className={cn("grid grid-cols-1 gap-3 [&_img]:aspect-[4/3]", cols)}>
          {block.images.map((image, index) => (
            <Figure
              key={index}
              item={image}
              variants={variants}
              sizes={`(max-width: 640px) 100vw, ${Math.round(1100 / block.columns)}px`}
            />
          ))}
        </div>
      );
    }
    case "video":
      return (
        <figure>
          {block.source.kind === "youtube" ? (
            <YoutubeEmbed videoId={block.source.videoId} title={block.caption ?? title} />
          ) : (
            <video
              src={assetUrl(block.source.url)}
              poster={block.source.posterUrl ? assetUrl(block.source.posterUrl) : undefined}
              controls
              preload="metadata"
              playsInline
              className="aspect-video w-full rounded-[10px] bg-black"
            />
          )}
          {block.caption && (
            <figcaption className="mt-2 text-center text-[12.5px] text-white/55">{block.caption}</figcaption>
          )}
        </figure>
      );
    case "divider":
      if (block.style === "space") return <div className="h-8" aria-hidden="true" />;
      if (block.style === "dots")
        return (
          <p className="text-center tracking-[0.8em] text-white/45" role="separator">
            •••
          </p>
        );
      return <hr className="border-white/[0.12]" />;
    case "spacer":
      return <div className={SPACES[block.size]} aria-hidden="true" />;
    case "columns":
      return (
        <div className={cn("grid grid-cols-1 gap-6", RATIOS[block.ratio])}>
          {block.columns.map((column, index) => (
            <div key={index} className="min-w-0 space-y-[1em]">
              {column.map((child) => (
                <BlockView key={child.id} block={child} variants={variants} title={title} nested />
              ))}
            </div>
          ))}
        </div>
      );
    case "cta": {
      if (!isSafeHref(block.href)) return null;
      const external = block.newTab || isExternalHref(block.href);
      return (
        <a
          href={block.href}
          target={external ? "_blank" : undefined}
          rel={external ? "noopener noreferrer" : undefined}
          data-testid="block-cta"
          className={cn(
            "inline-flex h-10 items-center rounded-full px-5 text-[0.94em] font-semibold no-underline outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70 focus-visible:ring-offset-2 focus-visible:ring-offset-black",
            block.style === "primary"
              ? "bg-mac-accent text-white hover:brightness-110"
              : "bg-white/[0.1] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] hover:bg-white/[0.15]",
          )}
        >
          {block.label}
        </a>
      );
    }
  }
}

function BlockView({
  block,
  variants,
  title,
  nested = false,
}: {
  block: Block;
  variants?: ImageVariantsMap;
  title: string;
  nested?: boolean;
}) {
  const bg = backgroundStyle(block.background);
  const width = block.width ?? (TEXT_TYPES.has(block.type) ? "narrow" : "normal");
  return (
    <div
      data-block={block.type}
      className={cn(
        !nested && "mx-auto w-full",
        !nested && (TEXT_TYPES.has(block.type) && !block.width ? "max-w-[700px]" : WIDTHS[width]),
        block.align === "center" && "text-center [&_figure]:mx-auto",
        block.align === "right" && "text-right",
        bg.className,
      )}
      style={bg.style}
    >
      <BlockBody block={block} variants={variants} title={title} />
    </div>
  );
}

/**
 * Rendu d'un document en blocs (v1.12) : composants React uniquement, jamais de HTML ni de Markdown. Colonne de
 * lecture ≈ 700 px, interligne 1,65 ; les médias `wide` / `full` débordent de la colonne.
 */
export function BlockRenderer({
  blocks,
  variants,
  title = "",
  className,
}: {
  blocks: Block[];
  variants?: ImageVariantsMap;
  title?: string;
  className?: string;
}) {
  return (
    <div
      className={cn("space-y-[1.1em] text-[16px] leading-[1.65] text-white/85", className)}
      data-testid="block-renderer"
    >
      {blocks.map((block) => (
        <BlockView key={block.id} block={block} variants={variants} title={title} />
      ))}
    </div>
  );
}
