CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY NOT NULL,
  target INTEGER NOT NULL CHECK(target >= 0),
  opening INTEGER NOT NULL CHECK(opening >= 0),
  purpose TEXT NOT NULL DEFAULT '',
  roster TEXT NOT NULL DEFAULT '[]'
) STRICT;

-- Store each event once, including unsuccessful decisions. A later refund must
-- never turn a retry of an over-limit order into a newly successful donation.
CREATE TABLE IF NOT EXISTS ledger_events (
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

CREATE UNIQUE INDEX IF NOT EXISTS one_applied
  ON ledger_events(order_id, kind) WHERE outcome='applied';
CREATE INDEX IF NOT EXISTS order_history ON ledger_events(order_id,kind,seq);
CREATE INDEX IF NOT EXISTS batch_history ON ledger_events(batch_id,kind,outcome,seq);

-- A reversed order stays visible. Its original fee is the non-recovered expense.
CREATE VIEW IF NOT EXISTS receipts AS
  SELECT d.seq, d.batch_id, d.order_id, d.event_id, d.gross, d.fee, d.net,
         (r.event_id IS NOT NULL) AS refunded
    FROM ledger_events d
    LEFT JOIN ledger_events r ON r.order_id=d.order_id AND r.batch_id=d.batch_id
                              AND r.kind='refund' AND r.outcome='applied'
   WHERE d.kind='donate' AND d.outcome='applied';

CREATE TABLE IF NOT EXISTS daily_writes (
  day TEXT PRIMARY KEY NOT NULL,
  writes INTEGER NOT NULL CHECK(writes >= 0)
) STRICT;

CREATE TABLE IF NOT EXISTS study_events (
  seq INTEGER PRIMARY KEY,
  session TEXT NOT NULL CHECK(length(session)=36),
  arm TEXT NOT NULL CHECK(arm IN ('direct','pool','photo')),
  event TEXT NOT NULL CHECK(event IN ('view','consent','donate_sim','photo_used',
    'photo_skipped','quiz','relay_copy','return_visit')),
  elapsed_ms INTEGER CHECK(elapsed_ms BETWEEN 0 AND 3600000),
  amount_sen INTEGER CHECK(amount_sen BETWEEN 0 AND 10000000),
  q1 TEXT CHECK(q1 IN ('shelter','model','donors')),
  q2 TEXT CHECK(q2 IN ('same_pool','matched_pet','unsure')),
  days_since_first INTEGER CHECK(days_since_first BETWEEN 0 AND 30),
  from_relay INTEGER CHECK(from_relay IN (0,1))
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS one_consent
  ON study_events(session) WHERE event='consent';
