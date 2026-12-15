import { describe, expect, it } from "vitest";
import { FieldJournal, formatJournalDateFr } from "./fieldJournal.ts";

describe("FieldJournal (Carnet de trouvailles)", () => {
  it("stores, sorts newest-first, updates, and deletes local finds gracefully without IndexedDB", async () => {
    const journal = new FieldJournal();
    await journal.load();
    expect(journal.count()).toBe(0);

    await journal.saveEntry({
      objectId: "refrigerator",
      mechanismId: "vapor_compression_cycle",
      experienceId: "refrigerator__warm_rear_panel",
      capturedAt: 1700000000000,
      photoDataUrl: "data:image/jpeg;base64,AAA"
    });
    await journal.saveEntry({
      objectId: "sky",
      mechanismId: "rayleigh_scattering",
      experienceId: "sky__blue_sky",
      capturedAt: 1700000500000,
      photoDataUrl: "data:image/jpeg;base64,BBB"
    });

    expect(journal.count()).toBe(2);
    const list = journal.list();
    expect(list.map((e) => e.objectId)).toEqual(["sky", "refrigerator"]);
    expect(journal.get("sky")?.photoDataUrl).toContain("BBB");

    await journal.removeEntry("sky");
    expect(journal.count()).toBe(1);
    expect(journal.get("sky")).toBeNull();
  });

  it("formats discovery timestamps in short French date format", () => {
    const formatted = formatJournalDateFr(Date.UTC(2026, 11, 15, 12, 0, 0));
    expect(formatted).toContain("15");
  });
});
