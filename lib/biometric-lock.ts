import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const KEY_ENABLED = "qayd_biometric_enabled";
const KEY_CRED_ID = "qayd_biometric_cred_id";
const KEY_DISMISSED_PROMPT = "qayd_biometric_prompt_dismissed";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBytes(length: number): Uint8Array {
  const arr = new Uint8Array(length);
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return arr;
}

export async function isBiometricSupported(): Promise<boolean> {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  if (!window.isSecureContext) return false;
  if (typeof navigator === "undefined" || !navigator.credentials || typeof window.PublicKeyCredential === "undefined") {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function isBiometricEnabled(): Promise<boolean> {
  try {
    const [enabled, credId] = await Promise.all([
      AsyncStorage.getItem(KEY_ENABLED),
      AsyncStorage.getItem(KEY_CRED_ID),
    ]);
    return enabled === "true" && Boolean(credId);
  } catch {
    return false;
  }
}

export async function isBiometricPromptDismissed(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY_DISMISSED_PROMPT)) === "true";
  } catch {
    return false;
  }
}

export async function dismissBiometricPrompt(): Promise<void> {
  await AsyncStorage.setItem(KEY_DISMISSED_PROMPT, "true");
}

export async function registerBiometric(userLabel: string): Promise<void> {
  const supported = await isBiometricSupported();
  if (!supported) {
    throw new Error("المتصفح أو الجهاز لا يدعم بصمة الويب (تأكد من فتح التطبيق عبر HTTPS وتفعيل البصمة في الهاتف).");
  }

  const challenge = randomBytes(32);
  const userId = randomBytes(16);
  const hostname = window.location.hostname;

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: challenge as BufferSource,
      rp: {
        name: "قيد — مكتب المحاماة",
        id: hostname,
      },
      user: {
        id: userId as BufferSource,
        name: userLabel || "owner@qayd",
        displayName: userLabel || "مالك المكتب",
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
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!credential || !credential.rawId) {
    throw new Error("لم يكتمل تسجيل البصمة.");
  }

  const credId = toBase64Url(new Uint8Array(credential.rawId));
  await AsyncStorage.setItem(KEY_CRED_ID, credId);
  await AsyncStorage.setItem(KEY_ENABLED, "true");
}

export async function verifyBiometric(): Promise<boolean> {
  const credId = await AsyncStorage.getItem(KEY_CRED_ID);
  if (!credId) return true;

  const challenge = randomBytes(32);
  const rawId = fromBase64Url(credId);

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: challenge as BufferSource,
      rpId: window.location.hostname,
      allowCredentials: [
        {
          id: rawId as BufferSource,
          type: "public-key",
          transports: ["internal"],
        },
      ],
      userVerification: "required",
      timeout: 60000,
    },
  });

  if (!assertion) {
    throw new Error("تعذر التحقق من البصمة.");
  }
  return true;
}

export async function disableBiometric(): Promise<void> {
  await AsyncStorage.multiRemove([KEY_ENABLED, KEY_CRED_ID]);
}
