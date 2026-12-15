// Central access to configuration. Fails loudly (in Hebrew) when required secrets are missing.

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`משתנה הסביבה ${name} אינו מוגדר. ראו את הקובץ .env.example`);
  return v;
}

export const env = {
  get databaseUrl() {
    return process.env.DATABASE_URL ?? "postgres://milgot:milgot@localhost:5432/milgot";
  },
  get appUrl() {
    return (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/$/, "");
  },
  get encryptionKey() {
    return required("ENCRYPTION_KEY");
  },
  get sessionSecret() {
    return required("SESSION_SECRET");
  },
  get storageDir() {
    return process.env.STORAGE_DIR ?? "./storage";
  },
  get backupDir() {
    return process.env.BACKUP_DIR ?? "./backups";
  },
  get anthropicConfigured() {
    return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  },
  get anthropicModel() {
    return process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5";
  },
  get smtpConfigured() {
    return Boolean(process.env.SMTP_HOST);
  },
  get allowRegistration() {
    return (process.env.ALLOW_REGISTRATION ?? "true") !== "false";
  },
  /** "inline" (default): browser automation and OCR run inside the web server. "queue": they run in the background runner. */
  get automationMode(): "inline" | "queue" {
    return process.env.MILGOT_RUNNER === "1" ? "inline" : process.env.AUTOMATION_MODE === "queue" ? "queue" : "inline";
  },
  /** Optional: lets the app start the GitHub Actions runner immediately after queueing work. */
  get githubDispatch() {
    const token = process.env.GITHUB_DISPATCH_TOKEN;
    const repo = process.env.GITHUB_REPOSITORY;
    return token && repo ? { token, repo, workflow: process.env.GITHUB_WORKFLOW_FILE ?? "automation.yml", ref: process.env.GITHUB_REF_NAME_DEPLOY ?? "main" } : null;
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? "";
  },
};
