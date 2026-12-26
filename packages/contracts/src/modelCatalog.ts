import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { TrimmedNonEmptyString, TrimmedString } from "./baseSchemas.ts";
import { ProviderInstanceId } from "./providerInstance.ts";

export const MAX_MODEL_CATALOG_ENTRIES = 100;
export const MAX_MODEL_CATALOG_MATCHER_LENGTH = 160;
export const MAX_MODEL_CATALOG_SUMMARY_LENGTH = 500;
export const MAX_MODEL_CATALOG_CAVEATS_LENGTH = 1_000;
export const MAX_MODEL_CATALOG_TAG_LENGTH = 160;
export const MAX_MODEL_CATALOG_TAGS = 20;
export const MAX_MODEL_CATALOG_NOTES_LENGTH = 2_000;

export const ModelCatalogTag = TrimmedNonEmptyString.check(
  Schema.isMaxLength(MAX_MODEL_CATALOG_TAG_LENGTH),
);
export type ModelCatalogTag = typeof ModelCatalogTag.Type;

export const ModelCatalogTags = Schema.Array(ModelCatalogTag).check(
  Schema.isMaxLength(MAX_MODEL_CATALOG_TAGS),
);
export type ModelCatalogTags = typeof ModelCatalogTags.Type;

export const ModelCatalogEntry = Schema.Struct({
  id: TrimmedNonEmptyString.check(Schema.isMaxLength(128)),
  /** Model id, slug, or family matched across providers (or within `providerInstanceId`). */
  model: TrimmedNonEmptyString.check(Schema.isMaxLength(MAX_MODEL_CATALOG_MATCHER_LENGTH)),
  /** Omit to match across every provider; set to narrow to a single provider instance. */
  providerInstanceId: Schema.optionalKey(ProviderInstanceId),
  summary: TrimmedString.check(Schema.isMaxLength(MAX_MODEL_CATALOG_SUMMARY_LENGTH)).pipe(
    Schema.withDecodingDefault(Effect.succeed("")),
  ),
  useFor: ModelCatalogTags.pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  avoidFor: ModelCatalogTags.pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  caveats: TrimmedString.check(Schema.isMaxLength(MAX_MODEL_CATALOG_CAVEATS_LENGTH)).pipe(
    Schema.withDecodingDefault(Effect.succeed("")),
  ),
});
export type ModelCatalogEntry = typeof ModelCatalogEntry.Type;

export const ModelCatalog = Schema.Struct({
  notes: TrimmedString.check(Schema.isMaxLength(MAX_MODEL_CATALOG_NOTES_LENGTH)).pipe(
    Schema.withDecodingDefault(Effect.succeed("")),
  ),
  entries: Schema.Array(ModelCatalogEntry)
    .check(Schema.isMaxLength(MAX_MODEL_CATALOG_ENTRIES))
    .pipe(Schema.withDecodingDefault(Effect.succeed([]))),
});
export type ModelCatalog = typeof ModelCatalog.Type;

export const DEFAULT_MODEL_CATALOG: ModelCatalog = {
  notes: "",
  entries: [],
};
