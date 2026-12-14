import { seedInitialData } from './db.js'

// This file can be used to manually seed the database
// Run with: npx wrangler d1 execute megazap-db --remote --file=./functions/_lib/seed.sql
// Or call seedInitialData(db) from a worker script

export { seedInitialData }