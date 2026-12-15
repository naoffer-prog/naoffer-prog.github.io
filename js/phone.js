// Mobile numbers: a country picker plus the local number, stored in the
// international E.164 form (+ country code + number, digits only).

import { html } from './ui.js';
import { config } from './config.js';

// [ISO code, name, dialling code, digits in a mobile number (0 = don't check)]
export const COUNTRIES = [
  ['IN', 'India', '91', 10],
  ['AU', 'Australia', '61', 9],
  ['NZ', 'New Zealand', '64', 0],
  ['GB', 'United Kingdom', '44', 10],
  ['CA', 'Canada', '1', 10],
  ['US', 'United States', '1', 10],
  ['IE', 'Ireland', '353', 9],
  ['NP', 'Nepal', '977', 10],
  ['PK', 'Pakistan', '92', 10],
  ['BD', 'Bangladesh', '880', 10],
  ['LK', 'Sri Lanka', '94', 9],
  ['BT', 'Bhutan', '975', 8],
  ['MV', 'Maldives', '960', 7],
  ['AE', 'United Arab Emirates', '971', 9],
  ['SA', 'Saudi Arabia', '966', 9],
  ['QA', 'Qatar', '974', 8],
  ['KW', 'Kuwait', '965', 8],
  ['OM', 'Oman', '968', 8],
  ['BH', 'Bahrain', '973', 8],
  ['PH', 'Philippines', '63', 10],
  ['VN', 'Vietnam', '84', 0],
  ['ID', 'Indonesia', '62', 0],
  ['MY', 'Malaysia', '60', 0],
  ['SG', 'Singapore', '65', 8],
  ['TH', 'Thailand', '66', 9],
  ['CN', 'China', '86', 11],
  ['HK', 'Hong Kong', '852', 8],
  ['TW', 'Taiwan', '886', 9],
  ['JP', 'Japan', '81', 10],
  ['KR', 'South Korea', '82', 0],
  ['MM', 'Myanmar', '95', 0],
  ['IR', 'Iran', '98', 10],
  ['NG', 'Nigeria', '234', 10],
  ['GH', 'Ghana', '233', 9],
  ['KE', 'Kenya', '254', 9],
  ['ZA', 'South Africa', '27', 9],
  ['ZW', 'Zimbabwe', '263', 9],
  ['EG', 'Egypt', '20', 10],
  ['MU', 'Mauritius', '230', 8],
  ['FJ', 'Fiji', '679', 7],
  ['BR', 'Brazil', '55', 11],
  ['CO', 'Colombia', '57', 10],
  ['DE', 'Germany', '49', 0],
  ['FR', 'France', '33', 9],
  ['IT', 'Italy', '39', 0],
  ['ES', 'Spain', '34', 9],
];

const byIso = new Map(COUNTRIES.map((c) => [c[0], c]));

/**
 * Best guess at the student's country from the browser language (e.g. en-AU).
 * "en-US" is many browsers' default whatever the country, so it falls back to
 * the site's default country instead.
 */
export function guessCountry(languages = (typeof navigator !== 'undefined' ? navigator.languages : null) ?? [], fallback = config.defaultCountry) {
  for (const lang of languages) {
    const region = String(lang).split('-')[1]?.toUpperCase();
    if (region && region !== 'US' && byIso.has(region)) return region;
  }
  return byIso.has(fallback) ? fallback : 'IN';
}

/**
 * Turns what the student typed into +<code><number>, or returns { error }.
 * A number typed with its own + prefix is used as it is.
 */
export function toE164(iso, typed) {
  const raw = String(typed ?? '').trim();
  if (!raw) return { error: 'Please enter your mobile number.' };
  if (/[a-z]/i.test(raw)) return { error: 'A phone number can only contain digits.' };
  let digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+') || raw.startsWith('00')) {
    if (raw.startsWith('00')) digits = digits.slice(2);
    const e164 = `+${digits}`;
    return /^\+[1-9]\d{6,14}$/.test(e164) ? { phone: e164 } : { error: 'That doesn’t look like a full international number.' };
  }
  const country = byIso.get(iso) ?? byIso.get('IN');
  const [, name, code, length] = country;
  if (digits.startsWith(code) && length && digits.length === code.length + length) digits = digits.slice(code.length);
  digits = digits.replace(/^0+/, ''); // local trunk prefix, e.g. 04xx in Australia
  if (length && digits.length !== length) {
    return { error: `A mobile number in ${name} has ${length} digits after +${code}. Please check it.` };
  }
  const e164 = `+${code}${digits}`;
  if (!/^\+[1-9]\d{6,14}$/.test(e164)) return { error: 'Please check your mobile number.' };
  return { phone: e164 };
}

/** Splits a stored +number back into a country and local part for editing. */
export function splitE164(phone, fallbackIso = guessCountry()) {
  const digits = String(phone ?? '').replace(/^\+/, '');
  if (!digits) return { iso: fallbackIso, local: '' };
  const preferred = byIso.get(fallbackIso);
  const candidates = [preferred, ...COUNTRIES].filter(Boolean);
  const match = candidates
    .filter((c) => digits.startsWith(c[2]))
    .sort((a, b) => b[2].length - a[2].length)[0];
  return match ? { iso: match[0], local: digits.slice(match[2].length) } : { iso: fallbackIso, local: `+${digits}` };
}

/** "+91 98765 43210"-style display, without pretending to know every country's grouping. */
export function formatPhone(phone) {
  const { iso, local } = splitE164(phone, 'IN');
  const code = byIso.get(iso)?.[2];
  if (!code || local.startsWith('+')) return phone ?? '';
  const groups = local.length > 6 ? [local.slice(0, local.length - 5), local.slice(-5)] : [local];
  return `+${code} ${groups.join(' ')}`;
}

/** The country picker and number box, for use inside a <form>. */
export function phoneField({ id = 'phone', value = '', label = 'Mobile number', hint = '' } = {}) {
  const { iso, local } = splitE164(value);
  return html`<div class="field">
    <label for="${id}">${label}</label>
    <div class="phone-input">
      <select id="${id}-country" name="${id}Country" aria-label="Country code" autocomplete="tel-country-code">
        ${COUNTRIES.map(([code, name, dial]) => html`<option value="${code}" ${code === iso ? html`selected` : ''}>${name} (+${dial})</option>`)}
      </select>
      <input type="tel" id="${id}" name="${id}" value="${local}" autocomplete="tel-national" inputmode="tel" placeholder="Mobile number" required>
    </div>
    ${hint ? html`<p class="hint">${hint}</p>` : ''}
  </div>`;
}

/** Reads a phoneField back out of its form. */
export function readPhone(form, id = 'phone') {
  return toE164(form[`${id}Country`].value, form[id].value);
}
