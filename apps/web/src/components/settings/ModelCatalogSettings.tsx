import {
  DEFAULT_MODEL_CATALOG,
  MAX_MODEL_CATALOG_ENTRIES,
  MAX_MODEL_CATALOG_NOTES_LENGTH,
  type ModelCatalog,
  type ModelCatalogEntry,
  type ServerProvider,
} from "@t3tools/contracts";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useId, useRef, useState } from "react";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import {
  ALL_PROVIDERS_VALUE,
  type ModelCatalogEntryDraft,
  collectModelSuggestions,
  draftFromCatalogEntry,
  emptyCatalogEntryDraft,
  removeCatalogEntry,
  upsertCatalogEntry,
  validateCatalogEntryDraft,
} from "./modelCatalogSettings.logic";
import { SettingResetButton, SettingsRow, SettingsSection } from "./settingsLayout";
import { useOptionalSettingsScope, useSettingsScope } from "./SettingsScopeContext";
import { useSearchableSetting } from "./settingsSearch";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";

interface ModelCatalogSettingsProps {
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly readOnly?: boolean;
}

interface CatalogEntryEditorProps {
  readonly draft: ModelCatalogEntryDraft;
  readonly providerOptions: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly suggestionsListId: string;
  readonly isNew: boolean;
  readonly onSave: (entry: ModelCatalogEntry) => void;
  readonly onCancel: () => void;
}

