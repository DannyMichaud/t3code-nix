import {
  MAX_MODEL_CATALOG_CAVEATS_LENGTH,
  MAX_MODEL_CATALOG_ENTRIES,
  MAX_MODEL_CATALOG_MATCHER_LENGTH,
  MAX_MODEL_CATALOG_SUMMARY_LENGTH,
  MAX_MODEL_CATALOG_TAG_LENGTH,
  MAX_MODEL_CATALOG_TAGS,
  type ModelCatalog,
  type ModelCatalogEntry,
} from "@t3tools/contracts/modelCatalog";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { msg } from "gt-react";
import type { MessageResolver } from "../../i18n/messages";
import { randomUUID } from "../../lib/utils";

export const ALL_PROVIDERS_VALUE = "__all__";

export interface ModelCatalogEntryDraft {
  readonly id: string;
  readonly model: string;
  readonly providerInstanceId: string;
  readonly summary: string;
  readonly useForText: string;
  readonly avoidForText: string;
  readonly caveats: string;
}

function createModelCatalogEntryId(): string {
  return randomUUID();
}

export function emptyCatalogEntryDraft(id = createModelCatalogEntryId()): ModelCatalogEntryDraft {
  return {
    id,
    model: "",
    providerInstanceId: ALL_PROVIDERS_VALUE,
    summary: "",
    useForText: "",
    avoidForText: "",
    caveats: "",
  };
}

export function draftFromCatalogEntry(entry: ModelCatalogEntry): ModelCatalogEntryDraft {
  return {
    id: entry.id,
    model: entry.model,
    providerInstanceId: entry.providerInstanceId ?? ALL_PROVIDERS_VALUE,
    summary: entry.summary,
    useForText: formatTagList(entry.useFor),
    avoidForText: formatTagList(entry.avoidFor),
    caveats: entry.caveats,
  };
}

function formatTagList(tags: ReadonlyArray<string>): string {
  return tags.join(", ");
}

export function parseTagList(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[,\n]/)) {
    const trimmed = part.trim();
    if (trimmed.length === 0) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export type ValidateCatalogEntryResult =
  | { readonly ok: true; readonly entry: ModelCatalogEntry }
  | { readonly ok: false; readonly error: string };

export function validateCatalogEntryDraft(
  draft: ModelCatalogEntryDraft,
  resolve: MessageResolver,
): ValidateCatalogEntryResult {
  const model = draft.model.trim();
  if (model.length === 0) {
    return { ok: false, error: resolve(msg("Enter a model id or family name.")) };
  }
  if (model.length > MAX_MODEL_CATALOG_MATCHER_LENGTH) {
    return {
      ok: false,
      error: resolve(msg("Model name must be {max} characters or fewer."), {
        max: MAX_MODEL_CATALOG_MATCHER_LENGTH,
      }),
    };
  }
  const summary = draft.summary.trim();
  if (summary.length > MAX_MODEL_CATALOG_SUMMARY_LENGTH) {
    return {
      ok: false,
      error: resolve(msg("Summary must be {max} characters or fewer."), {
        max: MAX_MODEL_CATALOG_SUMMARY_LENGTH,
      }),
    };
  }
  const caveats = draft.caveats.trim();
  if (caveats.length > MAX_MODEL_CATALOG_CAVEATS_LENGTH) {
    return {
      ok: false,
      error: resolve(msg("Caveats must be {max} characters or fewer."), {
        max: MAX_MODEL_CATALOG_CAVEATS_LENGTH,
      }),
    };
  }
  const useFor = parseTagList(draft.useForText);
  if (useFor.length > MAX_MODEL_CATALOG_TAGS) {
    return {
      ok: false,
      error: resolve(msg("Use at most {max} items in “Use for”."), {
        max: MAX_MODEL_CATALOG_TAGS,
      }),
    };
  }
  if (useFor.some((tag) => tag.length > MAX_MODEL_CATALOG_TAG_LENGTH)) {
    return {
      ok: false,
      error: resolve(msg("Each “Use for” item must be {max} characters or fewer."), {
        max: MAX_MODEL_CATALOG_TAG_LENGTH,
      }),
    };
  }
  const avoidFor = parseTagList(draft.avoidForText);
  if (avoidFor.length > MAX_MODEL_CATALOG_TAGS) {
    return {
      ok: false,
      error: resolve(msg("Use at most {max} items in “Avoid for”."), {
        max: MAX_MODEL_CATALOG_TAGS,
      }),
    };
  }
  if (avoidFor.some((tag) => tag.length > MAX_MODEL_CATALOG_TAG_LENGTH)) {
    return {
      ok: false,
      error: resolve(msg("Each “Avoid for” item must be {max} characters or fewer."), {
        max: MAX_MODEL_CATALOG_TAG_LENGTH,
      }),
    };
  }
  if (
    summary.length === 0 &&
    useFor.length === 0 &&
    avoidFor.length === 0 &&
    caveats.length === 0
  ) {
    return {
      ok: false,
      error: resolve(msg("Add at least one detail (summary, use for, avoid for, or caveats).")),
    };
  }
  const providerInstanceId =
    draft.providerInstanceId && draft.providerInstanceId !== ALL_PROVIDERS_VALUE
      ? ProviderInstanceId.make(draft.providerInstanceId)
      : undefined;

  return {
    ok: true,
    entry: {
      id: draft.id,
      model,
      ...(providerInstanceId !== undefined ? { providerInstanceId } : {}),
      summary,
      useFor,
      avoidFor,
      caveats,
    },
  };
}

export function upsertCatalogEntry(catalog: ModelCatalog, entry: ModelCatalogEntry): ModelCatalog {
  const index = catalog.entries.findIndex((existing) => existing.id === entry.id);
  if (index === -1) {
    return {
      ...catalog,
      entries: [...catalog.entries, entry].slice(0, MAX_MODEL_CATALOG_ENTRIES),
    };
  }
  return {
    ...catalog,
    entries: catalog.entries.map((existing, currentIndex) =>
      currentIndex === index ? entry : existing,
    ),
  };
}

export function removeCatalogEntry(catalog: ModelCatalog, id: string): ModelCatalog {
  return {
    ...catalog,
    entries: catalog.entries.filter((entry) => entry.id !== id),
  };
}

export function collectModelSuggestions(
  providers: ReadonlyArray<Pick<ServerProvider, "models">>,
): ReadonlyArray<string> {
  const seen = new Set<string>();
  const suggestions: string[] = [];
  const add = (value: string) => {
    const trimmed = value.trim();
    if (trimmed.length === 0) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    suggestions.push(trimmed);
  };
  for (const provider of providers) {
    for (const model of provider.models) {
      add(model.slug);
      if (model.name !== model.slug) add(model.name);
    }
  }
  return suggestions;
}
