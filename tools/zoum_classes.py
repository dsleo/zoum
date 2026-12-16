"""Single source of truth for Zoum's 39 physical object detector classes (33 kept + 6 new)."""
from __future__ import annotations

# 33 kept physical objects (current 37 minus wet_skin, tile_floor, oil_puddle, and sky kept separate)
# + 6 new high-value everyday objects (smartphone, remote_control, sports_ball, boat, car, bicycle)
ZOUM_39_CLASSES: list[str] = [
    "aerosol_can",        # 0
    "air_conditioner",    # 1
    "airplane",           # 2
    "bar_magnet",         # 3
    "bicycle_pump",       # 4
    "cast_iron_pan",      # 5
    "compact_disc",       # 6
    "drinking_straw",     # 7
    "flashlight",         # 8
    "glass_of_water",     # 9
    "glass_prism",        # 10
    "hair_dryer",         # 11
    "heat_pump",          # 12
    "hot_air_balloon",    # 13
    "induction_cooktop",  # 14
    "kite",               # 15
    "laptop_screen",      # 16
    "metal_spoon",        # 17
    "microwave_oven",     # 18
    "party_balloon",      # 19
    "plastic_bottle",     # 20
    "pond_surface",       # 21
    "pot_of_water",       # 22
    "radiator",           # 23
    "radio_antenna",      # 24
    "refrigerator",       # 25
    "sink",               # 26
    "soap_bubble",        # 27
    "suction_cup",        # 28
    "tea_kettle",         # 29
    "toaster",            # 30
    "tv_screen",          # 31
    "wireless_charger",   # 32
    # 6 new everyday objects
    "smartphone",         # 33
    "remote_control",     # 34
    "sports_ball",        # 35
    "boat",               # 36
    "car",                # 37
    "bicycle",            # 38
]

CLASS_TO_IDX: dict[str, int] = {name: i for i, name in enumerate(ZOUM_39_CLASSES)}

# OpenImages V7 human-verified bounding-box MIDs mapped cleanly to Zoum classes
OPENIMAGES_MID_MAP: dict[str, list[str]] = {
    "aerosol_can": ["/m/05w9t9", "/m/07mcwg"],              # Hair spray, Cooking spray
    "airplane": ["/m/0cmf2"],                               # Fixed-wing aircraft
    "cast_iron_pan": ["/m/04v6l4"],                         # Frying pan
    "drinking_straw": ["/m/03v5tg"],                        # Drinking straw
    "flashlight": ["/m/01kb5b"],                            # Flashlight
    "glass_of_water": ["/m/09tvcd", "/m/02p5f1q"],          # Wine glass, Coffee cup
    "hair_dryer": ["/m/03wvsk"],                            # Hair dryer
    "induction_cooktop": ["/m/02wv84t"],                    # Gas stove (supplemented with glass induction hobs)
    "kite": ["/m/02zt3"],                                   # Kite
    "laptop_screen": ["/m/01c648"],                         # Laptop
    "metal_spoon": ["/m/0cmx8"],                            # Spoon
    "microwave_oven": ["/m/0fx9l"],                         # Microwave oven
    "party_balloon": ["/m/01j51"],                          # Balloon (filtered from hot air balloons)
    "plastic_bottle": ["/m/04dr76w"],                       # Bottle
    "pot_of_water": ["/m/0h8ntjv", "/m/02tsc9", "/m/084rd"],# Pressure cooker, Slow cooker, Wok
    "radiator": ["/m/03qhv5"],                              # Heater (supplemented with wall radiators)
    "refrigerator": ["/m/040b_t"],                          # Refrigerator
    "sink": ["/m/0130jx"],                                  # Sink
    "tea_kettle": ["/m/03s_tn", "/m/01fh4r"],               # Kettle, Teapot
    "toaster": ["/m/01k6s3"],                               # Toaster
    "tv_screen": ["/m/07c52", "/m/02522"],                  # Television, Computer monitor
    "smartphone": ["/m/050k8"],                             # Mobile phone
    "remote_control": ["/m/0qjjc"],                         # Remote control
    "sports_ball": ["/m/01226z", "/m/018xm", "/m/05ctyq", "/m/02rgn06"],
    "boat": ["/m/019jd"],                                   # Boat
    "car": ["/m/0k4j"],                                     # Car
    "bicycle": ["/m/0199g"],                                # Bicycle
}

# Pure hard-negative OpenImages MIDs (indoor & outdoor distractors; images containing ANY target MID are excluded)
HARD_NEGATIVE_MIDS: set[str] = {
    "/m/03__z0",  # Bookcase
    "/m/01mzpv",  # Chair
    "/m/02crq1",  # Couch
    "/m/03ssj5",  # Bed
    "/m/01yrx",   # Cat
    "/m/0bt9lr",  # Dog
    "/m/05r5c",   # Piano
    "/m/0342h",   # Guitar
    "/m/01x3z",   # Clock
    "/m/07j7r",   # Tree
    "/m/0c9ph5",  # Flower
    "/m/09j2d",   # Clothing
}

# Teacher prompts for YOLOE-26L + MobileCLIP verification on niche Wikimedia Commons classes
TEACHER_PROMPTS: dict[str, list[str]] = {
    "aerosol_can": ["aerosol spray can", "spray paint can", "aerosol can"],
    "air_conditioner": ["wall air conditioner", "split air conditioner", "air conditioner unit"],
    "bar_magnet": ["horseshoe magnet", "bar magnet", "magnet"],
    "bicycle_pump": ["bicycle pump", "bike floor pump", "hand air pump"],
    "compact_disc": ["compact disc", "CD disc", "DVD optical disc"],
    "glass_prism": ["glass prism", "triangular optical prism", "crystal prism"],
    "heat_pump": ["outdoor heat pump", "air conditioner condenser unit", "mini split outdoor unit"],
    "hot_air_balloon": ["hot air balloon"],
    "induction_cooktop": ["induction cooktop", "glass ceramic stovetop", "electric hob"],
    "party_balloon": ["party balloon", "latex balloon", "helium balloon"],
    "pond_surface": ["pond water", "ripples on water", "pond surface"],
    "pot_of_water": ["cooking pot", "stainless steel saucepan", "boiling pot"],
    "radiator": ["wall radiator", "cast iron radiator", "panel radiator heater"],
    "radio_antenna": ["wifi router", "wireless router with antennas", "radio antenna"],
    "soap_bubble": ["soap bubble", "iridescent bubble"],
    "suction_cup": ["suction cup", "rubber suction cup", "suction hook"],
    "wireless_charger": ["wireless charging pad", "Qi wireless charger", "inductive charger"],
    "hair_dryer": ["hair dryer", "blow dryer"],
    "toaster": ["bread toaster", "pop-up toaster", "kitchen toaster"],
    "flashlight": ["flashlight", "handheld LED torch"],
}
