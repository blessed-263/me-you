import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiUrl } from '../lib/api.ts';
import { formatSast, formatSastTime } from '../friendsFamily/organiserData.ts';
import { dec6Csv, dec6Totals, type Dec6Rsvp } from './organiserData.ts';

async function post<T>(path: string, body: Record<string, unknown>): Promise<{ status: number; data: T | null }> {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json().catch(() => null)) as T | null };
}

type Props = { session: string; onSessionEnded: () => void; onSignOut: () => void };

/** 6 December guest-invite RSVPs: live count, guest list, CSV and reminder emails. */
export default function Dec6Organiser({ session, onSessionEnded, onSignOut }: Props) {
  const [rows, setRows] = useState<Dec6Rsvp[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [search, setSearch] = useState('');
  const [testTo, setTestTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [checkInRow, setCheckInRow] = useState<Dec6Rsvp | null>(null);
  const [checkInBusy, setCheckInBusy] = useState<string | null>(null);

  const load = useCallback(
    async (manual = false) => {
      setLoading(true);
      try {
        const { status, data } = await post<{ rsvps: Dec6Rsvp[] }>('/api/dec6/organiser/list', { session });
        if (status === 401) return onSessionEnded();
        if (status !== 200 || !data) throw new Error(String(status));
        setRows(data.rsvps);
        if (manual) setMessage(null);
      } catch {
        setMessage({ text: 'Could not load the 6 December list.', error: true });
      } finally {
        setLoading(false);
      }
    },
    [session, onSessionEnded],
  );

  useEffect(() => {
    void load();
    // Live count: refresh every 30 seconds while the tab is open.
    const t = window.setInterval(() => void load(), 30000);
    return () => window.clearInterval(t);
  }, [load]);

  const t = useMemo(() => dec6Totals(rows ?? []), [rows]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!rows || !q) return rows ?? [];
    return rows.filter((r) =>
      `${r.firstName} ${r.surname} ${r.email} ${r.mobile}`.toLowerCase().includes(q),
    );
  }, [rows, search]);

  function downloadCsv() {
    const blob = new Blob(['﻿', dec6Csv(shown)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'you-and-me-6-december-rsvps.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function sendTest() {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(testTo.trim())) {
      setMessage({ text: 'Enter an email address for the test.', error: true });
      return;
    }
    setBusy(true);
    try {
      const { status, data } = await post<{ ok: boolean }>('/api/dec6/organiser/reminder-test', { session, to: testTo.trim() });
      if (status === 401) return onSessionEnded();
      setMessage(data?.ok ? { text: `Test reminder sent to ${testTo.trim()}.` } : { text: 'Test reminder was not sent.', error: true });
    } catch {
      setMessage({ text: 'Test reminder was not sent.', error: true });
    } finally {
      setBusy(false);
    }
  }

  async function sendAll() {
    setConfirmAll(false);
    setBusy(true);
    try {
      const { status, data } = await post<{ ok: boolean; sent: number; failed: string[] }>(
        '/api/dec6/organiser/reminder-send',
        { session, all: true },
      );
      if (status === 401) return onSessionEnded();
      if (!data || status !== 200) throw new Error(String(status));
      setMessage(
        data.failed.length
          ? { text: `Sent ${data.sent}. Not sent to ${data.failed.length}: ${data.failed.join(', ')}. Press again to retry those.`, error: true }
          : { text: `Reminder sent to ${data.sent} guest${data.sent === 1 ? '' : 's'}.` },
      );
      await load();
    } catch {
      setMessage({ text: 'Could not send the reminders.', error: true });
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: Dec6Rsvp) {
    if (!window.confirm(`Delete ${r.firstName} ${r.surname}'s RSVP? This can't be undone.`)) return;
    const { status } = await post('/api/dec6/organiser/delete', { session, id: r.id }).catch(() => ({ status: 0 }));
    if (status === 401) return onSessionEnded();
    if (status === 200 || status === 404) {
      setRows((prev) => prev?.filter((x) => x.id !== r.id) ?? prev);
      setMessage({ text: `Deleted ${r.firstName} ${r.surname}'s RSVP.` });
    } else setMessage({ text: 'Could not delete that RSVP.', error: true });
  }

  async function setArrived(r: Dec6Rsvp, arrived: boolean) {
    setCheckInBusy(r.id);
    try {
      const { status, data } = await post<{ ok: boolean; rsvp: Dec6Rsvp }>('/api/dec6/organiser/checkin', {
        session,
        id: r.id,
        arrived,
      });
      if (status === 401) return onSessionEnded();
      if (status !== 200 || !data?.rsvp) throw new Error(String(status));
      setRows((prev) => prev?.map((x) => (x.id === r.id ? data.rsvp : x)) ?? prev);
      setMessage({ text: arrived ? `Checked in ${r.firstName} ${r.surname}.` : `Undid check-in for ${r.firstName} ${r.surname}.` });
    } catch {
      setMessage({ text: 'Could not update check-in. Try again.', error: true });
    } finally {
      setCheckInBusy(null);
    }
  }

  const dueReminders = t.attending - t.reminded;
  const stats: [number, string][] = [
    [t.responses, 'RSVPS'],
    [t.attending, 'ATTENDING'],
    [t.notAttending, 'NOT ATTENDING'],
    [t.reminded, 'REMINDED'],
    [t.arrived, 'ARRIVED'],
  ];

  return (
    <>
      <header className="ffo-header">
        <div>
          <h1>You&amp;Me Africa · 6 December RSVPs</h1>
          <p className="ffo-sub">Sunday, 6 December 2026 · The Gathering, from 14:30 to 20:00 · Kromdraai Impact Hub · 1 person per RSVP</p>
        </div>
        <div className="ffo-actions">
          <button className="ffo-btn" type="button" onClick={() => void load(true)} disabled={loading}>
            REFRESH
          </button>
          <button className="ffo-btn" type="button" onClick={downloadCsv} disabled={!rows}>
            DOWNLOAD CSV
          </button>
          <button className="ffo-btn" type="button" onClick={onSignOut}>
            SIGN OUT
          </button>
        </div>
      </header>

      <main className="ffo-body">
        <div className="ffo-stats">
          {stats.map(([n, label]) => (
            <div className="ffo-stat" key={label}>
              <div className="ffo-stat-n">{rows ? n : '–'}</div>
              <div className="ffo-stat-l">{label}</div>
            </div>
          ))}
        </div>

        <div className="ffo-filters">
          <div className="ffo-filter-group">
            <label className="ffo-label" htmlFor="dec6-test">
              REMINDER EMAIL
            </label>
            <input
              id="dec6-test"
              className="ffo-input"
              type="email"
              placeholder="Test address"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              style={{ maxWidth: 260 }}
            />
            <button className="ffo-btn" type="button" onClick={() => void sendTest()} disabled={busy}>
              SEND TEST
            </button>
            {confirmAll ? (
              <>
                <span className="ffo-small">Send the reminder to {dueReminders} attending guest{dueReminders === 1 ? '' : 's'} now?</span>
                <button className="ffo-btn ffo-btn-solid" type="button" onClick={() => void sendAll()} disabled={busy}>
                  YES, SEND
                </button>
                <button className="ffo-btn" type="button" onClick={() => setConfirmAll(false)}>
                  CANCEL
                </button>
              </>
            ) : (
              <button
                className="ffo-btn ffo-btn-solid"
                type="button"
                onClick={() => setConfirmAll(true)}
                disabled={busy || !rows || dueReminders === 0}
              >
                SEND TO ALL ({dueReminders})
              </button>
            )}
          </div>
        </div>
        <p className="ffo-small" style={{ margin: '0 0 12px' }}>
          Each attending guest gets the reminder once. Guests who already have it are skipped.
        </p>

        <div className="ffo-search">
          <label className="ffo-label" htmlFor="dec6-search">
            SEARCH
          </label>
          <input
            id="dec6-search"
            className="ffo-input"
            type="search"
            placeholder="Name, email or number"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoComplete="off"
          />
        </div>

        {message && (
          <p className={`ffo-msg ${message.error ? 'ffo-msg-error' : ''}`} role={message.error ? 'alert' : 'status'}>
            {message.text}
          </p>
        )}

        <div className="ffo-table-wrap">
          <table className="ffo-table">
            <thead>
              <tr>
                {['GUEST', 'MOBILE', 'EMAIL', 'RESPONSE', 'RECEIVED', 'REMINDER', 'CHECK-IN', ''].map((h) => (
                  <th key={h || 'actions'} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="ffo-name">
                      {r.firstName} {r.surname}
                    </div>
                  </td>
                  <td data-label="MOBILE">
                    <a href={`tel:${r.mobile}`} style={{ color: 'inherit' }}>
                      {r.mobile}
                    </a>
                  </td>
                  <td data-label="EMAIL" style={{ wordBreak: 'break-all' }}>
                    {r.email}
                  </td>
                  <td data-label="RESPONSE">{r.attending ? 'Attending' : 'Not attending'}</td>
                  <td data-label="RECEIVED" className="ffo-small">
                    {formatSast(r.createdAt)}
                  </td>
                  <td data-label="REMINDER" className="ffo-small">
                    {r.reminderEmailSentAt ? `Sent ${formatSast(r.reminderEmailSentAt)}` : r.attending ? 'Not yet' : '–'}
                  </td>
                  <td data-label="CHECK-IN">
                    <button
                      type="button"
                      className={`ffo-btn ${r.arrived ? '' : 'ffo-btn-solid'}`}
                      disabled={checkInBusy === r.id}
                      onClick={() => setCheckInRow(r)}
                    >
                      {r.arrived ? 'Undo check-in' : 'Check in'}
                    </button>
                    {r.arrived && <div className="ffo-small">Arrived {formatSastTime(r.checkedInAt ?? null)}</div>}
                  </td>
                  <td>
                    <button type="button" className="ffo-chip ffo-chip-btn ffo-chip-edit" onClick={() => void remove(r)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows && shown.length === 0 && (
            <p className="ffo-small" style={{ padding: 16 }}>
              {rows.length ? 'No RSVPs match this search.' : 'No RSVPs yet. They will appear here as guests respond.'}
            </p>
          )}
        </div>
        <p className="ffo-small">
          {shown.length} of {rows?.length ?? 0} shown · Refreshes every 30 seconds · Personal information is handled under POPIA.
        </p>
      </main>
      {checkInRow && (
        <div className="ffo-modal-backdrop" onClick={() => setCheckInRow(null)}>
          <div
            className="ffo-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dec6-checkin-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setCheckInRow(null);
            }}
          >
            <h2 id="dec6-checkin-title" className="ffo-modal-title">
              {checkInRow.arrived ? 'Undo check-in' : 'Check in'}
            </h2>
            <p>
              {checkInRow.arrived
                ? `Undo check-in for ${checkInRow.firstName} ${checkInRow.surname}? Are you sure?`
                : `Check in ${checkInRow.firstName} ${checkInRow.surname}? Are you sure?`}
            </p>
            <div className="ffo-modal-actions">
              <button type="button" className="ffo-btn" onClick={() => setCheckInRow(null)} autoFocus>
                No
              </button>
              <button
                type="button"
                className="ffo-btn ffo-btn-solid"
                onClick={() => {
                  const r = checkInRow;
                  setCheckInRow(null);
                  void setArrived(r, !r.arrived);
                }}
              >
                Yes
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
