import { useEffect, useRef } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { Inline } from "@/api/blocks";
import { cn } from "@/components/ui";
import { plain, toDoc, toInlines } from "./convert";

export type InlineEditorHandlers = {
  /** Entrée (sans Maj) : nouveau bloc / élément après celui-ci. */
  onEnter?: () => void;
  /** Retour arrière dans un champ vide : suppression du bloc / élément. */
  onRemoveEmpty?: () => void;
  /** Texte commençant par « / » : menu d'insertion (la touche est d'abord proposée au menu). */
  onSlash?: (query: string | null) => void;
  slashKey?: (event: KeyboardEvent) => boolean;
  onFocusEditor?: (editor: Editor) => void;
};

/**
 * Champ de texte enrichi (Tiptap, chargé avec l'Admin seulement) : gras, italique, souligné, barré, code, liens.
 * Un seul paragraphe (Maj + Entrée = saut de ligne), converti en `Inline[]` du contrat à chaque frappe.
 */
export function InlineEditor({
  value,
  onChange,
  placeholder,
  className,
  testId,
  autoFocus,
  label,
  ...handlers
}: {
  value: Inline[];
  onChange: (value: Inline[]) => void;
  placeholder?: string;
  className?: string;
  testId?: string;
  autoFocus?: boolean;
  label: string;
} & InlineEditorHandlers) {
  const handlersRef = useRef(handlers);
  const changeRef = useRef(onChange);
  useEffect(() => {
    handlersRef.current = handlers;
    changeRef.current = onChange;
  });

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        blockquote: false,
        codeBlock: false,
        horizontalRule: false,
        trailingNode: false,
        dropcursor: false,
        gapcursor: false,
        link: { openOnClick: false, autolink: true, protocols: ["mailto"], defaultProtocol: "https" },
      }),
    ],
    content: toDoc(value),
    autofocus: autoFocus ? "end" : false,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
        ...(testId ? { "data-testid": testId } : {}),
        class: cn("outline-none whitespace-pre-wrap", className ?? ""),
        "data-placeholder": placeholder ?? "",
      },
      handleKeyDown: (view, event) => {
        const h = handlersRef.current;
        if (h.slashKey?.(event)) return true;
        if (event.key === "Enter" && !event.shiftKey && h.onEnter) {
          h.onEnter();
          return true;
        }
        if (event.key === "Backspace" && view.state.doc.textContent.length === 0 && h.onRemoveEmpty) {
          h.onRemoveEmpty();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => {
      const next = toInlines(e.getJSON());
      changeRef.current(next);
      const text = plain(next);
      handlersRef.current.onSlash?.(/^\/[\p{L}\d-]{0,20}$/u.test(text) ? text.slice(1) : null);
    },
    onFocus: ({ editor: e }) => handlersRef.current.onFocusEditor?.(e),
  });

  // Valeur remplacée de l'extérieur (restauration d'un brouillon, conversion de type) : resynchronisation.
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    if (JSON.stringify(toInlines(editor.getJSON())) !== JSON.stringify(value))
      editor.commands.setContent(toDoc(value), { emitUpdate: false });
  }, [editor, value]);

  return (
    <EditorContent
      editor={editor}
      className={cn(
        "[&_.ProseMirror]:min-h-[1.5em] [&_a]:text-mac-blue [&_a]:underline [&_code]:rounded-[4px] [&_code]:bg-white/10 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.9em]",
        plain(value) === "" &&
          "[&_.ProseMirror]:before:pointer-events-none [&_.ProseMirror]:before:absolute [&_.ProseMirror]:before:text-white/30 [&_.ProseMirror]:before:content-[attr(data-placeholder)] [&_.ProseMirror]:relative",
      )}
    />
  );
}
