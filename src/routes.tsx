import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import App from './App.tsx';
import ExternalTicketsPage from './ExternalTicketsPage.tsx';
import JuneRsvpPage from './JuneRsvpPage.tsx';
import OrganizerPage from './OrganizerPage.tsx';
import RsvpPage from './RsvpPage.tsx';
import SignInPage from './SignInPage.tsx';
import TicketPage from './TicketPage.tsx';
import ThirdEditionRsvpPage from './ThirdEditionRsvpPage.tsx';
import GoogleAnalytics from './components/GoogleAnalytics.tsx';
import ProjectAnalytics from './components/ProjectAnalytics.tsx';
import SeoHead from './components/SeoHead.tsx';
import { isAmpExEnabled } from './lib/siteConfig.ts';
import { RSVP_SESSIONS } from './lib/rsvpSessions.ts';

// Friends & Family invite (secret-link only). Lazy so its fonts/CSS load only on /ff.
const FfInvitePage = lazy(() => import('./friendsFamily/FfInvitePage.tsx'));
const FfOrganiserPage = lazy(() => import('./friendsFamily/FfOrganiserPage.tsx'));
// You&Me Africa 6 December guest invite (secret-link only).
const Dec6InvitePage = lazy(() => import('./dec6/Dec6InvitePage.tsx'));

/** /ff/<secret token> must never reach analytics. */
function isPrivateInvitePath(pathname: string): boolean {
  return (
    pathname === '/ff' ||
    pathname.startsWith('/ff/') ||
    pathname === '/invite' ||
    pathname.startsWith('/invite/') ||
    pathname === '/dashboard'
  );
}

export default function AppRoutes() {
  const { pathname } = useLocation();
  const privateInvite = isPrivateInvitePath(pathname);
  return (
    <>
      <SeoHead />
      {!privateInvite && <GoogleAnalytics />}
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/login" element={<SignInPage />} />
        <Route path="/rsvp" element={<ThirdEditionRsvpPage />} />
        {isAmpExEnabled ? (
          <>
            <Route
              path="/tickets/login"
              element={<Navigate to="/login?return=%2Ftickets%2Fpick" replace />}
            />
            <Route
              path="/organizer/login"
              element={<Navigate to="/login?return=%2Forganizer%2Fdashboard" replace />}
            />
          </>
        ) : (
          <>
            <Route path="/tickets/login" element={<Navigate to="/tickets" replace />} />
            <Route path="/organizer/login" element={<Navigate to="/" replace />} />
          </>
        )}
        <Route path="/june" element={<JuneRsvpPage />} />
        <Route path="/september" element={<JuneRsvpPage />} />
        <Route
          path="/harvest-table"
          element={<RsvpPage session={RSVP_SESSIONS['harvest-table']} />}
        />
        <Route
          path="/after-party-lunch"
          element={<RsvpPage session={RSVP_SESSIONS['after-party-lunch']} />}
        />
        <Route
          path="/the-after-party"
          element={<Navigate to="/after-party-lunch" replace />}
        />
        <Route
          path="/tickets/*"
          element={isAmpExEnabled ? <TicketPage /> : <ExternalTicketsPage />}
        />
        <Route
          path="/event/*"
          element={isAmpExEnabled ? <TicketPage /> : <Navigate to="/tickets" replace />}
        />
        {isAmpExEnabled ? (
          <>
            <Route path="/organizer" element={<Navigate to="/organizer/dashboard" replace />} />
            <Route path="/organizer/*" element={<OrganizerPage />} />
          </>
        ) : (
          <Route path="/organizer/*" element={<Navigate to="/" replace />} />
        )}
        <Route path="/dashboard" element={<Suspense fallback={null}><FfOrganiserPage /></Suspense>} />
        <Route path="/ff" element={<Suspense fallback={null}><FfInvitePage /></Suspense>} />
        <Route
          path="/ff/organiser"
          element={<Suspense fallback={null}><FfOrganiserPage /></Suspense>}
        />
        <Route path="/ff/:token" element={<Suspense fallback={null}><FfInvitePage /></Suspense>} />
        <Route path="/invite" element={<Suspense fallback={null}><Dec6InvitePage /></Suspense>} />
        <Route path="/invite/:token" element={<Suspense fallback={null}><Dec6InvitePage /></Suspense>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {!privateInvite && <ProjectAnalytics />}
    </>
  );
}
