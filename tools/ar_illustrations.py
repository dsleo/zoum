"""Build object-shaped AR cutaways for every observable in the active graph."""

from __future__ import annotations

import html
from pathlib import Path
import re


# Each outline is authored in a 600×400 frame. Details distinguish objects that
# share a broad form (for example a TV, laptop, and microwave).
SHAPES: dict[str, tuple[str, str]] = {
    "aerosol_can": ("M215 24 Q205 24 205 38 L205 54 Q176 67 172 95 L158 343 Q157 372 184 380 H416 Q443 372 442 343 L428 95 Q424 67 395 54 V38 Q395 24 385 24 Z", '<path d="M205 72 H395 M204 88 H396 M235 38 H365"/><path d="M395 45 Q430 36 448 56"/>'),
    "air_conditioner": ("M42 70 Q42 48 65 48 H535 Q558 48 558 70 V308 Q558 330 535 330 H65 Q42 330 42 308 Z", '<path d="M70 95 H530 M90 120 H510 M90 280 H510"/><path d="M112 170 Q140 145 168 170 T224 170 T280 170 T336 170 T392 170 T448 170"/>'),
    "airplane": ("M36 194 Q42 184 72 182 L252 169 L326 66 Q340 51 358 59 Q367 63 363 80 L324 169 L482 158 Q522 155 552 179 Q566 190 552 201 Q523 221 482 218 L324 207 L363 317 Q367 334 355 341 Q338 350 325 330 L252 207 L72 195 Q43 202 36 194 Z", '<path d="M250 174 L275 194 L250 204 M102 183 L170 191 M102 199 L170 193"/>'),
    "bar_magnet": ("M122 95 Q122 70 147 70 H453 Q478 70 478 95 V305 Q478 330 453 330 H147 Q122 330 122 305 Z", '<path d="M300 75 V325"/><path d="M160 112 H270 M330 288 H440"/>'),
    "bicycle_pump": ("M235 62 Q235 44 253 44 H347 Q365 44 365 62 V294 H390 Q411 294 411 315 V330 H190 V315 Q190 294 211 294 H235 Z", '<path d="M214 66 H386 M300 44 V26 M232 166 H368 M302 295 V344 Q302 356 320 356 H459"/>'),
    "cast_iron_pan": ("M85 155 Q92 80 165 61 Q300 27 435 61 Q508 80 515 155 L493 320 Q490 347 462 352 H138 Q110 347 107 320 Z", '<path d="M493 190 H565 Q580 190 580 207 V230 H500"/><path d="M130 160 H470 M144 290 H456"/>'),
    "compact_disc": ("M300 28 A172 172 0 1 1 299.9 28 Z M300 154 A46 46 0 1 0 300.1 154 Z", '<circle cx="300" cy="200" r="120"/><path d="M173 113 Q300 51 426 114 M170 286 Q300 350 429 285"/>'),
    "drinking_straw": ("M235 34 L350 34 L315 350 Q312 378 286 378 H256 Q230 378 233 350 Z", '<path d="M278 40 L251 342 M313 110 H340"/>'),
    "flashlight": ("M218 38 Q205 38 201 54 L151 295 Q145 330 175 342 L419 342 Q445 334 436 303 L386 54 Q382 38 368 38 Z", '<path d="M204 80 H383 M180 285 H420 M214 118 H373"/><path d="M236 24 H350"/>'),
    "glass_of_water": ("M160 47 H440 L418 344 Q415 372 388 372 H212 Q185 372 182 344 Z", '<path d="M174 208 Q230 190 300 208 T426 208"/><path d="M184 337 H416"/>'),
    "glass_prism": ("M102 327 L264 62 Q278 38 295 62 L498 327 Q508 345 484 345 H116 Q91 345 102 327 Z", '<path d="M264 63 L300 327 M297 327 L487 327 M110 327 H290"/>'),
    "hair_dryer": ("M92 88 Q92 60 124 60 H382 Q413 60 413 91 V183 Q413 215 382 215 H294 L254 351 Q247 373 224 366 L164 348 Q145 341 152 320 L184 215 H124 Q92 215 92 183 Z", '<circle cx="138" cy="137" r="40"/><path d="M290 216 L248 351 M320 92 H386 M339 66 V22"/>'),
    "heat_pump": ("M82 42 H518 Q542 42 542 66 V334 Q542 358 518 358 H82 Q58 358 58 334 V66 Q58 42 82 42 Z", '<circle cx="300" cy="200" r="104"/><path d="M300 96 Q349 154 300 200 Q250 145 300 96 M404 200 Q349 249 300 200 Q355 151 404 200 M300 304 Q250 247 300 200 Q350 252 300 304 M196 200 Q251 151 300 200 Q245 250 196 200"/><path d="M95 325 H505"/>'),
    "hot_air_balloon": ("M300 28 Q470 28 492 184 Q503 278 370 308 L356 350 H244 L230 308 Q97 278 108 184 Q130 28 300 28 Z", '<path d="M178 68 Q220 186 230 308 M422 68 Q380 186 370 308 M300 30 V310 M244 350 H356"/><path d="M264 350 V380 H336 V350"/>'),
    "induction_cooktop": ("M52 93 Q52 62 84 62 H516 Q548 62 548 93 V331 Q548 362 516 362 H84 Q52 362 52 331 Z", '<rect x="110" y="110" width="380" height="220" rx="25"/><circle cx="300" cy="220" r="92"/><path d="M200 135 Q300 95 400 135 M200 305 Q300 345 400 305"/>'),
    "kite": ("M300 22 L510 190 L300 356 L90 190 Z", '<path d="M300 24 V356 M92 190 H508 M300 356 Q345 372 324 390 Q300 406 330 414 Q358 421 340 438"/>'),
    "laptop_screen": ("M105 34 Q105 24 118 24 H482 Q495 24 495 38 V296 H105 Z M63 306 H537 L564 349 Q568 361 550 361 H50 Q32 361 36 349 Z", '<path d="M118 48 H482 V278 H118 Z"/><circle cx="300" cy="34" r="3"/><path d="M86 328 H514"/>'),
    "metal_spoon": ("M300 215 Q217 215 217 142 Q217 58 300 43 Q383 58 383 142 Q383 215 300 215 L300 365 Q300 388 282 388 Q264 388 264 365 L264 215 Z", '<path d="M243 142 Q300 178 357 142 M281 235 V356"/>'),
    "microwave_oven": ("M46 69 Q46 43 73 43 H527 Q554 43 554 69 V331 Q554 357 527 357 H73 Q46 357 46 331 Z", '<rect x="75" y="69" width="380" height="260" rx="20"/><rect x="91" y="84" width="348" height="230" rx="14"/><path d="M465 91 H530 M465 125 H530 M480 293 H525"/><circle cx="496" cy="198" r="32"/>'),
    "oil_puddle": ("M44 255 Q74 210 128 226 Q164 173 229 207 Q279 162 334 202 Q404 174 438 223 Q511 199 556 245 Q569 267 544 284 Q493 316 435 299 Q375 340 311 310 Q240 344 183 309 Q105 329 58 291 Q32 277 44 255 Z", '<path d="M84 258 Q160 224 218 250 T356 249 T514 258"/><path d="M155 279 Q230 250 294 278 T434 278"/>'),
    "party_balloon": ("M300 30 Q438 30 462 151 Q483 255 364 311 L300 356 L236 311 Q117 255 138 151 Q162 30 300 30 Z", '<path d="M300 34 Q272 128 300 230 Q330 277 300 356 M188 72 Q242 98 264 162"/>'),
    "plastic_bottle": ("M238 28 H362 V66 Q362 84 381 95 Q410 111 414 147 L438 345 Q441 376 411 379 H189 Q159 376 162 345 L186 147 Q190 111 219 95 Q238 84 238 66 Z", '<path d="M240 48 H360 M210 124 Q300 145 390 124 M182 320 Q300 338 418 320 M215 98 H385"/>'),
    "pond_surface": ("M20 175 Q100 155 180 175 T340 175 T500 175 T660 175 V370 H20 Z", '<path d="M30 210 Q90 182 150 210 T270 210 T390 210 T510 210 T630 210 M50 270 Q110 244 170 270 T290 270 T410 270 T530 270 T650 270"/>'),
    "pot_of_water": ("M105 132 Q105 102 138 102 H462 Q495 102 495 132 L475 333 Q472 360 444 360 H156 Q128 360 125 333 Z", '<path d="M75 143 H525 M156 102 Q175 55 300 55 Q425 55 444 102 M125 323 H475"/><path d="M496 182 H553 Q570 182 570 200 V245 Q570 263 553 263 H486"/>'),
    "radiator": ("M70 56 H530 Q550 56 550 77 V329 Q550 350 530 350 H70 Q50 350 50 329 V77 Q50 56 70 56 Z", '<path d="M114 66 V340 M177 66 V340 M240 66 V340 M303 66 V340 M366 66 V340 M429 66 V340 M492 66 V340"/><path d="M88 94 H512 M88 311 H512"/>'),
    "radio_antenna": ("M77 177 Q77 147 108 147 H492 Q523 147 523 177 V318 Q523 348 492 348 H108 Q77 348 77 318 Z", '<path d="M180 145 L230 55 M420 145 L370 55 M230 55 Q300 14 370 55"/><circle cx="300" cy="250" r="16"/><path d="M132 190 H466 M132 307 H466"/>'),
    "refrigerator": ("M113 20 Q105 20 105 34 V366 Q105 382 122 382 H478 Q495 382 495 366 V34 Q495 20 487 20 Z", '<path d="M108 175 H492 M446 67 V145 M446 204 V333 M145 42 H455"/>'),
    "sink": ("M56 96 H544 V137 H523 L497 318 Q492 350 460 350 H140 Q108 350 103 318 L77 137 H56 Z", '<path d="M160 160 Q300 177 440 160 M220 304 Q300 326 380 304 M270 96 V55 Q270 30 300 30 Q330 30 330 55 V96 M330 60 H388"/>'),
    "sky": ("M0 335 Q120 302 240 328 Q370 291 600 326 V400 H0 Z", '<path d="M35 88 Q150 15 265 85 T505 72 M24 155 Q140 90 256 148 T518 138"/>'),
    "soap_bubble": ("M300 36 A164 164 0 1 1 299.9 36 Z", '<circle cx="300" cy="200" r="130"/><path d="M182 118 Q216 76 265 72 M348 70 Q410 88 438 150"/>'),
    "suction_cup": ("M100 210 Q100 90 300 72 Q500 90 500 210 L466 249 Q445 267 414 267 H186 Q155 267 134 249 Z M250 267 H350 V344 Q350 373 322 373 H278 Q250 373 250 344 Z", '<path d="M113 211 H487 M155 242 H445 M279 302 H321"/>'),
    "tea_kettle": ("M138 137 Q138 70 300 62 Q462 70 462 137 L445 327 Q442 356 412 356 H188 Q158 356 155 327 Z", '<path d="M185 102 Q121 91 78 146 L64 236 Q62 252 84 251 L158 226 M438 133 Q493 103 534 136 L522 206 Q499 238 450 226 M232 63 Q232 22 300 22 Q368 22 368 63"/>'),
    "tile_floor": ("M40 65 H560 V350 H40 Z", '<path d="M300 66 V349 M41 207 H559 M170 66 V207 M430 207 V349 M40 130 H560 M40 280 H560"/>'),
    "toaster": ("M103 89 Q103 62 133 55 H467 Q497 62 497 89 L513 323 Q514 352 485 357 H115 Q86 352 87 323 Z", '<path d="M148 91 Q148 76 164 76 H265 Q281 76 281 91 V115 H148 Z M319 91 Q319 76 335 76 H436 Q452 76 452 91 V115 H319 Z"/><path d="M145 145 H455 M134 320 H466"/>'),
    "tv_screen": ("M54 63 Q54 38 81 38 H519 Q546 38 546 63 V330 Q546 355 519 355 H81 Q54 355 54 330 Z", '<rect x="78" y="62" width="444" height="266" rx="8"/><path d="M220 355 L200 382 M380 355 L400 382 M174 383 H426"/>'),
    "wet_skin": ("M130 372 Q108 357 120 330 L174 226 Q184 206 175 184 L137 113 Q129 94 145 82 Q160 71 173 88 L225 151 L210 64 Q207 43 226 38 Q246 33 253 54 L278 143 L278 48 Q278 27 298 27 Q319 27 319 49 L324 144 L344 62 Q350 40 370 47 Q390 53 382 76 L356 171 L397 108 Q411 90 429 104 Q447 118 431 139 L366 247 Q348 278 355 316 L370 360 Q374 378 355 384 H154 Z", '<path d="M188 208 Q250 227 316 207 M161 334 Q248 350 355 330"/>'),
    "wireless_charger": ("M104 265 Q104 235 134 235 H466 Q496 235 496 265 V326 Q496 356 466 356 H134 Q104 356 104 326 Z M210 36 H390 Q407 36 407 54 V214 H193 V54 Q193 36 210 36 Z", '<rect x="222" y="55" width="156" height="135" rx="8"/><circle cx="300" cy="296" r="43"/><path d="M250 296 Q300 248 350 296 M263 312 Q300 279 337 312"/>'),
}

