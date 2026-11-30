import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiUrl } from '../lib/api.ts';
import FfRsvpForm from '../friendsFamily/FfRsvpForm.tsx';
import { FfInvitationOnly } from '../friendsFamily/FfInvitePage.tsx';
import { EMPTY_FORM, FF_COPY, FF_IMAGES, normaliseSaMobile, type FfForm } from '../friendsFamily/content.ts';
import { prefersReducedMotion, useFfReveal } from '../friendsFamily/useFfReveal.ts';
import { DEC6_COPY, DEC6_LOOK_SIZE, DEC6_LOOKS, DEC6_MAPS_URL, DEC6_STORAGE_KEY } from './content.ts';
import '../friendsFamily/ff.css';
import './dec6.css';

type Gate = 'checking' | 'valid' | 'invalid' | 'error';
type View = 'form' | 'yes' | 'no' | 'closed';

function readSaved(): FfForm | null {
  try {
    const raw = window.localStorage.getItem(DEC6_STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<FfForm>;
    if (typeof v.attending !== 'boolean') return null;
    return {
      firstName: String(v.firstName ?? ''),
      surname: String(v.surname ?? ''),
      mobile: String(v.mobile ?? ''),
      email: String(v.email ?? ''),
      attending: v.attending,
    };
  } catch {
    return null;
  }
}

function writeSaved(form: FfForm): void {
  try {
    window.localStorage.setItem(DEC6_STORAGE_KEY, JSON.stringify(form));
  } catch {
    /* storage unavailable: the page still works */
  }
}

export default function Dec6InvitePage() {
  const { token = '' } = useParams();
  const [gate, setGate] = useState<Gate>(token ? 'checking' : 'invalid');
  const [saved] = useState<FfForm | null>(() => (typeof window === 'undefined' ? null : readSaved()));
  const [form, setForm] = useState<FfForm>(saved ?? EMPTY_FORM);
  const [view, setView] = useState<View>(saved ? (saved.attending ? 'yes' : 'no') : 'form');
  const [animatePanel, setAnimatePanel] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const rsvpRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(apiUrl('/api/dec6/invite'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setGate('valid');
        else if (res.status === 404) setGate('invalid');
        else setGate('error');
      })
      .catch(() => {
        if (!cancelled) setGate('error');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useFfReveal(rootRef, gate === 'valid');

  function revealRsvp(focusSelector?: string) {
    setAnimatePanel(true);
    requestAnimationFrame(() => {
      rsvpRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      if (focusSelector) rsvpRef.current?.querySelector<HTMLElement>(focusSelector)?.focus({ preventScroll: true });
    });
  }

  async function submit(next: FfForm): Promise<boolean> {
    try {
      const res = await fetch(apiUrl('/api/dec6/rsvp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          firstName: next.firstName.trim(),
          surname: next.surname.trim(),
          mobile: normaliseSaMobile(next.mobile) ?? next.mobile.trim(),
          email: next.email.trim(),
          attending: next.attending,
        }),
      });
      if (res.status === 410) {
        setView('closed');
        revealRsvp();
        return true;
      }
      if (!res.ok) return false;
    } catch {
      return false;
    }
    const clean: FfForm = {
      ...next,
      firstName: next.firstName.trim(),
      surname: next.surname.trim(),
      mobile: next.mobile.trim(),
      email: next.email.trim(),
    };
    writeSaved(clean);
    setForm(clean);
    setView(clean.attending ? 'yes' : 'no');
    revealRsvp();
    return true;
  }

  if (gate === 'checking') return <div className="ff-root" lang="en-ZA" aria-busy="true" />;
  if (gate !== 'valid') return <FfInvitationOnly unreachable={gate === 'error'} />;

  const i = DEC6_COPY.invite;
  const ff = FF_COPY.invite;
  const firstName = form.firstName.trim();
  const panelClass = animatePanel ? 'ff-panel-in' : undefined;
  const editLink = (label: string) => (
    <button
      type="button"
      className="ff-link"
      onClick={() => {
        setView('form');
        revealRsvp('#ff-firstName');
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="ff-root" lang="en-ZA" ref={rootRef}>
      <div className="ff-bg" aria-hidden="true">
        <div className="ff-bg-layer ff-bg-phone" />
        <div className="ff-bg-layer ff-bg-left" />
        <div className="ff-bg-layer ff-bg-right" />
      </div>
      <main className="ff-main">
        <header className="ff-header ff-reveal">
          <img
            className="ff-wordmark"
            src={FF_IMAGES.wordmark.src}
            width={FF_IMAGES.wordmark.width}
            height={FF_IMAGES.wordmark.height}
            alt="You&Me Africa"
          />
          <p className="ff-with" style={{ margin: 0 }}>
            {ff.withWord}
          </p>
          <img
            className="ff-martell"
            src={FF_IMAGES.martell.src}
            width={FF_IMAGES.martell.width}
            height={FF_IMAGES.martell.height}
            alt={ff.martellAlt}
          />
          <span className="ff-cross" aria-hidden="true">
            {ff.cross}
          </span>
          <p className="ff-cohost" style={{ margin: 0 }}>
            KAYA FM 95.9
          </p>
        </header>

        <p className="ff-tracked dec6-invited ff-reveal">{i.invited}</p>
        <h1 className="dec6-title ff-reveal">{i.title}</h1>

        <div className="dec6-date ff-reveal" aria-label="Sunday, 6 December 2026">
          <span className="dec6-date-day">{i.dayA}</span>
          <span className="dec6-date-big">{i.dayB}</span>
          <span className="dec6-date-day">{i.year}</span>
        </div>

        <p className="ff-tagline ff-reveal">{i.tagline}</p>

        <div className="ff-datetime ff-reveal">
          <span>{i.session}</span>
          <span className="ff-datetime-rule" aria-hidden="true" />
          <span className="dec6-time">{i.time}</span>
        </div>

        <div className="ff-hairline ff-reveal" aria-hidden="true" />

        <address className="ff-venue ff-reveal">
          {i.venueA}
          <br />
          {i.venueB}
          <br />
          <a className="ff-link dec6-maps" href={DEC6_MAPS_URL} target="_blank" rel="noopener noreferrer">
            {i.directions}
          </a>
        </address>

        <div className="ff-boxwrap ff-reveal">
          <p className="ff-box ff-tracked" style={{ margin: 0 }}>
            {i.oneGuest}
          </p>
        </div>

        <section className="dec6-dress ff-reveal" aria-labelledby="dec6-dress-heading">
          <h2 className="ff-tracked dec6-dress-h" id="dec6-dress-heading">
            {i.dressHeading}
          </h2>
          <p className="ff-intro dec6-dress-lead">{i.dressLead}</p>
          <p className="dec6-dress-body">{i.dressBody}</p>
          <ul className="dec6-looks" aria-label={i.dressLooksLabel}>
            {DEC6_LOOKS.map((look) => (
              <li key={look.src}>
                <img
                  src={look.src}
                  alt={look.alt}
                  width={DEC6_LOOK_SIZE.width}
                  height={DEC6_LOOK_SIZE.height}
                  loading="lazy"
                  decoding="async"
                />
              </li>
            ))}
          </ul>
        </section>

        <section className="ff-rsvp ff-reveal" ref={rsvpRef} aria-labelledby="ff-rsvp-heading">
          <div className="ff-ornament" aria-hidden="true">
            <span className="ff-ornament-line" />
            <span className="ff-ornament-oval" />
            <span className="ff-ornament-line" />
          </div>

          {view === 'form' && (
            <div key="form" className={panelClass}>
              <h2 className="ff-h2" id="ff-rsvp-heading">
                {FF_COPY.form.heading}
              </h2>
              <p className="ff-intro">{DEC6_COPY.form.intro}</p>
              <FfRsvpForm initial={form} onSubmit={submit} />
            </div>
          )}

          {view === 'yes' && (
            <div key="yes" className={`ff-thanks ${panelClass ?? ''}`} role="status">
              <p className="ff-tracked">{DEC6_COPY.thanksYes.label}</p>
              <h2 className="ff-thanks-h" id="ff-rsvp-heading">
                {DEC6_COPY.thanksYes.heading(firstName)}
              </h2>
              <p className="ff-thanks-lead">{DEC6_COPY.thanksYes.lead}</p>
              <p className="ff-thanks-body">{DEC6_COPY.thanksYes.body}</p>
              <p className="ff-thanks-details">
                {DEC6_COPY.thanksYes.detailsA}
                <br />
                {DEC6_COPY.thanksYes.detailsB}
              </p>
              {editLink(DEC6_COPY.thanksYes.link)}
            </div>
          )}

          {view === 'no' && (
            <div key="no" className={`ff-thanks ${panelClass ?? ''}`} role="status">
              <p className="ff-tracked">{DEC6_COPY.thanksNo.label}</p>
              <h2 className="ff-thanks-h" id="ff-rsvp-heading">
                {DEC6_COPY.thanksNo.heading(firstName)}
              </h2>
              <p className="ff-thanks-lead">{DEC6_COPY.thanksNo.lead}</p>
              <p className="ff-thanks-body">{DEC6_COPY.thanksNo.body}</p>
              {editLink(DEC6_COPY.thanksNo.link)}
            </div>
          )}

          {view === 'closed' && (
            <div key="closed" className="ff-thanks ff-closed" role="status">
              <p className="ff-tracked">{DEC6_COPY.closed.label}</p>
              <h2 className="ff-thanks-h" id="ff-rsvp-heading">
                {DEC6_COPY.closed.heading}
              </h2>
              <p className="ff-thanks-lead">{DEC6_COPY.closed.lead}</p>
            </div>
          )}
        </section>

        <footer className="ff-footer ff-reveal">
          <p className="ff-footer-a">{DEC6_COPY.footer.lineA}</p>
          <p className="ff-footer-b">{DEC6_COPY.footer.lineB}</p>
        </footer>
      </main>
    </div>
  );
}
