import { DEFAULT_MODEL_CATALOG } from "@t3tools/contracts/modelCatalog";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";
import { mSource as m } from "gt-react";
import {
  ALL_PROVIDERS_VALUE,
  collectModelSuggestions,
  draftFromCatalogEntry,
  emptyCatalogEntryDraft,
  parseTagList,
  removeCatalogEntry,
  upsertCatalogEntry,
  validateCatalogEntryDraft,
} from "./modelCatalogSettings.logic";

describe("modelCatalogSettings.logic", () => {
  it("parses comma and newline separated tags while deduplicating case-insensitively", () => {
    expect(parseTagList("UI and UX, Stylized 2D and 3D\nui and ux, , Shaders")).toEqual([
      "UI and UX",
      "Stylized 2D and 3D",
      "Shaders",
    ]);
  });

  it("validates required model and at least one structured guidance field", () => {
    const empty = emptyCatalogEntryDraft("entry-1");
    expect(validateCatalogEntryDraft(empty, m)).toEqual({
      ok: false,
      error: "Enter a model id or family name.",
    });

    expect(validateCatalogEntryDraft({ ...empty, model: "astra" }, m)).toEqual({
      ok: false,
      error: "Add at least one detail (summary, use for, avoid for, or caveats).",
    });

    const valid = validateCatalogEntryDraft(
      {
        ...empty,
        model: "  opus-5.5 ",
        providerInstanceId: ALL_PROVIDERS_VALUE,
        summary: "Strong visual taste",
        useForText: "UI and UX, Stylized 2D and 3D",
        avoidForText: "AI work",
        caveats: "",
      },
      m,
    );
    expect(valid).toEqual({
      ok: true,
      entry: {
        id: "entry-1",
        model: "opus-5.5",
        summary: "Strong visual taste",
        useFor: ["UI and UX", "Stylized 2D and 3D"],
        avoidFor: ["AI work"],
        caveats: "",
      },
    });
  });

  it("preserves provider scope through draft round-trip and supports upsert/remove", () => {
    const entry = {
      id: "entry-2",
      model: "astra",
      providerInstanceId: ProviderInstanceId.make("codex"),
      summary: "Highest raw capability",
      useFor: ["Architecture"],
      avoidFor: ["Trivial edits"],
      caveats: "Overengineers; simplify suggestions.",
    };
    const draft = draftFromCatalogEntry(entry);
    expect(draft.providerInstanceId).toBe("codex");
    const roundTrip = validateCatalogEntryDraft(draft, m);
    expect(roundTrip).toEqual({ ok: true, entry });

    const added = upsertCatalogEntry(DEFAULT_MODEL_CATALOG, entry);
    expect(added.entries).toEqual([entry]);

    const updated = upsertCatalogEntry(added, { ...entry, summary: "Updated" });
    expect(updated.entries).toEqual([{ ...entry, summary: "Updated" }]);

    expect(removeCatalogEntry(updated, entry.id).entries).toEqual([]);
  });

  it("collects deduplicated model suggestions across providers", () => {
    const providers: ReadonlyArray<Pick<ServerProvider, "models">> = [
      {
        models: [
          { slug: "claude-opus-5-5", name: "Claude Opus 5.5", isCustom: false, capabilities: null },
        ],
      },
      {
        models: [
          {
            slug: "anthropic/claude-opus-5-5",
            name: "Claude Opus 5.5",
            isCustom: false,
            capabilities: null,
          },
          { slug: "openai/astra", name: "Astra", isCustom: false, capabilities: null },
        ],
      },
    ];
    expect(collectModelSuggestions(providers)).toEqual([
      "claude-opus-5-5",
      "Claude Opus 5.5",
      "anthropic/claude-opus-5-5",
      "openai/astra",
      "Astra",
    ]);
  });
});
