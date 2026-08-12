/** Client-side app lock (PIN + optional WebAuthn biometrics). */

export const PIN_LENGTH = 4;

/** Re-lock after this many ms in background (banking-style). */
export const LOCK_AFTER_HIDDEN_MS = 3 * 60 * 1000;

type PinRecord = {
  hash: string;
  salt: string;
  biometric: boolean;
  credentialId: string | null;
};

function pinKey(userId: string) {
  return `finance.pin.${userId}`;
}

function unlockKey(userId: string) {
  return `finance.unlocked.${userId}`;
}

function hiddenKey(userId: string) {
  return `finance.lockHiddenAt.${userId}`;
}

function bytesToBase64(bytes: ArrayBuffer | Uint8Array) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]!);
  return btoa(s);
}

function base64ToBytes(b64: string) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function sha256Hex(input: string) {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function readRecord(userId: string): PinRecord | null {
  try {
    const raw = localStorage.getItem(pinKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PinRecord;
    if (!parsed?.hash || !parsed?.salt) return null;
    return {
      hash: parsed.hash,
      salt: parsed.salt,
      biometric: Boolean(parsed.biometric),
      credentialId: parsed.credentialId || null,
    };
  } catch {
    return null;
  }
}

function writeRecord(userId: string, record: PinRecord) {
  localStorage.setItem(pinKey(userId), JSON.stringify(record));
  window.dispatchEvent(new Event("finance-pin-change"));
}

export function hasPin(userId: string) {
  if (typeof window === "undefined") return false;
  return Boolean(readRecord(userId));
}

export function isBiometricEnabled(userId: string) {
  const rec = readRecord(userId);
  return Boolean(rec?.biometric && rec.credentialId);
}

export async function setPin(userId: string, pin: string) {
  const salt = bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await sha256Hex(`${salt}:${pin}`);
  const prev = readRecord(userId);
  writeRecord(userId, {
    hash,
    salt,
    biometric: prev?.biometric ?? false,
    credentialId: prev?.credentialId ?? null,
  });
  markUnlocked(userId);
}

export async function verifyPin(userId: string, pin: string) {
  const rec = readRecord(userId);
  if (!rec) return false;
  const hash = await sha256Hex(`${rec.salt}:${pin}`);
  return hash === rec.hash;
}

export function clearPin(userId: string) {
  localStorage.removeItem(pinKey(userId));
  sessionStorage.removeItem(unlockKey(userId));
  sessionStorage.removeItem(hiddenKey(userId));
  window.dispatchEvent(new Event("finance-pin-change"));
}

export function markUnlocked(userId: string) {
  sessionStorage.setItem(unlockKey(userId), String(Date.now()));
  sessionStorage.removeItem(hiddenKey(userId));
  window.dispatchEvent(new Event("finance-unlock"));
}

export function markLocked(userId: string) {
  sessionStorage.removeItem(unlockKey(userId));
  window.dispatchEvent(new Event("finance-lock"));
}

export function isSessionUnlocked(userId: string) {
  return Boolean(sessionStorage.getItem(unlockKey(userId)));
}

export function noteHidden(userId: string) {
  if (!hasPin(userId)) return;
  sessionStorage.setItem(hiddenKey(userId), String(Date.now()));
}

/** Returns true if app should lock after returning from background. */
export function shouldRelockAfterBackground(userId: string) {
  if (!hasPin(userId)) return false;
  if (!isSessionUnlocked(userId)) return true;
  const raw = sessionStorage.getItem(hiddenKey(userId));
  if (!raw) return false;
  const hiddenAt = Number(raw);
  if (!Number.isFinite(hiddenAt)) return false;
  return Date.now() - hiddenAt >= LOCK_AFTER_HIDDEN_MS;
}

export function clearHiddenMark(userId: string) {
  sessionStorage.removeItem(hiddenKey(userId));
}

export function biometricKind(): "face" | "fingerprint" {
  if (typeof navigator === "undefined") return "fingerprint";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod|Macintosh/.test(ua)) return "face";
  return "fingerprint";
}

export async function isBiometricAvailable() {
  if (typeof window === "undefined" || !window.PublicKeyCredential) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function registerBiometric(
  userId: string,
  userName: string,
  displayName: string
) {
  if (!window.PublicKeyCredential) throw new Error("unsupported");
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userIdBytes = new TextEncoder().encode(userId);

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: "Finance",
        id: window.location.hostname,
      },
      user: {
        id: userIdBytes,
        name: userName,
        displayName,
      },
      pubKeyCredParams: [
        { alg: -7, type: "public-key" },
        { alg: -257, type: "public-key" },
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred",
      },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) throw new Error("cancelled");
  const rec = readRecord(userId);
  if (!rec) throw new Error("noPin");
  writeRecord(userId, {
    ...rec,
    biometric: true,
    credentialId: bytesToBase64(cred.rawId),
  });
}

export async function disableBiometric(userId: string) {
  const rec = readRecord(userId);
  if (!rec) return;
  writeRecord(userId, { ...rec, biometric: false, credentialId: null });
}

export async function verifyBiometric(userId: string) {
  const rec = readRecord(userId);
  if (!rec?.credentialId) throw new Error("noBio");
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          id: base64ToBytes(rec.credentialId),
          type: "public-key",
          transports: ["internal"],
        },
      ],
      userVerification: "required",
      timeout: 60_000,
    },
  });
  if (!cred) throw new Error("cancelled");
  return true;
}
