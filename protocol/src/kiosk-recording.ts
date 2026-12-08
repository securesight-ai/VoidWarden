/** ADR-0014. One voice_start / voice_end session per WebSocket connection. */
export const MAX_KIOSK_RECORDING_MS = 30_000;
export const MAX_KIOSK_AUDIO_CHUNK = 16_384;
export const MAX_KIOSK_AUDIO_BYTES = 1_048_576;
export const KIOSK_AUDIO_MIME_TYPES = ["audio/webm", "audio/ogg", "audio/mp4"] as const;
export type KioskAudioMime = (typeof KIOSK_AUDIO_MIME_TYPES)[number];
export type KioskSpeechLanguage = "de" | "en";

export interface KioskVoiceStart {
  type: "voice_start";
  lang: KioskSpeechLanguage;
  mime: KioskAudioMime;
}

export interface KioskVoiceEnd {
  type: "voice_end";
  submit: boolean;
}

export interface KioskVoiceStatus {
  type: "voice_recording_status";
  summary?: string;
  lang?: KioskSpeechLanguage;
  state: "accepted" | "unavailable" | "invalid" | "failed" | "confirmed" | "cancelled";
}

export function kioskVoiceControl(value: unknown): KioskVoiceStart | KioskVoiceEnd | null {
  if (value === null || typeof value !== "object") return null;
  const frame = value as Record<string, unknown>;
  if (frame.type === "voice_end" && typeof frame.submit === "boolean" && Object.keys(frame).length === 2) {
    return { type: frame.type, submit: frame.submit };
  }
  if (frame.type === "voice_start" && (frame.lang === "de" || frame.lang === "en") &&
      Object.keys(frame).length === 3 && KIOSK_AUDIO_MIME_TYPES.some((mime) => mime === frame.mime)) {
    return { type: frame.type, lang: frame.lang, mime: frame.mime as KioskAudioMime };
  }
  return null;
}
