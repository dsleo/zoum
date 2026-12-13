/**
 * Pure text sanitizer turning scientific prose & inline LaTeX ($...$) into
 * clear, natural spoken French sentences for Web Speech Synthesis read-aloud.
 */
export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/\$([^$]+)\$/g, (_, expr: string) =>
      expr
        .replaceAll("\\text{", "")
        .replaceAll("\\mathbf{", "")
        .replaceAll("\\boldsymbol{", "")
        .replaceAll("\\frac{1}{2}", "un demi ")
        .replaceAll("\\tfrac{1}{2}", "un demi ")
        .replaceAll("\\frac{1}{3}", "un tiers ")
        .replaceAll("\\Delta", "delta ")
        .replaceAll("\\delta", "delta ")
        .replaceAll("\\lambda", "longueur d'onde ")
        .replaceAll("\\omega", "oméga ")
        .replaceAll("\\theta", "thêta ")
        .replaceAll("\\rho", "masse volumique ")
        .replaceAll("\\alpha", "alpha ")
        .replaceAll("\\beta", "bêta ")
        .replaceAll("\\gamma", "gamma ")
        .replaceAll("\\mu", "mu ")
        .replaceAll("\\nu", "nu ")
        .replaceAll("\\sigma", "sigma ")
        .replaceAll("\\varepsilon", "epsilon ")
        .replaceAll("\\epsilon", "epsilon ")
        .replaceAll("\\tau", "couple ")
        .replaceAll("\\pi", "pi ")
        .replaceAll("\\Phi", "flux ")
        .replaceAll("\\nabla", "nabla ")
        .replaceAll("\\partial", "dérivée partielle ")
        .replaceAll("\\times", " fois ")
        .replaceAll("\\cdot", " scalaire ")
        .replaceAll("\\approx", " est environ égal à ")
        .replaceAll("\\propto", " est proportionnel à ")
        .replaceAll("\\le", " est inférieur ou égal à ")
        .replaceAll("\\ll", " est très inférieur à ")
        .replaceAll("\\gg", " est très supérieur à ")
        .replaceAll("\\sim", " environ ")
        .replaceAll("\\rightarrow", " donne ")
        .replaceAll("\\sqrt", " racine carrée de ")
        .replaceAll("\\mathcal{E}", "force électromotrice ")
        .replaceAll("\\,", " ")
        .replaceAll("_", " ")
        .replaceAll("^", " puissance ")
        .replaceAll("{", "")
        .replaceAll("}", "")
        .replaceAll("\\", "")
        .replaceAll("=", " égale ")
        .replaceAll("+", " plus ")
    )
    .replace(/(\d+)\s*°?\s*C\b/g, "$1 degrés Celsius")
    .replace(/\s+/g, " ")
    .trim();
}

export interface TourCallbacks {
  onIntroStart?: () => void;
  onPinStep?: (pinIndex: number) => void;
  onComplete?: () => void;
  onError?: (reason: string) => void;
}

export interface AudioManifest {
  voice: string;
  rate?: string;
  count?: number;
  clips: Record<string, string>;
}

/**
 * Mobile-safe French narrator preferring pre-rendered neural MP3 clips (`./audio/manifest.json`)
 * played synchronously via HTML5 Audio (zero latency, consistent warm voice on iOS/Android/Mac,
 * 100% offline-cacheable), with automatic fallback to local Web Speech Synthesis.
 */
export class SpeechNarrator {
  private activeToken = 0;
  private fallbackTimer: number | null = null;
  public activeUtterance: SpeechSynthesisUtterance | null = null;
  private cachedFrenchVoice: SpeechSynthesisVoice | null = null;
  private clipMap = new Map<string, string>();
  private audioBaseUrl = "./audio/";
  private audioEl: HTMLAudioElement | null = null;
  public isSpeaking = false;

