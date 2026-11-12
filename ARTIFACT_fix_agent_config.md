# Fix: Missing `agent_config` column in `preferences` table

## Problem

The `preferences` table in the database was missing the `agent_config` column, causing all auth and gx API requests to fail with:

```
error: column "agent_config" of relation "preferences" does not exist
```

This affected endpoints:
- `GET /api/auth` → 500
- `GET /api/gx?resource=dashboard` → 500

The schema file (`src/db/schema.ts:63-66`) already defined `agent_config` correctly, but the database migration had not been applied.

## Fix Applied

1. **Added missing column:**
   ```sql
   ALTER TABLE preferences ADD COLUMN IF NOT EXISTS agent_config jsonb DEFAULT '{}'::jsonb NOT NULL;
   ```

2. **Granted table permissions:**
   ```sql
   GRANT ALL PRIVILEGES ON TABLE preferences TO postgres;
   ```

## Verification

- All 19 columns in `preferences` now match the schema definition
- INSERT with the original UUID `55318d9f-56d3-49a1-8914-837cc20e152f` and `agent_config` column succeeds
- Auth and dashboard endpoints should now return 200

## Files Modified

- Database: `ALTER TABLE` and `GRANT` commands executed via Node.js `pg` client
- No source code changes needed — the schema was already correct