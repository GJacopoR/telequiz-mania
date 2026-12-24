// Everything that crosses the relay is sealed here, with Web Crypto (only on https or localhost).

export const randomBytes = (length: number) => crypto.getRandomValues(new Uint8Array(length));

export const toText = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

export const toBytes = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

const IV_LENGTH = 12;

export interface Sealer {
  seal(text: string): Promise<string>;
  // Throws if the text was not sealed with the same key and for the same use.
  open(sealed: string): Promise<string>;
}

// `use` ties a message to its room and direction: the relay cannot pass one off as another.
export async function createSealer(key: Uint8Array, use: string): Promise<Sealer> {
  const aes = await crypto.subtle.importKey('raw', key as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const additionalData = new TextEncoder().encode(use);
  return {
    async seal(text) {
      const iv = randomBytes(IV_LENGTH);
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, aes, new TextEncoder().encode(text)));
      const all = new Uint8Array(IV_LENGTH + sealed.length);
      all.set(iv);
      all.set(sealed, IV_LENGTH);
      return toText(all);
    },
    async open(sealed) {
      const all = toBytes(sealed);
      const params = { name: 'AES-GCM', iv: all.slice(0, IV_LENGTH), additionalData };
      return new TextDecoder().decode(await crypto.subtle.decrypt(params, aes, all.slice(IV_LENGTH)));
    },
  };
}

// The host's own secret gives two keys that say nothing about each other: one to show to the relay, one for the saves.
export async function hostKeys(secret: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits']);
  const derive = async (info: string) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: new TextEncoder().encode(info) }, base, 256));
  return { token: toText(await derive('telequiz relay token')), saveKey: await derive('telequiz save') };
}
