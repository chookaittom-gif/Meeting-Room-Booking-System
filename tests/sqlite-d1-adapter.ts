import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function applyAllMigrations(db: D1Database) {
  const migrationsDir = path.join(process.cwd(), 'migrations');
  const files = [
    '0001_initial_schema.sql',
    '0002_system_settings.sql',
    '0003_admin_roles.sql',
    '0004_update_admin_names.sql',
    '0005_add_equipment_and_update_capacities.sql',
    '0006_add_room_fee_deposit.sql',
    '0007_add_staff_role.sql',
    '0008_add_internal_meeting_type.sql',
    '0009_add_line_payload_capture.sql',
    '0010_add_multi_day_booking.sql',
    '0011_add_external_org_fields.sql',
    '0012_add_terms_acceptance.sql',
    '0013_add_status_lookup_attempts.sql',
    '0014_drop_project_name.sql',
    '0015_readd_project_name_optional.sql',
    '0016_add_room_2205.sql',
    '0017_update_room_2205_and_floor2.sql',
    '0018_update_room_2205_capacity_60.sql',
    '0019_payment_slips_and_tokens.sql',
    '0020_add_hollow_square_layout.sql',
    '0021_add_rooms_aviation4_teak.sql',
    '0022_update_room_capacities.sql',
    '0023_rename_room2205_add_owl_activity.sql',
    '0024_update_owl_activity_capacity_100.sql',
    '0025_audit_and_payment_method.sql',
  ];
  for (const f of files) {
    const fullPath = path.join(migrationsDir, f);
    if (fs.existsSync(fullPath)) {
      const sql = fs.readFileSync(fullPath, 'utf8');
      db.exec(sql);
    }
  }
}

/**
 * Test-only: new bookings are approved at once, but rows left "pending" by the old approval flow
 * still exist and can be approved, edited or cancelled. This makes created bookings look like those.
 */
export function useLegacyPending(db: D1Database) {
  db.exec(`
    CREATE TRIGGER test_legacy_booking AFTER INSERT ON booking_status_history
      WHEN NEW.from_status IS NULL AND NEW.to_status = 'approved'
      BEGIN
        UPDATE bookings SET status = 'pending' WHERE id = NEW.booking_id OR booking_group_id = NEW.booking_id;
        UPDATE booking_status_history SET to_status = 'pending' WHERE id = NEW.id;
      END;
    CREATE TRIGGER test_legacy_notice AFTER INSERT ON notifications WHEN NEW.event_type = 'approved'
      AND EXISTS (SELECT 1 FROM booking_status_history WHERE id = NEW.history_id AND from_status IS NULL)
      BEGIN UPDATE notifications SET event_type = 'pending' WHERE id = NEW.id; END;
  `);
}

export function createMemoryD1Database(): D1Database {
  const db = new DatabaseSync(':memory:');

  class SQLiteD1PreparedStatement {
    private query: string;
    private bindings: any[];

    constructor(query: string, bindings: any[] = []) {
      this.query = query;
      this.bindings = bindings;
    }

    bind(...values: any[]) {
      return new SQLiteD1PreparedStatement(this.query, values);
    }

    async first<T = unknown>(colName?: string): Promise<T | null> {
      const stmt = db.prepare(this.query);
      const row = stmt.get(...this.bindings) as Record<string, any> | undefined;
      if (!row) return null;
      if (colName) return (row[colName] ?? null) as T;
      return row as T;
    }

    async all<T = unknown>(): Promise<any> {
      const stmt = db.prepare(this.query);
      const results = stmt.all(...this.bindings);
      return {
        results,
        success: true,
        meta: { duration: 0, changes: 0, last_row_id: 0, rows_read: results.length, rows_written: 0 },
      };
    }

    async run<T = unknown>(): Promise<any> {
      const stmt = db.prepare(this.query);
      const result = stmt.run(...this.bindings);
      return {
        success: true,
        meta: {
          duration: 0,
          changes: result.changes,
          last_row_id: Number(result.lastInsertRowid),
          rows_read: 0,
          rows_written: result.changes,
        },
      };
    }

    async raw<T = unknown>(): Promise<T[]> {
      const stmt = db.prepare(this.query);
      const rows = stmt.all(...this.bindings) as any[];
      return rows.map((r) => Object.values(r)) as T[];
    }
  }

  // Real D1 runs one batch (transaction) at a time; queue them so concurrent callers do the same.
  let previousBatch: Promise<unknown> = Promise.resolve();

  const runBatch = async (statements: any[]) => {
    // In SQLite, wrap in transaction
    db.exec('BEGIN TRANSACTION');
    try {
      const results = [];
      for (const s of statements) {
        const res = await s.run();
        results.push(res);
      }
      db.exec('COMMIT');
      return results;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };

  const d1Obj: any = {
    prepare(query: string) {
      return new SQLiteD1PreparedStatement(query);
    },
    batch(statements: any[]) {
      const next = previousBatch.then(() => runBatch(statements));
      previousBatch = next.catch(() => {});
      return next;
    },
    async exec(query: string) {
      db.exec(query);
      return { count: 1, duration: 0 };
    },
  };

  return d1Obj as D1Database;
}