# Native bounds of the hand-drawn object profile. Using each object's frame as
# the SVG viewBox makes its outline fill the tracked detector box instead of
# leaving the old generic 3:2 schematic floating inside it.
FRAMES: dict[str, tuple[int, int, int, int]] = {
    "aerosol_can": (150, 18, 455, 385), "air_conditioner": (38, 42, 562, 336),
    "airplane": (30, 45, 572, 355), "bar_magnet": (116, 62, 484, 338),
    "bicycle_pump": (182, 18, 468, 366), "cast_iron_pan": (78, 20, 590, 360),
    "compact_disc": (124, 24, 476, 376), "drinking_straw": (225, 28, 360, 385),
    "flashlight": (138, 18, 454, 350), "glass_of_water": (152, 40, 448, 380),
    "glass_prism": (84, 30, 520, 355), "hair_dryer": (82, 20, 423, 385),
    "heat_pump": (48, 30, 552, 370), "hot_air_balloon": (88, 18, 512, 390),
    "induction_cooktop": (42, 52, 558, 372), "kite": (80, 14, 520, 438),
    "laptop_screen": (28, 16, 572, 390), "metal_spoon": (205, 28, 395, 400),
    "microwave_oven": (36, 34, 564, 366), "oil_puddle": (20, 150, 580, 355),
    "party_balloon": (108, 22, 492, 370), "plastic_bottle": (150, 18, 450, 390),
    "pond_surface": (10, 142, 590, 390), "pot_of_water": (62, 42, 585, 374),
    "radiator": (38, 42, 562, 365), "radio_antenna": (65, 8, 535, 366),
    "refrigerator": (92, 12, 508, 390), "sink": (42, 20, 584, 364),
    "sky": (0, 0, 600, 400), "soap_bubble": (124, 24, 476, 376),
    "suction_cup": (88, 55, 512, 390), "tea_kettle": (52, 10, 548, 372),
    "tile_floor": (26, 48, 574, 368), "toaster": (78, 42, 522, 375),
    "tv_screen": (24, 12, 576, 390), "wet_skin": (108, 16, 458, 395),
    "wireless_charger": (92, 24, 508, 370),
}


