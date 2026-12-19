// Shared domain types. Internal identifiers are English; every user-facing label lives in src/lib/i18n/he.ts.

export type VolunteerCategory = "none" | "required" | "needs_verification";

export type ScholarshipStatus = "open" | "upcoming" | "closed" | "unknown";

export type Difficulty = "easy" | "medium" | "hard";

export type AutomationSupport = "auto" | "manual" | "unknown";

export type ApplicationStatus =
  | "discovered"
  | "eligibility_confirmed"
  | "missing_info"
  | "ready_for_review"
  | "awaiting_approval"
  | "submitted"
  | "under_review"
  | "accepted"
  | "rejected"
  | "expired"
  | "withdrawn";

export type NotificationPriority = "critical" | "important" | "normal";

export type DocumentStatus = "uploaded" | "verified" | "rejected";

export type DegreeLevel = "pre_academic" | "practical_engineer" | "bachelor" | "master" | "phd";

export type ServiceType =
  | "combat"
  | "combat_support"
  | "regular"
  | "national_service"
  | "reserve"
  | "exempt"
  | "not_yet";

export type PopulationGroup =
  | "new_immigrant"
  | "lone_soldier"
  | "ethiopian_origin"
  | "arab"
  | "druze"
  | "bedouin"
  | "haredi"
  | "single_parent"
  | "disability"
  | "youth_at_risk_graduate"
  | "foster_care_graduate";

/** A single machine-checkable (or explicitly unverifiable) eligibility requirement. */
export type Criterion = { required?: boolean; labelHe?: string } & (
  | { kind: "field_of_study"; values: string[] }
  | { kind: "institution"; values: string[] }
  | { kind: "degree"; values: DegreeLevel[] }
  | { kind: "academic_year"; values: number[] }
  | { kind: "min_gpa"; value: number }
  | { kind: "military_service"; values: ServiceType[] }
  | { kind: "discharged_within_years"; value: number }
  | { kind: "residence_city"; values: string[] }
  | { kind: "periphery" }
  | { kind: "citizenship"; values: string[] }
  | { kind: "min_age"; value: number }
  | { kind: "max_age"; value: number }
  | { kind: "financial_need" }
  | { kind: "max_income_per_capita"; value: number }
  | { kind: "first_generation" }
  | { kind: "population"; values: PopulationGroup[] }
  | { kind: "text"; text: string }
);

export type FormFieldType = "text" | "textarea" | "email" | "tel" | "date" | "number" | "select" | "file" | "essay" | "checkbox";

/** A field of a scholarship's application form. */
export interface FormField {
  key: string;
  labelHe: string;
  labelOriginal?: string;
  type: FormFieldType;
  required: boolean;
  /** Profile key the value comes from (see PROFILE_FIELDS). */
  profileKey?: string;
  /** Document type that satisfies a file field. */
  documentType?: string;
  /** Question text for open-ended essays. */
  question?: string;
  maxWords?: number;
  options?: string[];
  /** CSS selector on the official form, set by the form analyzer. */
  selector?: string;
}

export type AnswerSource = "profile" | "document" | "draft" | "user" | "standing";

export interface Answer {
  value: string;
  source: AnswerSource;
  /** True when the value comes from user-entered data or a verified document. Drafts are never verified until approved. */
  verified: boolean;
  /** For drafts: whether the user explicitly approved this text. */
  approved?: boolean;
  documentId?: string;
  updatedAt: string;
}

export type MissingKind = "profile_field" | "document" | "document_unverified" | "draft_approval" | "answer" | "eligibility_check";

export interface MissingItem {
  kind: MissingKind;
  /** Stable key used to deduplicate requests across applications (e.g. "doc:transcript"). */
  key: string;
  labelHe: string;
  fieldKey?: string;
}

export type EligibilityOutcome = "met" | "unmet" | "unknown" | "verify";

export interface CriterionResult {
  criterion: Criterion;
  outcome: EligibilityOutcome;
  explanationHe: string;
}

export interface EligibilityResult {
  score: number;
  results: CriterionResult[];
  hasBlockingUnmet: boolean;
  summaryHe: string;
}
