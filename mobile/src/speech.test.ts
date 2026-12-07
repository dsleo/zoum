import { describe, expect, it } from "vitest";
import { buildWonderHuntPrompt, cleanTextForSpeech } from "./speech.ts";

describe("Speech Sanitizer & Wonder Hunt", () => {
  it("converts inline LaTeX and temperature notation into natural spoken English", () => {
    const out = cleanTextForSpeech(
      "Boiling stays near 100 C while $Q_H = Q_C + W$ and $I \\propto \\lambda^{-4}$."
    );
    expect(out).toContain("100 degrees Celsius");
    expect(out).toContain("Q H equals Q C plus W");
    expect(out).toContain("proportional to wavelength");
    expect(out).not.toContain("$");
    expect(out).not.toContain("\\");
  });

  it("builds age-appropriate Wonder Hunt prompts for shared objects", () => {
    const kidPrompt = buildWonderHuntPrompt(["Heat Pump", "Air Conditioner"], 0);
    expect(kidPrompt).toContain("Can you spot a Heat Pump or Air Conditioner");

    const teenPrompt = buildWonderHuntPrompt(["Heat Pump"], 3);
    expect(teenPrompt).toContain("Try scanning a Heat Pump next");

    expect(buildWonderHuntPrompt([], 0)).toBeNull();
  });
});
