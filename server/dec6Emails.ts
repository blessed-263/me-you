import { DEC6_EVENT } from './dec6Meta.js';
import {
  buttonRow,
  changeLine,
  emailColours as c,
  escapeHtml,
  heading,
  para,
  sans,
  sectionHeading,
  shell,
  type EmailContent,
} from './friendsFamilyEmails.js';
import { FF_ORGANISER_PATH, ffSiteOrigin } from './friendsFamilyMeta.js';

/** You&Me Africa, 6 December 2026 guest-invite emails (same look as Friends & Family). */

const E = DEC6_EVENT;
const venueLine = `${E.venueName} · ${E.venueStreet}, ${E.venueArea}`;
const strong = (s: string) => `<strong style="font-weight:700;">${s}</strong>`;

function detailsBlock(): string {
  return `<tr><td align="center" style="padding:18px 40px 6px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${c.line};border-bottom:1px solid ${c.line};">
      <tr><td align="center" style="padding:16px 8px;font-family:${sans};font-size:14px;line-height:1.8;color:${c.ink};">
        ${strong(escapeHtml(E.dateLong))}<br />
        ${escapeHtml(`${E.session} · ${E.time}`)}<br />
        ${escapeHtml(venueLine)}
      </td></tr>
    </table>
  </td></tr>`;
}

const detailsText = `${E.dateLong}\n${E.session} · ${E.time}\n${venueLine}\nDirections: ${E.mapsUrl}`;
const imageUrl = () => `${ffSiteOrigin()}/images/friends-family/styling-direction.jpg`;

function dressBlock(): string {
  return (
    sectionHeading('DRESS CODE') +
    para(escapeHtml(E.dress).replace('Relaxed, elegant summer.', strong('Relaxed, elegant summer.'))) +
    `<tr><td align="center" style="padding:16px 24px 0;">
      <img src="${escapeHtml(imageUrl())}" alt="Styling direction: relaxed neutral summer looks in cream, white, sand and denim" width="512" style="display:block;width:100%;max-width:512px;height:auto;border:0;" />
    </td></tr>`
  );
}

const TEXT_FOOTER = `\n\n${E.hosts}\nNot for sale to persons under the age of 18. Enjoy responsibly.\nYou received this email because an RSVP for this event was sent with this address. Your details are used only to manage the guest list for this event.`;

/** Sent straight after a guest RSVPs. */
export function renderDec6GuestEmail(firstName: string, attending: boolean, rsvpUrl: string): EmailContent {
  const name = escapeHtml(firstName);
  if (!attending) {
    const line = 'You will be missed. We hope to share good food, good music and even better company with you soon.';
    return {
      subject: 'Thank you for letting us know · You&Me Africa',
      html: shell(
        'Thank you for letting us know',
        heading(`Thank you, ${name}.`) +
          para(line, { italic: true }) +
          changeLine('If your plans change, you can update your RSVP here:', rsvpUrl),
      ),
      text: `Thank you, ${firstName}.\n\n${line}\n\nIf your plans change, you can update your RSVP here: ${rsvpUrl}` + TEXT_FOOTER,
    };
  }
  const subject = `You're confirmed for ${E.dateShort} · You&Me Africa`;
  const lead = "Thank you for your RSVP. We can't wait to see you!";
  const body = `You're on the guest list for ${E.hosts}, on ${E.dateLong}. Guests arrive from ${E.arrival}, and we'll be together until 20:00.`;
  return {
    subject,
    html: shell(
      subject,
      heading(`You're confirmed, ${name}.`) +
        para(lead, { italic: true }) +
        para(escapeHtml(body).replace(escapeHtml(E.dateLong), strong(escapeHtml(E.dateLong)))) +
        detailsBlock() +
        para(strong(escapeHtml(E.oneGuest))) +
        dressBlock() +
        buttonRow('GET DIRECTIONS', E.mapsUrl) +
        changeLine('Plans changed? Update your RSVP here:', rsvpUrl),
    ),
    text:
      `You're confirmed, ${firstName}.\n\n${lead}\n\n${body}\n\n${detailsText}\n\n${E.oneGuest}\n\nDRESS CODE\n${E.dress}\nStyling direction: ${imageUrl()}\n\n` +
      `Plans changed? Update your RSVP here: ${rsvpUrl}` +
      TEXT_FOOTER,
  };
}

/** Reminder before the event (organiser sends it: test first, then all attending guests once each). */
export function renderDec6ReminderEmail(firstName?: string): EmailContent {
  const greeting = firstName ? `See you on Sunday, ${escapeHtml(firstName)}.` : 'See you on Sunday.';
  const subject = `Reminder: You&Me Africa is this Sunday, 6 December`;
  const lead = "We're so excited to see you at You&Me Africa this Sunday.";
  const travel = 'We encourage you to use an e-hailing service such as Uber or Bolt, so you can relax and enjoy the afternoon.';
  return {
    subject,
    html: shell(
      subject,
      heading(greeting) +
        para(lead, { italic: true }) +
        detailsBlock() +
        para(`Please arrive from ${strong(E.arrival)}. ${strong(escapeHtml(E.oneGuest))}`) +
        dressBlock() +
        sectionHeading('GETTING THERE') +
        para(escapeHtml(travel)) +
        buttonRow('GET DIRECTIONS', E.mapsUrl) +
        para("We can't wait to see you.", { italic: true }),
    ),
    text:
      `${firstName ? `Hi ${firstName},` : 'Hello,'}\n\n${lead}\n\n${detailsText}\n\nPlease arrive from ${E.arrival}. ${E.oneGuest}\n\n` +
      `DRESS CODE\n${E.dress}\nStyling direction: ${imageUrl()}\n\nGETTING THERE\n${travel}\n\nWe can't wait to see you.` +
      TEXT_FOOTER,
    attachments: [{ filename: 'You-and-Me-Styling-Direction.jpg', path: imageUrl() }],
  };
}

export function renderDec6HostNotifyEmail(guest: {
  firstName: string;
  surname: string;
  mobile: string;
  email: string;
  attending: boolean;
  created: boolean;
}): EmailContent {
  const fullName = `${guest.firstName} ${guest.surname}`;
  const response = guest.attending ? 'Attending' : 'Not attending';
  const kind = guest.created ? 'New RSVP' : 'Changed RSVP';
  const url = `${ffSiteOrigin()}${FF_ORGANISER_PATH}`;
  return {
    subject: `6 December · ${kind}: ${fullName} (${response})`,
    html: shell(
      `6 December · ${kind}`,
      heading(escapeHtml(kind)) +
        para(escapeHtml(`${fullName} · ${response} · ${guest.mobile} · ${guest.email}`)) +
        changeLine('See the 6 December guest list:', url),
    ),
    text: `${kind}\n\nGuest: ${fullName}\nResponse: ${response}\nMobile: ${guest.mobile}\nEmail: ${guest.email}\n\nGuest list: ${url}`,
  };
}
