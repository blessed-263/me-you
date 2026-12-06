import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiUrl } from '../lib/api.ts';
import { FF_BASE_PATH, FF_COPY, FF_IMAGES, FF_LABELS, validateForm } from './content.ts';
import {
  filterRows,
  formatSast,
  formatSastTime,
  labelCounts,
  toCsv,
  totals,
  type FfRsvp,
  type LabelFilter,
  type FfStatus,
  type ResponseFilter,
  type StatusFilter,
} from './organiserData.ts';
import Dec6Organiser from '../dec6/Dec6Organiser.tsx';
import './ff.css';

const SESSION_KEY = 'yme-ff-organiser-session';

type DecisionEmailResult = 'none' | 'sent' | 'already-sent' | 'not-attending' | 'failed';
type Decision = 'approved' | 'declined';

function sentAt(r: FfRsvp, d: Decision): string | null | undefined {
  return d === 'approved' ? r.approvedEmailSentAt : r.declinedEmailSentAt;
}

type GuestValues = { firstName: string; surname: string; mobile: string; email: string; attending: boolean | null };
type GuestErrors = Partial<Record<keyof GuestValues | 'form', string>>;

/** Edit an RSVP (row given) or add a guest by hand (row null). Never emails. */
function GuestFormModal({
  row,
  onSave,
  onCancel,
}: {
  row: FfRsvp | null;
  onSave: (values: GuestValues) => Promise<GuestErrors | null>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<GuestValues>({
    firstName: row?.firstName ?? '',
    surname: row?.surname ?? '',
    mobile: row?.mobile ?? '',
    email: row?.email ?? '',
    attending: row ? row.attending : null,
  });
  const [errors, setErrors] = useState<GuestErrors>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof GuestValues>(k: K, v: GuestValues[K]) => {
    setValues((cur) => ({ ...cur, [k]: v }));
    setErrors((cur) => ({ ...cur, [k]: undefined, form: undefined }));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const local = validateForm(values);
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    setBusy(true);
    const result = await onSave(values);
    setBusy(false);
    if (result) setErrors(result);
  }

  const field = (k: 'firstName' | 'surname' | 'mobile' | 'email', label: string, type: string) => (
    <div className="ffo-formfield">
      <label className="ffo-label" htmlFor={`ffo-g-${k}`}>
        {label}
      </label>
      <input
        id={`ffo-g-${k}`}
        className="ffo-input"
        type={type}
        value={values[k]}
        onChange={(e) => set(k, e.target.value)}
        maxLength={k === 'email' ? 160 : k === 'mobile' ? 20 : 80}
        aria-invalid={errors[k] ? 'true' : undefined}
        aria-describedby={errors[k] ? `ffo-g-${k}-err` : undefined}
        autoComplete="off"
      />
      {errors[k] && (
        <p id={`ffo-g-${k}-err`} className="ff-error">
          {errors[k]}
        </p>
      )}
    </div>
  );

  return (
    <div className="ffo-modal-backdrop" onClick={onCancel}>
      <form
        className="ffo-modal ffo-modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ffo-guest-title"
        noValidate
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
        }}
      >
        <h2 id="ffo-guest-title" className="ffo-modal-title">
          {row ? o.editTitle(`${row.firstName} ${row.surname}`) : o.newTitle}
        </h2>
        {field('firstName', FF_COPY.form.firstName, 'text')}
        {field('surname', FF_COPY.form.surname, 'text')}
        {field('mobile', FF_COPY.form.mobile, 'tel')}
        {field('email', FF_COPY.form.email, 'email')}
        <fieldset className="ffo-labelset">
          <legend className="ffo-label">{o.responseQuestion}</legend>
          {([
            [true, o.attending],
            [false, o.notAttending],
          ] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              className="ffo-chip ffo-chip-btn ffo-chip-lg"
              aria-pressed={values.attending === v}
              onClick={() => set('attending', v)}
            >
              {label}
            </button>
          ))}
          {errors.attending && <p className="ff-error" style={{ width: '100%' }}>{errors.attending}</p>}
        </fieldset>
        <p className="ffo-small">{row ? o.formNote : o.newNote}</p>
        {errors.form && (
          <p className="ff-error" role="alert">
            {errors.form}
          </p>
        )}
        <div className="ffo-modal-actions">
          <button type="button" className="ffo-btn" onClick={onCancel}>
            {o.cancel}
          </button>
          <button type="submit" className="ffo-btn ffo-btn-solid" disabled={busy}>
            {o.save}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Pop-up to set a guest's internal labels (no email, no status change). */
