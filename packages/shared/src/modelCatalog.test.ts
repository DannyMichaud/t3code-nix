import type { ModelCatalog } from "@t3tools/contracts/modelCatalog";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";
import {
  hasMatchingModelCatalogEntry,
  modelCatalogEntryMatches,
  resolveModelCatalogGuidance,
  tokenizeModelIdentifier,
} from "./modelCatalog.ts";

const claude = ProviderInstanceId.make("claudeAgent");
const openrouter = ProviderInstanceId.make("openrouter");
const codex = ProviderInstanceId.make("codex");

describe("tokenizeModelIdentifier", () => {
  it("splits separators and letter-digit boundaries into lowercase tokens", () => {
    expect(tokenizeModelIdentifier("Claude Opus 5.5")).toEqual(["claude", "opus", "5", "5"]);
    expect(tokenizeModelIdentifier("anthropic/claude-opus-5-5")).toEqual([
      "anthropic",
      "claude",
      "opus",
      "5",
      "5",
    ]);
    expect(tokenizeModelIdentifier("gpt5.4-preview")).toEqual(["gpt", "5", "4", "preview"]);
  });
});

describe("modelCatalogEntryMatches", () => {
  it("matches cross-provider entries by slug, bare slug, name, and normalized tokens", () => {
    const opusEntry = { model: "opus 5.5" };
    expect(
      modelCatalogEntryMatches(opusEntry, claude, {
        slug: "claude-opus-5-5",
        name: "Claude Opus 5.5",
      }),
    ).toBe(true);
    expect(
      modelCatalogEntryMatches(opusEntry, openrouter, {
        slug: "anthropic/claude-opus-5.5",
        name: "Anthropic: Claude Opus 5.5",
      }),
    ).toBe(true);
    expect(
      modelCatalogEntryMatches(opusEntry, claude, {
        slug: "claude-opus-4-5",
        name: "Claude Opus 4.5",
      }),
    ).toBe(false);
  });

  it("enforces token boundaries so partial words do not match", () => {
    const astraEntry = { model: "astra" };
    expect(modelCatalogEntryMatches(astraEntry, codex, { slug: "openai/astra-preview" })).toBe(
      true,
    );
    expect(modelCatalogEntryMatches(astraEntry, codex, { slug: "catastrophe-1" })).toBe(false);
  });

  it("respects optional providerInstanceId scoping", () => {
    const scoped = { model: "astra", providerInstanceId: openrouter };
    expect(modelCatalogEntryMatches(scoped, openrouter, { slug: "astra" })).toBe(true);
    expect(modelCatalogEntryMatches(scoped, codex, { slug: "astra" })).toBe(false);
  });
});

describe("resolveModelCatalogGuidance", () => {
  const catalog: ModelCatalog = {
    notes: "Review architectural proposals carefully.",
    entries: [
      {
        id: "opus",
        model: "opus-5.5",
        summary: "Strong visual craft",
        useFor: ["UI and UX work", "Stylized 2D and 3D"],
        avoidFor: ["AI work"],
        caveats: "",
      },
      {
        id: "astra-global",
        model: "astra",
        summary: "Highest raw capability",
        useFor: [],
        avoidFor: [],
        caveats: "Overengineers; do not take suggestions at face value.",
      },
      {
        id: "astra-openrouter",
        model: "astra",
        providerInstanceId: openrouter,
        summary: "",
        useFor: ["Deep refactors"],
        avoidFor: ["Quick edits"],
        caveats: "Higher latency through OpenRouter.",
      },
      {
        id: "empty",
        model: "blank-model",
        summary: "",
        useFor: [],
        avoidFor: [],
        caveats: "",
      },
    ],
  };

  it("returns structured guidance across providers and omits empty fields", () => {
    expect(
      resolveModelCatalogGuidance(catalog, claude, {
        slug: "claude-opus-5-5",
        name: "Claude Opus 5.5",
      }),
    ).toEqual({
      summary: "Strong visual craft",
      useFor: ["UI and UX work", "Stylized 2D and 3D"],
      avoidFor: ["AI work"],
    });
  });

  it("merges cross-provider and provider-specific entries in specificity order", () => {
    expect(resolveModelCatalogGuidance(catalog, codex, { slug: "astra" })).toEqual({
      summary: "Highest raw capability",
      caveats: "Overengineers; do not take suggestions at face value.",
    });

    expect(resolveModelCatalogGuidance(catalog, openrouter, { slug: "openai/astra" })).toEqual({
      summary: "Highest raw capability",
      useFor: ["Deep refactors"],
      avoidFor: ["Quick edits"],
      caveats:
        "Overengineers; do not take suggestions at face value.\nHigher latency through OpenRouter.",
    });
  });

  it("returns undefined and does not pin entries with no guidance text", () => {
    expect(resolveModelCatalogGuidance(catalog, codex, { slug: "blank-model" })).toBeUndefined();
    expect(hasMatchingModelCatalogEntry(catalog, codex, { slug: "blank-model" })).toBe(false);
    expect(hasMatchingModelCatalogEntry(catalog, codex, { slug: "astra" })).toBe(true);
  });
});
