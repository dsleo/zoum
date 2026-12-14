import { describe, expect, it } from "vitest";
import { interactiveToyForExperience } from "./interactiveToys.ts";
import { GOLD_STORY_IDS, kidBeatText, kidStoryForExperience } from "./kidStories.ts";

describe("Gold-10 3-beat kid stories", () => {
  it("provides 10 complete stories, each paired with a 1-slider interactive micro-toy", () => {
    expect(GOLD_STORY_IDS).toHaveLength(10);
    for (const id of GOLD_STORY_IDS) {
      const story = kidStoryForExperience(id);
      expect(story, id).not.toBeNull();
      expect(story!.mysteryQuestion.length).toBeGreaterThan(10);
      expect(story!.choices).toHaveLength(2);
      expect(story!.beats).toHaveLength(3);
      for (const beat of story!.beats) {
        expect(kidBeatText(beat, 0).length).toBeGreaterThan(15);
        expect(kidBeatText(beat, 1).length).toBeGreaterThan(15);
      }
      expect(interactiveToyForExperience(id), `toy missing for ${id}`).not.toBeNull();
    }
    expect(kidStoryForExperience("unknown__experience")).toBeNull();
  });
});
