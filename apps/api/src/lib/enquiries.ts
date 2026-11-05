import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { requireVerifiedEmail, rateLimit, now } from './security';

export const enquiries = new Hono<{ Bindings: Env; Variables: Variables }>();
const missing = { error: { message: 'This conversation was deleted or is not available to your account.' } };

// Authentication is applied by the workspace router before these handlers.
enquiries.use('/v1/workspace/enquiries/:id/*', async (c, next) => {
  const uid = c.get('user').uid;
  const row = await c.env.DB.prepare('SELECT id FROM enquiries WHERE id=? AND ((customer_uid=? AND customer_deleted_at IS NULL) OR (owner_uid=? AND owner_deleted_at IS NULL))')
    .bind(c.req.param('id'), uid, uid).first();
  if (!row) return c.json(missing, 404);
  await next();
});

enquiries.get('/v1/workspace/enquiries/:id/messages', async c => {
  const uid = c.get('user').uid;
  const before = c.req.query('before');
  // An opaque reply ID is a cursor; comparison uses timestamp and ID together.
  const cursor = before ? await c.env.DB.prepare('SELECT created_at,id FROM enquiry_replies WHERE id=? AND enquiry_id=?')
    .bind(before, c.req.param('id')).first<{created_at:string;id:string}>() : null;
  if (before && !cursor) return c.json({error:{message:'Invalid message cursor.'}},400);
  const rows = await c.env.DB.prepare(`SELECT r.id,r.message,r.sender_uid,r.created_at,u.display_name sender_name
    FROM enquiry_replies r JOIN users u ON u.firebase_uid=r.sender_uid JOIN enquiries e ON e.id=r.enquiry_id
    WHERE r.enquiry_id=? AND (e.customer_uid=? OR e.owner_uid=?)
    ${cursor ? 'AND (r.created_at<? OR (r.created_at=? AND r.id<?))' : ''}
    ORDER BY r.created_at DESC,r.id DESC LIMIT 51`)
    .bind(c.req.param('id'),uid,uid,...(cursor?[cursor.created_at,cursor.created_at,cursor.id]:[])).all<any>();
  const messages=rows.results.slice(0,50);
  return c.json({data:{messages:messages.reverse(),hasMore:rows.results.length>50}});
});

enquiries.post('/v1/workspace/enquiries/:id/messages', requireVerifiedEmail, async c => {
  const uid=c.get('user').uid, thread=c.req.param('id');
  const limit=await rateLimit(c,`enquiry-reply:${uid}`,30,3_600_000);
  if(!limit.allowed)return c.json({error:{message:'Too many replies. Please try again later.'}},429);
  const body=await c.req.json<{id?:unknown;message?:unknown}>();
  if(typeof body.id!=='string'||!/^[a-f0-9-]{36}$/i.test(body.id)||typeof body.message!=='string'||!body.message.trim()||body.message.trim().length>2000)
    return c.json({error:{message:'Enter a reply of 1 to 2000 characters and a valid message reference.'}},400);
  const stamp=now(),message=body.message.trim();
  // The participant predicate is repeated on the INSERT to survive concurrent deletion.
  await c.env.DB.prepare(`INSERT OR IGNORE INTO enquiry_replies(id,enquiry_id,sender_uid,message,created_at)
    SELECT ?,id,?,?,? FROM enquiries WHERE id=? AND (customer_uid=? OR owner_uid=?)`)
    .bind(body.id,uid,message,stamp,thread,uid,uid).run();
  const saved=await c.env.DB.prepare('SELECT id,enquiry_id,sender_uid,message FROM enquiry_replies WHERE id=?').bind(body.id).first<any>();
  if(!saved)return c.json(missing,404);
  // A new message brings the conversation back for anyone who had deleted it.
  await c.env.DB.prepare('UPDATE enquiries SET customer_deleted_at=NULL,owner_deleted_at=NULL WHERE id=? AND (customer_deleted_at IS NOT NULL OR owner_deleted_at IS NOT NULL)').bind(thread).run();
  if(saved.enquiry_id!==thread||saved.sender_uid!==uid||saved.message!==message)
    return c.json({error:{message:'This message reference has already been used. Start a new reply.'}},409);
  return c.json({data:{sent:true,id:saved.id}},201);
});

// Delete for me: hides the conversation for this participant only. The other person keeps
// their copy; once both have deleted it, the conversation and its replies are removed.
enquiries.delete('/v1/workspace/enquiries/:id',async c=>{
  const uid=c.get('user').uid,id=c.req.param('id'),stamp=now();
  const [result]=await c.env.DB.batch([
    c.env.DB.prepare('UPDATE enquiries SET customer_deleted_at=CASE WHEN customer_uid=? THEN ? ELSE customer_deleted_at END,owner_deleted_at=CASE WHEN owner_uid=? THEN ? ELSE owner_deleted_at END WHERE id=? AND ((customer_uid=? AND customer_deleted_at IS NULL) OR (owner_uid=? AND owner_deleted_at IS NULL))').bind(uid,stamp,uid,stamp,id,uid,uid),
    c.env.DB.prepare('DELETE FROM enquiries WHERE id=? AND customer_deleted_at IS NOT NULL AND owner_deleted_at IS NOT NULL').bind(id),
  ]);
  if(!result!.meta.changes)return c.json(missing,404);
  return c.json({data:{deleted:true}});
});