function LabelEditor({
  row,
  onSave,
  onCancel,
}: {
  row: FfRsvp;
  onSave: (tags: string[], guestOf: string | null) => void;
  onCancel: () => void;
}) {
  const [tags, setTags] = useState<string[]>(row.tags ?? []);
  const [guestOf, setGuestOf] = useState<string | null>(row.guestOf ?? null);
  const toggle = (t: string) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  return (
    <div className="ffo-modal-backdrop" onClick={onCancel}>
      <div
        className="ffo-modal ffo-modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ffo-labels-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
        }}
      >
        <h2 id="ffo-labels-title" className="ffo-modal-title">
          {o.labelsTitle(`${row.firstName} ${row.surname}`)}
        </h2>
        <fieldset className="ffo-labelset">
          <legend className="ffo-label">{o.labelsType}</legend>
          {FF_LABELS.types.map((t) => (
            <button
              key={t}
              type="button"
              className="ffo-chip ffo-chip-btn ffo-chip-lg"
              aria-pressed={tags.includes(t)}
              onClick={() => toggle(t)}
            >
              {t}
            </button>
          ))}
        </fieldset>
        <fieldset className="ffo-labelset">
          <legend className="ffo-label">{o.labelsGuestOf}</legend>
          <p className="ffo-small" style={{ margin: '0 0 8px', width: '100%' }}>
            {o.labelsGuestOfHint}
          </p>
          {FF_LABELS.guestOf.map((g) => (
            <button
              key={g}
              type="button"
              className="ffo-chip ffo-chip-btn ffo-chip-lg"
              aria-pressed={guestOf === g}
              onClick={() => setGuestOf(guestOf === g ? null : g)}
            >
              {g}
            </button>
          ))}
        </fieldset>
        <p className="ffo-small">{o.labelsNote}</p>
        <div className="ffo-modal-actions">
          <button type="button" className="ffo-btn" onClick={onCancel}>
            {o.cancel}
          </button>
          <button
            type="button"
            className="ffo-btn ffo-btn-solid"
            onClick={() => onSave(FF_LABELS.types.filter((t) => tags.includes(t)), guestOf)}
          >
            {o.save}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Confirmation pop-up before Approve / Decline (which may email the guest). */
function ConfirmDecision({
  row,
  decision,
  onConfirm,
  onCancel,
}: {
  row: FfRsvp;
  decision: Decision;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const name = `${row.firstName} ${row.surname}`;
  const already = sentAt(row, decision);
  const willEmail = row.attending && !already;
  const text = !row.attending
    ? o.confirmNoEmailNotAttending(name, decision)
    : already
      ? o.confirmNoEmailAlready(name, decision, formatSast(already))
      : o.confirmSend(name, row.email, decision);
  const action = willEmail ? o.send : decision === 'approved' ? o.approve : o.decline;
  return (
    <div className="ffo-modal-backdrop" onClick={onCancel}>
      <div
        className="ffo-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ffo-modal-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
        }}
      >
        <h2 id="ffo-modal-title" className="ffo-modal-title">
          {decision === 'approved' ? o.confirmTitleApprove : o.confirmTitleDecline}
        </h2>
        <p>{text}</p>
        <div className="ffo-modal-actions">
          <button type="button" className="ffo-btn" onClick={onCancel}>
            {o.cancel}
          </button>
          <button type="button" className="ffo-btn ffo-btn-solid" onClick={onConfirm} autoFocus>
            {action}
          </button>
        </div>
      </div>
    </div>
  );
}
const o = FF_COPY.organiser;

