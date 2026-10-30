/**
 * Formulaire Contact — spécification docs/CONTENT.md §5 (formulaire PORTFOLIO-V2) + API v1.2 §5.
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ContactApp from "@/apps/contact/ContactApp";
import { useToastsStore } from "@/store/toasts";
import { useWindowsStore } from "@/store/windows";

type Call = { url: string; body: Record<string, unknown> };

function stubFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init.body ?? "{}")) });
      return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    }),
  );
  return calls;
}

const sujet = () => screen.getByLabelText(/^Sujet/);
const email = () => screen.getByLabelText(/^Email/);
const message = () => screen.getByLabelText(/^Message/);
const submit = () => screen.getByRole("button", { name: /Envoyer le message/ });

async function fill(user: ReturnType<typeof userEvent.setup>, v: { s?: string; e?: string; m?: string }) {
  if (v.s) await user.type(sujet(), v.s);
  if (v.e) await user.type(email(), v.e);
  if (v.m) await user.type(message(), v.m);
}

/** Message visible dans le formulaire ou dans un toast. */
const shown = (text: string) =>
  screen.queryByText(text) !== null ||
  useToastsStore.getState().toasts.some((t) => t.title === text || t.message === text);

function renderContact() {
  useWindowsStore.getState().open("contact");
  return render(<ContactApp windowId="contact" route={[]} />);
}

beforeEach(() => {
  useWindowsStore.setState({ windows: [], nextZ: 1, pendingAfterLogin: null });
  useToastsStore.setState({ toasts: [] });
});

describe("Formulaire Contact (V2)", () => {
  it("champs dans l'ordre Sujet / Email / Message, placeholders V2, pas de champ Nom", () => {
    renderContact();
    const fields = [sujet(), email(), message()];
    for (let i = 1; i < fields.length; i++) {
      expect(fields[i - 1].compareDocumentPosition(fields[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(sujet()).toHaveAttribute("placeholder", "Ex : Demande de réalisation de site web");
    expect(email()).toHaveAttribute("type", "email");
    expect(email()).toHaveAttribute("placeholder", "Ex : prenom.nom@email.com");
    expect(message().tagName).toBe("TEXTAREA");
    expect(message().getAttribute("placeholder")).toMatch(/^Votre message détaillé/);
    expect(screen.queryByLabelText(/^Nom/)).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(submit()).toBeInTheDocument();
  });

  it("pot de miel caché : tabIndex -1, autocomplete off, hors arbre d'accessibilité", () => {
    const { container } = renderContact();
    const hp = container.querySelector('input[name="website"]') as HTMLInputElement;
    expect(hp).not.toBeNull();
    expect(hp.tabIndex).toBe(-1);
    expect(hp).toHaveAttribute("autocomplete", "off");
    expect(hp.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it("envoi vide → messages requis FR, aucun appel réseau", async () => {
    const calls = stubFetch(201, { ok: true, delivered: false });
    const user = userEvent.setup();
    renderContact();
    await user.click(submit());
    expect(await screen.findByText("Sujet obligatoire.")).toBeInTheDocument();
    expect(screen.getByText("Email obligatoire.")).toBeInTheDocument();
    expect(screen.getByText("Message obligatoire.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("validation onTouched : erreur affichée en quittant le champ, avec aria-invalid + aria-describedby", async () => {
    const user = userEvent.setup();
    renderContact();
    await user.type(email(), "pas-un-email");
    await user.tab();
    expect(await screen.findByText("Format d'email invalide.")).toBeInTheDocument();
    expect(email()).toHaveAttribute("aria-invalid", "true");
    expect(email()).toHaveAttribute("aria-describedby", expect.stringContaining("email-error"));
  });

  it("longueurs minimales : sujet 2, message 10", async () => {
    const user = userEvent.setup();
    renderContact();
    await fill(user, { s: "a", e: "a@b.fr", m: "court" });
    await user.click(submit());
    expect(await screen.findByText("Le sujet doit contenir au moins 2 caractères.")).toBeInTheDocument();
    expect(screen.getByText("Le message doit contenir au moins 10 caractères.")).toBeInTheDocument();
  });

  it("succès (delivered:false) → POST /api/contact avec website:\"\", toast, fermeture de la fenêtre", async () => {
    const calls = stubFetch(201, { ok: true, delivered: false });
    const user = userEvent.setup();
    renderContact();
    await fill(user, { s: "Demande de site", e: "visiteur@example.com", m: "Bonjour, je voudrais un site vitrine." });
    await user.click(submit());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].url).toMatch(/\/api\/contact$/);
    expect(calls[0].body).toEqual({
      subject: "Demande de site",
      email: "visiteur@example.com",
      message: "Bonjour, je voudrais un site vitrine.",
      website: "",
    });
    await waitFor(() =>
      expect(useToastsStore.getState().toasts.map((t) => t.title)).toContain("E-mail envoyé avec succès !"),
    );
    await waitFor(() => expect(useWindowsStore.getState().windows.find((w) => w.id === "contact")).toBeUndefined());
  });

  it("400 VALIDATION_ERROR → details affichés sous le champ concerné", async () => {
    stubFetch(400, {
      error: {
        code: "VALIDATION_ERROR",
        message: "Données invalides.",
        details: [{ path: "email", message: "L'e-mail n'est pas valide." }],
      },
    });
    const user = userEvent.setup();
    renderContact();
    await fill(user, { s: "Sujet ok", e: "x@y.fr", m: "Un message assez long." });
    await user.click(submit());
    expect(await screen.findByText("L'e-mail n'est pas valide.")).toBeInTheDocument();
    expect(useWindowsStore.getState().windows.find((w) => w.id === "contact")).toBeDefined();
  });

  it("429 → message de limite ; 500 → message générique ; fenêtre conservée", async () => {
    stubFetch(429, { error: { code: "RATE_LIMITED", message: "Trop de requêtes." } });
    const user = userEvent.setup();
    const { unmount } = renderContact();
    await fill(user, { s: "Sujet ok", e: "x@y.fr", m: "Un message assez long." });
    await user.click(submit());
    await waitFor(() => expect(shown("Trop de messages envoyés, réessayez dans quelques minutes.")).toBe(true));
    unmount();
    useToastsStore.setState({ toasts: [] });

    stubFetch(500, { error: { code: "INTERNAL_ERROR", message: "Erreur interne." } });
    renderContact();
    await fill(user, { s: "Sujet ok", e: "x@y.fr", m: "Un message assez long." });
    await user.click(submit());
    await waitFor(() => expect(shown("Une erreur est survenue lors de l'envoi.")).toBe(true));
    expect(useWindowsStore.getState().windows.find((w) => w.id === "contact")).toBeDefined();
  });
});
