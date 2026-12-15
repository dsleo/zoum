import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ALL_KEY_VARIABLE_MECHANISM_IDS, keyVariablesForMechanism } from "./keyVariables.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALL_JSON = path.resolve(__dirname, "../public/edge-bundle/all.json");

describe("Key Variables (Variables clés) for Lycée & Fac", () => {
  it("covers 100% of active mechanisms with 2-3 variables and a model limit", () => {
    const bundle = JSON.parse(readFileSync(ALL_JSON, "utf8")) as { nodes: Array<{ id: string }> };
    expect(ALL_KEY_VARIABLE_MECHANISM_IDS.length).toBeGreaterThanOrEqual(bundle.nodes.length);
    for (const node of bundle.nodes) {
      const entry = keyVariablesForMechanism(node.id);
      expect(entry, `missing key variables for ${node.id}`).not.toBeNull();
      expect(entry!.variables.length).toBeGreaterThanOrEqual(2);
      expect(entry!.variables.length).toBeLessThanOrEqual(3);
      for (const v of entry!.variables) {
        expect(v.symbol.trim().length).toBeGreaterThan(0);
        expect(v.label.trim().length).toBeGreaterThan(2);
        expect(v.effect.trim().length).toBeGreaterThan(10);
      }
      expect(entry!.limit.trim().length).toBeGreaterThan(15);
    }
    expect(keyVariablesForMechanism("nonexistent_mech")).toBeNull();
  });
});
