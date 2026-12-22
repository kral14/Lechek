import pg from 'pg'

function poolConfig(){
  const url=new URL(process.env.DATABASE_URL)
  if(!['postgres:','postgresql:'].includes(url.protocol))throw Error('Expected PostgreSQL')
  const mode=url.searchParams.get('sslmode')
  url.searchParams.delete('sslmode')
  const ca=process.env.DB_CA?.replaceAll('\\n','\n')
  const ssl=mode==='disable'?false:{rejectUnauthorized:!!ca||mode!=='require',ca}
  return {connectionString:url.href,ssl,max:8,connectionTimeoutMillis:7000,
    statement_timeout:10000,application_name:'lechek'}
}
function connect(){
  try{return new pg.Pool(poolConfig())}
  catch{throw Error('Check DATABASE_URL and the TLS settings in .env')}
}
export const pool=connect()
pool.on('error',err=>console.error('Database connection interrupted',err.code))

export async function transaction(work){
  const db=await pool.connect()
  let broken=false
  try{
    await db.query('BEGIN')
    const result=await work(db)
    await db.query('COMMIT')
    return result
  }catch(err){
    try{await db.query('ROLLBACK')}catch{broken=true}
    throw err
  }finally{db.release(broken)}
}

// The bit positions are the IDs in the game. Only record the first unlock.
export function addAchievements(db,player,mask){
  return db.query(`INSERT INTO lechek.achievements(player,medal,earned_at)
    SELECT $1,i,now() FROM generate_series(0,9) AS i
    WHERE ($2::integer & (1 << i))<>0 ON CONFLICT DO NOTHING`,[player,mask])
}

