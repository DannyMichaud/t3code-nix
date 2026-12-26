import type { ModelCatalog, ModelCatalogEntry } from "@t3tools/contracts/modelCatalog";
import type { OrchestratorMcpModelGuidance } from "@t3tools/contracts/orchestratorMcp";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";

export interface ModelCatalogCandidate {
  readonly slug: string;
  readonly name?: string | undefined;
  readonly aliases?: ReadonlyArray<string> | undefined;
}

const TOKEN_PATTERN = /[a-z]+|\d+/g;

export function tokenizeModelIdentifier(value: string): ReadonlyArray<string> {
  return value.toLowerCase().match(TOKEN_PATTERN) ?? [];
}

function hasContiguousTokenSubsequence(
  haystack: ReadonlyArray<string>,
  needle: ReadonlyArray<string>,
): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  const limit = haystack.length - needle.length;
  for (let start = 0; start <= limit; start += 1) {
    let matched = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[start + offset] !== needle[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function candidateIdentifiers(candidate: ModelCatalogCandidate): ReadonlyArray<string> {
  const lastSlash = candidate.slug.lastIndexOf("/");
  const bareSlug = lastSlash === -1 ? null : candidate.slug.slice(lastSlash + 1);
  return [
    candidate.slug,
    ...(bareSlug ? [bareSlug] : []),
    ...(candidate.name ? [candidate.name] : []),
    ...(candidate.aliases ?? []),
  ];
}

export function modelCatalogEntryMatches(
  entry: Pick<ModelCatalogEntry, "model" | "providerInstanceId">,
  providerInstanceId: ProviderInstanceId,
  candidate: ModelCatalogCandidate,
): boolean {
  if (entry.providerInstanceId !== undefined && entry.providerInstanceId !== providerInstanceId) {
    return false;
  }
  const matcher = entry.model.trim();
  if (matcher.length === 0) return false;
  const matcherLower = matcher.toLowerCase();
  const identifiers = candidateIdentifiers(candidate);
  if (identifiers.some((identifier) => identifier.trim().toLowerCase() === matcherLower)) {
    return true;
  }
  const needleTokens = tokenizeModelIdentifier(matcher);
  if (needleTokens.length === 0) return false;
  return identifiers.some((identifier) =>
    hasContiguousTokenSubsequence(tokenizeModelIdentifier(identifier), needleTokens),
  );
}

function hasModelCatalogGuidance(
  entry: Pick<ModelCatalogEntry, "summary" | "useFor" | "avoidFor" | "caveats">,
): boolean {
  return (
    entry.summary.trim().length > 0 ||
    entry.useFor.length > 0 ||
    entry.avoidFor.length > 0 ||
    entry.caveats.trim().length > 0
  );
}

function matchingModelCatalogEntries(
  catalog: ModelCatalog,
  providerInstanceId: ProviderInstanceId,
  candidate: ModelCatalogCandidate,
): ReadonlyArray<ModelCatalogEntry> {
  if (catalog.entries.length === 0) return [];
  const matches = catalog.entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => modelCatalogEntryMatches(entry, providerInstanceId, candidate));
  matches.sort((a, b) => {
    const providerDiff =
      Number(a.entry.providerInstanceId !== undefined) -
      Number(b.entry.providerInstanceId !== undefined);
    if (providerDiff !== 0) return providerDiff;
    const tokenDiff =
      tokenizeModelIdentifier(a.entry.model).length - tokenizeModelIdentifier(b.entry.model).length;
    if (tokenDiff !== 0) return tokenDiff;
    return a.index - b.index;
  });
  return matches.map(({ entry }) => entry);
}

function appendUniqueText(target: string[], raw: string): void {
  const value = raw.trim();
  if (value.length === 0) return;
  if (!target.some((existing) => existing.toLowerCase() === value.toLowerCase())) {
    target.push(value);
  }
}

export function resolveModelCatalogGuidance(
  catalog: ModelCatalog,
  providerInstanceId: ProviderInstanceId,
  candidate: ModelCatalogCandidate,
): OrchestratorMcpModelGuidance | undefined {
  const matches = matchingModelCatalogEntries(catalog, providerInstanceId, candidate);
  if (matches.length === 0) return undefined;

  const summaries: string[] = [];
  const useFor: string[] = [];
  const avoidFor: string[] = [];
  const caveats: string[] = [];

  for (const entry of matches) {
    appendUniqueText(summaries, entry.summary);
    for (const tag of entry.useFor) appendUniqueText(useFor, tag);
    for (const tag of entry.avoidFor) appendUniqueText(avoidFor, tag);
    appendUniqueText(caveats, entry.caveats);
  }

  const guidance: {
    summary?: string;
    useFor?: string[];
    avoidFor?: string[];
    caveats?: string;
  } = {};
  if (summaries.length > 0) guidance.summary = summaries.join("\n");
  if (useFor.length > 0) guidance.useFor = useFor;
  if (avoidFor.length > 0) guidance.avoidFor = avoidFor;
  if (caveats.length > 0) guidance.caveats = caveats.join("\n");

  return Object.keys(guidance).length === 0 ? undefined : guidance;
}

export function hasMatchingModelCatalogEntry(
  catalog: ModelCatalog,
  providerInstanceId: ProviderInstanceId,
  candidate: ModelCatalogCandidate,
): boolean {
  return catalog.entries.some(
    (entry) =>
      hasModelCatalogGuidance(entry) &&
      modelCatalogEntryMatches(entry, providerInstanceId, candidate),
  );
}