function loadSession(): string | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const { session, expiresAt } = JSON.parse(raw) as { session: string; expiresAt: number };
    return expiresAt > Date.now() ? session : null;
  } catch {
    return null;
  }
}

function storeSession(value: { session: string; expiresAt: number } | null): void {
  try {
    if (value) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* memory-only session */
  }
}

async function post<T>(path: string, body: Record<string, unknown>): Promise<{ status: number; data: T | null }> {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as T | null;
  return { status: res.status, data };
}

function Login({ onSignedIn, notice }: { onSignedIn: (s: string) => void; notice: string }) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState(notice);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!passcode.trim()) {
      setError(o.emptyPasscode);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { status, data } = await post<{ session: string; expiresAt: number }>(
        '/api/ff/organiser/login',
        { passcode },
      );
      if (status === 200 && data?.session) {
        storeSession(data);
        onSignedIn(data.session);
        return;
      }
      setError(status === 401 ? o.wrongPasscode : status === 429 ? o.tooMany : o.unreachable);
    } catch {
      setError(o.unreachable);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ffo-login">
      <img
        src={FF_IMAGES.wordmark.src}
        width={FF_IMAGES.wordmark.width}
        height={FF_IMAGES.wordmark.height}
        alt="You&Me"
      />
      <h1 className="ffo-h1">{o.loginHeading}</h1>
      <p className="ffo-sub">{o.loginSub}</p>
      <form onSubmit={submit} noValidate>
        <label className="ffo-label" htmlFor="ffo-passcode">
          {o.passcode}
        </label>
        <input
          id="ffo-passcode"
          className="ffo-input"
          type="password"
          autoComplete="current-password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? 'ffo-passcode-error' : undefined}
        />
        {error && (
          <p id="ffo-passcode-error" className="ff-error" role="alert">
            {error}
          </p>
        )}
        <button className="ffo-btn ffo-btn-solid" type="submit" disabled={busy}>
          {o.enter}
        </button>
      </form>
    </div>
  );
}

function StatusBadge({ status }: { status: FfStatus }) {
  return <span className={`ffo-badge ffo-badge-${status}`}>{status.toUpperCase()}</span>;
}

