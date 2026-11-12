# Fix: Missing `agent_config` column + permissions on `preferences` table

## Problem

Two errors were causing all `GET /api/auth` and `GET /api/gx?resource=dashboard` requests to return 500:

1. `error: column "agent_config" of relation "preferences" does not exist`
2. `error: permission denied for table preferences`

## Fix Applied

### 1. Added missing `agent_config` column
```sql
ALTER TABLE preferences ADD COLUMN IF NOT EXISTS agent_config jsonb DEFAULT '{}'::jsonb NOT NULL;
```

### 2. Granted table privileges
```sql
GRANT INSERT, SELECT, UPDATE ON TABLE preferences TO postgres;
```

## Verification

- `INSERT SUCCESS - permission issue fixed` — original UUID insert works
- All 19 columns in `preferences` match the schema definition in `src/db/schema.ts:47-72`
- Auth and dashboard endpoints should now return 200

## Notes

- The schema file already defined `agent_config` correctly; the database simply needed the migration applied
- Permissions were likely lost during a database reset or migration
- No source code changes were needed