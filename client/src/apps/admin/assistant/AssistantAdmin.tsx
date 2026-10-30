import { useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import type { AssistantSettingsV111 } from "@/api/types";
import { createQA, deleteQA, QA_PATH, reorderQA, updateQA, type QAInput } from "@/api/v111";
import { DEFAULT_ASSISTANT, type AssistantQA } from "@/apps/assistant/content";
import { Button, ErrorState, Field, Input, LoadingState, Switch, Textarea } from "@/components/ui";
import { confirmDialog } from "@/store/confirm";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { SectionHeader } from "../SectionHeader";
import { useAdminList } from "../useAdminList";
import { useSettingsSave } from "../useSettingsSave";

const MAX_QA = 300;
const TAG = /^[a-z0-9-]{1,30}$/;

const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

function QAForm({
  initial,
  busy,
  errors,
  onCancel,
  onSubmit,
}: {
  initial: QAInput;
  busy: boolean;
  errors: Record<string, string>;
  onCancel: () => void;
  onSubmit: (input: QAInput) => void;
}) {
  const [question, setQuestion] = useState(initial.question);
  const [variants, setVariants] = useState(initial.variants.join("\n"));
  const [answer, setAnswer] = useState(initial.answer);
  const [tags, setTags] = useState(initial.tags.join(", "));
  const [published, setPublished] = useState(initial.published);
  const tagList = tags
    .split(/[,\s]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const badTag = tagList.find((t) => !TAG.test(t));
  return (
    <form
      className="grid gap-3 p-3.5"
      data-testid="qa-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (badTag) return;
        onSubmit({
          question: question.trim(),
          variants: lines(variants).slice(0, 20),
          answer: answer.trim(),
          tags: [...new Set(tagList)].slice(0, 10),
          published,
        });
      }}
    >
      <Field label="Question" error={errors.question}>
        {(field) => (
          <>
            <Input
              {...field}
              value={question}
              maxLength={200}
              required
              data-testid="qa-question"
              onChange={(e) => setQuestion(e.target.value)}
            />
          </>
        )}
      </Field>
      <Field label="Variantes (une par ligne, 20 au plus)" error={errors.variants}>
        {(field) => (
          <>
            <Textarea
              {...field}
              rows={3}
              value={variants}
              data-testid="qa-variants"
              onChange={(e) => setVariants(e.target.value)}
            />
          </>
        )}
      </Field>
      <Field
        label={`Réponse en Markdown (${answer.length}/5000)`}
        error={errors.answer}
        hint="Liens https: et mailto: ; images de /uploads/ ou /assets/ seulement."
      >
        {(field) => (
          <>
            <Textarea
              {...field}
              rows={6}
              value={answer}
              maxLength={5000}
              required
              data-testid="qa-answer"
              onChange={(e) => setAnswer(e.target.value)}
              className="font-mono text-[12.5px]"
            />
          </>
        )}
      </Field>
      <Field
        label="Mots-clés (séparés par des virgules)"
        error={badTag ? `Mot-clé invalide : « ${badTag} » (a-z, 0-9, tiret).` : errors.tags}
      >
        {(field) => (
          <>
            <Input {...field} value={tags} data-testid="qa-tags" onChange={(e) => setTags(e.target.value)} />
          </>
        )}
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Switch label="Publiée" showLabel checked={published} onChange={setPublished} data-testid="qa-published" />
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Annuler
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={busy || !question.trim() || !answer.trim() || !!badTag}
            data-testid="qa-save"
          >
            Enregistrer
          </Button>
        </div>
      </div>
    </form>
  );
}

function AssistantSettingsForm() {
  const { settings, save, saving, errors } = useSettingsSave();
  const current: AssistantSettingsV111 = { ...DEFAULT_ASSISTANT, ...settings.assistant };
  const [draft, setDraft] = useState(current);
  const dirty = JSON.stringify(draft) !== JSON.stringify(current);
  return (
    <SettingsGroup title="Réglages" testId="assistant-settings">
      <form
        className="grid gap-3 p-3.5 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save({ assistant: draft }, "Assistant enregistré");
        }}
      >
        <Field label="Nom" error={errors["assistant.name"]}>
          {(field) => (
            <>
              <Input
                {...field}
                value={draft.name}
                maxLength={40}
                required
                data-testid="assistant-name"
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </>
          )}
        </Field>
        <Field label="Commande Terminal (informative)" error={errors["assistant.command"]}>
          {(field) => (
            <>
              <Input
                {...field}
                value={draft.command}
                maxLength={31}
                pattern="[a-z][a-z0-9-]{0,30}"
                required
                data-testid="assistant-command"
                onChange={(e) => setDraft({ ...draft, command: e.target.value })}
              />
            </>
          )}
        </Field>
        <Field label="Message d'accueil" error={errors["assistant.welcome"]} className="sm:col-span-2">
          {(field) => (
            <>
              <Textarea
                {...field}
                rows={2}
                value={draft.welcome}
                maxLength={500}
                data-testid="assistant-welcome"
                onChange={(e) => setDraft({ ...draft, welcome: e.target.value })}
              />
            </>
          )}
        </Field>
        <Field
          label="Réponse par défaut (Markdown)"
          error={errors["assistant.defaultAnswer"]}
          className="sm:col-span-2"
        >
          {(field) => (
            <>
              <Textarea
                {...field}
                rows={2}
                value={draft.defaultAnswer}
                maxLength={1000}
                required
                data-testid="assistant-default"
                onChange={(e) => setDraft({ ...draft, defaultAnswer: e.target.value })}
              />
            </>
          )}
        </Field>
        <Field label="Vitesse de frappe (caractères/s, 0 = instantané)" error={errors["assistant.typingSpeed"]}>
          {(field) => (
            <>
              <Input
                {...field}
                type="number"
                min={0}
                max={200}
                value={draft.typingSpeed}
                data-testid="assistant-speed"
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    typingSpeed: Math.max(0, Math.min(200, Math.trunc(Number(e.target.value) || 0))),
                  })
                }
              />
            </>
          )}
        </Field>
        <div className="flex items-end justify-end">
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={saving || !dirty}
            data-testid="assistant-settings-save"
          >
            Enregistrer
          </Button>
        </div>
      </form>
    </SettingsGroup>
  );
}