EFFECTS = {
    "aerodynamic_lift": '<path class="flow" d="M62 145 C178 105 404 105 536 146 M62 255 C178 300 404 300 536 255"/><path class="vector" d="M300 229 V145"/>',
    "air_is_matter": '<g class="particles"><circle cx="165" cy="150" r="7"/><circle cx="225" cy="220" r="6"/><circle cx="305" cy="135" r="8"/><circle cx="383" cy="225" r="7"/><circle cx="440" cy="160" r="5"/><circle cx="277" cy="280" r="5"/></g>',
    "atmospheric_pressure": '<path class="vector" d="M50 200 H145 M550 200 H455 M300 26 V90 M300 374 V310"/>',
    "convection_and_buoyancy": '<path class="warm" d="M220 282 C168 230 187 162 232 132 C262 111 257 79 246 58 M380 282 C432 230 413 162 368 132 C338 111 343 79 354 58"/>',
    "dielectric_heating": '<path class="wave" d="M95 130 Q125 100 155 130 T215 130 T275 130 T335 130 T395 130 T455 130 T515 130 M95 260 Q125 230 155 260 T215 260 T275 260 T335 260 T395 260 T455 260 T515 260"/>',
    "electromagnetic_induction": '<path class="field" d="M175 110 C115 160 115 240 175 290 M215 110 C155 160 155 240 215 290 M385 110 C445 160 445 240 385 290 M425 110 C485 160 485 240 425 290"/>',
    "electromagnetic_waves": '<path class="wave" d="M60 200 Q90 120 120 200 T180 200 T240 200 T300 200 T360 200 T420 200 T480 200 T540 200"/>',
    "heat_conduction": '<path class="warm" d="M100 195 H500"/><path class="vector" d="M165 195 H250 M340 195 H425"/>',
    "joule_heating_radiation": '<path class="coil" d="M170 100 L215 130 L170 160 L215 190 L170 220 L215 250 L170 280 L215 310"/><path class="wave" d="M260 135 Q285 115 310 135 T360 135 T410 135 M260 200 Q285 180 310 200 T360 200 T410 200 M260 265 Q285 245 310 265 T360 265 T410 265"/>',
    "lcd_polarization": '<path class="wave" d="M150 125 H450 M150 150 H450 M150 175 H450"/><path class="vector" d="M300 80 V315"/>',
    "light_as_waves": '<path class="wave" d="M50 198 Q75 140 100 198 T150 198 T200 198 T250 198 T300 198 T350 198 T400 198 T450 198 T500 198 T550 198"/>',
    "light_travels_straight": '<path class="ray" d="M75 300 L525 100 M75 200 L525 200 M75 100 L525 300"/>',
    "magnetism_basics": '<path class="field" d="M100 200 C100 60 500 60 500 200 C500 340 100 340 100 200 M150 200 C150 100 450 100 450 200 C450 300 150 300 150 200"/>',
    "phase_change_latent_heat": '<g class="warm"><circle cx="205" cy="185" r="6"/><circle cx="270" cy="128" r="5"/><circle cx="337" cy="175" r="7"/><circle cx="395" cy="112" r="5"/><path d="M220 300 C190 260 230 230 215 198 M300 300 C270 260 310 230 295 198 M380 300 C350 260 390 230 375 198"/></g>',
    "pressure_temperature_link": '<path class="vector" d="M70 200 H190 M530 200 H410"/><path class="warm" d="M240 150 Q300 110 360 150 M240 250 Q300 290 360 250"/>',
    "rayleigh_scattering": '<path class="ray" d="M70 330 L300 200 L520 64 M70 64 L300 200 L520 330"/><g class="particles"><circle cx="300" cy="200" r="7"/><circle cx="360" cy="160" r="5"/><circle cx="402" cy="132" r="4"/></g>',
    "refraction_and_dispersion": '<path class="ray" d="M48 125 H290 L505 225 M48 275 H290 L505 175"/><path class="warm" d="M290 125 V275"/>',
    "thin_film_interference": '<path class="spectrum" d="M105 198 Q150 105 205 198 T305 198 T405 198 T505 198 M105 214 Q150 307 205 214 T305 214 T405 214 T505 214"/>',
    "vapor_compression_cycle": '<path class="warm" d="M150 105 H440 V290 H160 V165"/><path class="field" d="M160 165 H150 V105 M440 290 H455 V105"/>',
}


