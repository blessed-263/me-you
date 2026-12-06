import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Pool } from 'pg';
import { randomUUID } from 'node:crypto';

/** You&Me Africa 6 December invite API, against a tiny in-memory Postgres stand-in. */

const TOKEN = 'dec6-test-token-abcdefgh';
const PASSCODE = 'test-passcode';

type Row = {
  id: string;
  first_name: string;
  surname: string;
  mobile: string;
  email: string;
  attending: boolean;
  reminder_email_sent_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

function fakePool() {
  const rows: Row[] = [];
  const query = async (sql: string, params: unknown[] = []) => {
    if (sql.includes('WITH prev')) {
      const [first, surname, mobile, email, attending] = params as [string, string, string, string, boolean];
      const existing = rows.find((r) => r.email === email);
      if (existing) {
        const prev = existing.attending;
        Object.assign(existing, { first_name: first, surname, mobile, attending, updated_at: new Date() });
        return { rows: [{ inserted: false, prev_attending: prev }] };
      }
      rows.push({
        id: randomUUID(), first_name: first, surname, mobile, email, attending,
        reminder_email_sent_at: null, created_at: new Date(), updated_at: new Date(),
      });
      return { rows: [{ inserted: true, prev_attending: null }] };
    }
    if (sql.trim().startsWith('SELECT id, first_name')) return { rows: [...rows] };
    if (sql.includes('SET arrived = $2')) {
      const r = rows.find((x) => x.id === params[0]) as (Row & { arrived?: boolean; checked_in_at?: Date | null }) | undefined;
      if (!r) return { rows: [] };
      r.arrived = params[1] as boolean;
      r.checked_in_at = r.arrived ? new Date() : null;
      return { rows: [r] };
    }
    if (sql.trim().startsWith('DELETE FROM')) {
      const i = rows.findIndex((x) => x.id === params[0]);
      return { rows: i < 0 ? [] : [{ id: rows.splice(i, 1)[0].id }] };
    }
    if (sql.trim().startsWith('SELECT id FROM')) {
      return { rows: rows.filter((r) => r.attending && !r.reminder_email_sent_at).map((r) => ({ id: r.id })) };
    }
    if (sql.includes('reminder_email_sent_at = NULL')) {
      const r = rows.find((x) => x.id === params[0]);
      if (r) r.reminder_email_sent_at = null;
      return { rows: [] };
    }
    if (sql.includes('SET reminder_email_sent_at = now()')) {
      const r = rows.find((x) => x.id === params[0]);
      if (!r || r.reminder_email_sent_at || !r.attending) return { rows: [] };
      r.reminder_email_sent_at = new Date();
      return { rows: [{ email: r.email, first_name: r.first_name }] };
    }
    throw new Error(`unexpected SQL: ${sql}`);
  };
  return { pool: { query } as unknown as Pool, rows };
}

const guest = {
  token: TOKEN,
  firstName: 'Test',
  surname: 'Guest',
  mobile: '082 123 4567',
  email: 'Test.Guest@Example.com',
  attending: true,
};

describe('6 December invite API', () => {
  const originalEnv = { ...process.env };
  let sent: { to: string; subject: string; text: string }[];
  let failEmail: boolean;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv, DEC6_INVITE_TOKEN: TOKEN, FF_ORGANISER_PASSCODE: PASSCODE };
    process.env.RSVP_NOTIFY_EMAIL = 'hosts@example.com';
    delete process.env.NODE_ENV;
    delete process.env.RAILWAY_ENVIRONMENT;
    sent = [];
    failEmail = false;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  async function loadApp(pool: Pool | null) {
    const { createApp } = await import('../app.js');
    return createApp({
      getPoolFn: () => pool,
      ffSendEmail: async (to, email) => {
        if (failEmail) throw new Error('resend down');
        sent.push({ to, subject: email.subject, text: email.text });
      },
    });
  }

  async function session(app: Awaited<ReturnType<typeof loadApp>>) {
    const res = await request(app).post('/api/ff/organiser/login').send({ passcode: PASSCODE });
    return res.body.session as string;
  }

  it('invite check: valid and wrong token', async () => {
    const app = await loadApp(null);
    expect((await request(app).post('/api/dec6/invite').send({ token: TOKEN })).status).toBe(200);
    expect((await request(app).post('/api/dec6/invite').send({ token: 'nope-nope-nope-nope' })).status).toBe(404);
    expect((await request(app).post('/api/dec6/rsvp').send({ ...guest, token: 'wrong-wrong-wrong' })).status).toBe(404);
  });

  it('built-in fingerprint accepts only the shared token when no env token is set', async () => {
    delete process.env.DEC6_INVITE_TOKEN;
    const { isValidDec6Token } = await import('../dec6Meta.js');
    expect(isValidDec6Token(TOKEN)).toBe(false);
    expect(isValidDec6Token('')).toBe(false);
  });

  it('saves one RSVP per email, confirms with full details, notifies hosts', async () => {
    const { pool, rows } = fakePool();
    const app = await loadApp(pool);
    const res = await request(app).post('/api/dec6/rsvp').send(guest);
    expect(res.status).toBe(201);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: 'test.guest@example.com', mobile: '+27821234567' });
    const confirm = sent.find((s) => s.to === 'test.guest@example.com');
    expect(confirm?.subject).toContain('6 December');
    expect(confirm?.text).toContain('14:30');
    expect(confirm?.text).toContain('Kromdraai Impact Hub');
    expect(confirm?.text).toContain('one person only');
    expect(confirm?.text).toContain('Relaxed, elegant summer');
    expect(confirm?.text).toContain('KAYA FM 95.9');
    expect(sent.some((s) => s.to === 'hosts@example.com')).toBe(true);

    // Same email again: no duplicate row and no second email.
    sent = [];
    expect((await request(app).post('/api/dec6/rsvp').send(guest)).status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(sent).toHaveLength(0);
  });

  it('validates fields and survives an email failure', async () => {
    const { pool, rows } = fakePool();
    const app = await loadApp(pool);
    const bad = await request(app).post('/api/dec6/rsvp').send({ ...guest, mobile: '123', email: 'x' });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.fields)).toEqual(expect.arrayContaining(['mobile', 'email']));
    failEmail = true;
    expect((await request(app).post('/api/dec6/rsvp').send(guest)).status).toBe(201);
    expect(rows).toHaveLength(1);
  });

  it('can be closed with DEC6_RSVP_CLOSED', async () => {
    process.env.DEC6_RSVP_CLOSED = 'true';
    const app = await loadApp(fakePool().pool);
    expect((await request(app).post('/api/dec6/rsvp').send(guest)).status).toBe(410);
  });

  it('organiser: list needs a session; reminder test, send-all once each, delete', async () => {
    const { pool, rows } = fakePool();
    const app = await loadApp(pool);
    expect((await request(app).post('/api/dec6/organiser/list').send({})).status).toBe(401);
    await request(app).post('/api/dec6/rsvp').send(guest);
    await request(app).post('/api/dec6/rsvp').send({ ...guest, email: 'no@example.com', attending: false });
    const s = await session(app);

    const list = await request(app).post('/api/dec6/organiser/list').send({ session: s });
    expect(list.status).toBe(200);
    expect(list.body.rsvps).toHaveLength(2);

    sent = [];
    const test = await request(app).post('/api/dec6/organiser/reminder-test').send({ session: s, to: 'me@example.com' });
    expect(test.body.ok).toBe(true);
    expect(sent).toEqual([expect.objectContaining({ to: 'me@example.com' })]);
    expect(rows.every((r) => !r.reminder_email_sent_at)).toBe(true);

    sent = [];
    const all = await request(app).post('/api/dec6/organiser/reminder-send').send({ session: s, all: true });
    expect(all.body).toMatchObject({ ok: true, sent: 1 });
    expect(sent.map((x) => x.to)).toEqual(['test.guest@example.com']);
    const again = await request(app).post('/api/dec6/organiser/reminder-send').send({ session: s, all: true });
    expect(again.body.sent).toBe(0);

    const id = rows[0].id;
    expect((await request(app).post('/api/dec6/organiser/delete').send({ session: s, id })).status).toBe(200);
    expect(rows).toHaveLength(1);
  });

  it('organiser: check in and undo check-in', async () => {
    const { pool } = fakePool();
    const app = await loadApp(pool);
    await request(app).post('/api/dec6/rsvp').send(guest);
    const s = await session(app);
    const id = (await request(app).post('/api/dec6/organiser/list').send({ session: s })).body.rsvps[0].id;

    expect((await request(app).post('/api/dec6/organiser/checkin').send({ id, arrived: true })).status).toBe(401);
    expect((await request(app).post('/api/dec6/organiser/checkin').send({ session: s, id, arrived: 'yes' })).status).toBe(400);

    const inRes = await request(app).post('/api/dec6/organiser/checkin').send({ session: s, id, arrived: true });
    expect(inRes.status).toBe(200);
    expect(inRes.body.rsvp).toMatchObject({ id, arrived: true });
    expect(inRes.body.rsvp.checkedInAt).toEqual(expect.any(String));

    const outRes = await request(app).post('/api/dec6/organiser/checkin').send({ session: s, id, arrived: false });
    expect(outRes.body.rsvp).toMatchObject({ id, arrived: false, checkedInAt: null });

    const missing = await request(app)
      .post('/api/dec6/organiser/checkin')
      .send({ session: s, id: '00000000-0000-4000-8000-000000000000', arrived: true });
    expect(missing.status).toBe(404);
  });
});
