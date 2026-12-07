import { describe, expect, it } from "vitest";
import { buildWonderHuntPrompt, cleanTextForSpeech } from "./speech.ts";

describe("Speech Sanitizer & Wonder Hunt (FR)", () => {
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

  it("builds age-appropriate French Wonder Hunt prompts for shared objects", () => {
    const kidPrompt = buildWonderHuntPrompt(["Pompe à chaleur", "Climatiseur"], 0);
    expect(kidPrompt).toContain("Pompe à chaleur ou Climatiseur");
    expect(kidPrompt).toContain("Peux-tu repérer");

    const teenPrompt = buildWonderHuntPrompt(["Pompe à chaleur"], 3);
    expect(teenPrompt).toContain("Essaie de scanner ensuite : Pompe à chaleur");

    expect(buildWonderHuntPrompt([], 0)).toBeNull();
  });
});
