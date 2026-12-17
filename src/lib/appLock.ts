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

async function pbkdf2Hex(pin: string, saltB64: string) {
  const salt = base64ToBytes(saltB64);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 120_000 },
    key,
    256
  );
  return Array.from(new Uint8Array(bits))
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
  const hash = await pbkdf2Hex(pin, salt);
  const prev = readRecord(userId);
  writeRecord(userId, {
    hash: `pbkdf2:${hash}`,
    salt,
    biometric: prev?.biometric ?? false,
    credentialId: prev?.credentialId ?? null,
  });
  markUnlocked(userId);
}

export async function verifyPin(userId: string, pin: string) {
  const rec = readRecord(userId);
  if (!rec) return false;
  if (rec.hash.startsWith("pbkdf2:")) {
    const hash = await pbkdf2Hex(pin, rec.salt);
    return hash === rec.hash.slice(7);
  }
  const legacy = await sha256Hex(`${rec.salt}:${pin}`);
  const ok = legacy === rec.hash;
  if (ok) {
    const upgraded = await pbkdf2Hex(pin, rec.salt);
    writeRecord(userId, { ...rec, hash: `pbkdf2:${upgraded}` });
  }
  return ok;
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

export function isSecureAppContext() {
  if (typeof window === "undefined") return false;
  return window.isSecureContext === true;
}

export async function isBiometricAvailable() {
  if (typeof window === "undefined" || !window.PublicKeyCredential) return false;
  if (!isSecureAppContext()) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** Map WebAuthn / DOM errors to short UI codes. */
export function biometricErrorCode(err: unknown): string {
  if (!err || typeof err !== "object") return "failed";
  const name = "name" in err ? String((err as { name?: string }).name) : "";
  const message =
    "message" in err ? String((err as { message?: string }).message) : "";
  if (name === "NotAllowedError") return "cancelled";
  if (name === "InvalidStateError") return "already";
  if (name === "NotSupportedError") return "unsupported";
  if (name === "SecurityError" || message.includes("secure")) return "insecure";
  if (String(err) === "Error: unsupported" || String(err) === "unsupported") {
    return "unsupported";
  }
  if (String(err) === "Error: cancelled" || String(err) === "cancelled") {
    return "cancelled";
  }
  if (String(err) === "Error: noPin" || String(err) === "noPin") return "noPin";
  if (String(err) === "Error: noBio" || String(err) === "noBio") return "noBio";
  return "failed";
}

function rpId() {
  const host = window.location.hostname;
  // WebAuthn rejects bare IPs and empty host — fall back to undefined (browser default).
  if (!host || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host === "localhost") {
    return host === "localhost" ? "localhost" : undefined;
  }
  return host;
}

export async function registerBiometric(
  userId: string,
  userName: string,
  displayName: string
) {
  if (!window.PublicKeyCredential) throw new Error("unsupported");
  if (!isSecureAppContext()) throw new Error("insecure");
  const rec = readRecord(userId);
  if (!rec) throw new Error("noPin");

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userIdBytes = new TextEncoder().encode(userId);
  const id = rpId();

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: id
        ? { name: "Finance", id }
        : { name: "Finance" },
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
        residentKey: "discouraged",
        requireResidentKey: false,
      },
      timeout: 90_000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) throw new Error("cancelled");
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
  if (!isSecureAppContext()) throw new Error("insecure");
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const id = rpId();
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge,
      ...(id ? { rpId: id } : {}),
      allowCredentials: [
        {
          id: base64ToBytes(rec.credentialId),
          type: "public-key",
        },
      ],
      userVerification: "required",
      timeout: 90_000,
    },
  });
  if (!cred) throw new Error("cancelled");
  return true;
}