function CatalogEntryEditor({
  draft: initialDraft,
  providerOptions,
  suggestionsListId,
  isNew,
  onSave,
  onCancel,
}: CatalogEntryEditorProps) {
  const gt = useGT();
  const m = useMessages();
  const idPrefix = useId();
  const [draft, setDraft] = useState<ModelCatalogEntryDraft>(initialDraft);
  const [error, setError] = useState<string | null>(null);

  const selectedProviderLabel =
    draft.providerInstanceId === ALL_PROVIDERS_VALUE
      ? gt("All providers")
      : (providerOptions.find((option) => option.id === draft.providerInstanceId)?.label ??
        draft.providerInstanceId);

  const handleSave = () => {
    const result = validateCatalogEntryDraft(draft, m);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    onSave(result.entry);
  };

  return (
    <div className="space-y-3 rounded-lg border border-border/70 bg-muted/15 p-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_13rem]">
        <div className="space-y-1">
          <label
            htmlFor={`${idPrefix}-model`}
            className="text-xs font-medium text-muted-foreground"
          >
            <T>Model</T>
          </label>
          <Input
            id={`${idPrefix}-model`}
            size="sm"
            list={suggestionsListId}
            value={draft.model}
            placeholder={gt("e.g. opus-5.5, astra, claude-sonnet-4-6")}
            spellCheck={false}
            onChange={(event) => {
              setError(null);
              setDraft((current) => ({ ...current, model: event.target.value }));
            }}
          />
        </div>
        <div className="space-y-1">
          <span className="block text-xs font-medium text-muted-foreground">
            <T>Provider scope</T>
          </span>
          <Select
            value={draft.providerInstanceId}
            onValueChange={(value) => {
              if (value === null) return;
              setError(null);
              setDraft((current) => ({ ...current, providerInstanceId: value }));
            }}
          >
            <SelectTrigger size="sm" aria-label={gt("Provider scope")}>
              <SelectValue>{selectedProviderLabel}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={ALL_PROVIDERS_VALUE}>
                <T>All providers</T>
              </SelectItem>
              {providerOptions.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      </div>

      <div className="space-y-1">
        <label
          htmlFor={`${idPrefix}-summary`}
          className="text-xs font-medium text-muted-foreground"
        >
          <T>What to expect</T>
        </label>
        <Input
          id={`${idPrefix}-summary`}
          size="sm"
          value={draft.summary}
          placeholder={gt("e.g. Highest raw capability, strong frontend taste, fast for grep")}
          onChange={(event) => {
            setError(null);
            setDraft((current) => ({ ...current, summary: event.target.value }));
          }}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label
            htmlFor={`${idPrefix}-use-for`}
            className="text-xs font-medium text-muted-foreground"
          >
            <T>Use for</T>
          </label>
          <Input
            id={`${idPrefix}-use-for`}
            size="sm"
            value={draft.useForText}
            placeholder={gt("UI and UX, stylized 2D and 3D")}
            onChange={(event) => {
              setError(null);
              setDraft((current) => ({ ...current, useForText: event.target.value }));
            }}
          />
        </div>
        <div className="space-y-1">
          <label
            htmlFor={`${idPrefix}-avoid-for`}
            className="text-xs font-medium text-muted-foreground"
          >
            <T>Avoid for</T>
          </label>
          <Input
            id={`${idPrefix}-avoid-for`}
            size="sm"
            value={draft.avoidForText}
            placeholder={gt("AI work, database migrations")}
            onChange={(event) => {
              setError(null);
              setDraft((current) => ({ ...current, avoidForText: event.target.value }));
            }}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label
          htmlFor={`${idPrefix}-caveats`}
          className="text-xs font-medium text-muted-foreground"
        >
          <T>Caveats & review guidance</T>
        </label>
        <Textarea
          id={`${idPrefix}-caveats`}
          size="sm"
          rows={3}
          value={draft.caveats}
          placeholder={gt(
            "e.g. Overengineers: do not take architectural suggestions at face value; simplify before adopting.",
          )}
          onChange={(event) => {
            setError(null);
            setDraft((current) => ({ ...current, caveats: event.target.value }));
          }}
        />
      </div>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button size="xs" variant="ghost" onClick={onCancel}>
          <T>Cancel</T>
        </Button>
        <Button size="xs" onClick={handleSave}>
          {isNew ? <T>Add entry</T> : <T>Save</T>}
        </Button>
      </div>
    </div>
  );
}

function ScopedModelCatalogSettings({ providers, readOnly = false }: ModelCatalogSettingsProps) {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const mixed = useScopedSettingsMixed(["modelCatalog"]);
  const { targets } = useSettingsScope();
  const scopeKey = targets.map((target) => `${target.environmentId}:${target.projectId}`).join(",");
  const suggestionsListId = useId();
  const notesEdited = useRef(false);
  const [editing, setEditing] = useState<{
    readonly draft: ModelCatalogEntryDraft;
    readonly isNew: boolean;
  } | null>(null);

  const catalog: ModelCatalog = mixed ? DEFAULT_MODEL_CATALOG : settings.modelCatalog;
  const providerOptions = providers.map((provider) => ({
    id: provider.instanceId,
    label: provider.displayName ?? provider.instanceId,
  }));
  const providerLabelById = new Map(providerOptions.map((option) => [option.id, option.label]));
  const suggestions = collectModelSuggestions(providers);
  const hasContent = mixed || catalog.notes.length > 0 || catalog.entries.length > 0;
  const canAddMore = catalog.entries.length < MAX_MODEL_CATALOG_ENTRIES;

  const saveCatalog = (next: ModelCatalog) => {
    updateSettings({ modelCatalog: next });
  };

  return (
    <SettingsSection
      id={searchableSetting("model-catalog").id}
      title={searchableSetting("model-catalog").title}
    >
      <SettingsRow
        serverScoped
        settingKeys={["modelCatalog"]}
        title={gt("Orchestration guidance")}
        description={gt(
          "Shared with orchestrating models via orchestrator_capabilities across all projects, and overridable per project. Comma-separate Use for and Avoid for items.",
        )}
        resetAction={
          !readOnly && hasContent ? (
            <SettingResetButton
              ariaLabel={gt("Clear model catalog")}
              onClick={() => {
                setEditing(null);
                saveCatalog(DEFAULT_MODEL_CATALOG);
              }}
            />
          ) : null
        }
        control={
          !readOnly ? (
            <Button
              size="xs"
              variant="outline"
              disabled={!canAddMore || editing?.isNew === true}
              onClick={() => setEditing({ draft: emptyCatalogEntryDraft(), isNew: true })}
            >
              <PlusIcon className="size-3.5" />
              <T>Add model</T>
            </Button>
          ) : null
        }
      >
        <div className="mt-3 space-y-4 pb-3.5">
          <datalist id={suggestionsListId}>
            {suggestions.map((suggestion) => (
              <option key={suggestion} value={suggestion} />
            ))}
          </datalist>

          <div className="max-w-2xl space-y-1.5">
            <label
              htmlFor={`${suggestionsListId}-notes`}
              className="text-xs font-medium text-muted-foreground"
            >
              <T>General orchestration notes</T>
            </label>
            <Textarea
              key={`${scopeKey}:${mixed}:${catalog.notes}`}
              id={`${suggestionsListId}-notes`}
              rows={2}
              maxLength={MAX_MODEL_CATALOG_NOTES_LENGTH}
              disabled={readOnly}
              defaultValue={mixed ? "" : catalog.notes}
              placeholder={
                mixed
                  ? gt("Mixed across selected targets. Enter notes to apply to all.")
                  : gt("Optional cross-model routing or review rules applied to every delegation.")
              }
              onChange={() => {
                notesEdited.current = true;
              }}
              onBlur={(event) => {
                const nextNotes = event.target.value.trim();
                if (notesEdited.current && (mixed || nextNotes !== catalog.notes)) {
                  saveCatalog({ ...catalog, notes: nextNotes });
                }
                notesEdited.current = false;
              }}
            />
          </div>

          {editing?.isNew ? (
            <CatalogEntryEditor
              key={editing.draft.id}
              draft={editing.draft}
              providerOptions={providerOptions}
              suggestionsListId={suggestionsListId}
              isNew
              onCancel={() => setEditing(null)}
              onSave={(entry) => {
                saveCatalog(upsertCatalogEntry(catalog, entry));
                setEditing(null);
              }}
            />
          ) : null}

          {catalog.entries.length === 0 && !editing?.isNew ? (
            <p className="text-xs text-muted-foreground">
              {mixed ? (
                <T>
                  Selected targets have different model catalogs. Add a model or clear to replace
                  them.
                </T>
              ) : (
                <T>
                  No models documented yet. Add a model to tell orchestrators where to use it, what
                  to avoid, and what caveats to watch for.
                </T>
              )}
            </p>
          ) : (
            <div className="space-y-2">
              {catalog.entries.map((entry) => {
                const isEditingEntry =
                  editing !== null && !editing.isNew && editing.draft.id === entry.id;
                if (isEditingEntry) {
                  return (
                    <CatalogEntryEditor
                      key={entry.id}
                      draft={editing.draft}
                      providerOptions={providerOptions}
                      suggestionsListId={suggestionsListId}
                      isNew={false}
                      onCancel={() => setEditing(null)}
                      onSave={(updated) => {
                        saveCatalog(upsertCatalogEntry(catalog, updated));
                        setEditing(null);
                      }}
                    />
                  );
                }
                const scopeLabel =
                  entry.providerInstanceId === undefined
                    ? gt("All providers")
                    : (providerLabelById.get(entry.providerInstanceId) ?? entry.providerInstanceId);

                return (
                  <div
                    key={entry.id}
                    className="space-y-2 rounded-lg border border-border/60 bg-background/50 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {entry.model}
                        </span>
                        <Badge variant="secondary" size="sm">
                          {scopeLabel}
                        </Badge>
                      </div>
                      {!readOnly ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            size="icon-xs"
                            variant="ghost-muted"
                            aria-label={gt("Edit {model}", { model: entry.model })}
                            onClick={() =>
                              setEditing({ draft: draftFromCatalogEntry(entry), isNew: false })
                            }
                          >
                            <PencilIcon className="size-3.5" />
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost-muted"
                            aria-label={gt("Remove {model}", { model: entry.model })}
                            onClick={() => saveCatalog(removeCatalogEntry(catalog, entry.id))}
                          >
                            <Trash2Icon className="size-3.5" />
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    {entry.summary ? (
                      <p className="text-xs text-foreground/90">{entry.summary}</p>
                    ) : null}

                    {entry.useFor.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          <T>Use for:</T>
                        </span>
                        {entry.useFor.map((tag) => (
                          <Badge key={tag} variant="success" size="sm">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    ) : null}

                    {entry.avoidFor.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          <T>Avoid:</T>
                        </span>
                        {entry.avoidFor.map((tag) => (
                          <Badge key={tag} variant="error" size="sm">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    ) : null}

                    {entry.caveats ? (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {entry.caveats}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SettingsRow>
    </SettingsSection>
  );
}

export function ModelCatalogSettings(props: ModelCatalogSettingsProps) {
  const scope = useOptionalSettingsScope();
  if (scope === null) return null;
  return <ScopedModelCatalogSettings {...props} />;
}
