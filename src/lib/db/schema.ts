import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Answer, Criterion, FormField, MissingItem } from "../types";

/** Raw binary column (used for encrypted document contents). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull().default(""),
  emailNotifications: boolean("email_notifications").notNull().default(true),
  /** Minimum priority that also goes out by email. */
  emailMinPriority: text("email_min_priority").notNull().default("important"),
  /** Standing authorisation (given in Settings) to submit any application that passes every check, without asking each time. */
  autoSubmitAll: boolean("auto_submit_all").notNull().default(false),
  autoSubmitAllAt: timestamp("auto_submit_all_at", { withTimezone: true }),
  /** Part of the standing authorisation: tick "the details are true" declarations on the user's behalf. */
  standingDeclaration: boolean("standing_declaration").notNull().default(false),
  /** Open applications by itself for newly found scholarships that match the profile. */
  autoOpenApplications: boolean("auto_open_applications").notNull().default(false),
  /** Show paid research studies (experiments, surveys, clinical trials) in the app and notify about new ones. */
  showPaidStudies: boolean("show_paid_studies").notNull().default(false),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  createdAt: createdAt(),
});

/** One row per user. Non-sensitive fields are stored as JSON; sensitive ones are AES-256-GCM encrypted. */
export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  data: jsonb("data").$type<Record<string, string>>().notNull().default({}),
  encryptedData: text("encrypted_data"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable(
  "documents",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    /** Legacy: path of an encrypted file on disk. New documents are stored in `content`. */
    storagePath: text("storage_path"),
    sha256: text("sha256").notNull(),
    status: text("status").notNull().default("uploaded"),
    /** Encrypted text extracted by PDF parsing / OCR. Never treated as verified on its own. */
    extractedText: text("extracted_text"),
    extractionMethod: text("extraction_method"),
    notes: text("notes"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    validUntil: date("valid_until"),
    createdAt: createdAt(),
  },
  (t) => [index("documents_user_idx").on(t.userId)],
);

/**
 * Encrypted file contents (AES-256-GCM), kept in the database so documents survive hosts without a
 * persistent disk. Separate table so listing documents never loads file blobs.
 */
export const documentContents = pgTable("document_contents", {
  documentId: uuid("document_id")
    .primaryKey()
    .references(() => documents.id, { onDelete: "cascade" }),
  content: bytea("content").notNull(),
});

export const discoverySources = pgTable("discovery_sources", {
  id: id(),
  name: text("name").notNull(),
  /** "page" = a scholarship page or a list of scholarships; "feed" = RSS/Atom feed (e.g. Google Alerts); "search" = web search via Claude. */
  kind: text("kind").notNull(),
  url: text("url"),
  query: text("query"),
  /** "none" when the source itself lists only scholarships without volunteering (e.g. a "no volunteering" category). */
  volunteerHint: text("volunteer_hint"),
  language: text("language").notNull().default("he"),
  enabled: boolean("enabled").notNull().default(true),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastStatus: text("last_status"),
  lastContentHash: text("last_content_hash"),
  createdAt: createdAt(),
});

/** Links already examined by discovery (from list pages and feeds), so each daily run only fetches new ones. */
export const discoveredUrls = pgTable("discovered_urls", {
  url: text("url").primaryKey(),
  sourceId: uuid("source_id").references(() => discoverySources.id, { onDelete: "set null" }),
  result: text("result").notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
});

export const scholarships = pgTable(
  "scholarships",
  {
    id: id(),
    name: text("name").notNull(),
    nameOriginal: text("name_original"),
    organization: text("organization").notNull().default(""),
    description: text("description").notNull().default(""),
    descriptionOriginal: text("description_original"),
    originalLanguage: text("original_language").notNull().default("he"),
    sourceUrl: text("source_url").notNull(),
    applicationUrl: text("application_url"),
    amountMin: integer("amount_min"),
    amountMax: integer("amount_max"),
    currency: text("currency").notNull().default("ILS"),
    amountText: text("amount_text"),
    deadline: date("deadline"),
    opensAt: date("opens_at"),
    recurrence: text("recurrence"),
    status: text("status").notNull().default("unknown"),
    volunteerCategory: text("volunteer_category").notNull().default("needs_verification"),
    volunteerHours: integer("volunteer_hours"),
    volunteerType: text("volunteer_type"),
    volunteerDuration: text("volunteer_duration"),
    volunteerLocation: text("volunteer_location"),
    volunteerFlexible: boolean("volunteer_flexible"),
    volunteerRemote: boolean("volunteer_remote"),
    classificationReason: text("classification_reason"),
    criteria: jsonb("criteria").$type<Criterion[]>().notNull().default([]),
    requiredDocuments: jsonb("required_documents").$type<string[]>().notNull().default([]),
    formFields: jsonb("form_fields").$type<FormField[]>().notNull().default([]),
    fieldsOfStudy: jsonb("fields_of_study").$type<string[]>().notNull().default([]),
    institutions: jsonb("institutions").$type<string[]>().notNull().default([]),
    difficulty: text("difficulty").notNull().default("medium"),
    automationSupport: text("automation_support").notNull().default("unknown"),
    automationNote: text("automation_note"),
    submitSelector: text("submit_selector"),
    successText: text("success_text"),
    isSample: boolean("is_sample").notNull().default(false),
    /** True only after a person reviewed the record against the official source. */
    verified: boolean("verified").notNull().default(false),
    /** True when key facts were confirmed to appear in the fetched source text. */
    sourceConfirmed: boolean("source_confirmed").notNull().default(false),
    rawText: text("raw_text"),
    contentHash: text("content_hash"),
    discoverySourceId: uuid("discovery_source_id").references(() => discoverySources.id, { onDelete: "set null" }),
    discoveredAt: timestamp("discovered_at", { withTimezone: true }).notNull().defaultNow(),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("scholarships_source_url_name_idx").on(t.sourceUrl, t.name)],
);

export const scholarshipChanges = pgTable("scholarship_changes", {
  id: id(),
  scholarshipId: uuid("scholarship_id")
    .notNull()
    .references(() => scholarships.id, { onDelete: "cascade" }),
  summary: text("summary").notNull(),
  createdAt: createdAt(),
});

export const discoveryRuns = pgTable("discovery_runs", {
  id: id(),
  trigger: text("trigger").notNull().default("manual"),
  status: text("status").notNull().default("running"),
  found: integer("found").notNull().default(0),
  created: integer("created").notNull().default(0),
  updated: integer("updated").notNull().default(0),
  log: jsonb("log").$type<string[]>().notNull().default([]),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const applications = pgTable(
  "applications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scholarshipId: uuid("scholarship_id")
      .notNull()
      .references(() => scholarships.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("discovered"),
    eligibilityScore: integer("eligibility_score"),
    answers: jsonb("answers").$type<Record<string, Answer>>().notNull().default({}),
    missing: jsonb("missing").$type<MissingItem[]>().notNull().default([]),
    completion: integer("completion").notNull().default(0),
    /** Fingerprint of the eligibility conditions the user confirmed meeting (conditions the app cannot check itself). */
    eligibilityConfirmedHash: text("eligibility_confirmed_hash"),
    autoSubmitAuthorized: boolean("auto_submit_authorized").notNull().default(false),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submissionMethod: text("submission_method"),
    submissionReference: text("submission_reference"),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Prevents duplicate applications to the same scholarship.
  (t) => [uniqueIndex("applications_user_scholarship_idx").on(t.userId, t.scholarshipId)],
);

export const applicationEvents = pgTable(
  "application_events",
  {
    id: id(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    actor: text("actor").notNull(),
    type: text("type").notNull(),
    message: text("message").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    createdAt: createdAt(),
  },
  (t) => [index("application_events_app_idx").on(t.applicationId)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    priority: text("priority").notNull().default("normal"),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    link: text("link"),
    read: boolean("read").notNull().default(false),
    dedupeKey: text("dedupe_key"),
    emailStatus: text("email_status"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("notifications_dedupe_idx").on(t.userId, t.dedupeKey), index("notifications_user_idx").on(t.userId)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity"),
    entityId: text("entity_id"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_user_idx").on(t.userId)],
);

export const assistantMessages = pgTable("assistant_messages", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: createdAt(),
});

/** Submissions received by the built-in sample application forms (used for testing automation end-to-end). */
export const demoSubmissions = pgTable("demo_submissions", {
  id: id(),
  formSlug: text("form_slug").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
});

/**
 * Queue of automation work executed by the background runner (GitHub Actions in the free hosting setup):
 * form analysis and submission with a real browser, OCR. Used when AUTOMATION_MODE=queue.
 */
export const automationJobs = pgTable(
  "automation_jobs",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"analyze_form" | "submit" | "ocr">().notNull(),
    targetId: uuid("target_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").$type<"queued" | "running" | "done" | "failed">().notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    createdAt: createdAt(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("automation_jobs_status_idx").on(t.status, t.createdAt),
    // At most one pending job per (kind, target): repeated clicks never queue duplicates.
    uniqueIndex("automation_jobs_pending_uq").on(t.kind, t.targetId).where(sql`status in ('queued','running')`),
  ],
);

export type User = typeof users.$inferSelect;
export type Scholarship = typeof scholarships.$inferSelect;
export type NewScholarship = typeof scholarships.$inferInsert;
export type Application = typeof applications.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type DiscoverySource = typeof discoverySources.$inferSelect;
export type AutomationJob = typeof automationJobs.$inferSelect;

/** Short-lived codes that let an assistant (e.g. Claude) upload documents to a user's account — upload only, nothing else. */
export const uploadTokens = pgTable("upload_tokens", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  uses: integer("uses").notNull().default(0),
  createdAt: createdAt(),
});

/**
 * Paid research participation found and checked by the runner: participant pools of universities and labs,
 * online study platforms, and recruiting clinical trials. Only rows the runner verified are shown.
 * The app never signs anyone up: each row links to the official sign-up page.
 */
export const paidStudies = pgTable("paid_studies", {
  id: id(),
  /** Stable key: "pool:<slug>" for curated sources, "ct:<NCT id>" for clinical trials. */
  key: text("key").notNull().unique(),
  kind: text("kind").notNull(), // pool | lab | online | clinical
  title: text("title").notNull(),
  organization: text("organization").notNull().default(""),
  /** Institution whose students it is for, when it is limited to them (as written on the page). */
  institution: text("institution"),
  /** students_of_institution | students | public | unknown, read from the page itself. */
  audience: text("audience").notNull().default("unknown"),
  description: text("description").notNull().default(""),
  payText: text("pay_text"),
  /** Whether the page itself mentions payment. Rows without it are not shown as paid. */
  payMentioned: boolean("pay_mentioned").notNull().default(false),
  online: boolean("online"),
  location: text("location"),
  infoUrl: text("info_url").notNull(),
  signupUrl: text("signup_url"),
  healthyVolunteers: boolean("healthy_volunteers"),
  /** Who a trial is for (from the registry): ages in years and male / female / null for all. */
  minAge: integer("min_age"),
  maxAge: integer("max_age"),
  sex: text("sex"),
  status: text("status").notNull().default("unverified"), // verified | unreachable | closed | unverified
  lastError: text("last_error"),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export type PaidStudy = typeof paidStudies.$inferSelect;
