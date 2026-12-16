// Site settings. This is the only file you need to edit to go live.
//
// Leave supabaseUrl / supabaseKey empty and the site still works: students
// practise as guests and progress is kept in their own browser. Fill them in
// (see README.md, "Turn on accounts") to let students sign up and keep their
// progress on any device, and to see your students on the admin page.

export const config = {
  // Shown in the header, page titles and footer. ("PTE" is a Pearson trademark;
  // the footer disclaimer says the site is independent.)
  siteName: 'PTE Headers',

  // From Supabase: Project Settings -> API. The publishable (anon) key is
  // meant to be public; row-level security in supabase/schema.sql protects data.
  supabaseUrl: 'https://aawdpnhirlcupovyzxem.supabase.co',
  supabaseKey: 'sb_publishable_cGasZ6pa6phP7ALaugrDOw_j42IQ-LJ',

  // true: students must create a free account before they practise.
  // false: anyone can practise as a guest and sign up later to keep progress.
  // (Only applies once accounts are switched on.)
  requireSignIn: true,

  // Set to true after enabling Google in Supabase -> Authentication -> Providers.
  googleSignIn: true,

  // true: students can also sign up with an email address and a password.
  // false: Google sign-in only. Nothing to set up for email, and no passwords
  // to forget. Turn googleSignIn on first.
  emailSignIn: true,

  // Who resets a forgotten password.
  // 'admin': the student messages you (WhatsApp) and you set a new password
  //   on the admin page (open the student -> "Set new password"). No emails.
  // 'email': the student gets an emailed reset link. Needs a free email
  //   sender set up in Supabase (see README.md, "Free email sending").
  passwordReset: 'admin',

  // Mock tests. true: each student's mock tests stay locked until you unlock
  // them on the admin page (open a student -> "Mock test access").
  // false: every signed-in student can take every mock test.
  lockMockTests: true,

  // How many different practice questions a student can do before they have to
  // message you on WhatsApp. They can repeat those as often as they like. You
  // unlock the rest on the admin page (open a student -> "Practice access").
  // 0 = no limit: all practice questions are open to every signed-in student.
  freePracticeLimit: 5,

  // AI scores for speaking and writing practice, from Google Gemini's free plan.
  // Off since 16 December 2026: the free plan's daily limits were too small.
  // Set to true after the database, the ai-feedback function and the Gemini
  // key are in place (README.md, "AI scoring"). Students must be 18+.
  aiScoring: false,

  // Your WhatsApp number, with the country code and digits only, e.g.
  // '919876543210'. Students see a "Message us on WhatsApp" button that opens
  // a chat with you, already filled in with their name and email, to ask for
  // more practice or their mock tests. Leave empty to hide the button.
  whatsappNumber: '917034474555',

  // Country picked first in the phone-number box (two-letter code, e.g. 'IN',
  // 'AU', 'NP'), unless the student's browser says they're somewhere else.
  defaultCountry: 'IN',

  // Cloudflare Turnstile site key (bot check on sign-up). Also turn on CAPTCHA
  // protection in Supabase -> Authentication -> Attack Protection.
  turnstileSiteKey: '',

  // Shown on the privacy page so students can reach you about their data.
  contactEmail: '',
};

export const accountsEnabled = Boolean(config.supabaseUrl && config.supabaseKey);
