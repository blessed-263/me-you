import { formatSast } from '../friendsFamily/organiserData.ts';

export type Dec6Rsvp = {
  id: string;
  firstName: string;
  surname: string;
  mobile: string;
  email: string;
  attending: boolean;
  reminderEmailSentAt: string | null;
  arrived?: boolean;
  checkedInAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export function dec6Totals(rows: Dec6Rsvp[]) {
  const attending = rows.filter((r) => r.attending);
  return {
    responses: rows.length,
    attending: attending.length,
    notAttending: rows.length - attending.length,
    reminded: attending.filter((r) => r.reminderEmailSentAt).length,
    arrived: rows.filter((r) => r.arrived).length,
  };
}

const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
const guestText = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export function dec6Csv(rows: Dec6Rsvp[]): string {
  const head = ['First name', 'Surname', 'Mobile', 'Email', 'Attending', 'RSVP received (SAST)', 'Reminder sent (SAST)'];
  const lines = [head.map(cell).join(',')];
  for (const r of rows) {
    lines.push(
      [
        guestText(r.firstName),
        guestText(r.surname),
        r.mobile,
        guestText(r.email),
        r.attending ? 'Yes' : 'No',
        formatSast(r.createdAt),
        formatSast(r.reminderEmailSentAt),
      ]
        .map(cell)
        .join(','),
    );
  }
  return lines.join('\r\n');
}
