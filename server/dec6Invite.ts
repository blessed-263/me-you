import type { Express, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { Pool } from 'pg';
import { DEC6_TABLE, dec6InviteUrl, isValidDec6Token } from './dec6Meta.js';
import { renderDec6GuestEmail, renderDec6HostNotifyEmail, renderDec6ReminderEmail } from './dec6Emails.js';
import { isValidOrganiserSession } from './friendsFamilyAuth.js';
import type { SendEmail } from './friendsFamily.js';
import { validateFfRsvp } from './friendsFamilyMeta.js';
import { requireAllowedOrigin } from './middleware/requireAllowedOrigin.js';

/**
 * You&Me Africa, 6 December 2026: guest invite RSVP (one person per RSVP).
 *
 * Public (needs the secret invite token):
 *   POST /api/dec6/invite  { token }
 *   POST /api/dec6/rsvp    { token, firstName, surname, mobile, email, attending }
 * Organiser (same passcode session as Friends & Family):
 *   POST /api/dec6/organiser/list           { session }
 *   POST /api/dec6/organiser/delete         { session, id }
 *   POST /api/dec6/organiser/checkin        { session, id, arrived }
 *   POST /api/dec6/organiser/reminder-test  { session, to, firstName? }
 *   POST /api/dec6/organiser/reminder-send  { session }  (attending guests, once each)
 */

export type Dec6Deps = { getPool: () => Pool | null; sendEmail: SendEmail };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function ensureDec6Table(getPool: () => Pool | null): Promise<void> {
  const p = getPool();
  if (!p) {
    console.warn('[dec6-rsvp] DATABASE_URL is not set; 6 December RSVPs will return 503.');
    return;
  }
  await p.query(`
    CREATE TABLE IF NOT EXISTS ${DEC6_TABLE} (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      first_name text NOT NULL,
      surname text NOT NULL,
      mobile text NOT NULL,
      email text NOT NULL,
      attending boolean NOT NULL,
      reminder_email_sent_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await p.query(`ALTER TABLE ${DEC6_TABLE} ADD COLUMN IF NOT EXISTS arrived boolean NOT NULL DEFAULT false;`);
  await p.query(`ALTER TABLE ${DEC6_TABLE} ADD COLUMN IF NOT EXISTS checked_in_at timestamptz;`);
  await p.query(`CREATE UNIQUE INDEX IF NOT EXISTS dec6_invite_rsvps_email_lower_idx ON ${DEC6_TABLE} (lower(email));`);
  console.log(`[dec6-rsvp] Table ${DEC6_TABLE} is ready (one RSVP per email).`);
}

function limiter(max: number, windowMinutes: number): RequestHandler {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests' },
  });
}

type Row = {
  id: string;
  first_name: string;
  surname: string;
  mobile: string;
  email: string;
  attending: boolean;
  reminder_email_sent_at: Date | null;
  arrived: boolean;
  checked_in_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

function toApi(r: Row) {
  return {
    id: r.id,
    firstName: r.first_name,
    surname: r.surname,
    mobile: r.mobile,
    email: r.email,
    attending: r.attending,
    reminderEmailSentAt: iso(r.reminder_email_sent_at),
    arrived: r.arrived === true,
    checkedInAt: iso(r.checked_in_at ?? null),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

function requireSession(req: Request, res: Response): boolean {
  if (!isValidOrganiserSession(req.body?.session)) {
    res.status(401).json({ error: 'Not signed in' });
    return false;
  }
  return true;
}

export function registerDec6Routes(app: Express, deps: Dec6Deps): void {
  const { sendEmail } = deps;
  const inviteLimit = limiter(60, 15);
  const rsvpLimit = limiter(20, 15);
  const organiserLimit = limiter(600, 15);

  app.post('/api/dec6/invite', inviteLimit, (req, res) => {
    if (isValidDec6Token(req.body?.token)) res.json({ ok: true });
    else res.status(404).json({ ok: false });
  });

  app.post('/api/dec6/rsvp', requireAllowedOrigin, rsvpLimit, async (req, res) => {
    if (!isValidDec6Token(req.body?.token)) {
      res.status(404).json({ error: 'Invitation not found' });
      return;
    }
    if (process.env.DEC6_RSVP_CLOSED === 'true') {
      res.status(410).json({ error: 'RSVPs are closed' });
      return;
    }
    const parsed = validateFfRsvp(req.body);
    if ('fields' in parsed) {
      res.status(400).json({ error: 'Please check the highlighted fields', fields: parsed.fields });
      return;
    }
    const p = deps.getPool();
    if (!p) {
      res.status(503).json({ error: 'Database not configured' });
      return;
    }
    const g = parsed.value;
    let created = false;
    let answerChanged = false;
    try {
      const result = await p.query<{ inserted: boolean; prev_attending: boolean | null }>(
        `WITH prev AS (
           SELECT attending FROM ${DEC6_TABLE} WHERE lower(email) = $4
         )
         INSERT INTO ${DEC6_TABLE} (first_name, surname, mobile, email, attending)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT ((lower(email))) DO UPDATE SET
           first_name = EXCLUDED.first_name,
           surname = EXCLUDED.surname,
           mobile = EXCLUDED.mobile,
           attending = EXCLUDED.attending,
           updated_at = now()
         RETURNING (xmax = 0) AS inserted, (SELECT attending FROM prev) AS prev_attending`,
        [g.firstName, g.surname, g.mobile, g.email, g.attending],
      );
      const row = result.rows[0];
      created = Boolean(row?.inserted);
      answerChanged = !created && row?.prev_attending !== g.attending;
    } catch (err) {
      console.error('[dec6-rsvp] save failed', err);
      res.status(500).json({ error: 'Could not save RSVP' });
      return;
    }

    if (created || answerChanged) {
      const jobs = [sendEmail(g.email, renderDec6GuestEmail(g.firstName, g.attending, dec6InviteUrl(String(req.body.token))))];
      const notify = process.env.RSVP_NOTIFY_EMAIL?.trim();
      if (notify) jobs.push(sendEmail(notify, renderDec6HostNotifyEmail({ ...g, created })));
      const results = await Promise.allSettled(jobs);
      results.forEach((r, i) => {
        if (r.status === 'rejected') {
          console.error(`[dec6-rsvp] ${i === 0 ? 'guest confirmation' : 'host notification'} email failed (RSVP saved)`, r.reason);
        }
      });
    }
    res.status(created ? 201 : 200).json({ ok: true, created });
  });

  app.post('/api/dec6/organiser/list', organiserLimit, async (req, res) => {
    if (!requireSession(req, res)) return;
    const p = deps.getPool();
    if (!p) {
      res.status(503).json({ error: 'Database not configured' });
      return;
    }
    try {
      const result = await p.query<Row>(
        `SELECT id, first_name, surname, mobile, email, attending, reminder_email_sent_at, arrived, checked_in_at,
                created_at, updated_at
         FROM ${DEC6_TABLE} ORDER BY created_at DESC`,
      );
      res.json({ rsvps: result.rows.map(toApi) });
    } catch (err) {
      console.error('[dec6-rsvp] list failed', err);
      res.status(500).json({ error: 'Could not load the guest list' });
    }
  });

  app.post('/api/dec6/organiser/delete', organiserLimit, async (req, res) => {
    if (!requireSession(req, res)) return;
    const id = req.body?.id;
    if (typeof id !== 'string' || !UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    const p = deps.getPool();
    if (!p) {
      res.status(503).json({ error: 'Database not configured' });
      return;
    }
    try {
      const result = await p.query<{ id: string }>(`DELETE FROM ${DEC6_TABLE} WHERE id = $1 RETURNING id`, [id]);
      if (!result.rows[0]) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.json({ ok: true, id });
    } catch (err) {
      console.error('[dec6-rsvp] delete failed', err);
      res.status(500).json({ error: 'Could not delete that RSVP' });
    }
  });

  app.post('/api/dec6/organiser/checkin', organiserLimit, async (req, res) => {
    if (!requireSession(req, res)) return;
    const { id, arrived } = req.body ?? {};
    if (typeof id !== 'string' || !UUID_RE.test(id) || typeof arrived !== 'boolean') {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    const p = deps.getPool();
    if (!p) {
      res.status(503).json({ error: 'Database not configured' });
      return;
    }
    try {
      const result = await p.query<Row>(
        `UPDATE ${DEC6_TABLE}
         SET arrived = $2,
             checked_in_at = CASE WHEN $2 THEN now() ELSE NULL END
         WHERE id = $1
         RETURNING id, first_name, surname, mobile, email, attending, reminder_email_sent_at, arrived, checked_in_at,
                   created_at, updated_at`,
        [id, arrived],
      );
      if (!result.rows[0]) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.json({ ok: true, rsvp: toApi(result.rows[0]) });
    } catch (err) {
      console.error('[dec6-rsvp] check-in failed', err);
      res.status(500).json({ error: 'Could not update check-in' });
    }
  });

  app.post('/api/dec6/organiser/reminder-test', organiserLimit, async (req, res) => {
    if (!requireSession(req, res)) return;
    const to = typeof req.body?.to === 'string' ? req.body.to.trim().toLowerCase() : '';
    const firstName = typeof req.body?.firstName === 'string' ? req.body.firstName.trim().slice(0, 80) : '';
    if (!EMAIL_RE.test(to) || to.length > 160) {
      res.status(400).json({ error: 'Valid email is required' });
      return;
    }
    try {
      await sendEmail(to, renderDec6ReminderEmail(firstName || undefined));
      res.json({ ok: true, email: 'sent' });
    } catch (err) {
      console.error('[dec6-rsvp] reminder test email failed', err);
      res.json({ ok: false, email: 'failed' });
    }
  });

  // Reminder to every attending guest, each at most once (claimed atomically; failures released).
  app.post('/api/dec6/organiser/reminder-send', organiserLimit, async (req, res) => {
    if (!requireSession(req, res)) return;
    if (req.body?.all !== true) {
      res.status(400).json({ error: 'Send { all: true }' });
      return;
    }
    const p = deps.getPool();
    if (!p) {
      res.status(503).json({ error: 'Database not configured' });
      return;
    }
    const pauseMs = process.env.NODE_ENV === 'test' || process.env.VITEST ? 0 : 600;
    try {
      const due = await p.query<{ id: string }>(
        `SELECT id FROM ${DEC6_TABLE} WHERE attending = true AND reminder_email_sent_at IS NULL ORDER BY created_at`,
      );
      let sent = 0;
      const failed: string[] = [];
      for (const { id } of due.rows) {
        const claim = await p.query<{ email: string; first_name: string }>(
          `UPDATE ${DEC6_TABLE} SET reminder_email_sent_at = now()
           WHERE id = $1 AND reminder_email_sent_at IS NULL AND attending = true
           RETURNING email, first_name`,
          [id],
        );
        const g = claim.rows[0];
        if (!g) continue;
        try {
          await sendEmail(g.email, renderDec6ReminderEmail(g.first_name));
          sent += 1;
        } catch (mailErr) {
          console.error('[dec6-rsvp] reminder failed for one guest', mailErr);
          await p.query(`UPDATE ${DEC6_TABLE} SET reminder_email_sent_at = NULL WHERE id = $1`, [id]);
          failed.push(g.email);
        }
        if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
      }
      res.json({ ok: failed.length === 0, sent, failed });
    } catch (err) {
      console.error('[dec6-rsvp] reminder send failed', err);
      res.status(500).json({ error: 'Could not send' });
    }
  });
}
