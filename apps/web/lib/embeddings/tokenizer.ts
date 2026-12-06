/**
 * The tokenizer the embedding model was trained with: BERT's uncased WordPiece. Text is lower-cased and loses
 * its accents, is split on spaces and around every punctuation mark, and each word is cut into the longest
 * pieces the vocabulary has. Written here because the model runs as WebAssembly with nothing else beside it;
 * checked against the reference tokenizer's own output in `tokenizer.test.ts`.
 */
export interface Vocabulary {
  ids: ReadonlyMap<string, number>;
  unknown: number;
  start: number;
  end: number;
}

/** The vocabulary in a `tokenizer.json`. */
export function vocabularyFrom(tokenizer: unknown): Vocabulary {
  const vocab = (tokenizer as { model?: { vocab?: Record<string, number> } }).model?.vocab;
  if (!vocab) throw new Error("The tokenizer file has no vocabulary.");
  const ids = new Map(Object.entries(vocab));
  const need = (token: string): number => {
    const id = ids.get(token);
    if (id === undefined) throw new Error(`The tokenizer's vocabulary has no ${token}.`);
    return id;
  };
  return { ids, unknown: need("[UNK]"), start: need("[CLS]"), end: need("[SEP]") };
}

const PUNCTUATION = /[\p{P}\p{S}]/u;
const LONGEST_WORD = 100;

function words(text: string): string[] {
  const clean = text
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .replace(/[\u0000�\p{Cc}]/gu, " ")
    // Each CJK character is a word of its own.
    .replace(/([一-鿿㐀-䶿])/g, " $1 ");
  const found: string[] = [];
  for (const piece of clean.split(/\s+/).filter(Boolean)) {
    let word = "";
    for (const character of piece) {
      if (PUNCTUATION.test(character)) {
        if (word) found.push(word);
        found.push(character);
        word = "";
      } else word += character;
    }
    if (word) found.push(word);
  }
  return found;
}

function pieces(word: string, vocabulary: Vocabulary): number[] {
  if (word.length > LONGEST_WORD) return [vocabulary.unknown];
  const ids: number[] = [];
  let from = 0;
  while (from < word.length) {
    let to = word.length;
    let found: number | undefined;
    while (from < to) {
      found = vocabulary.ids.get((from > 0 ? "##" : "") + word.slice(from, to));
      if (found !== undefined) break;
      to -= 1;
    }
    // A word with any part the vocabulary lacks is unknown as a whole.
    if (found === undefined) return [vocabulary.unknown];
    ids.push(found);
    from = to;
  }
  return ids;
}

/** A text as the model reads it: its pieces between the start and end marks, cut to the most the model takes. */
export function tokenize(text: string, vocabulary: Vocabulary, maxTokens: number): number[] {
  return [vocabulary.start, ...words(text).flatMap((word) => pieces(word, vocabulary)).slice(0, maxTokens - 2), vocabulary.end];
}
