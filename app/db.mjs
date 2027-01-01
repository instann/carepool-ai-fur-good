// Local D1 subset for the Worker. Bound batches execute in one SQLite transaction.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const schema = readFileSync(new URL('./schema.sql', import.meta.url),'utf8');

export function openDB(filename) {
  const db = new DatabaseSync(filename);
  try {
    db.exec('PRAGMA busy_timeout=15000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
    db.exec('BEGIN IMMEDIATE');
    // CREATE IF NOT EXISTS also installs the two M5 tables on existing ledgers.
    db.exec(schema);
    for (const [table,columns] of [
      ['batches',{purpose:"TEXT NOT NULL DEFAULT ''",roster:"TEXT NOT NULL DEFAULT '[]'"}],
      ['ledger_events',{relay:'TEXT',payer:'TEXT',date_utc:'TEXT'}]
    ]) {
      const existing=db.prepare('PRAGMA table_info('+table+')').all();
      for(const [key,type] of Object.entries(columns))
        if(!existing.some(c=>c.name===key)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${key} ${type}`);
    }
    // SQLite cannot relax the old fee CHECK with ADD COLUMN. Rebuild under
    // the same writer lock, preserving declined events and sequence numbers.
    if (!db.prepare('PRAGMA table_info(ledger_events)').all().some(c=>c.name==='rail')) {
      db.exec(`DROP VIEW IF EXISTS receipts;
        ALTER TABLE ledger_events RENAME TO events_v1;
        DROP INDEX IF EXISTS one_applied;
        DROP INDEX IF EXISTS order_history;
        DROP INDEX IF EXISTS batch_history;`);
      db.exec(schema);
      const columns='seq,event_id,batch_id,order_id,kind,gross,fee,net,relay,payer,date_utc,outcome';
      db.exec(`INSERT INTO ledger_events(${columns}) SELECT ${columns} FROM events_v1;
        DROP TABLE events_v1;`);
    }
    db.exec('COMMIT');
    return {
      prepare(sql) {
        const stmt = db.prepare(sql);
        return {
          bind(...args) {
            return {
              run() {
                const { changes } = stmt.run(...args);
                return { success:true, meta:{ changes } };
              },
              async first() { return stmt.get(...args) ?? null; },
              async all() { return { success:true, results:stmt.all(...args) }; }
            };
          }
        };
      },
      async batch(statements) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const results=statements.map(stmt=>stmt.run());
          db.exec('COMMIT');
          return results;
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      },
      close() { db.close(); }
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
