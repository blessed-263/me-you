import { createHash, timingSafeEqual } from 'node:crypto';
import { ffSiteOrigin } from './friendsFamilyMeta.js';

/**
 * You&Me Africa, Sunday 6 December 2026: the gathering (second session) guest
 * invite. Keep copy in step with src/dec6/content.ts.
 */

export const DEC6_EVENT = {
  name: 'You&Me Africa',
  hosts: 'You&Me Africa with Martell, in partnership with KAYA FM 95.9',
  dateLong: 'Sunday, 6 December 2026',
  dateShort: 'Sunday, 6 December',
  session: 'The Gathering',
  time: 'Arrive from 14:30 · until 20:00',
  arrival: '14:30',
  venueName: 'Kromdraai Impact Hub',
  venueStreet: 'Kromdraai Road',
  venueArea: 'Muldersdrift',
  mapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent('Kromdraai Road, Muldersdrift, 1739, South Africa')}`,
  dress:
    'Relaxed, elegant summer. Think neutral tones (cream, white, sand, beige), linen and soft tailoring, with denim or a soft stripe welcome.',
  oneGuest: 'This invitation is for one person only, so we are unable to accommodate a plus one.',
} as const;

export const DEC6_TABLE = 'dec6_invite_rsvps';
export const DEC6_PATH = '/invite';

/**
 * Secret part of the guest link /invite/<token>. DEC6_INVITE_TOKEN on the
 * server takes precedence; otherwise this SHA-256 fingerprint of the token
 * shared with guests is used (24 random characters, cannot be reversed).
 */
export const DEC6_INVITE_TOKEN_SHA256 =
  'b572d53cd9ae39335e5bcbf9563227bbdcea951a7f56ed74a4b29c6eaba2b82e';

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

export function isValidDec6Token(candidate: unknown): boolean {
  if (typeof candidate !== 'string' || !candidate || candidate.length > 200) return false;
  const env = process.env.DEC6_INVITE_TOKEN?.trim();
  if (env && env.length >= 16) return timingSafeEqual(digest(candidate), digest(env));
  return timingSafeEqual(digest(candidate), Buffer.from(DEC6_INVITE_TOKEN_SHA256, 'hex'));
}

export function dec6InviteUrl(token: string): string {
  return `${ffSiteOrigin()}${DEC6_PATH}/${encodeURIComponent(token)}`;
}
