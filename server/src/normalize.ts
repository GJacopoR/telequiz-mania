// Ignores case, accents, spaces and punctuation.
export const normalizeGuess = (text: string) =>
  text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
