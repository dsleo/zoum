import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GOLD_STORY_IDS, kidStoryForExperience } from "./kidStories.ts";
import { cleanTextForSpeech, SpeechNarrator, type AudioManifest } from "./speech.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");

class FakeUtterance {
  public text: string;
  public lang = "";
  public voice: SpeechSynthesisVoice | null = null;
  public rate = 1;
  public pitch = 1;
  public volume = 1;
  public onend: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

interface FakeAudioController {
  instance: {
    preload: string;
    src: string;
    playbackRate: number;
    currentTime: number;
    onended: (() => void) | null;
    onerror: (() => void) | null;
    pause: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
  };
  rejectPlay: (err?: Error) => void;
  resolvePlay: () => void;
}

function installSpeechMocks(withFrenchVoice: boolean): {
  getLastAudio: () => FakeAudioController | null;
  spoken: FakeUtterance[];
  cancelSpy: ReturnType<typeof vi.fn>;
  restore: () => void;
} {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevAudio = (globalThis as Record<string, unknown>).Audio;
  const prevUtterance = (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;

  let lastAudio: FakeAudioController | null = null;
  const spoken: FakeUtterance[] = [];
  const cancelSpy = vi.fn();

  const voices: SpeechSynthesisVoice[] = withFrenchVoice
    ? [
        {
          name: "Amelie Enhanced",
          lang: "fr-FR",
          localService: true,
          default: true,
          voiceURI: "fr-FR-Amelie"
        } as SpeechSynthesisVoice
      ]
    : [];

  const speechSynthesis = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => voices,
    addEventListener: vi.fn(),
    cancel: cancelSpy,
    speak: (utter: FakeUtterance) => {
      spoken.push(utter);
    },
    resume: vi.fn()
  };

  (globalThis as Record<string, unknown>).window = {
    speechSynthesis,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis)
  };
  (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = FakeUtterance;

  class FakeAudio {
    public preload = "";
    public src = "";
    public playbackRate = 1;
    public currentTime = 0;
    public onended: (() => void) | null = null;
    public onerror: (() => void) | null = null;
    public pause = vi.fn();
    public play = vi.fn(() => {
      return new Promise<void>((resolve, reject) => {
        if (lastAudio) {
          lastAudio.resolvePlay = resolve;
          lastAudio.rejectPlay = (err = new Error("NotAllowedError")) => reject(err);
        }
      });
    });

    constructor() {
      lastAudio = {
        instance: this,
        resolvePlay: () => {},
        rejectPlay: () => {}
      };
    }
  }
  (globalThis as Record<string, unknown>).Audio = FakeAudio;

  return {
    getLastAudio: () => lastAudio,
    spoken,
    cancelSpy,
    restore: () => {
      if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
      else (globalThis as Record<string, unknown>).window = prevWindow;
      if (prevAudio === undefined) delete (globalThis as Record<string, unknown>).Audio;
      else (globalThis as Record<string, unknown>).Audio = prevAudio;
      if (prevUtterance === undefined) {
        delete (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
      } else {
        (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = prevUtterance;
      }
    }
  };
}

let activeRestore: (() => void) | null = null;

afterEach(() => {
  activeRestore?.();
  activeRestore = null;
});

describe("Speech Sanitizer & Narrator (FR)", () => {
  it("converts inline LaTeX and temperature notation into natural spoken French", () => {
    const out = cleanTextForSpeech(
      "L'ébullition reste près de 100 °C avec $Q_H = Q_C + W$ et $I \\propto \\lambda^{-4}$."
    );
    expect(out).toContain("100 degrés Celsius");
    expect(out).toContain("Q H égale Q C plus W");
    expect(out).toContain("est proportionnel à longueur d'onde");
    expect(out).not.toContain("$");
    expect(out).not.toContain("\\");
  });

  it("resolves pre-rendered neural MP3 clips from the audio manifest", () => {
    const narrator = new SpeechNarrator();
    narrator.registerAudioManifest({
      voice: "fr-FR-VivienneMultilingualNeural",
      clips: {
        "Le frigo déplace la chaleur vers l’arrière.": "abc123def456.mp3"
      }
    });
    expect(narrator.hasNeuralAudioPack).toBe(true);
    expect(narrator.canSpeak("Le frigo déplace la chaleur vers l’arrière.")).toBe(true);
    expect(narrator.resolveAudioUrl("  Le frigo   déplace la chaleur vers l’arrière. ")).toBe(
      "./audio/abc123def456.mp3"
    );
    expect(narrator.resolveAudioUrl("Texte inconnu")).toBeNull();
  });

  it("guards against double-fallback race when both audio.onerror and play() rejection fire", async () => {
    const env = installSpeechMocks(true);
    activeRestore = env.restore;

    const narrator = new SpeechNarrator();
    const text = "Le frigo déplace la chaleur vers l’arrière.";
    narrator.registerAudioManifest({
      voice: "fr-FR-VivienneMultilingualNeural",
      clips: { [text]: "abc123def456.mp3" }
    });

    const onEnd = vi.fn();
    narrator.speakSingle(text, { onEnd });

    const audio = env.getLastAudio();
    expect(audio).not.toBeNull();

    // Trigger both audio.onerror AND play() rejection for the same attempt
    audio!.instance.onerror?.();
    audio!.rejectPlay(new Error("AbortError"));
    await Promise.resolve();
    await Promise.resolve();

    // Only ONE Web Speech utterance should have been queued
    expect(env.spoken).toHaveLength(1);
    expect(onEnd).not.toHaveBeenCalled();

    // Completing the single utterance fires onEnd exactly once
    env.spoken[0].onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(narrator.isSpeaking).toBe(false);
  });

  it("fires onEnd only once on double-fallback when no local Web Speech voice is available", async () => {
    const env = installSpeechMocks(false);
    activeRestore = env.restore;

    const narrator = new SpeechNarrator();
    const text = "Le frigo déplace la chaleur vers l’arrière.";
    narrator.registerAudioManifest({
      voice: "fr-FR-VivienneMultilingualNeural",
      clips: { [text]: "abc123def456.mp3" }
    });

    const onEnd = vi.fn();
    narrator.speakSingle(text, { onEnd });

    const audio = env.getLastAudio();
    audio!.instance.onerror?.();
    audio!.rejectPlay(new Error("NotAllowedError"));
    await Promise.resolve();
    await Promise.resolve();

    expect(env.spoken).toHaveLength(0);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(narrator.isSpeaking).toBe(false);
  });

  it("invalidates active token cleanly on stop() so stale callbacks never fire", async () => {
    const env = installSpeechMocks(true);
    activeRestore = env.restore;

    const narrator = new SpeechNarrator();
    const text = "L’eau bout à 100 °C.";
    narrator.registerAudioManifest({
      voice: "fr-FR-VivienneMultilingualNeural",
      clips: { [cleanTextForSpeech(text)]: "deadbeef1234.mp3" }
    });

    const onEnd = vi.fn();
    narrator.speakSingle(text, { onEnd });
    const audio = env.getLastAudio()!;
    const savedOnEnded = audio.instance.onended;
    const savedOnError = audio.instance.onerror;

    expect(narrator.isSpeaking).toBe(true);
    narrator.stop();
    expect(narrator.isSpeaking).toBe(false);
    expect(audio.instance.pause).toHaveBeenCalled();
    expect(audio.instance.onended).toBeNull();
    expect(audio.instance.onerror).toBeNull();

    // Stale handlers / rejected promise from the stopped attempt must be ignored
    savedOnEnded?.();
    savedOnError?.();
    audio.rejectPlay(new Error("AbortError"));
    await Promise.resolve();
    await Promise.resolve();

    expect(env.spoken).toHaveLength(0);
    expect(onEnd).not.toHaveBeenCalled();
    expect(narrator.isSpeaking).toBe(false);
  });

  it("plays multi-segment sequences on one reused Audio element and cancels cleanly on stop()", () => {
    const env = installSpeechMocks(true);
    activeRestore = env.restore;

    const narrator = new SpeechNarrator();
    const title = "Pourquoi le frigo est chaud derrière ?";
    const script = "Le frigo déplace la chaleur vers l’arrière.";
    narrator.registerAudioManifest({
      voice: "fr-FR-VivienneMultilingualNeural",
      clips: {
        [cleanTextForSpeech(title)]: "title001.mp3",
        [cleanTextForSpeech(script)]: "script001.mp3"
      }
    });

    const onEnd = vi.fn();
    const onSegmentStart = vi.fn();
    narrator.speakSequence([title, script], { onEnd, onSegmentStart });
    const audio = env.getLastAudio()!;
    expect(audio.instance.src).toBe("./audio/title001.mp3");
    expect(onSegmentStart).toHaveBeenCalledWith(0);
    expect(narrator.isSpeaking).toBe(true);
    expect(onEnd).not.toHaveBeenCalled();

    // Segment 1 ends -> same Audio element advances seamlessly to segment 2
    audio.instance.onended?.();
    expect(audio.instance.src).toBe("./audio/script001.mp3");
    expect(onSegmentStart).toHaveBeenCalledWith(1);
    expect(onSegmentStart).toHaveBeenCalledTimes(2);
    expect(narrator.isSpeaking).toBe(true);
    expect(onEnd).not.toHaveBeenCalled();

    // Segment 2 ends -> sequence finishes once
    audio.instance.onended?.();
    expect(narrator.isSpeaking).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);

    // Stopping mid-segment-1 cancels segment 2 completely
    const onEnd2 = vi.fn();
    narrator.speakSequence([title, script], { onEnd: onEnd2 });
    const savedEnded = audio.instance.onended;
    narrator.stop();
    savedEnded?.();
    expect(audio.instance.src).toBe("./audio/title001.mp3");
    expect(onEnd2).not.toHaveBeenCalled();
  });

  it("maintains TS↔Python audio manifest parity with zero missing MP3 clips", () => {
    const manifestPath = path.join(PUBLIC_DIR, "audio", "manifest.json");
    const experiencesPath = path.join(PUBLIC_DIR, "edge-bundle", "experiences.fr.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as AudioManifest;
    const { experiences } = JSON.parse(readFileSync(experiencesPath, "utf8")) as {
      experiences: Array<{
        title?: string;
        flow?: {
          key_idea?: string;
          adult_detail?: string;
          sharing?: Record<string, { script?: string }>;
          follow_up?: { title?: string; conditions?: string; safety?: string; steps?: string[] };
        };
        visual?: { callouts?: Array<{ labels?: Record<string, string> }> };
      }>;
    };

    const entries = Object.entries(manifest.clips);
    expect(entries.length).toBeGreaterThan(0);
    if (manifest.count !== undefined) {
      expect(entries.length).toBe(manifest.count);
    }

    // Every manifest key cleaned by Python matches TS cleanTextForSpeech and points to a non-empty MP3 on disk
    const missingFiles: string[] = [];
    for (const [text, filename] of entries) {
      expect(cleanTextForSpeech(text)).toBe(text);
      const mp3Path = path.join(PUBLIC_DIR, "audio", filename);
      if (!existsSync(mp3Path) || statSync(mp3Path).size <= 256) {
        missingFiles.push(filename);
      }
    }
    expect(missingFiles).toEqual([]);

    // Every spoken experience string resolves via SpeechNarrator.resolveAudioUrl
    const narrator = new SpeechNarrator();
    narrator.registerAudioManifest(manifest, "./audio/");
    const tiers = ["age_5_7", "age_8_10", "age_11_13", "high_school", "undergrad"];
    const unresolved: string[] = [];
    const checkRaw = (raw?: string) => {
      if (!raw || !cleanTextForSpeech(raw)) return;
      if (!narrator.resolveAudioUrl(raw)) unresolved.push(raw.slice(0, 80));
    };

    for (const exp of experiences) {
      checkRaw(exp.title);
      checkRaw(exp.flow?.key_idea);
      checkRaw(exp.flow?.adult_detail);
      for (const tier of tiers) {
        const script = exp.flow?.sharing?.[tier]?.script;
        if (script) {
          checkRaw(script);
        }
      }
      const follow = exp.flow?.follow_up;
      if (follow) {
        const steps = (follow.steps ?? []).join(" ");
        checkRaw(`${follow.title ?? ""}. ${follow.conditions ?? ""} ${follow.safety ?? ""} ${steps}`);
      }
      for (const callout of exp.visual?.callouts ?? []) {
        for (const lbl of Object.values(callout.labels ?? {})) {
          checkRaw(lbl);
        }
      }
    }
    for (const sid of GOLD_STORY_IDS) {
      const story = kidStoryForExperience(sid);
      if (!story) continue;
      checkRaw(story.mysteryQuestion);
      for (const c of story.choices) checkRaw(c.reply);
      for (const b of story.beats) {
        checkRaw(b.text);
        checkRaw(b.textOlder);
      }
    }
    expect(unresolved).toEqual([]);
  });
});
