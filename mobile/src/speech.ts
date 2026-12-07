/**
 * Pure text sanitizer turning scientific prose & inline LaTeX ($...$) into
 * clear, natural spoken sentences for Web Speech Synthesis read-aloud.
 */
export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/\$([^$]+)\$/g, (_, expr: string) =>
      expr
        .replaceAll("\\text{", "")
        .replaceAll("\\mathbf{", "")
        .replaceAll("\\boldsymbol{", "")
        .replaceAll("\\frac{1}{2}", "one half ")
        .replaceAll("\\tfrac{1}{2}", "one half ")
        .replaceAll("\\frac{1}{3}", "one third ")
        .replaceAll("\\Delta", "delta ")
        .replaceAll("\\delta", "delta ")
        .replaceAll("\\lambda", "wavelength ")
        .replaceAll("\\omega", "omega ")
        .replaceAll("\\theta", "theta ")
        .replaceAll("\\rho", "density ")
        .replaceAll("\\alpha", "alpha ")
        .replaceAll("\\beta", "beta ")
        .replaceAll("\\gamma", "gamma ")
        .replaceAll("\\mu", "mu ")
        .replaceAll("\\nu", "nu ")
        .replaceAll("\\sigma", "sigma ")
        .replaceAll("\\varepsilon", "epsilon ")
        .replaceAll("\\epsilon", "epsilon ")
        .replaceAll("\\tau", "torque ")
        .replaceAll("\\pi", "pi ")
        .replaceAll("\\Phi", "flux ")
        .replaceAll("\\nabla", "del ")
        .replaceAll("\\partial", "partial ")
        .replaceAll("\\times", " times ")
        .replaceAll("\\cdot", " dot ")
        .replaceAll("\\approx", " is approximately ")
        .replaceAll("\\propto", " is proportional to ")
        .replaceAll("\\le", " is at most ")
        .replaceAll("\\ll", " is much less than ")
        .replaceAll("\\gg", " is much greater than ")
        .replaceAll("\\sim", " about ")
        .replaceAll("\\rightarrow", " gives ")
        .replaceAll("\\sqrt", " square root of ")
        .replaceAll("\\mathcal{E}", "E M F ")
        .replaceAll("\\,", " ")
        .replaceAll("_", " ")
        .replaceAll("^", " to the power ")
        .replaceAll("{", "")
        .replaceAll("}", "")
        .replaceAll("\\", "")
        .replaceAll("=", " equals ")
        .replaceAll("+", " plus ")
    )
    .replace(/(\d+)\s*C\b/g, "$1 degrees Celsius")
    .replace(/\s+/g, " ")
    .trim();
}

export interface TourCallbacks {
  onIntroStart?: () => void;
  onPinStep?: (pinIndex: number) => void;
  onComplete?: () => void;
  onError?: (reason: string) => void;
}

/**
 * Mobile-safe Web Speech Synthesis controller supporting single-phrase read-aloud
 * and step-by-step Guided AR Pin Tours (works 100% offline with 0 KB model overhead).
 */
export class SpeechNarrator {
  private activeToken = 0;
  private fallbackTimer: number | null = null;
  public isSpeaking = false;

  public get supported(): boolean {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  public stop(): void {
    this.activeToken += 1;
    this.isSpeaking = false;
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.supported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel edge cases
      }
    }
  }

  public speakSingle(
    text: string,
    options: { rate?: number; onEnd?: () => void } = {}
  ): void {
    this.stop();
    const token = this.activeToken;
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) {
      options.onEnd?.();
      return;
    }

    if (!this.supported) {
      this.isSpeaking = true;
      this.fallbackTimer = window.setTimeout(() => {
        if (this.activeToken !== token) return;
        this.isSpeaking = false;
        options.onEnd?.();
      }, 1200);
      return;
    }

    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.rate = options.rate ?? 0.96;
    utter.pitch = 1.02;
    utter.lang = "en-US";
    utter.onend = () => {
      if (this.activeToken !== token) return;
      this.isSpeaking = false;
      options.onEnd?.();
    };
    utter.onerror = () => {
      if (this.activeToken !== token) return;
      this.isSpeaking = false;
      options.onEnd?.();
    };

    this.isSpeaking = true;
    window.speechSynthesis.speak(utter);
  }

  /**
   * Walks sequentially through an intro explanation followed by Pin 1 -> Pin N,
   * highlighting each AR pin on the schematic as it speaks that part's label.
   */
  public startGuidedTour(
    introText: string,
    pinLabels: string[],
    rate: number,
    callbacks: TourCallbacks
  ): void {
    this.stop();
    const token = this.activeToken;

    const queue: Array<{ text: string; pinIndex: number | null }> = [];
    if (introText.trim()) {
      queue.push({ text: introText, pinIndex: null });
    }
    pinLabels.forEach((label, idx) => {
      queue.push({
        text: `Part ${idx + 1}. ${label}`,
        pinIndex: idx
      });
    });

    if (queue.length === 0) {
      callbacks.onComplete?.();
      return;
    }

    this.isSpeaking = true;

    const runStep = (stepIdx: number) => {
      if (this.activeToken !== token) return;
      if (stepIdx >= queue.length) {
        this.isSpeaking = false;
        callbacks.onComplete?.();
        return;
      }

      const step = queue[stepIdx];
      if (step.pinIndex === null) {
        callbacks.onIntroStart?.();
      } else {
        callbacks.onPinStep?.(step.pinIndex);
      }

      const cleaned = cleanTextForSpeech(step.text);
      if (!this.supported) {
        // Graceful visual-only step tour when browser has no TTS voices (e.g. headless E2E)
        this.fallbackTimer = window.setTimeout(() => runStep(stepIdx + 1), 1600);
        return;
      }

      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.rate = rate;
      utter.pitch = 1.02;
      utter.lang = "en-US";
      utter.onend = () => {
        if (this.activeToken !== token) return;
        this.fallbackTimer = window.setTimeout(() => runStep(stepIdx + 1), 320);
      };
      utter.onerror = () => {
        if (this.activeToken !== token) return;
        // Continue visual tour cleanly even if a browser blocks TTS audio
        this.fallbackTimer = window.setTimeout(() => runStep(stepIdx + 1), 1400);
      };
      window.speechSynthesis.speak(utter);
    };

    runStep(0);
  }
}

/** Builds a kid-friendly "Wonder Hunt" prompt from other everyday objects sharing a mechanism. */
export function buildWonderHuntPrompt(
  otherObjectNames: string[],
  tierIndex: number
): string | null {
  const unique = Array.from(new Set(otherObjectNames)).filter(Boolean);
  if (unique.length === 0) return null;

  const list =
    unique.length === 1
      ? `a ${unique[0]}`
      : unique.length === 2
      ? `a ${unique[0]} or ${unique[1]}`
      : `a ${unique[0]}, ${unique[1]}, or ${unique[2]}`;

  if (tierIndex <= 1) {
    return `Can you spot ${list} nearby? They use this exact same science trick!`;
  }
  return `Try scanning ${list} next — the same physical mechanism explains all of them.`;
}
