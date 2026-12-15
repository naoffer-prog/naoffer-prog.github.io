// Question text uses {curly braces} to mark the parts students interact with:
//
//   rw-fib   {correct|wrong|wrong|wrong}   dropdown; the first option is the answer
//   r-fib    {answer}                      drag-and-drop blank (word bank = answers + distractors)
//   l-fib    {answer}                      typed blank; the audio says the answer
//   hiw      {shown|spoken}                transcript shows the first word, audio says the second

/** Split marked text into [{ text }, { blank: [...] }, ...]. */
export function parseMarked(text) {
  const parts = [];
  const re = /\{([^{}]+)\}/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ blank: m[1].split('|').map((s) => s.trim()) });
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export function blanksOf(text) {
  return parseMarked(text).filter((p) => p.blank).map((p) => p.blank);
}

/** The words the audio should say: {a} -> a, {shown|spoken} -> spoken. */
export function spokenText(text) {
  return String(text).replace(/\{([^{}]+)\}/g, (_, inner) => {
    const options = inner.split('|').map((s) => s.trim());
    return options[options.length - 1];
  });
}

/**
 * Tokens for Highlight Incorrect Words. Punctuation directly after a marker
 * ("{found|seen},") is attached to the marked word, as students would see it.
 * Returns [{ text, wrong, spoken, space }] where space is the whitespace before the token.
 */
export function hiwTokens(text) {
  const tokens = [];
  let pendingSpace = ''; // whitespace at the end of the previous text chunk
  for (const part of parseMarked(text)) {
    if (part.blank) {
      tokens.push({ text: part.blank[0], wrong: true, spoken: part.blank[1] ?? '', space: pendingSpace });
      pendingSpace = '';
      continue;
    }
    const re = /(\s*)(\S+)/g;
    let m;
    let first = true;
    while ((m = re.exec(part.text))) {
      const [, space, word] = m;
      const prev = tokens[tokens.length - 1];
      if (first && space === '' && prev) {
        prev.text += word; // punctuation glued to the previous word
      } else {
        tokens.push({ text: word, wrong: false, spoken: '', space: first ? pendingSpace + space : space });
      }
      first = false;
    }
    pendingSpace = first ? pendingSpace + part.text : part.text.match(/\s*$/)[0];
  }
  if (tokens[0]) tokens[0].space = '';
  return tokens;
}