def _slug(value: str) -> str:
    return re.sub(r"[^a-z0-9_]+", "_", value.lower()).strip("_")


def _svg(object_id: str, state: str, mechanism_id: str) -> str:
    if object_id not in SHAPES:
        raise ValueError(f"No AR silhouette is defined for ontology object {object_id!r}")
    outline, details = SHAPES[object_id]
    effect = EFFECTS.get(mechanism_id, '<path class="wave" d="M70 200 Q130 145 190 200 T310 200 T430 200 T550 200"/>')
    # State-specific causal staging. Generic effects remain draft assets; no semantic
    # pins are inherited from a different drawing.
    specific = {
        ("refrigerator", "cold_air_sinking_bottom"): '<path d="M180 110 V285" fill="none" stroke="#5e89c7" stroke-width="10" marker-end="url(#arrow)"/><path class="warm" d="M390 285 V110"/>',
        ("refrigerator", "magnetic_door_seal"): '<rect x="125" y="38" width="350" height="327" rx="12" fill="none" stroke="#f8cc4b" stroke-width="8" stroke-dasharray="12 8"/>',
        ("hair_dryer", "hot_air_nozzle_blast"): '<path class="coil" d="M220 100 245 118 220 136 245 154 220 172"/><path class="vector" d="M185 135 H95"/>',
        ("pot_of_water", "rolling_boil"): '<g fill="none" stroke="#5e89c7" stroke-width="6"><circle cx="180" cy="275" r="10"/><circle cx="260" cy="180" r="15"/><circle cx="345" cy="235" r="12"/><circle cx="400" cy="125" r="16"/></g>',
    }
    effect = specific.get((object_id, state), effect)
    outside = ''
    if object_id == 'glass_of_water' and state == 'condensation_droplets':
        effect = ''
        outside = '<g fill="#5e89c7" stroke="#fff4df" stroke-width="2"><path d="M160 180 Q144 200 160 207 Q176 200 160 180Z"/><path d="M438 235 Q422 255 438 262 Q454 255 438 235Z"/><path d="M180 285 Q164 305 180 312 Q196 305 180 285Z"/></g>'
    title = html.escape(f"{object_id.replace('_', ' ')} · {state.replace('_', ' ')}")
    clip = "M0 0 H600 V400 H0 Z" if object_id in {"sky", "pond_surface", "oil_puddle"} else outline
    frame = FRAMES[object_id]
    view_box = " ".join(str(value) for value in frame)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view_box}" preserveAspectRatio="none" role="img" aria-labelledby="title">
  <title id="title">{title}</title>
  <defs>
    <clipPath id="objectClip"><path d="{clip}"/></clipPath>
    <linearGradient id="warmCool" x1="0" x2="1"><stop offset="0" stop-color="#e97557"/><stop offset=".52" stop-color="#f3c657"/><stop offset="1" stop-color="#5e89c7"/></linearGradient>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10Z" fill="#f7edda"/></marker>
  </defs>
  <style>
    .shell{{fill:#f4ead8;fill-opacity:.18;fill-rule:evenodd;stroke:#fff4df;stroke-opacity:1;stroke-width:10;stroke-linejoin:round;filter:drop-shadow(0 1px 3px #16212a)}}
    .detail{{fill:none;stroke:#fff4df;stroke-opacity:.95;stroke-width:7;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 1px 2px #16212a)}}
    .window{{fill:#304d66;fill-opacity:.19;stroke:#fff4df;stroke-opacity:.9;stroke-width:5;stroke-dasharray:8 7}}
    .warm{{fill:none;stroke:#ed7457;stroke-width:12;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 7px #ed7457)}}
    .vector,.ray,.flow{{fill:none;stroke:#f7edda;stroke-width:8;stroke-linecap:round;stroke-linejoin:round;marker-end:url(#arrow);filter:drop-shadow(0 1px 3px #16212a)}}
    .wave,.field{{fill:none;stroke:#f8cc4b;stroke-width:8;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:12 8;filter:drop-shadow(0 1px 3px #16212a)}}
    .coil{{fill:none;stroke:#ed7457;stroke-width:14;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 8px #ed7457)}}
    .particles circle{{fill:#f8cc4b;stroke:#fff4df;stroke-width:2}}
    .spectrum{{fill:none;stroke:url(#warmCool);stroke-width:12;stroke-linecap:round;filter:drop-shadow(0 1px 3px #16212a)}}
    .shell,.detail,.window,.warm,.vector,.ray,.flow,.wave,.field,.coil,.spectrum{{vector-effect:non-scaling-stroke}}
    @media(prefers-reduced-motion:no-preference){{.wave,.field{{animation:flow 1.8s linear infinite}}.warm{{animation:glow 2.2s ease-in-out infinite alternate}}}}
    @keyframes flow{{to{{stroke-dashoffset:-40}}}} @keyframes glow{{to{{opacity:.64}}}}
    @media(prefers-reduced-motion:reduce){{*{{animation:none!important}}}}
  </style>
  <path class="shell" d="{outline}"/>
  <g class="detail">{details}</g>
  <g clip-path="url(#objectClip)">
    <path class="window" d="M115 105 Q300 70 485 105 V300 Q300 330 115 300 Z"/>
    {effect}
  </g>
  {outside}
  <path d="{outline}" fill="none" stroke="#fff4df" stroke-opacity=".34" stroke-width="2"/>
</svg>'''


def generate_object_ar_illustrations(nodes: list[object], output_dir: Path) -> int:
    """Write one shape-specific SVG for each (object, state, mechanism) triple."""
    output_dir.mkdir(parents=True, exist_ok=True)
    expected: set[str] = set()
    for node in nodes:
        node_id = node.id if hasattr(node, "id") else node["id"]
        observables = node.observables if hasattr(node, "observables") else node["observables"]
        for observable in observables:
            object_id = observable.object if hasattr(observable, "object") else observable["object"]
            state = observable.state if hasattr(observable, "state") else observable["state"]
            filename = f"{_slug(object_id)}__{_slug(state)}.svg"
            (output_dir / filename).write_text(
                _svg(object_id, state, node_id), encoding="utf-8"
            )
            expected.add(filename)
    for existing in output_dir.glob("*.svg"):
        if existing.name not in expected:
            existing.unlink()
    return len(expected)
