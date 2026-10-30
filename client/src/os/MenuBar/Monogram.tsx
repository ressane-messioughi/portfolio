/** Logo « R » de Ressane dans la barre de menus (monochrome blanc, à la place de la pomme). */
export function Monogram({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="block">
      <path
        d="M8 27V5h9.4c4.9 0 7.9 2.6 7.9 6.7 0 3.1-1.8 5.3-4.7 6.2L25.8 27h-5l-4.6-8.6H12.4V27H8Zm4.4-12.3h4.6c2.5 0 3.8-1.1 3.8-3s-1.3-3-3.8-3h-4.6v6Z"
        fill="currentColor"
      />
    </svg>
  );
}