  constructor() {
    if (this.audioEl) {
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
      } catch {
        // Ignore audio pause/seek edge cases
      }
    }
    if (this.supported) {
      this.refreshFrenchVoice();
      try {
        window.speechSynthesis.addEventListener?.("voiceschanged", () => {
          this.refreshFrenchVoice();
        });
      } catch {
        // Ignore older Safari browsers without EventTarget on speechSynthesis
      }
    }
  }

  public get supported(): boolean {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  private refreshFrenchVoice(): void {
    if (!this.supported) return;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return;
      const french = voices.filter(v => v.lang.toLowerCase().startsWith('fr'));
      const preferred = (v: SpeechSynthesisVoice) => Number(!v.localService) * 2 + (/premium|enhanced|neural|natural|siri/i.test(v.name) ? 0 : 1);
      this.cachedFrenchVoice = french.sort((a,b) => preferred(a)-preferred(b) || Number(b.default)-Number(a.default))[0] ?? null;
    } catch {
      // Ignore voice enumeration issues
    }
  }

  public get localVoiceAvailable(): boolean {
    this.refreshFrenchVoice();
    return this.cachedFrenchVoice !== null;
  }

  public get hasNeuralAudioPack(): boolean {
    return this.clipMap.size > 0;
  }

  /** Load pre-rendered neural MP3 manifest once at boot so clicks can start audio synchronously. */
  public async loadAudioManifest(manifestUrl = "./audio/manifest.json"): Promise<void> {
    if (typeof fetch === "undefined") return;
    try {
      const res = await fetch(manifestUrl, { cache: "no-cache" });
      if (!res.ok) return;
      const data = (await res.json()) as Partial<AudioManifest>;
      if (!data || !data.clips || typeof data.clips !== "object") return;
      const base = manifestUrl.slice(0, manifestUrl.lastIndexOf("/") + 1) || "./audio/";
      this.registerAudioManifest(data as AudioManifest, base);
    } catch {
      // Optional pack: gracefully fall back to Web Speech API
    }
  }

  public registerAudioManifest(manifest: AudioManifest, baseUrl = "./audio/"): void {
    this.audioBaseUrl = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
    this.clipMap.clear();
    for (const [text, file] of Object.entries(manifest.clips)) {
      if (text && file) {
        this.clipMap.set(cleanTextForSpeech(text), `${this.audioBaseUrl}${file}`);
      }
    }
  }

  public resolveAudioUrl(text: string): string | null {
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) return null;
    return this.clipMap.get(cleaned) ?? null;
  }

  public canSpeak(text?: string): boolean {
    if (text && this.resolveAudioUrl(text)) return true;
    return this.clipMap.size > 0 || this.localVoiceAvailable;
  }

  private buildUtterance(text: string, rate: number): SpeechSynthesisUtterance {
    if (!this.cachedFrenchVoice) this.refreshFrenchVoice();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = this.cachedFrenchVoice?.lang || "fr-FR";
    if (this.cachedFrenchVoice) {
      utter.voice = this.cachedFrenchVoice;
    }
    utter.rate = rate;
    utter.pitch = 1.04;
    utter.volume = 1.0;
    return utter;
  }

  public stop(): void {
    this.activeToken += 1;
    this.isSpeaking = false;
    this.activeUtterance = null;
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.audioEl) {
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
      } catch {
        // Ignore audio pause/seek edge cases
      }
    }
    if (this.supported) {
      try {
        // iOS Safari bug: calling cancel() when idle right before speak() silently drops the next utterance!
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore browser speech cancel edge cases
      }
    }
  }

  public speakSingle(
    text: string,
    options: { rate?: number; onEnd?: () => void } = {}
  ): void {
    const wasBusy =
      this.supported && (window.speechSynthesis.speaking || window.speechSynthesis.pending);
    this.stop();
    const token = this.activeToken;
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) {
      options.onEnd?.();
      return;
    }

    const speakWithWebSpeech = () => {
      if (this.activeToken !== token) return;
      if (!this.localVoiceAvailable) {
        this.isSpeaking = false;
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

      const launch = () => {
        if (this.activeToken !== token) return;
        const utter = this.buildUtterance(cleaned, options.rate ?? 0.96);
        this.activeUtterance = utter;
        utter.onend = () => {
          if (this.activeToken !== token) return;
          this.isSpeaking = false;
          this.activeUtterance = null;
          options.onEnd?.();
        };
        utter.onerror = () => {
          if (this.activeToken !== token) return;
          this.isSpeaking = false;
          this.activeUtterance = null;
          options.onEnd?.();
        };
        this.isSpeaking = true;
        window.speechSynthesis.speak(utter);
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      };

      // If we had to cancel an active utterance, yield one tiny tick so WebKit clears its queue cleanly
      if (wasBusy) {
        this.fallbackTimer = window.setTimeout(launch, 40);
      } else {
        launch();
      }
    };

    // Option A: Prefer pre-rendered neural French MP3 clip (synchronous start for iOS Safari user gesture)
    const audioUrl = this.resolveAudioUrl(cleaned);
    if (audioUrl && typeof Audio !== "undefined") {
      if (!this.audioEl) {
        this.audioEl = new Audio();
        this.audioEl.preload = "auto";
      }
      const audio = this.audioEl;
      audio.src = audioUrl;
      // Clips are synthesized at warm -4% cadence; nudge only slightly gentler for 5–7 readers
      const requestedRate = options.rate ?? 0.98;
      audio.playbackRate = requestedRate <= 0.9 ? 0.94 : 1.0;
      audio.onended = () => {
        if (this.activeToken !== token) return;
        this.isSpeaking = false;
        options.onEnd?.();
      };
      audio.onerror = () => {
        if (this.activeToken !== token) return;
        speakWithWebSpeech();
      };
      this.isSpeaking = true;
      const playResult = audio.play();
      if (playResult && typeof playResult.catch === "function") {
        playResult.catch(() => {
          if (this.activeToken !== token) return;
          speakWithWebSpeech();
        });
      }
      return;
    }

    speakWithWebSpeech();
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
    const wasBusy =
      this.supported && (window.speechSynthesis.speaking || window.speechSynthesis.pending);
    this.stop();
    const token = this.activeToken;

    const queue: Array<{ text: string; pinIndex: number | null }> = [];
    if (introText.trim()) {
      queue.push({ text: introText, pinIndex: null });
    }
    pinLabels.forEach((label, idx) => {
      queue.push({
        text: `Étape ${idx + 1}. ${label}`,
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
        this.activeUtterance = null;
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
      if (!this.supported || !this.localVoiceAvailable) {
        this.fallbackTimer = window.setTimeout(() => runStep(stepIdx + 1), 1600);
        return;
      }

      const utter = this.buildUtterance(cleaned, rate);
      this.activeUtterance = utter;
      utter.onend = () => {
        if (this.activeToken !== token) return;
        this.fallbackTimer = window.setTimeout(() => runStep(stepIdx + 1), 300);
      };
      utter.onerror = () => {
        if (this.activeToken !== token) return;
        this.fallbackTimer = window.setTimeout(() => runStep(stepIdx + 1), 1400);
      };
      window.speechSynthesis.speak(utter);
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    };

    if (wasBusy) {
      this.fallbackTimer = window.setTimeout(() => runStep(0), 40);
    } else {
      runStep(0);
    }
  }
}

/** Builds a kid-friendly French "Wonder Hunt" prompt from other everyday objects sharing a mechanism. */
export function buildWonderHuntPrompt(
  otherObjectNames: string[],
  tierIndex: number
): string | null {
  const unique = Array.from(new Set(otherObjectNames)).filter(Boolean);
  if (unique.length === 0) return null;

  const list =
    unique.length === 1
      ? unique[0]
      : unique.length === 2
      ? `${unique[0]} ou ${unique[1]}`
      : `${unique[0]}, ${unique[1]} ou ${unique[2]}`;

  if (tierIndex <= 1) {
    return `Peux-tu repérer ceci autour de toi : ${list} ? Ils utilisent exactement le même secret scientifique !`;
  }
  return `Essaie de scanner ensuite : ${list} — le même mécanisme physique les explique tous.`;
}
