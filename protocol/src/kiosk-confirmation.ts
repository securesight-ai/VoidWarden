export const KIOSK_CONFIRMATION_MS = 10_000;

export interface KioskVoicePreview {
  type: "voice_preview";
  id: string;
  summary: string;
}

export interface KioskVoiceConfirmation {
  type: "voice_confirmation";
  id: string;
  submit: boolean;
}

export function kioskVoiceConfirmation(value: unknown): KioskVoiceConfirmation | null {
  if (value === null || typeof value !== "object") return null;
  const frame = value as Record<string, unknown>;
  return frame.type === "voice_confirmation" && Object.keys(frame).length === 3 &&
    typeof frame.id === "string" && frame.id.length > 0 && frame.id.length <= 64 &&
    typeof frame.submit === "boolean"
    ? { type: frame.type, id: frame.id, submit: frame.submit }
    : null;
}
