import { KIOSK_CONFIRMATION_MS } from "../../protocol/src/kiosk-confirmation.ts";
import type { KioskSpeechLanguage } from "../../protocol/src/kiosk-recording.ts";

export interface KioskPlanOffer {
  id: string;
  summary: string;
  run: () => Promise<void>;
}

interface PendingConfirmation {
  plan: KioskPlanOffer;
  lang: KioskSpeechLanguage;
  expiresAt: number;
}

export class KioskConfirmation {
  private pending: PendingConfirmation | null = null;

  offer(plan: KioskPlanOffer, lang: KioskSpeechLanguage, now: number): void {
    this.pending = { plan, lang, expiresAt: now + KIOSK_CONFIRMATION_MS };
  }

  currentId(now: number): string | null {
    if (this.pending !== null && now >= this.pending.expiresAt) this.cancel();
    return this.pending?.plan.id ?? null;
  }

  accept(input: { id: string; submit: boolean }, now: number): (() => Promise<void>) | null {
    const pending = this.pending;
    if (pending === null || pending.plan.id !== input.id) return null;
    this.cancel();
    return input.submit && now < pending.expiresAt ? pending.plan.run : null;
  }

  acceptWord(id: string, word: string, now: number): (() => Promise<void>) | null {
    const normalized = word.trim().toLowerCase().replace(/[.!?]$/u, "");
    return this.accept({ id, submit: normalized === (this.pending?.lang === "en" ? "yes" : "ja") }, now);
  }

  cancel(): void {
    this.pending = null;
  }
}
