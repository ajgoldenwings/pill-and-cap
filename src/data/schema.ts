import { z } from 'zod';

/**
 * Zod schemas for the 11 CSV tables (requirement R1).
 * Input is a raw PapaParse row (all values are strings). Output is typed:
 * blank optional cells become null, `;` lists become string[], booleans are parsed.
 * Cross-table checks (foreign keys, uniqueness, pair order across rows) belong to task 2.2.
 */

// ---- enums ----
export const originTypes = ['synthetic', 'plant', 'fungal', 'semi_synthetic'] as const;
export const aliasTypes = ['common', 'brand', 'slang'] as const;
export const evidenceStatuses = ['approved', 'clinical_trial', 'traditional', 'none'] as const;
export const legalStatuses = ['otc', 'prescription', 'controlled', 'restricted', 'illegal'] as const;
export const effectTypes = ['desired', 'neutral', 'side_effect', 'risk'] as const;
export const likelihoods = ['rare', 'uncommon', 'common', 'very_common'] as const;
export const severities = ['minor', 'moderate', 'major'] as const;

// ---- helpers ----
const trimmed = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

/** Required, non-empty string id or text. */
const req = z.preprocess(trimmed, z.string().min(1, 'required'));

/** Blank cell -> null. */
const optional = <T extends z.ZodType>(inner: T) =>
  z.preprocess((v) => {
    const t = trimmed(v);
    return t === '' || t === undefined ? null : t;
  }, inner.nullable());

/** Enum that is required. */
const reqEnum = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(trimmed, z.enum(values));

/** Stable lowercase slug id. */
const slug = z.preprocess(trimmed, z.string().regex(/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/, 'must be a lowercase slug'));

/** "a; b; c" -> ['a','b','c']. Blank -> []. */
const list = z.preprocess(
  (v) =>
    typeof v === 'string'
      ? v.split(';').map((s) => s.trim()).filter(Boolean)
      : v === undefined
        ? []
        : v,
  z.array(z.string()),
);

/** "true" | "false" (case-insensitive) -> boolean. */
const bool = z.preprocess((v) => {
  const t = typeof v === 'string' ? v.trim().toLowerCase() : v;
  if (t === 'true') return true;
  if (t === 'false') return false;
  return t;
}, z.boolean());

const isoDate = z.preprocess(trimmed, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD'));

// ---- tables ----
export const substanceSchema = z.object({
  id: slug,
  common_name: req,
  scientific_name: optional(z.string()),
  origin_type: optional(z.enum(originTypes)),
  is_psychoactive: optional(bool),
  summary: req,
  // Semicolon-separated lists, kept here until they move to their own tables.
  brand_names: list,
  drug_class: list,
  medical_uses: list,
  key_warnings: list,
  source_section: z.preprocess((v) => trimmed(v) ?? '', z.string()),
});

export const aliasSchema = z.object({
  id: req,
  substance_id: req,
  alias: req,
  alias_type: reqEnum(aliasTypes),
});

export const categorySchema = z.object({
  id: req,
  name: req,
  description: optional(z.string()),
});

export const substanceCategorySchema = z.object({
  substance_id: req,
  category_id: req,
});

export const medicalUseSchema = z.object({
  id: req,
  name: req,
});

export const substanceMedicalUseSchema = z.object({
  substance_id: req,
  medical_use_id: req,
  evidence_status: reqEnum(evidenceStatuses),
  source_id: req,
});

export const legalStatusSchema = z.object({
  id: req,
  substance_id: req,
  country_code: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
    z.string().regex(/^[A-Z]{2}$/, 'must be an ISO 3166-1 alpha-2 code'),
  ),
  region_code: optional(z.string()),
  schedule_label: req,
  status: reqEnum(legalStatuses),
  source_id: req,
});

export const effectSchema = z.object({
  id: req,
  name: req,
  effect_type: reqEnum(effectTypes),
});

export const substanceEffectSchema = z.object({
  substance_id: req,
  effect_id: req,
  likelihood: optional(z.enum(likelihoods)),
  source_id: req,
});

export const interactionSchema = z
  .object({
    id: req,
    substance_a_id: req,
    substance_b_id: req,
    severity: reqEnum(severities),
    notes: req,
    source_id: req,
  })
  .refine((r) => r.substance_a_id < r.substance_b_id, {
    path: ['substance_b_id'],
    message: 'substance_a_id must sort before substance_b_id',
  });

export const sourceSchema = z.object({
  id: req,
  title: req,
  publisher: req,
  url: z.preprocess(trimmed, z.url()),
  last_reviewed_at: isoDate,
});

/** Table name -> schema. File name equals table name (`data/<table>.csv`). */
export const tableSchemas = {
  substances: substanceSchema,
  aliases: aliasSchema,
  categories: categorySchema,
  substance_categories: substanceCategorySchema,
  medical_uses: medicalUseSchema,
  substance_medical_uses: substanceMedicalUseSchema,
  legal_status: legalStatusSchema,
  effects: effectSchema,
  substance_effects: substanceEffectSchema,
  interactions: interactionSchema,
  sources: sourceSchema,
} as const;

export type TableName = keyof typeof tableSchemas;

export type Substance = z.infer<typeof substanceSchema>;
export type Alias = z.infer<typeof aliasSchema>;
export type Category = z.infer<typeof categorySchema>;
export type SubstanceCategory = z.infer<typeof substanceCategorySchema>;
export type MedicalUse = z.infer<typeof medicalUseSchema>;
export type SubstanceMedicalUse = z.infer<typeof substanceMedicalUseSchema>;
export type LegalStatus = z.infer<typeof legalStatusSchema>;
export type Effect = z.infer<typeof effectSchema>;
export type SubstanceEffect = z.infer<typeof substanceEffectSchema>;
export type Interaction = z.infer<typeof interactionSchema>;
export type Source = z.infer<typeof sourceSchema>;