export async function setup(){
  await transaction(async db=>{
    await db.query("SELECT pg_advisory_xact_lock(hashtext('lechek.schema'))")
    await db.query(`CREATE SCHEMA IF NOT EXISTS lechek;
      CREATE SEQUENCE IF NOT EXISTS lechek.screen_counter;
      CREATE TABLE IF NOT EXISTS lechek.screen_events(slot integer PRIMARY KEY, created timestamptz DEFAULT now(), event jsonb NOT NULL);
      CREATE SEQUENCE IF NOT EXISTS lechek.capture_counter;
      CREATE TABLE IF NOT EXISTS lechek.battle_captures(
        slot integer PRIMARY KEY, id uuid UNIQUE NOT NULL, created timestamptz NOT NULL DEFAULT now(),
        event jsonb NOT NULL, jpeg bytea NOT NULL CHECK(octet_length(jpeg) BETWEEN 1 AND 393216));
      CREATE TABLE IF NOT EXISTS lechek.balance_versions(
        revision integer PRIMARY KEY CHECK(revision>0), settings jsonb NOT NULL,
        published_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE IF NOT EXISTS lechek.players(
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        name varchar(24) UNIQUE NOT NULL, salt text NOT NULL, digest text NOT NULL,
        profile jsonb NOT NULL, changed timestamptz DEFAULT now());
      ALTER TABLE lechek.players ADD COLUMN IF NOT EXISTS google_sub text;
      CREATE UNIQUE INDEX IF NOT EXISTS players_google_sub ON lechek.players(google_sub)
        WHERE google_sub IS NOT NULL;
      CREATE TABLE IF NOT EXISTS lechek.google_challenges(
        hash text PRIMARY KEY, expires timestamptz NOT NULL);
      CREATE INDEX IF NOT EXISTS google_challenge_expiry ON lechek.google_challenges(expires);
      CREATE TABLE IF NOT EXISTS lechek.sessions(
        hash text PRIMARY KEY, player bigint NOT NULL REFERENCES lechek.players ON DELETE CASCADE,
        expires timestamptz NOT NULL DEFAULT now()+interval '180 days');
      CREATE INDEX IF NOT EXISTS sessions_expiry ON lechek.sessions(expires);
      CREATE TABLE IF NOT EXISTS lechek.replaced_sessions(
        hash text PRIMARY KEY, expires timestamptz NOT NULL);
      ALTER TABLE lechek.sessions ADD COLUMN IF NOT EXISTS retry_hash text;
      ALTER TABLE lechek.replaced_sessions ADD COLUMN IF NOT EXISTS retry_hash text,
        ADD COLUMN IF NOT EXISTS player bigint REFERENCES lechek.players ON DELETE CASCADE;
      CREATE INDEX IF NOT EXISTS replaced_expiry ON lechek.replaced_sessions(expires);
      CREATE OR REPLACE FUNCTION lechek.remember_replacement() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD.hash <> NEW.hash AND OLD.expires > now() THEN
          INSERT INTO lechek.replaced_sessions(hash,expires,retry_hash,player) VALUES(OLD.hash,OLD.expires,OLD.retry_hash,OLD.player)
            ON CONFLICT DO NOTHING;
        END IF;
        RETURN NEW;
      END $$;
      CREATE OR REPLACE TRIGGER remember_replacement AFTER UPDATE OF hash ON lechek.sessions
        FOR EACH ROW EXECUTE FUNCTION lechek.remember_replacement();
      DELETE FROM lechek.replaced_sessions WHERE expires<=now();
      CREATE TABLE IF NOT EXISTS lechek.achievements(
        player bigint NOT NULL REFERENCES lechek.players ON DELETE CASCADE,
        medal smallint NOT NULL CHECK(medal BETWEEN 0 AND 9), earned_at timestamptz,
        PRIMARY KEY(player,medal));`)
    await db.query(`
      CREATE TABLE IF NOT EXISTS lechek.mail_requests (
        id UUID PRIMARY KEY,
        payload_hash BYTEA NOT NULL,
        sent_count INTEGER NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS lechek.messages (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        player_id BIGINT NOT NULL REFERENCES lechek.players(id) ON DELETE CASCADE,
        request_id UUID NOT NULL REFERENCES lechek.mail_requests(id),
        subject VARCHAR(80) NOT NULL,
        body VARCHAR(1200) NOT NULL,
        diamonds INTEGER NOT NULL DEFAULT 0 CHECK (diamonds >= 0 AND diamonds <= 10000),
        red_diamonds INTEGER NOT NULL DEFAULT 0 CHECK (red_diamonds >= 0 AND red_diamonds <= 10000),
        green_rubies INTEGER NOT NULL DEFAULT 0 CHECK (green_rubies >= 0 AND green_rubies <= 10000),
        read_at TIMESTAMPTZ,
        claimed_at TIMESTAMPTZ,
        UNIQUE (player_id,request_id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_messages_player_chrono ON lechek.messages(player_id, created_at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_unread ON lechek.messages(player_id) WHERE read_at IS NULL;`)
    const index=await db.query("SELECT to_regclass('lechek.sessions_one_player') AS existing")
    if(!index.rows[0].existing){
      // Legacy logins had no issued_at. Most recently renewed has the latest expiry.
      await db.query(`LOCK TABLE lechek.sessions IN SHARE ROW EXCLUSIVE MODE;
        DELETE FROM lechek.sessions WHERE hash IN (
          SELECT hash FROM (
            SELECT hash,row_number() OVER(PARTITION BY player ORDER BY expires DESC,hash) AS n
            FROM lechek.sessions
          ) ranked WHERE n>1
        );
        CREATE UNIQUE INDEX sessions_one_player ON lechek.sessions(player);`)
    }
    // Prior versions did not record award times. Preserve their medals with unknown dates.
    await db.query(`INSERT INTO lechek.achievements(player,medal)
      SELECT p.id,i FROM lechek.players p CROSS JOIN generate_series(0,9) AS i
      WHERE ((p.profile->>'medals')::integer & (1 << i))<>0
      ON CONFLICT DO NOTHING`)
  })
}
