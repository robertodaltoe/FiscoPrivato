// Backup in un unico file di testo, cifrato con la password (PBKDF2 + AES-GCM).
const enc = new TextEncoder();

function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function exportBackup(data, password) {
  const plain = JSON.stringify({ ...data, documents: data.documents.map((d) => (d.bytes ? { ...d, bytes: toB64(d.bytes) } : d)) });
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(password, salt), enc.encode(plain));
  return JSON.stringify({ app: 'fisco-app', v: 1, salt: toB64(salt), iv: toB64(iv), data: toB64(new Uint8Array(cipher)) });
}

export async function importBackup(text, password) {
  let file;
  try { file = JSON.parse(text); } catch { /* gestito sotto */ }
  if (file?.app !== 'fisco-app' || file.v !== 1) throw new Error('Il file non è un backup di questa app.');
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(file.iv) },
      await deriveKey(password, fromB64(file.salt)), fromB64(file.data));
  } catch {
    throw new Error('Password errata o file danneggiato.');
  }
  const data = JSON.parse(new TextDecoder().decode(plain));
  data.documents = data.documents.map((d) => (d.bytes ? { ...d, bytes: fromB64(d.bytes) } : d));
  return data;
}
