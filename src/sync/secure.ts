// Encryption of the Wi-Fi sync with the computer. The key comes from the QR code on the computer's
// screen and never goes over the network: each message is sealed with AES-256-GCM, so someone on the
// same Wi-Fi can neither read it nor change it, and an answer fits only the request it was made for.
// The other side is desktop/server.js.
import { AESEncryptionKey, AESSealedData, CryptoDigestAlgorithm, aesDecryptAsync, aesEncryptAsync, digestStringAsync, getRandomBytesAsync } from 'expo-crypto';

const REQUEST = 'mm-sync-v2 request';
const RESPONSE = 'mm-sync-v2 response ';

const bytes = (s: string) => new TextEncoder().encode(s);

/** UTF-8 bytes to text; by hand where the engine has no TextDecoder. */
function text(b: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(b);
  const out: string[] = [];
  let part: number[] = [];
  for (let i = 0; i < b.length;) {
    const c = b[i];
    const n = c < 0x80 ? 1 : c < 0xe0 ? 2 : c < 0xf0 ? 3 : 4;
    let cp = n === 1 ? c : c & (0xff >> (n + 1));
    for (let k = 1; k < n; k++) cp = (cp << 6) | (b[i + k] & 0x3f);
    i += n;
    part.push(cp);
    if (part.length === 4096) { out.push(String.fromCodePoint(...part)); part = []; }
  }
  out.push(String.fromCodePoint(...part));
  return out.join('');
}

async function keyFrom(secret: string) {
  return AESEncryptionKey.import(await digestStringAsync(CryptoDigestAlgorithm.SHA256, `mm-sync-v2:${secret}`), 'hex');
}

/** The sealed request body and a function that opens the answer to it. */
export async function sealRequest(secret: string, body: object): Promise<{ sealed: string; open: (sealed: string) => Promise<any> }> {
  const key = await keyFrom(secret);
  const rid = Array.from(await getRandomBytesAsync(16), b => b.toString(16).padStart(2, '0')).join('');
  const box = await aesEncryptAsync(bytes(JSON.stringify({ ...body, rid })), key, { additionalData: bytes(REQUEST) });
  return {
    sealed: await box.combined('base64'),
    open: async sealed => {
      const plain = await aesDecryptAsync(AESSealedData.fromCombined(sealed), key, { output: 'bytes', additionalData: bytes(RESPONSE + rid) });
      return JSON.parse(text(plain));
    },
  };
}
