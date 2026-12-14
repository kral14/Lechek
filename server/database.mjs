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
      CREATE TABLE IF NOT EXISTS lechek.players(
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        name varchar(24) UNIQUE NOT NULL, salt text NOT NULL, digest text NOT NULL,
        profile jsonb NOT NULL, changed timestamptz DEFAULT now());
      CREATE TABLE IF NOT EXISTS lechek.sessions(
        hash text PRIMARY KEY, player bigint NOT NULL REFERENCES lechek.players ON DELETE CASCADE,
        expires timestamptz NOT NULL DEFAULT now()+interval '180 days');
      CREATE INDEX IF NOT EXISTS sessions_expiry ON lechek.sessions(expires);
      CREATE TABLE IF NOT EXISTS lechek.achievements(
        player bigint NOT NULL REFERENCES lechek.players ON DELETE CASCADE,
        medal smallint NOT NULL CHECK(medal BETWEEN 0 AND 9), earned_at timestamptz,
        PRIMARY KEY(player,medal));`)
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
