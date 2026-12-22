import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import process from 'node:process'
import { neon } from '@neondatabase/serverless'

const SCHEMA = 'megazap'
const MIGRATIONS_TABLE = '_megazap_migrations'
const migrationsDirectory = resolve(process.cwd(), 'postgres-migrations')

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error('Configure DATABASE_URL no arquivo .env ou no ambiente antes de migrar o PostgreSQL.')
  }

  const sql = neon(process.env.DATABASE_URL)
  const [schema] = await sql.query(
    'SELECT EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = $1) AS exists',
    [SCHEMA],
  )

  if (schema.exists) {
    const [migrationTable] = await sql.query(
      'SELECT to_regclass($1) IS NOT NULL AS exists',
      [`${SCHEMA}.${MIGRATIONS_TABLE}`],
    )
    const [relations] = await sql.query(`
      SELECT EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $1
          AND c.relname <> $2
          AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
      ) AS exists
    `, [SCHEMA, MIGRATIONS_TABLE])

    if (relations.exists && !migrationTable.exists) {
      throw new Error(`O schema ${SCHEMA} já contém objetos sem histórico de migração. Nenhuma alteração foi feita.`)
    }
  }

  await sql.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`)
  await sql.query(`
    CREATE TABLE IF NOT EXISTS ${SCHEMA}.${MIGRATIONS_TABLE} (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  const migrationFiles = (await readdir(migrationsDirectory))
    .filter((name) => /^\d+_[\w-]+\.sql$/.test(name))
    .sort()
  let appliedCount = 0

  for (const filename of migrationFiles) {
    const version = filename.replace(/\.sql$/, '')
    const [migration] = await sql.query(
      `SELECT version FROM ${SCHEMA}.${MIGRATIONS_TABLE} WHERE version = $1`,
      [version],
    )
    if (migration) continue

    const migrationSql = await readFile(resolve(migrationsDirectory, filename), 'utf8')
    const statements = migrationSql.split(';').map((statement) => statement.trim()).filter(Boolean)
    for (const statement of statements) await sql.query(statement)
    await sql.query(
      `INSERT INTO ${SCHEMA}.${MIGRATIONS_TABLE} (version) VALUES ($1) ON CONFLICT (version) DO NOTHING`,
      [version],
    )
    appliedCount += 1
  }

  console.info(appliedCount
    ? `Aplicadas ${appliedCount} migrações PostgreSQL em ${SCHEMA}.`
    : `Schema PostgreSQL ${SCHEMA} já está atualizado.`)
}

main().catch((error) => {
  console.error(`Não foi possível migrar o PostgreSQL: ${error.message}`)
  process.exitCode = 1
})