export default function FfOrganiserPage() {
  const [session, setSession] = useState<string | null>(() => loadSession());
  const [rows, setRows] = useState<FfRsvp[] | null>(null);
  const [notice, setNotice] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [csvFallback, setCsvFallback] = useState('');
  const [response, setResponse] = useState<ResponseFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ row: FfRsvp; decision: Decision } | null>(null);
  const [labelFilter, setLabelFilter] = useState<LabelFilter>('all');
  const [labelEdit, setLabelEdit] = useState<FfRsvp | null>(null);
  const [guestForm, setGuestForm] = useState<{ row: FfRsvp | null } | null>(null);
  const [deleteRow, setDeleteRow] = useState<FfRsvp | null>(null);
  const [checkInRow, setCheckInRow] = useState<FfRsvp | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'dec6' | 'ff'>('dec6');

  const signOut = useCallback((reason = '') => {
    storeSession(null);
    setSession(null);
    setRows(null);
    setNotice(reason);
  }, []);

  const load = useCallback(
    async (s: string, manual = false) => {
      setLoading(true);
      try {
        const { status: code, data } = await post<{ rsvps: FfRsvp[] }>('/api/ff/organiser/list', {
          session: s,
        });
        if (code === 401) {
          signOut(o.sessionEnded);
          return;
        }
        if (code !== 200 || !data) throw new Error(String(code));
        setRows(data.rsvps);
        if (manual) setMessage(null);
      } catch {
        setMessage({ text: manual ? o.refreshFailed : o.unreachable, error: true });
      } finally {
        setLoading(false);
      }
    },
    [signOut],
  );

  useEffect(() => {
    if (session) void load(session);
  }, [session, load]);

  const shown = useMemo(
    () => (rows ? filterRows(rows, response, status, search, labelFilter) : []),
    [rows, response, status, search, labelFilter],
  );
  const t = useMemo(() => totals(rows ?? []), [rows]);
  const counts = useMemo(() => labelCounts(rows ?? [], FF_LABELS.types, FF_LABELS.guestOf), [rows]);

  async function update(id: string, path: string, body: Record<string, unknown>, savedText?: string) {
    if (!session) return;
    setBusyId(id);
    try {
      const { status: code, data } = await post<{ rsvp: FfRsvp; email?: DecisionEmailResult }>(path, {
        session,
        id,
        ...body,
      });
      if (code === 401) {
        signOut(o.sessionEnded);
        return;
      }
      if (code !== 200 || !data?.rsvp) throw new Error(String(code));
      setRows((prev) => prev?.map((r) => (r.id === id ? data.rsvp : r)) ?? prev);
      const name = `${data.rsvp.firstName} ${data.rsvp.surname}`;
      const email = data.email ?? 'none';
      if (email === 'sent') setMessage({ text: o.emailSent(name, data.rsvp.email) });
      else if (email === 'failed') setMessage({ text: o.emailFailed(name), error: true });
      else if (email === 'already-sent') setMessage({ text: o.emailAlready(name) });
      else if (email === 'not-attending') setMessage({ text: o.emailNotAttending(name) });
      else setMessage(savedText ? { text: savedText } : null);
    } catch {
      setMessage({ text: o.saveFailed, error: true });
    } finally {
      setBusyId(null);
    }
  }

  /** Edit (row given) or add (row null). Returns field errors to show, or null on success. */
  async function saveGuest(row: FfRsvp | null, values: GuestValues): Promise<GuestErrors | null> {
    if (!session) return null;
    try {
      const path = row ? '/api/ff/organiser/edit' : '/api/ff/organiser/create';
      const { status: code, data } = await post<{ rsvp?: FfRsvp; error?: string; fields?: GuestErrors }>(path, {
        session,
        ...(row ? { id: row.id } : {}),
        ...values,
      });
      if (code === 401) {
        signOut(o.sessionEnded);
        return null;
      }
      if ((code === 400 || code === 409) && data?.fields) return data.fields;
      if ((code !== 200 && code !== 201) || !data?.rsvp) return { form: o.saveFailed };
      const saved = data.rsvp;
      setRows((prev) => (row ? (prev?.map((r) => (r.id === row.id ? saved : r)) ?? prev) : [saved, ...(prev ?? [])]));
      const name = `${saved.firstName} ${saved.surname}`;
      setMessage({ text: row ? o.guestSaved(name) : o.guestAdded(name) });
      return null;
    } catch {
      return { form: o.saveFailed };
    }
  }

  async function deleteGuest(row: FfRsvp) {
    if (!session) return;
    setBusyId(row.id);
    try {
      const { status: code } = await post<{ ok: boolean }>('/api/ff/organiser/delete', { session, id: row.id });
      if (code === 401) {
        signOut(o.sessionEnded);
        return;
      }
      if (code !== 200 && code !== 404) throw new Error(String(code));
      setRows((prev) => prev?.filter((r) => r.id !== row.id) ?? prev);
      setMessage({ text: o.guestDeleted(`${row.firstName} ${row.surname}`) });
    } catch {
      setMessage({ text: o.deleteFailed, error: true });
    } finally {
      setBusyId(null);
    }
  }

  async function copyCsv() {
    const csv = toCsv(shown);
    try {
      await navigator.clipboard.writeText(csv);
      setCsvFallback('');
      setMessage({ text: o.copied(shown.length) });
    } catch {
      setCsvFallback(csv);
      setMessage({ text: o.copyBlocked });
    }
  }

  function downloadCsv() {
    const blob = new Blob(['﻿', toCsv(shown)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'friends-and-family-rsvps.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!session) {
    return (
      <div className="ffo-root" lang="en-ZA">
        <Login
          notice={notice}
          onSignedIn={(s) => {
            setNotice('');
            setSession(s);
          }}
        />
        <p style={{ textAlign: 'center', margin: 0 }}>
          <Link className="ffo-back" to={FF_BASE_PATH}>
            {/* Guests reach the invite through their own token link; this goes to the gate. */}
            Back to the RSVP page
          </Link>
        </p>
      </div>
    );
  }

  const responseOptions: [ResponseFilter, string][] = [
    ['all', 'All'],
    ['yes', 'Attending'],
    ['no', 'Not attending'],
  ];
  const statusOptions: [StatusFilter, string][] = [
    ['all', 'All'],
    ['pending', 'Pending'],
    ['approved', 'Approved'],
    ['declined', 'Declined'],
    ['arrived', 'Arrived'],
  ];
  const stats = [t.responses, t.attending, t.notAttending, t.pending, t.arrived];

  const tabs = (
    <nav className="ffo-actions" aria-label="Guest lists" style={{ padding: '16px 24px 0' }}>
      {([
        ['dec6', '6 December · You&Me Africa'],
        ['ff', 'Friends & Family · 22 November'],
      ] as const).map(([key, label]) => (
        <button key={key} type="button" className="ffo-btn" aria-pressed={tab === key} onClick={() => setTab(key)}>
          {label}
        </button>
      ))}
    </nav>
  );

  if (tab === 'dec6') {
    return (
      <div className="ffo-root" lang="en-ZA">
        {tabs}
        <Dec6Organiser session={session} onSessionEnded={() => signOut(o.sessionEnded)} onSignOut={() => signOut()} />
      </div>
    );
  }

  return (
    <div className="ffo-root" lang="en-ZA">
      {tabs}
      <header className="ffo-header">
        <div>
          <h1>{o.title}</h1>
          <p className="ffo-sub">{o.sub}</p>
        </div>
        <div className="ffo-actions">
          <button className="ffo-btn" type="button" onClick={() => void load(session, true)} disabled={loading}>
            {o.refresh}
          </button>
          <button className="ffo-btn" type="button" onClick={() => void copyCsv()} disabled={!rows}>
            {o.copyCsv}
          </button>
          <button className="ffo-btn" type="button" onClick={downloadCsv} disabled={!rows}>
            {o.downloadCsv}
          </button>
          <button className="ffo-btn ffo-btn-solid" type="button" onClick={() => setGuestForm({ row: null })} disabled={!rows}>
            {o.newGuest}
          </button>
          <button className="ffo-btn" type="button" onClick={() => signOut()}>
            {o.signOut}
          </button>
        </div>
      </header>

      <main className="ffo-body">
        <div className="ffo-search">
          <label className="ffo-label" htmlFor="ffo-search">
            {o.search}
          </label>
          <input
            id="ffo-search"
            className="ffo-input"
            type="search"
            placeholder={o.searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoComplete="off"
          />
        </div>

        <div className="ffo-stats">
          {o.totals.map((label, idx) => (
            <div className="ffo-stat" key={label}>
              <div className="ffo-stat-n">{stats[idx]}</div>
              <div className="ffo-stat-l">{label}</div>
            </div>
          ))}
        </div>

        <div className="ffo-labelcounts" aria-label={o.labelCountsHeading}>
          <span className="ffo-label">{o.labelCountsHeading}</span>
          {counts.length === 0 ? (
            <span className="ffo-small">{o.noLabelsYet}</span>
          ) : (
            counts.map((c) => (
              <button
                key={c.key}
                type="button"
                className="ffo-chip ffo-chip-btn"
                aria-pressed={labelFilter === c.key}
                onClick={() => setLabelFilter(labelFilter === c.key ? 'all' : c.key)}
              >
                {c.label} <strong>{c.n}</strong>
              </button>
            ))
          )}
        </div>

        <div className="ffo-filters">
          <fieldset className="ffo-filter-group">
            <legend className="ffo-label">{o.response}</legend>
            {responseOptions.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="ffo-btn"
                aria-pressed={response === value}
                onClick={() => setResponse(value)}
              >
                {label}
              </button>
            ))}
          </fieldset>
          <fieldset className="ffo-filter-group">
            <legend className="ffo-label">{o.status}</legend>
            {statusOptions.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="ffo-btn"
                aria-pressed={status === value}
                onClick={() => setStatus(value)}
              >
                {label}
              </button>
            ))}
          </fieldset>
          <div className="ffo-filter-group">
            <label className="ffo-label" htmlFor="ffo-labelfilter">
              {o.labelFilter}
            </label>
            <select
              id="ffo-labelfilter"
              className="ffo-select ffo-select-inline"
              value={labelFilter}
              onChange={(e) => setLabelFilter(e.target.value)}
            >
              <option value="all">{o.allLabels}</option>
              {FF_LABELS.types.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
              {FF_LABELS.guestOf.map((g) => (
                <option key={g} value={`guestof:${g}`}>
                  {o.guestOfLabel(g)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {message && (
          <p className={`ffo-msg ${message.error ? 'ffo-msg-error' : ''}`} role={message.error ? 'alert' : 'status'}>
            {message.text}
          </p>
        )}
        {csvFallback && (
          <textarea className="ffo-csv" readOnly value={csvFallback} aria-label="CSV" onFocus={(e) => e.target.select()} />
        )}

        <div className="ffo-table-wrap">
          <table className="ffo-table">
            <thead>
              <tr>
                {o.headings.map((h) => (
                  <th key={h} scope="col">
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
                    <div className="ffo-chips">
                      {(r.tags ?? []).map((tag) => (
                        <span key={tag} className={`ffo-chip ${tag === 'Important' ? 'ffo-chip-strong' : ''}`}>
                          {tag}
                        </span>
                      ))}
                      {r.guestOf && <span className="ffo-chip ffo-chip-guestof">{o.guestOfLabel(r.guestOf)}</span>}
                      <button
                        type="button"
                        className="ffo-chip ffo-chip-btn ffo-chip-edit"
                        disabled={busyId === r.id}
                        onClick={() => setLabelEdit(r)}
                        aria-label={`${o.labels}: ${r.firstName} ${r.surname}`}
                      >
                        + {o.labels}
                      </button>
                      <button
                        type="button"
                        className="ffo-chip ffo-chip-btn ffo-chip-edit"
                        disabled={busyId === r.id}
                        onClick={() => setGuestForm({ row: r })}
                        aria-label={`${o.edit}: ${r.firstName} ${r.surname}`}
                      >
                        {o.edit}
                      </button>
                      <button
                        type="button"
                        className="ffo-chip ffo-chip-btn ffo-chip-edit"
                        disabled={busyId === r.id}
                        onClick={() => setDeleteRow(r)}
                        aria-label={`${o.delete}: ${r.firstName} ${r.surname}`}
                      >
                        {o.delete}
                      </button>
                    </div>
                  </td>
                  <td data-label={o.headings[1]}>
                    <a href={`tel:${r.mobile}`} style={{ color: 'inherit' }}>
                      {r.mobile}
                    </a>
                  </td>
                  <td data-label={o.headings[2]} style={{ wordBreak: 'break-all' }}>
                    {r.email}
                  </td>
                  <td data-label={o.headings[3]}>{r.attending ? o.attending : o.notAttending}</td>
                  <td data-label={o.headings[4]} className="ffo-small">
                    {formatSast(r.createdAt)}
                  </td>
                  <td data-label={o.headings[5]}>
                    <StatusBadge status={r.status} />
                    {(r.status === 'approved' || r.status === 'declined') && (
                      <div className="ffo-small">
                        {!r.attending
                          ? o.noEmailNotAttending
                          : sentAt(r, r.status)
                            ? o.emailedAt(formatSast(sentAt(r, r.status) ?? null))
                            : o.emailNotSent}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="ffo-rowbtns">
                      {([
                        ['approved', o.approve],
                        ['declined', o.decline],
                      ] as const).map(([decision, label]) => (
                        <button
                          key={decision}
                          type="button"
                          className="ffo-btn"
                          aria-pressed={r.status === decision}
                          disabled={busyId === r.id}
                          onClick={() =>
                            r.status === decision
                              ? void update(r.id, '/api/ff/organiser/status', { status: 'pending' })
                              : setConfirm({ row: r, decision })
                          }
                        >
                          {label}
                        </button>
                      ))}
                      {(r.status === 'approved' || r.status === 'declined') &&
                        r.attending &&
                        !sentAt(r, r.status) && (
                          <button
                            type="button"
                            className="ffo-btn ffo-btn-solid"
                            disabled={busyId === r.id}
                            onClick={() => setConfirm({ row: r, decision: r.status as Decision })}
                          >
                            {o.retryEmail}
                          </button>
                        )}
                    </div>
                  </td>
                  <td>
                    <div className="ffo-rowbtns">
                      <button
                        type="button"
                        className={`ffo-btn ${r.arrived ? '' : 'ffo-btn-solid'}`}
                        disabled={busyId === r.id}
                        onClick={() => setCheckInRow(r)}
                      >
                        {r.arrived ? o.undoCheckIn : o.checkIn}
                      </button>
                    </div>
                    {r.arrived && <div className="ffo-small">{o.arrivedAt(formatSastTime(r.checkedInAt))}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows && shown.length === 0 && (
            <p className="ffo-empty">{rows.length === 0 ? o.noneYet : o.noneMatch}</p>
          )}
        </div>
        {rows && <p className="ffo-footer">{o.footer(shown.length, rows.length)}</p>}
      </main>
      {guestForm && (
        <GuestFormModal
          row={guestForm.row}
          onCancel={() => setGuestForm(null)}
          onSave={async (values) => {
            const errors = await saveGuest(guestForm.row, values);
            if (!errors) setGuestForm(null);
            return errors;
          }}
        />
      )}
      {deleteRow && (
        <div className="ffo-modal-backdrop" onClick={() => setDeleteRow(null)}>
          <div
            className="ffo-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ffo-delete-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setDeleteRow(null);
            }}
          >
            <h2 id="ffo-delete-title" className="ffo-modal-title">
              {o.deleteTitle}
            </h2>
            <p>{o.deleteConfirm(`${deleteRow.firstName} ${deleteRow.surname}`)}</p>
            <div className="ffo-modal-actions">
              <button type="button" className="ffo-btn" onClick={() => setDeleteRow(null)} autoFocus>
                {o.cancel}
              </button>
              <button
                type="button"
                className="ffo-btn ffo-btn-danger"
                onClick={() => {
                  const r = deleteRow;
                  setDeleteRow(null);
                  void deleteGuest(r);
                }}
              >
                {o.deleteButton}
              </button>
            </div>
          </div>
        </div>
      )}
      {checkInRow && (
        <div className="ffo-modal-backdrop" onClick={() => setCheckInRow(null)}>
          <div
            className="ffo-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ffo-checkin-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setCheckInRow(null);
            }}
          >
            <h2 id="ffo-checkin-title" className="ffo-modal-title">
              {checkInRow.arrived ? o.undoCheckIn : o.checkIn}
            </h2>
            <p>
              {(checkInRow.arrived ? o.undoCheckInConfirm : o.checkInConfirm)(
                `${checkInRow.firstName} ${checkInRow.surname}`,
              )}
            </p>
            <div className="ffo-modal-actions">
              <button type="button" className="ffo-btn" onClick={() => setCheckInRow(null)} autoFocus>
                {o.no}
              </button>
              <button
                type="button"
                className="ffo-btn ffo-btn-solid"
                onClick={() => {
                  const r = checkInRow;
                  setCheckInRow(null);
                  void update(r.id, '/api/ff/organiser/checkin', { arrived: !r.arrived });
                }}
              >
                {o.yes}
              </button>
            </div>
          </div>
        </div>
      )}
      {labelEdit && (
        <LabelEditor
          row={labelEdit}
          onCancel={() => setLabelEdit(null)}
          onSave={(tags, guestOf) => {
            const row = labelEdit;
            setLabelEdit(null);
            void update(
              row.id,
              '/api/ff/organiser/labels',
              { tags, guestOf },
              o.labelsSaved(`${row.firstName} ${row.surname}`),
            );
          }}
        />
      )}
      {confirm && (
        <ConfirmDecision
          row={confirm.row}
          decision={confirm.decision}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const { row, decision } = confirm;
            setConfirm(null);
            void update(row.id, '/api/ff/organiser/status', { status: decision });
          }}
        />
      )}
    </div>
  );
}
