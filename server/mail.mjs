import { pool, transaction } from './database.mjs';
import { normalizeProfile } from './game.mjs';
import { timingSafeEqual, createHash } from 'node:crypto';

const fail = status => { throw Object.assign(Error(), { status }) };

function validId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

function clean(value, max, multiline = false) {
  if (typeof value !== 'string') fail(422);
  const text = value.replace(/\r\n?/g, '\n').trim();
  if (!text || [...text].length > max || /[\x00-\x09\x0B-\x1f\x7f]/.test(text) ||
      (!multiline && text.includes('\n')) || !text.isWellFormed()) fail(422);
  return text;
}

export async function adminMail(req, path, body) {
  const token = process.env.MAIL_ADMIN_TOKEN;
  if (!token || !/^[!-~]{32,256}$/.test(token)) fail(503);

  const auth = req.headers.authorization || '';
  const provided = auth.startsWith('Bearer ') ? auth.slice(7) : '';

  const h1 = createHash('sha256').update(token).digest();
  const h2 = createHash('sha256').update(provided).digest();

  if (!timingSafeEqual(h1, h2)) fail(401);

  if (path === '/api/admin/players' && req.method === 'GET') {
    const q = (new URL(req.url,'http://localhost').searchParams.get('q') || '').toLowerCase();
    if (!/^[a-z0-9_]{0,24}$/.test(q)) fail(422);
    const { rows } = await pool.query(
      'SELECT id::text, name FROM lechek.players WHERE starts_with(name,$1) ORDER BY name LIMIT 50', [q]
    );
    return { players: rows };
  }

  if (path === '/api/admin/mail' && req.method === 'POST') {
    const { requestId, subject, body: msgBody, recipients, diamonds = 0, redDiamonds = 0, greenRubies = 0 } = body;

    if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) fail(422);
    if (!Array.isArray(recipients) || recipients.length === 0 || recipients.length > 50) fail(422);

    const uniqueRecipients = [...new Set(recipients)];
    if (!uniqueRecipients.every(validId) || uniqueRecipients.length !== recipients.length) fail(422);

    const gifts = [diamonds, redDiamonds, greenRubies];
    if (gifts.some(v => !Number.isInteger(v) || v < 0 || v > 10000)) fail(422);

    const cleanSubject = clean(subject,80);
    const cleanBody = clean(msgBody,1200,true);
    uniqueRecipients.sort();
    const payload = JSON.stringify({ cleanSubject, cleanBody, gifts, uniqueRecipients });
    const payloadHash = createHash('sha256').update(payload).digest();

    return transaction(async db => {
      // A concurrent retry waits for the first transaction to commit or roll back.
      const inserted = await db.query(
        'INSERT INTO lechek.mail_requests (id,payload_hash,sent_count) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [requestId,payloadHash,uniqueRecipients.length]
      );
      if (!inserted.rowCount) {
        const {rows: [original]} = await db.query(
          'SELECT payload_hash,sent_count FROM lechek.mail_requests WHERE id=$1',[requestId]
        );
        if (!timingSafeEqual(original.payload_hash,payloadHash)) fail(409);
        return {sent:original.sent_count};
      }
      const result = await db.query(
        `INSERT INTO lechek.messages(player_id,request_id,subject,body,diamonds,red_diamonds,green_rubies)
         SELECT id,$2,$3,$4,$5,$6,$7 FROM lechek.players WHERE id = ANY($1::bigint[])`,
        [uniqueRecipients,requestId,cleanSubject,cleanBody,...gifts]
      );
      if (result.rowCount !== uniqueRecipients.length) fail(404);
      return {sent:result.rowCount};
    });
  }
  fail(405);
}

export async function playerMail(db, player, path, body, profile) {
  if (path === '/api/mail/list') {
    const page = body.page ?? 0;
    if (!Number.isInteger(page) || page < 0 || page > 1000000) fail(422);
    const limit = 5;
    const offset = page * limit;

    const { rows } = await db.query(
      `SELECT id::text AS id, subject, body,
              to_char(created_at AT TIME ZONE 'Asia/Baku', 'DD.MM.YYYY') as date,
              read_at IS NOT NULL as read,
              claimed_at IS NOT NULL as claimed,
              (diamonds > 0 OR red_diamonds > 0 OR green_rubies > 0) as "hasGift",
              diamonds, red_diamonds as "redDiamonds", green_rubies as "greenRubies",
              COUNT(*) OVER()::int as total_count,
              (SELECT COUNT(*)::int FROM lechek.messages WHERE player_id = $1 AND read_at IS NULL) as unread
       FROM lechek.messages
       WHERE player_id = $1
       ORDER BY created_at DESC, lechek.messages.id DESC
       LIMIT $2 OFFSET $3`,
      [player, limit, offset]
    );

    const total = rows[0]?.total_count || 0;
    const unread = rows[0]?.unread || 0;

    return {
      letters: rows.map(({ total_count, unread, ...l }) => l),
      page,
      pages: Math.max(1,Math.ceil(total / limit)),
      unread
    };
  }

  if (!validId(body.id)) fail(422);
  if (path === '/api/mail/read') {
    const result = await db.query(
      'UPDATE lechek.messages SET read_at=coalesce(read_at,now()) WHERE id=$1 AND player_id=$2',
      [body.id,player]
    );
    if (!result.rowCount) fail(404);
    return {ok:true};
  }

  if (path !== '/api/mail/claim') fail(405);
  if (!Number.isSafeInteger(body.rev)) fail(422);
  const {rows:[msg]} = await db.query(
    'SELECT * FROM lechek.messages WHERE id=$1 AND player_id=$2 FOR UPDATE', [body.id,player]
  );
  if (!msg) fail(404);
  normalizeProfile(profile);
  if (msg.claimed_at) return {profile,credited:false};
  if (body.rev !== profile.rev) fail(409);
  if (!msg.diamonds && !msg.red_diamonds && !msg.green_rubies) fail(422);
  profile.diamonds += msg.diamonds;
  profile.redDiamonds += msg.red_diamonds;
  profile.greenRubies += msg.green_rubies;
  if (Math.max(profile.diamonds,profile.redDiamonds,profile.greenRubies) > 2147483647) fail(422);
  profile.rev++;
  const saved = await db.query(
    `UPDATE lechek.players SET profile=$1,changed=now() WHERE id=$2 AND (profile->>'rev')::int=$3`,
    [profile,player,body.rev]
  );
  if (!saved.rowCount) fail(409);
  await db.query('UPDATE lechek.messages SET claimed_at=now(),read_at=coalesce(read_at,now()) WHERE id=$1',[body.id]);
  return {profile,credited:true};
}
