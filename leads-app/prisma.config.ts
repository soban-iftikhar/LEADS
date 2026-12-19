import 'dotenv/config'
import path from 'path'
import { defineConfig, env } from 'prisma/config'

// Connection string comes from .env; never hardcode credentials here. Supabase's transaction pooler
// (DATABASE_URL, port 6543) can't run migrations, so the CLI uses DIRECT_URL there. A DATABASE_URL on
// this computer always wins: a local run can't reach the live database through a leftover DIRECT_URL.
const local = /@(?:localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '')
const url = !local && process.env.DIRECT_URL ? process.env.DIRECT_URL : env('DATABASE_URL')

export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
  migrations: {
    path: path.join('prisma', 'migrations'),
  },
  datasource: {
    url,
  },
})
