/**
 * One file that only its password opens: what `livepeer backup` and `livepeer move` write. The password is stretched with
 * scrypt and a salt of the file's own, and what is inside is sealed with AES-256-GCM a piece at a time, so a file of any
 * size is written and read without holding it in memory. Each piece is numbered and the last one says so: a file that was
 * cut short, reordered or changed doesn't open.
 */
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";

const MAGIC = Buffer.from("LIVEPEER-1\n");
const SALT = 16;
const PIECE = 1024 * 1024;
const TAG = 16;
const LAST = 0x80000000;

const stretch = (password, salt) => promisify(scrypt)(password.normalize("NFC"), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 });

/** The number of a piece, as the 12 bytes GCM takes. The key is used for this one file, so a count never repeats. */
function nonce(count) {
  const bytes = Buffer.alloc(12);
  bytes.writeBigUInt64BE(BigInt(count), 4);
  return bytes;
}

/** Cuts a stream into pieces of `size`, and says which is the last. An empty stream is one empty piece. */
async function* pieces(source, size) {
  let held = [];
  let length = 0;
  for await (const chunk of source) {
    held.push(chunk);
    length += chunk.length;
    if (length <= size) continue;
    let whole = Buffer.concat(held);
    // More than one piece's worth is here, so none of these is the last.
    while (whole.length > size) {
      yield { bytes: whole.subarray(0, size), last: false };
      whole = whole.subarray(size);
    }
    held = [whole];
    length = whole.length;
  }
  yield { bytes: Buffer.concat(held), last: true };
}

/** Seals a stream: `pipeline(source, seal(password), file)`. */
export const seal = (password) =>
  async function* (source) {
    const salt = randomBytes(SALT);
    const key = await stretch(password, salt);
    yield Buffer.concat([MAGIC, salt]);
    let count = 0;
    for await (const { bytes, last } of pieces(source, PIECE)) {
      const head = Buffer.alloc(4);
      head.writeUInt32BE((bytes.length | (last ? LAST : 0)) >>> 0);
      const cipher = createCipheriv("aes-256-gcm", key, nonce(count));
      cipher.setAAD(head);
      yield Buffer.concat([head, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
      count += 1;
    }
  };

/** Opens what `seal` made. Throws before it gives out a single byte that wasn't sealed with this password. */
export const open = (password) =>
  async function* (source) {
    let held = Buffer.alloc(0);
    const stream = source[Symbol.asyncIterator]();
    const cutShort = () => new Error("the file is cut short. Copy it again");
    const take = async (size) => {
      const parts = [held];
      let length = held.length;
      while (length < size) {
        const { value, done } = await stream.next();
        if (done) throw cutShort();
        parts.push(value);
        length += value.length;
      }
      const whole = Buffer.concat(parts);
      held = whole.subarray(size);
      return whole.subarray(0, size);
    };

    const notOurs = new Error("this isn't a file that livepeer backup or livepeer move made");
    const start = await take(MAGIC.length).catch(() => Promise.reject(notOurs));
    if (!start.equals(MAGIC)) throw notOurs;
    const key = await stretch(password, await take(SALT));
    for (let count = 0; ; count += 1) {
      const head = await take(4);
      const said = head.readUInt32BE();
      const last = said >= LAST;
      const size = last ? said - LAST : said;
      const damaged = () => new Error(count === 0 ? "that password doesn't open this file" : "the file is damaged. Copy it again");
      if (size > PIECE) throw damaged();
      const sealed = await take(size + TAG);
      const decipher = createDecipheriv("aes-256-gcm", key, nonce(count));
      decipher.setAAD(head);
      decipher.setAuthTag(sealed.subarray(size));
      let bytes;
      try {
        bytes = Buffer.concat([decipher.update(sealed.subarray(0, size)), decipher.final()]);
      } catch {
        throw damaged();
      }
      if (bytes.length > 0) yield bytes;
      if (!last) continue;
      if (held.length > 0 || !(await stream.next()).done) throw new Error("the file is damaged. Copy it again");
      return;
    }
  };
