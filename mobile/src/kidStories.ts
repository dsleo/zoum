import storiesData from "./kidStories.json";

export interface KidStoryChoice {
  id: string;
  icon: string;
  label: string;
  reply: string;
  isCloser: boolean;
}

export interface KidStoryBeat {
  step: 1 | 2 | 3;
  title: string;
  text: string;
  textOlder?: string;
  calloutId?: string;
}

export interface KidStory {
  experienceId: string;
  mysteryQuestion: string;
  choices: [KidStoryChoice, KidStoryChoice];
  beats: [KidStoryBeat, KidStoryBeat, KidStoryBeat];
  playPrompt: string;
  curriculumAnchor: string;
  pedagogyNotes: string;
}

const STORIES: Record<string, KidStory> = storiesData.stories as unknown as Record<string, KidStory>;

export const GOLD_STORY_IDS = Object.keys(STORIES);

export function kidStoryForExperience(experienceId: string): KidStory | null {
  return STORIES[experienceId] ?? null;
}

export function kidBeatText(beat: KidStoryBeat, tier: number): string {
  return tier >= 1 && beat.textOlder ? beat.textOlder : beat.text;
}
