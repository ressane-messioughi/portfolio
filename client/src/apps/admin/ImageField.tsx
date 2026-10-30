import { useId, useRef, useState } from "react";
import { ImageOff, ImagePlus, Plus, Trash2, Upload, X } from "lucide-react";
import { ACCEPTED_IMAGE_TYPES } from "@/api/uploads";
import { Button, Input, cn } from "@/components/ui";
import { assetUrl } from "@/lib/api";
import { useImageUpload } from "./useImageUpload";

const ACCEPT = ACCEPTED_IMAGE_TYPES.join(",");

function Preview({ src, className }: { src: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-lg bg-black/30 hairline", className)}>
      {src && failed !== src ? (
        <img src={assetUrl(src)} alt="" className="h-full w-full object-cover" onError={() => setFailed(src)} />
      ) : (
        <ImageOff size={18} className="text-white/30" />
      )}
    </div>
  );
}

function UploadStatus({
  progress,
  error,
  onCancel,
}: {
  progress: number | null;
  error: string | null;
  onCancel: () => void;
}) {
  if (progress !== null) {
    return (
      <div className="flex items-center gap-2" role="status" aria-label="Téléversement en cours">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-150"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
        <span className="w-9 text-right text-[11.5px] text-white/55 tabular-nums">{Math.round(progress * 100)}%</span>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Annuler le téléversement"
          className="rounded p-0.5 text-white/60 hover:text-white"
        >
          <X size={13} />
        </button>
      </div>
    );
  }
  if (error) {
    return (
      <p role="alert" className="text-[12px] text-[#ff8a84]" data-testid="upload-error">
        {error}
      </p>
    );
  }
  return null;
}

type ImageFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  testId?: string;
};

/** Image unique : coller une URL ou téléverser un fichier (aperçu, progression, erreurs 413/415). */
export function ImageField({ label, value, onChange, error, testId = "image-field" }: ImageFieldProps) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, cancel, progress, uploading, error: uploadError } = useImageUpload();

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const url = await upload(file);
    if (url) onChange(url);
  };

  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <label htmlFor={id} className="text-[12.5px] font-medium text-white/70">
        {label}
      </label>
      <div className="flex gap-3">
        <Preview src={value} className="h-[68px] w-[108px]" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Input
            id={id}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="https://… ou /uploads/…"
            aria-invalid={error ? true : undefined}
            data-testid={`${testId}-url`}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              icon={<Upload size={13} />}
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              data-testid={`${testId}-upload`}
            >
              Téléverser
            </Button>
            {value && (
              <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => onChange("")}>
                Retirer
              </Button>
            )}
          </div>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        data-testid={`${testId}-file`}
        onChange={(event) => {
          void onFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <UploadStatus progress={progress} error={uploadError} onCancel={cancel} />
      {error && (
        <p role="alert" className="text-[12px] text-[#ff8a84]">
          {error}
        </p>
      )}
    </div>
  );
}

type GalleryFieldProps = {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  max?: number;
  error?: string;
  testId?: string;
};

/** Liste d'images (galerie) : ajout par URL ou téléversement, suppression. */
export function GalleryField({ label, value, onChange, max = 12, error, testId = "gallery-field" }: GalleryFieldProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const { upload, cancel, progress, uploading, error: uploadError } = useImageUpload();
  const full = value.length >= max;

  const add = (url: string) => {
    const clean = url.trim();
    if (!clean || value.includes(clean) || full) return;
    onChange([...value, clean]);
  };

  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <span className="text-[12.5px] font-medium text-white/70">
        {label}{" "}
        <span className="text-white/60">
          ({value.length}/{max})
        </span>
      </span>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((src, index) => (
            <li key={src} className="group relative">
              <Preview src={src} className="h-16 w-24" />
              <button
                type="button"
                onClick={() => onChange(value.filter((_, i) => i !== index))}
                aria-label={`Retirer l'image ${index + 1}`}
                className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-night-800 text-white/80 ring-1 ring-white/20 hover:bg-traffic-close hover:text-white"
              >
                <X size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add(draft);
              setDraft("");
            }
          }}
          placeholder="URL d'une image"
          disabled={full}
          className="h-8 min-w-0 flex-1"
          aria-label={`${label} : URL d'une image`}
        />
        <Button
          size="sm"
          icon={<Plus size={13} />}
          disabled={full || !draft.trim()}
          onClick={() => {
            add(draft);
            setDraft("");
          }}
          className="h-8"
        >
          Ajouter
        </Button>
        <Button
          size="sm"
          icon={<ImagePlus size={13} />}
          disabled={full || uploading}
          onClick={() => fileRef.current?.click()}
          className="h-8"
        >
          Téléverser
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const url = await upload(file);
          if (url) add(url);
        }}
      />
      <UploadStatus progress={progress} error={uploadError} onCancel={cancel} />
      {error && (
        <p role="alert" className="text-[12px] text-[#ff8a84]">
          {error}
        </p>
      )}
    </div>
  );
}
