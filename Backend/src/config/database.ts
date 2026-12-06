import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL not set');

/**
 * Shared connection pool. The schema comes from the versioned migrations in migrations/
 * (`npm run db:migrate`, ADR-0002); the API no longer changes the schema at startup.
 */
export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
