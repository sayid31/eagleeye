// src/build/smokeSeed.mjs
/**
 * Seeds the super_admin password into `<root>/.gev-data/auth.db` for the
 * binary smoke run, with Node and the same bootstrap service
 * `bun run auth:set-password` uses (no Vite). The database is closed before
 * the binary opens it, which also proves a node:sqlite-written file opens
 * under bun:sqlite.
 *
 * @module build/smokeSeed
 */

/**
 * @param {object} options
 * @param {string} options.root Temp app root (never the repo).
 * @param {Record<string, string>} options.env Auth env: BETTER_AUTH_SECRET, BETTER_AUTH_URL, SUPER_ADMIN_EMAILS.
 * @param {number} options.port Port the binary will listen on.
 * @param {string} options.email Super-admin email (must be in SUPER_ADMIN_EMAILS).
 * @param {string} options.password Password to set.
 * @returns {Promise<void>}
 */
export async function seedSuperAdmin({ root, env, port, email, password }) {
  const { readAuthEnv } = await import('../auth/authEnv.mjs');
  const { openAuthDatabase } = await import('../auth/authDatabase.mjs');
  const { createAuthInstance } = await import('../auth/authInstance.mjs');
  const { migrateAuthDatabase } = await import('../auth/authMigrations.mjs');
  const { createAuthServices } = await import('../auth/authServices.mjs');
  const { DEFAULT_CAPABILITIES, serializeCapabilities } = await import('../auth/authCapabilities.mjs');
  const config = readAuthEnv(env, { port, rootDir: root });
  if (!config.ok) throw new Error(`smoke auth env is incomplete (missing: ${config.missing}, invalid: ${config.invalid})`);
  const { db } = await openAuthDatabase(config.databaseFile);
  try {
    const auth = createAuthInstance({ database: db, config });
    await migrateAuthDatabase(auth, db, { defaultCapabilities: serializeCapabilities(DEFAULT_CAPABILITIES) });
    const result = await createAuthServices(auth, config).bootstrap.setSuperAdminPassword(email, password);
    if (!result.ok) throw new Error(`seeding the super admin was refused: ${result.code}`);
  } finally {
    db.close();
  }
}
