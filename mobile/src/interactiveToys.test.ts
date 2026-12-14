import { describe, expect, it } from "vitest";
import { interactiveToyForExperience } from "./interactiveToys.ts";

describe("Interactive 1-slider physics micro-toys", () => {
  it("provides interactive toys for all 18 flagship experiences (including 10/10 Gold-10) and returns null for others", () => {
    const ids = [
      "sky__blue_sky",
      "sky__red_sunset",
      "tv_screen__darkening_through_polarized_glasses",
      "laptop_screen__polarized_backlight_display",
      "glass_of_water__bent_straw",
      "bicycle_pump__warm_cylinder_after_pumping",
      "plastic_bottle__capped_resists_crushing",
      "glass_prism__rainbow_band_on_wall",
      "sky__rainbow_after_rain",
      "drinking_straw__liquid_rising_when_sipping",
      "bar_magnet__sticking_to_steel_surface",
      "party_balloon__inflated_springy_wall",
      "hair_dryer__hot_air_nozzle_blast",
      "refrigerator__warm_rear_panel",
      "microwave_oven__heating_food_while_plate_stays_cool",
      "pot_of_water__simmering_convection",
      "toaster__glowing_red_heating_coils",
      "sink__draining_water_and_p_trap"
    ];
    for (const id of ids) {
      const toy = interactiveToyForExperience(id);
      expect(toy, id).not.toBeNull();
      const svg0 = toy!.renderSvg(0);
      const svg100 = toy!.renderSvg(100);
      expect(svg0).toContain("<svg");
      expect(svg100).toContain("<svg");
      expect(svg0).not.toBe(svg100);
      expect(svg0).not.toMatch(/#[0-9a-fA-F]{3,8}/);
      expect(toy!.describeValue(10, true).length).toBeGreaterThan(10);
      expect(toy!.describeValue(90, false).length).toBeGreaterThan(10);
    }
    expect(interactiveToyForExperience("radio_antenna__wireless_signal_through_wall")).toBeNull();
  });

  it("computes Malus law transmission cleanly at 0° and 90° for polarization toy", () => {
    const toy = interactiveToyForExperience("tv_screen__darkening_through_polarized_glasses")!;
    expect(toy.renderSvg(0)).toContain("100%");
    expect(toy.renderSvg(100)).toContain("0%");
  });
});
