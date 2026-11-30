/**
 * You&Me Africa, Sunday 6 December 2026: guest invite page (The Gathering,
 * second session). Email copy lives in server/dec6Meta.ts + server/dec6Emails.ts.
 */

export const DEC6_BASE_PATH = '/invite';
export const DEC6_STORAGE_KEY = 'yme-dec6-rsvp-2026-12-06';

export const DEC6_MAPS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent('Kromdraai Road, Muldersdrift, 1739, South Africa')}`;

/** Styling direction: the 8 looks cropped from the Friends & Family moodboard (no black panels). */
export const DEC6_LOOKS = [
  { src: '/images/dec6/look-1.jpg', alt: 'Look 1: indigo denim short-sleeve shirt and wide denim trousers' },
  { src: '/images/dec6/look-2.jpg', alt: 'Look 2: cream linen shirt and matching relaxed trousers' },
  { src: '/images/dec6/look-3.jpg', alt: 'Look 3: open-collar cream shirt with belted sand trousers' },
  { src: '/images/dec6/look-4.jpg', alt: 'Look 4: blue and white striped shirt over wide cream trousers' },
  { src: '/images/dec6/look-5.jpg', alt: 'Look 5: white square-neck top and wide white trousers with a tan belt' },
  { src: '/images/dec6/look-6.jpg', alt: 'Look 6: sand linen shirt with pleated cream trousers' },
  { src: '/images/dec6/look-7.jpg', alt: 'Look 7: white short-sleeve shirt and cropped white trousers with a woven bag' },
  { src: '/images/dec6/look-8.jpg', alt: 'Look 8: beige soft-tailored shirt and wide matching trousers' },
] as const;
export const DEC6_LOOK_SIZE = { width: 214, height: 329 } as const;

export const DEC6_COPY = {
  invite: {
    invited: 'A PERSONAL INVITATION TO',
    title: 'The Gathering',
    dayA: 'SUNDAY',
    dayB: '6 DECEMBER',
    year: '2026',
    tagline: "We would love you to join us, and we can't wait to see you.",
    session: 'YOU&ME AFRICA',
    time: 'ARRIVE FROM 14:30 · UNTIL 20:00',
    venueA: 'KROMDRAAI IMPACT HUB',
    venueB: 'KROMDRAAI ROAD, MULDERSDRIFT',
    directions: 'GET DIRECTIONS',
    oneGuest: 'THIS INVITATION IS FOR ONE PERSON',
    dressHeading: 'DRESS CODE',
    dressLead: 'Relaxed, elegant summer.',
    dressBody:
      'Think neutral tones (cream, white, sand, beige), linen and soft tailoring, with denim or a soft stripe welcome.',
    dressLooksLabel: 'Styling direction: relaxed neutral summer looks in cream, white, sand and denim',
  },
  form: {
    intro: 'Kindly RSVP for yourself. This invitation admits one person, with no plus one.',
  },
  thanksYes: {
    label: "YOU'RE CONFIRMED",
    heading: (name: string) => (name ? `See you on the 6th, ${name}.` : 'See you on the 6th.'),
    lead: "Thank you for your RSVP. We can't wait to see you!",
    body: 'A confirmation is on its way to your email, and we will send a reminder before the day. Remember, this invitation is for you only (one person).',
    detailsA: 'SUNDAY, 6 DECEMBER 2026 · ARRIVE FROM 14:30',
    detailsB: 'KROMDRAAI IMPACT HUB, MULDERSDRIFT',
    link: 'UPDATE MY RSVP',
  },
  thanksNo: {
    label: 'RSVP RECEIVED',
    heading: (name: string) => (name ? `Thank you, ${name}.` : 'Thank you for letting us know.'),
    lead: 'You will be missed. We hope to share good food, good music and even better company with you soon.',
    body: 'If your plans change, you can update your response here at any time.',
    link: 'CHANGE MY RESPONSE',
  },
  closed: {
    label: 'RSVP',
    heading: 'RSVPs are now closed.',
    lead: 'Thank you to everyone who responded.',
  },
  footer: {
    lineA: 'YOU&ME AFRICA · MARTELL · KAYA FM 95.9',
    lineB: 'Not for sale to persons under the age of 18. Enjoy responsibly.',
  },
} as const;