/** Admin > Assistant (F65) : réglages de « Ressane Code » et questions-réponses (ordre, variantes, Markdown, tags). */
export function AssistantAdmin() {
  const { items, loading, error, refetch, run, busy, errors } = useAdminList<AssistantQA>(QA_PATH);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const qa = [...items].sort((a, b) => a.order - b.order || a.id - b.id);

  const move = (index: number, step: number) => {
    const ids = qa.map((q) => q.id);
    const target = index + step;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void run(() => reorderQA(ids));
  };

  return (
    <AppScroll>
      <div className="mx-auto max-w-[760px] pb-12" data-testid="assistant-admin">
        <SectionHeader
          title="Assistant"
          subtitle="Terminal de questions-réponses, sans intelligence artificielle : la réponse la plus proche est affichée."
          actions={
            <Button
              size="sm"
              variant="primary"
              icon={<Plus size={13} />}
              disabled={qa.length >= MAX_QA}
              onClick={() => setEditing("new")}
              data-testid="qa-new"
            >
              Nouvelle question
            </Button>
          }
        />
        <div className="px-6">
          <AssistantSettingsForm />
          {editing === "new" && (
            <SettingsGroup title="Nouvelle question">
              <QAForm
                initial={{ question: "", variants: [], answer: "", tags: [], published: true }}
                busy={busy}
                errors={errors}
                onCancel={() => setEditing(null)}
                onSubmit={async (input) => {
                  if (await run(() => createQA(input), "Question ajoutée")) setEditing(null);
                }}
              />
            </SettingsGroup>
          )}
          {loading && items.length === 0 && <LoadingState />}
          {error && <ErrorState error={error} onRetry={() => void refetch()} />}
          <SettingsGroup title={`Questions-réponses (${qa.length}/${MAX_QA})`} testId="qa-list">
            {qa.length === 0 && !loading && <p className="px-3.5 py-3 text-[12.5px] text-white/60">Aucune question.</p>}
            {qa.map((item, index) =>
              editing === item.id ? (
                <QAForm
                  key={item.id}
                  initial={item}
                  busy={busy}
                  errors={errors}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (input) => {
                    if (await run(() => updateQA(item.id, input), "Question enregistrée")) setEditing(null);
                  }}
                />
              ) : (
                <SettingsRow
                  key={item.id}
                  label={<span data-testid="qa-row">{item.question}</span>}
                  description={[
                    item.variants.length
                      ? `${item.variants.length} variante${item.variants.length > 1 ? "s" : ""}`
                      : null,
                    item.tags.length ? item.tags.map((t) => `#${t}`).join(" ") : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  <Switch
                    label={`Publier « ${item.question} »`}
                    checked={item.published}
                    disabled={busy}
                    onChange={(published) => void run(() => updateQA(item.id, { published }))}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<ArrowUp size={12} />}
                    aria-label="Monter"
                    disabled={busy || index === 0}
                    onClick={() => move(index, -1)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<ArrowDown size={12} />}
                    aria-label="Descendre"
                    disabled={busy || index === qa.length - 1}
                    onClick={() => move(index, 1)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Pencil size={12} />}
                    aria-label={`Modifier « ${item.question} »`}
                    onClick={() => setEditing(item.id)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={12} />}
                    aria-label={`Supprimer « ${item.question} »`}
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: "Supprimer cette question ?",
                          message: item.question,
                          confirmLabel: "Supprimer",
                          danger: true,
                        })
                      )
                        await run(() => deleteQA(item.id), "Question supprimée");
                    }}
                  />
                </SettingsRow>
              ),
            )}
          </SettingsGroup>
        </div>
      </div>
    </AppScroll>
  );
}
