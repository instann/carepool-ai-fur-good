-- Atomic V1 -> V2.1 Cloudflare D1 migration:
-- Relaxes legacy fee >= 100 CHECK so rail='duitnow' (fee=0, gross>=100) works cleanly,
-- adds date_utc, and preserves all existing batches, receipts, counters, and study events.
DROP VIEW IF EXISTS receipts;
ALTER TABLE ledger_events RENAME TO events_v1;
DROP INDEX IF EXISTS one_applied;
DROP INDEX IF EXISTS order_history;
DROP INDEX IF EXISTS batch_history;

CREATE TABLE ledger_events (
  seq INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  batch_id TEXT NOT NULL REFERENCES batches(id),
  order_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('donate', 'refund')),
  rail TEXT NOT NULL DEFAULT 'card' CHECK(rail IN ('card','duitnow')),
  date_utc TEXT,
  gross INTEGER NOT NULL,
  fee INTEGER NOT NULL,
  net INTEGER NOT NULL,
  relay TEXT,
  payer TEXT,
  outcome TEXT NOT NULL CHECK(outcome IN ('applied','duplicate','full','conflict','missing')),
  CHECK((kind='donate' AND gross=fee+net AND net>0 AND
         ((rail='card' AND fee>=100) OR (rail='duitnow' AND fee=0 AND gross>=100)))
     OR (kind='refund' AND gross=0 AND fee=0 AND net=0))
) STRICT;

INSERT INTO ledger_events(seq,event_id,batch_id,order_id,kind,rail,date_utc,gross,fee,net,relay,payer,outcome)
SELECT seq,event_id,batch_id,order_id,kind,'card',NULL,gross,fee,net,relay,payer,outcome FROM events_v1;

DROP TABLE events_v1;

CREATE UNIQUE INDEX one_applied
  ON ledger_events(order_id, kind) WHERE outcome='applied';
CREATE INDEX order_history ON ledger_events(order_id,kind,seq);
CREATE INDEX batch_history ON ledger_events(batch_id,kind,outcome,seq);

CREATE VIEW receipts AS
  SELECT d.seq, d.batch_id, d.order_id, d.event_id, d.gross, d.fee, d.net,
         (r.event_id IS NOT NULL) AS refunded
    FROM ledger_events d
    LEFT JOIN ledger_events r ON r.order_id=d.order_id AND r.batch_id=d.batch_id
                              AND r.kind='refund' AND r.outcome='applied'
   WHERE d.kind='donate' AND d.outcome='applied';
