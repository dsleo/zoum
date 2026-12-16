"""Build Atelier Pop-Up cut-paper animated illustrations for every object/state in the active graph."""

from __future__ import annotations

import html
from pathlib import Path
import re


# Hand-drawn 600x400 silhouettes (kept clean and well-centered inside 600x400).
SHAPES: dict[str, tuple[str, str]] = {
    "aerosol_can": ("M225 46 Q216 46 216 58 V74 Q190 86 186 112 L174 328 Q174 352 198 356 H402 Q426 352 426 328 L414 112 Q410 86 384 74 V58 Q384 46 375 46 Z", '<path d="M216 90 H384 M214 106 H386 M244 58 H356"/><path d="M384 62 Q420 52 440 70"/>'),
    "air_conditioner": ("M64 82 Q64 58 88 58 H512 Q536 58 536 82 V276 Q536 300 512 300 H88 Q64 300 64 276 Z", '<path d="M90 104 H510 M106 128 H494 M106 254 H494"/>'),
    "airplane": ("M52 198 Q58 188 86 186 L256 174 L326 84 Q340 70 356 78 Q364 82 360 98 L324 174 L472 164 Q510 162 538 184 Q550 194 538 204 Q510 222 472 220 L324 210 L360 308 Q364 324 352 330 Q336 338 324 320 L256 210 L86 198 Z", '<path d="M254 178 L278 196 L254 206"/>'),
    "bar_magnet": ("M122 108 Q122 86 144 86 H456 Q478 86 478 108 V292 Q478 314 456 314 H144 Q122 314 122 292 Z", '<path d="M300 88 V312"/>'),
    "bicycle": ("M144 268 A68 68 0 1 0 144.1 268 Z M456 268 A68 68 0 1 0 456.1 268 Z", '<path d="M144 268 L272 152 H404 L456 268 M272 152 L292 268 H144 M404 152 L428 112 H458 M248 134 H296"/>'),
    "bicycle_pump": ("M242 66 Q242 50 258 50 H342 Q358 50 358 66 V294 H386 Q406 294 406 314 V334 H194 V314 Q194 294 214 294 H242 Z", '<path d="M220 72 H380 M300 50 V32 M242 172 H358 M302 296 V344 Q302 356 324 356 H468"/>'),
    "boat": ("M96 220 H504 L452 316 Q442 332 418 332 H182 Q158 332 148 316 Z", '<path d="M294 74 V220 M298 86 L432 204 H298 Z"/>'),
    "car": ("M78 242 Q80 186 138 176 L204 114 Q224 98 258 98 H368 Q402 98 424 122 L470 176 Q522 184 524 238 V284 Q524 300 504 300 H96 Q78 300 78 284 Z", '<circle cx="176" cy="296" r="42"/><circle cx="424" cy="296" r="42"/>'),
    "cast_iron_pan": ("M96 152 Q104 88 172 72 Q300 42 428 72 Q496 88 504 152 L484 306 Q480 332 454 336 H146 Q120 332 116 306 Z", '<path d="M484 190 H556 Q570 190 570 206 V226 H490"/>'),
    "compact_disc": ("M300 42 A156 156 0 1 1 299.9 42 Z M300 156 A42 42 0 1 0 300.1 156 Z", '<circle cx="300" cy="198" r="112"/>'),
    "drinking_straw": ("M238 44 L344 44 L314 336 Q312 356 288 356 H262 Q238 356 240 336 Z", '<path d="M282 48 L258 332"/>'),
    "flashlight": ("M218 52 Q206 52 202 68 L158 292 Q152 326 180 338 H418 Q442 330 434 300 L388 68 Q384 52 370 52 Z", '<path d="M204 94 H386 M184 282 H416"/>'),
    "glass_of_water": ("M176 62 H424 L404 332 Q402 356 378 356 H222 Q198 356 196 332 Z", '<path d="M188 202 Q244 188 300 202 T412 202"/>'),
    "glass_prism": ("M122 326 L282 72 Q296 48 314 72 L478 326 Q488 344 464 344 H136 Q112 344 122 326 Z", '<path d="M286 76 L312 328"/>'),
    "hair_dryer": ("M108 98 Q108 72 138 72 H374 Q404 72 404 102 V186 Q404 216 374 216 H296 L260 338 Q254 358 232 352 L176 336 Q158 330 164 310 L194 216 H138 Q108 216 108 186 Z", '<circle cx="152" cy="144" r="36"/>'),
    "heat_pump": ("M94 58 H506 Q530 58 530 82 V324 Q530 348 506 348 H94 Q70 348 70 324 V82 Q70 58 94 58 Z", '<circle cx="280" cy="202" r="94"/><path d="M280 112 Q324 162 280 202 Q236 154 280 112 M370 202 Q324 246 280 202 Q328 158 370 202 M280 292 Q236 244 280 202 Q324 248 280 292 M190 202 Q238 158 280 202 Q232 246 190 202"/>'),
    "hot_air_balloon": ("M300 36 Q456 36 476 178 Q486 264 364 294 L350 332 H250 L236 294 Q114 264 124 178 Q144 36 300 36 Z", '<path d="M188 74 Q226 182 236 294 M412 74 Q374 182 364 294 M300 38 V294"/>'),
    "induction_cooktop": ("M64 104 Q64 76 94 76 H506 Q536 76 536 104 V324 Q536 352 506 352 H94 Q64 352 64 324 Z", '<rect x="114" y="114" width="372" height="202" rx="22"/><circle cx="300" cy="215" r="84"/>'),
    "kite": ("M300 32 L494 184 L300 338 L106 184 Z", '<path d="M300 34 V336 M108 184 H492 M300 338 Q340 356 322 372 Q302 384 334 394"/>'),
    "laptop_screen": ("M118 48 Q118 36 132 36 H468 Q482 36 482 50 V284 H118 Z M74 294 H526 L552 338 Q556 350 538 350 H62 Q44 350 48 338 Z", '<rect x="134" y="54" width="332" height="214" rx="8"/>'),
    "metal_spoon": ("M300 206 Q226 206 226 142 Q226 68 300 54 Q374 68 374 142 Q374 206 300 206 L300 344 Q300 364 282 364 Q264 364 264 344 L264 206 Z", '<path d="M250 142 Q300 174 350 142"/>'),
    "microwave_oven": ("M64 80 Q64 56 88 56 H512 Q536 56 536 80 V320 Q536 344 512 344 H88 Q64 344 64 320 Z", '<rect x="90" y="82" width="340" height="236" rx="18"/>'),
    "party_balloon": ("M300 36 Q426 36 448 148 Q466 244 358 296 L300 338 L242 296 Q134 244 152 148 Q174 36 300 36 Z", '<path d="M300 338 Q282 364 306 388"/>'),
    "plastic_bottle": ("M246 42 H354 V76 Q354 94 372 104 Q398 118 402 152 L422 328 Q424 356 396 358 H204 Q176 356 178 328 L198 152 Q202 118 228 104 Q246 94 246 76 Z", '<path d="M248 60 H352 M214 134 Q300 152 386 134 M194 304 Q300 320 406 304"/>'),
    "pond_surface": ("M24 188 Q104 168 184 188 T344 188 T504 188 T580 188 V356 H24 Z", '<path d="M44 224 Q104 202 164 224 T284 224 T404 224 T524 224 M64 276 Q124 256 184 276 T304 276 T424 276 T544 276"/>'),
    "pot_of_water": ("M122 138 Q122 110 152 110 H448 Q478 110 478 138 L460 320 Q456 346 428 346 H172 Q144 346 140 320 Z", '<path d="M96 146 H504"/>'),
    "radiator": ("M84 74 H516 Q536 74 536 94 V320 Q536 340 516 340 H84 Q64 340 64 320 V94 Q64 74 84 74 Z", '<path d="M126 84 V330 M184 84 V330 M242 84 V330 M300 84 V330 M358 84 V330 M416 84 V330 M474 84 V330"/>'),
    "radio_antenna": ("M96 184 Q96 156 124 156 H476 Q504 156 504 184 V316 Q504 344 476 344 H124 Q96 344 96 316 Z", '<path d="M188 156 L236 68 M412 156 L364 68 M236 68 Q300 32 364 68"/>'),
    "refrigerator": ("M144 36 Q136 36 136 52 V340 Q136 356 154 356 H446 Q464 356 464 340 V52 Q464 36 456 36 Z", '<path d="M140 166 H460 M424 78 V138 M424 196 V310"/>'),
    "remote_control": ("M216 42 Q216 32 234 32 H366 Q384 32 384 42 V348 Q384 366 362 366 H238 Q216 366 216 348 Z", '<circle cx="300" cy="116" r="30"/><circle cx="256" cy="212" r="12"/><circle cx="300" cy="212" r="12"/><circle cx="344" cy="212" r="12"/>'),
    "sink": ("M74 108 H526 V146 H506 L482 312 Q478 342 448 342 H152 Q122 342 118 312 L94 146 H74 Z", '<path d="M276 108 V70 Q276 46 300 46 Q324 46 324 70 V108"/>'),
    "sky": ("M0 320 Q140 288 280 314 T600 308 V400 H0 Z", ""),
    "smartphone": ("M204 38 Q204 28 224 28 H376 Q396 28 396 38 V352 Q396 368 376 368 H224 Q204 368 204 352 Z", '<rect x="220" y="54" width="160" height="278" rx="12"/><line x1="274" y1="42" x2="326" y2="42"/>'),
    "soap_bubble": ("M300 48 A150 150 0 1 1 299.9 48 Z", '<path d="M196 122 Q226 86 270 80"/>'),
    "sports_ball": ("M300 48 A150 150 0 1 1 299.9 48 Z", '<polygon points="300,146 346,180 328,234 272,234 254,180"/><path d="M300 146 V52 M346 180 L438 150 M328 234 L388 318 M272 234 L212 318 M254 180 L162 150"/>'),
    "suction_cup": ("M122 204 Q122 96 300 80 Q478 96 478 204 L448 240 Q428 256 400 256 H200 Q172 256 152 240 Z M254 256 H346 V328 Q346 354 320 354 H280 Q254 354 254 328 Z", '<path d="M134 204 H466"/>'),
    "tea_kettle": ("M150 144 Q150 82 300 76 Q450 82 450 144 L434 316 Q430 344 402 344 H198 Q170 344 166 316 Z", '<path d="M238 76 Q238 38 300 38 Q362 38 362 76"/>'),
    "toaster": ("M116 96 Q116 70 146 64 H454 Q484 70 484 96 L498 314 Q498 340 470 344 H130 Q102 340 102 314 Z", ""),
    "tv_screen": ("M74 70 Q74 46 100 46 H500 Q526 46 526 70 V312 Q526 336 500 336 H100 Q74 336 74 312 Z", '<rect x="98" y="68" width="404" height="244" rx="10"/><path d="M236 336 L218 362 M364 336 L382 362 M186 364 H414"/>'),
    "wireless_charger": ("M116 254 Q116 226 144 226 H456 Q484 226 484 254 V314 Q484 342 456 342 H144 Q116 342 116 314 Z M216 46 H384 Q400 46 400 64 V206 H200 V64 Q200 46 216 46 Z", '<rect x="228" y="64" width="144" height="124" rx="10"/><circle cx="300" cy="284" r="38"/>'),
}

OUTDOOR_OBJECTS = {"sky", "airplane", "kite", "hot_air_balloon", "pond_surface", "boat", "car", "bicycle", "sports_ball"}

FAMILY_SHELL: dict[str, tuple[str, str]] = {
    "glass": ("url(#glassBody)", "#294f9f"),
    "metal": ("url(#metalBody)", "#292620"),
    "iron": ("#45413b", "#292620"),
    "paper": ("url(#cardBody)", "#294f9f"),
    "coral": ("#f7d9cf", "#d94f30"),
    "sky": ("url(#skyGrad)", "#294f9f"),
}

OBJECT_FAMILY: dict[str, str] = {
    "glass_of_water": "glass", "glass_prism": "glass", "plastic_bottle": "glass",
    "drinking_straw": "glass", "pond_surface": "glass", "soap_bubble": "glass",
    "pot_of_water": "metal", "tea_kettle": "metal", "metal_spoon": "metal",
    "sink": "metal", "aerosol_can": "metal", "bicycle_pump": "metal",
    "cast_iron_pan": "iron",
    "sky": "sky",
    "party_balloon": "coral", "suction_cup": "coral", "hot_air_balloon": "coral",
    "kite": "coral", "boat": "coral", "car": "coral",
    "smartphone": "metal", "remote_control": "iron", "bicycle": "metal", "sports_ball": "paper",
}


def _slug(value: str) -> str:
    return re.sub(r"[^a-z0-9_]+", "_", value.lower()).strip("_")


def _stage_layer(object_id: str, state: str) -> str:
    if object_id == "sky" and state == "red_sunset":
        return (
            '<rect width="600" height="400" rx="20" fill="url(#sunsetGrad)"/>'
            '<path d="M0 308 Q160 278 320 304 T600 294 V400 H0 Z" fill="#46353a" opacity="0.28"/>'
            '<path d="M0 326 Q200 306 400 328 T600 318 V400 H0 Z" fill="#efe2cb"/>'
        )
    if object_id == "sky":
        return (
            '<rect width="600" height="400" rx="20" fill="url(#skyGrad)"/>'
            '<path d="M0 306 Q160 276 320 302 T600 292 V400 H0 Z" fill="#dfead8"/>'
            '<path d="M0 328 Q210 308 410 330 T600 320 V400 H0 Z" fill="#efe2cb"/>'
        )
    if object_id in OUTDOOR_OBJECTS:
        return (
            '<circle cx="446" cy="120" r="102" fill="#fff1cf" opacity="0.72"/>'
            '<circle cx="152" cy="148" r="90" fill="#e4effa" opacity="0.72"/>'
            '<path d="M0 320 Q160 296 320 320 T600 310 V400 H0 Z" fill="#dfead8"/>'
            '<path d="M0 342 Q220 328 420 346 T600 338 V400 H0 Z" fill="#efe2cb"/>'
        )
    return (
        '<circle cx="190" cy="176" r="134" fill="#e8eefb" opacity="0.68"/>'
        '<circle cx="432" cy="140" r="82" fill="#fff1cf" opacity="0.68"/>'
        '<path d="M24 344 Q300 336 576 344 L590 388 Q300 396 10 388 Z" fill="#efe2cb"/>'
        '<path d="M24 344 Q300 336 576 344" fill="none" stroke="#d8c5a5" stroke-width="2.5"/>'
        '<ellipse cx="300" cy="356" rx="164" ry="11" fill="#cbb899" opacity="0.5"/>'
    )


# Bespoke Atelier Pop-Up cut-paper dioramas telling the exact causal story for flagship (object, state) pairs.
STATE_SCENES: dict[tuple[str, str], str] = {
    ("refrigerator", "cold_air_sinking_bottom"): '''
      <g filter="url(#paperShadow)">
        <rect x="148" y="34" width="304" height="318" rx="26" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4"/>
      </g>
      <rect x="172" y="56" width="256" height="274" rx="16" fill="#dcecf8" stroke="#294f9f" stroke-width="2.5"/>
      <rect x="184" y="68" width="232" height="44" rx="10" fill="#96c3f0" stroke="#294f9f" stroke-width="2"/>
      <line x1="184" y1="182" x2="416" y2="182" stroke="#3b6fd8" stroke-width="3" stroke-dasharray="6 6" opacity="0.5"/>
      <line x1="184" y1="258" x2="416" y2="258" stroke="#3b6fd8" stroke-width="3" stroke-dasharray="6 6" opacity="0.5"/>
      <g class="anim-sink" filter="url(#cutLift)">
        <path d="M236 120 V296" fill="none" stroke="#294f9f" stroke-width="9" stroke-linecap="round" marker-end="url(#arrowCold)"/>
        <path d="M286 126 V282" fill="none" stroke="#3b6fd8" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowCold)"/>
      </g>
      <g class="anim-rise" filter="url(#cutLift)">
        <path d="M366 292 C394 242 394 186 366 132" fill="none" stroke="#d94f30" stroke-width="7" stroke-linecap="round" marker-end="url(#arrowWarm)"/>
      </g>
      <g stroke="#fffaf0" stroke-width="2.4" stroke-linecap="round">
        <path d="M214 82 V98 M206 90 H222"/><path d="M386 82 V98 M378 90 H394"/>
      </g>''',

    ("refrigerator", "magnetic_door_seal"): '''
      <g filter="url(#paperShadow)">
        <rect x="86" y="48" width="188" height="298" rx="20" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4"/>
        <rect x="332" y="48" width="182" height="298" rx="20" fill="#e5dfd4" stroke="#292620" stroke-width="4"/>
      </g>
      <rect x="108" y="72" width="144" height="250" rx="12" fill="#dcecf8"/>
      <rect x="352" y="72" width="22" height="250" rx="6" fill="#4e4a44"/>
      <!-- Flexible dark rubber gasket holding N/S magnet strip -->
      <g filter="url(#cutLift)">
        <rect x="266" y="88" width="54" height="218" rx="14" fill="#36322d" stroke="#292620" stroke-width="2.5"/>
        <rect x="278" y="106" width="30" height="90" rx="6" fill="#d94f30"/>
        <rect x="278" y="198" width="30" height="90" rx="6" fill="#294f9f"/>
      </g>
      <g class="anim-flow" fill="none" stroke="#f0be49" stroke-width="5.5" stroke-linecap="round">
        <path d="M312 136 Q334 136 348 136" marker-end="url(#arrowSun)"/>
        <path d="M312 198 Q334 198 348 198" marker-end="url(#arrowSun)"/>
        <path d="M312 258 Q334 258 348 258" marker-end="url(#arrowSun)"/>
      </g>''',

    ("microwave_oven", "perforated_door_mesh"): '''
      <g filter="url(#paperShadow)">
        <rect x="256" y="46" width="88" height="304" rx="16" fill="#293548" stroke="#292620" stroke-width="4"/>
      </g>
      <!-- Regular perforated metal mesh holes -->
      <g fill="#f7efe0" stroke="#182130" stroke-width="2">
        <circle cx="284" cy="84" r="9"/><circle cx="316" cy="84" r="9"/>
        <circle cx="284" cy="124" r="9"/><circle cx="316" cy="124" r="9"/>
        <circle cx="284" cy="164" r="9"/><circle cx="316" cy="164" r="9"/>
        <circle cx="284" cy="204" r="9"/><circle cx="316" cy="204" r="9"/>
        <circle cx="284" cy="244" r="9"/><circle cx="316" cy="244" r="9"/>
        <circle cx="284" cy="284" r="9"/><circle cx="316" cy="284" r="9"/>
        <circle cx="284" cy="318" r="9"/><circle cx="316" cy="318" r="9"/>
      </g>
      <!-- Big wide microwaves BOUNCE back on the left (wavelength >> holes) -->
      <path class="anim-flow" d="M56 126 Q104 68 152 126 T244 126" fill="none" stroke="#d94f30" stroke-width="9" stroke-linecap="round"/>
      <path class="anim-flow" d="M240 248 Q192 304 144 248 T62 248" fill="none" stroke="#e09a1e" stroke-width="8" stroke-linecap="round" marker-end="url(#arrowSun)"/>
      <path d="M242 126 L230 144 M242 248 L230 232" stroke="#d94f30" stroke-width="5" stroke-linecap="round"/>
      <!-- Tiny visible light rays pass straight through the holes to the eye on the right -->
      <g class="anim-flow-fast" fill="none" stroke="#3b6fd8" stroke-width="4" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M74 164 H514"/>
        <path d="M74 204 H514"/>
      </g>
      <!-- Clean stylized eye on the right -->
      <g filter="url(#cutLift)">
        <path d="M506 184 Q544 152 576 184 Q544 216 506 184 Z" fill="#fffaf0" stroke="#294f9f" stroke-width="3.5"/>
        <circle cx="542" cy="184" r="11" fill="#294f9f"/>
        <circle cx="545" cy="181" r="3.5" fill="#fffaf0"/>
      </g>''',

    ("glass_of_water", "bent_straw"): '''
      <g filter="url(#paperShadow)">
        <path d="M180 62 H420 L398 334 Q395 356 372 356 H228 Q205 356 202 334 Z" fill="url(#glassBody)" stroke="#294f9f" stroke-width="4" stroke-linejoin="round"/>
      </g>
      <!-- Water volume -->
      <path d="M191 196 Q246 184 300 196 T409 196 L398 334 Q395 354 372 354 H228 Q205 354 202 334 Z" fill="url(#waterFill)"/>
      <ellipse cx="300" cy="196" rx="108" ry="12" fill="#cde3f2" stroke="#3b6fd8" stroke-width="2.5"/>
      <!-- Submerged straw segment (appears bent upward & slightly shifted outward in water!) -->
      <g filter="url(#cutLift)">
        <path d="M286 196 L236 318" stroke="#d94f30" stroke-width="18" stroke-linecap="round" opacity="0.45"/>
        <path d="M276 196 L218 308" stroke="#d94f30" stroke-width="18" stroke-linecap="round"/>
        <path d="M276 196 L218 308" stroke="#fffaf0" stroke-width="14" stroke-linecap="round" stroke-dasharray="12 14"/>
        <!-- Upper straw in air meeting the meniscus cleanly -->
        <path d="M366 36 L286 196" stroke="#d94f30" stroke-width="18" stroke-linecap="round"/>
        <path d="M366 36 L286 196" stroke="#fffaf0" stroke-width="14" stroke-linecap="round" stroke-dasharray="12 14"/>
      </g>
      <!-- Refracted light ray bending away from normal at water-air interface toward viewer -->
      <path class="anim-flow" d="M244 300 L338 196 L484 134" fill="none" stroke="#e09a1e" stroke-width="4.5" stroke-linecap="round" marker-end="url(#arrowSun)"/>
      <path d="M200 94 L214 316" fill="none" stroke="#eef7fc" stroke-width="7" stroke-linecap="round" opacity="0.65"/>''',

    ("glass_of_water", "condensation_droplets"): '''
      <g filter="url(#paperShadow)">
        <path d="M184 66 H416 L394 334 Q392 356 368 356 H232 Q208 356 206 334 Z" fill="url(#glassBody)" stroke="#294f9f" stroke-width="4"/>
      </g>
      <path d="M192 150 H408 L394 334 Q392 354 368 354 H232 Q208 354 206 334 Z" fill="url(#waterFill)"/>
      <!-- Floating translucent ice cubes -->
      <g filter="url(#cutLift)">
        <rect x="220" y="130" width="46" height="42" rx="8" transform="rotate(-12 243 151)" fill="#eef7fc" stroke="#5a94cf" stroke-width="2.5"/>
        <rect x="284" y="122" width="48" height="44" rx="8" transform="rotate(8 308 144)" fill="#eef7fc" stroke="#5a94cf" stroke-width="2.5"/>
        <rect x="336" y="142" width="42" height="38" rx="8" transform="rotate(-6 357 161)" fill="#eef7fc" stroke="#5a94cf" stroke-width="2.5"/>
      </g>
      <!-- Humid air wisps approaching outer cold wall -->
      <g class="anim-flow" fill="none" stroke="#5a94cf" stroke-width="4" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M88 170 Q130 164 166 192"/>
        <path d="M512 192 Q470 184 434 212"/>
        <path d="M96 270 Q136 262 178 282"/>
      </g>
      <!-- Plump outer cut-paper water droplets clinging OUTSIDE the glass -->
      <g class="anim-sink" filter="url(#cutLift)">
        <path d="M180 184 Q162 208 180 218 Q198 208 180 184 Z" fill="#3b6fd8" stroke="#fffaf0" stroke-width="2.5"/>
        <path d="M194 268 Q178 290 194 298 Q210 290 194 268 Z" fill="#3b6fd8" stroke="#fffaf0" stroke-width="2.5"/>
        <path d="M416 206 Q398 230 416 240 Q434 230 416 206 Z" fill="#3b6fd8" stroke="#fffaf0" stroke-width="2.5"/>
        <path d="M406 286 Q392 304 406 312 Q420 304 406 286 Z" fill="#3b6fd8" stroke="#fffaf0" stroke-width="2.5"/>
      </g>''',

    ("pot_of_water", "rolling_boil"): '''
      <!-- Warm burner glow underneath -->
      <g class="anim-warm">
        <path d="M210 344 Q224 316 238 344 Q256 310 274 344 Q300 306 326 344 Q344 310 362 344 Q376 316 390 344 Z" fill="#d94f30"/>
        <path d="M236 344 Q256 322 276 344 Q300 318 324 344 Q344 322 364 344 Z" fill="#f0be49"/>
      </g>
      <!-- Steel pot + handle -->
      <g filter="url(#paperShadow)">
        <path d="M454 190 H528 Q544 190 544 206 V224 Q544 240 528 240 H448" fill="none" stroke="#292620" stroke-width="14" stroke-linecap="round"/>
        <path d="M138 148 Q138 124 166 124 H434 Q462 124 462 148 L446 318 Q442 342 414 342 H186 Q158 342 154 318 Z" fill="url(#metalBody)" stroke="#292620" stroke-width="4"/>
      </g>
      <!-- Water interior cutaway -->
      <path d="M166 178 Q210 166 254 178 T342 178 T434 178 L424 314 Q420 330 398 330 H202 Q180 330 176 314 Z" fill="url(#waterFill)" stroke="#294f9f" stroke-width="2.5"/>
      <!-- Rising vapor bubbles (small at hot bottom -> big bursting at top) -->
      <g class="anim-rise" fill="#eef7fc" stroke="#294f9f" stroke-width="2.5">
        <circle cx="232" cy="300" r="6"/><circle cx="298" cy="306" r="7"/><circle cx="364" cy="296" r="6"/>
        <circle cx="246" cy="248" r="11"/><circle cx="316" cy="242" r="13"/><circle cx="372" cy="244" r="10"/>
        <circle cx="264" cy="194" r="15"/><circle cx="342" cy="190" r="16"/>
      </g>
      <!-- Escaping cut-paper steam curls above pot -->
      <g class="anim-rise" fill="none" stroke="#fffaf0" stroke-width="7" stroke-linecap="round" filter="url(#cutLift)">
        <path d="M236 128 Q218 96 244 68 T236 32"/>
        <path d="M300 120 Q320 88 294 58 T306 24"/>
        <path d="M364 128 Q346 96 372 68 T364 32"/>
      </g>''',

    ("pot_of_water", "simmering_convection"): '''
      <g class="anim-warm">
        <ellipse cx="300" cy="340" rx="88" ry="12" fill="#d94f30"/>
        <ellipse cx="300" cy="340" rx="52" ry="7" fill="#f0be49"/>
      </g>
      <g filter="url(#paperShadow)">
        <path d="M454 190 H528 Q544 190 544 206 V224 Q544 240 528 240 H448" fill="none" stroke="#292620" stroke-width="14" stroke-linecap="round"/>
        <path d="M138 140 Q138 116 166 116 H434 Q462 116 462 140 L446 318 Q442 342 414 342 H186 Q158 342 154 318 Z" fill="url(#metalBody)" stroke="#292620" stroke-width="4"/>
      </g>
      <path d="M166 162 H434 L422 314 Q418 328 398 328 H202 Q182 328 178 314 Z" fill="#dcecf8" stroke="#294f9f" stroke-width="2.5"/>
      <!-- Twin convection loops: warm coral rising in center, cool cobalt sinking along walls -->
      <g class="anim-flow" fill="none" stroke-width="6.5" stroke-linecap="round">
        <path d="M286 308 V192 Q286 176 264 176 H232" stroke="#d94f30" marker-end="url(#arrowWarm)"/>
        <path d="M214 192 V296 Q214 312 246 312" stroke="#3b6fd8" marker-end="url(#arrowCold)"/>
        <path d="M314 308 V192 Q314 176 336 176 H368" stroke="#d94f30" marker-end="url(#arrowWarm)"/>
        <path d="M386 192 V296 Q386 312 354 312" stroke="#3b6fd8" marker-end="url(#arrowCold)"/>
      </g>''',

    ("toaster", "glowing_red_heating_coils"): '''
      <!-- Direct Atelier Pop-Up Moodboard Homage! -->
      <g filter="url(#cutLift)">
        <!-- Golden toast peeking out the top -->
        <path d="M212 116 Q196 92 214 68 Q232 48 264 56 Q300 44 336 56 Q368 48 386 68 Q404 92 388 116 V154 H212 Z" fill="#f3c97d" stroke="#b07228" stroke-width="4" stroke-linejoin="round"/>
        <path d="M228 114 Q218 96 230 80 Q246 66 268 72 Q300 62 332 72 Q354 66 370 80 Q382 96 372 114 V142 H228 Z" fill="#fae2b1"/>
      </g>
      <rect x="134" y="334" width="46" height="18" rx="6" fill="#292620"/>
      <rect x="420" y="334" width="46" height="18" rx="6" fill="#292620"/>
      <rect x="86" y="196" width="38" height="22" rx="7" fill="#292620"/>
      <g filter="url(#paperShadow)">
        <path d="M116 144 Q116 106 158 106 H442 Q484 106 484 144 L496 312 Q498 340 468 342 H132 Q102 340 104 312 Z" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4"/>
      </g>
      <!-- Deep glowing recessed terracotta chamber with bread slice between vertical glowing coils -->
      <rect x="152" y="156" width="296" height="156" rx="18" fill="#a8331c" stroke="#752010" stroke-width="3"/>
      <rect x="152" y="156" width="296" height="156" rx="18" fill="url(#heatPocket)"/>
      <!-- Cross-section of bread slice suspended right between the two glowing coils -->
      <rect x="276" y="164" width="48" height="138" rx="10" fill="#f3c97d" stroke="#b07228" stroke-width="3.5"/>
      <rect x="284" y="172" width="32" height="122" rx="6" fill="#fae2b1"/>
      <!-- Glowing vertical hairpin heating coils on BOTH sides of the bread -->
      <g class="anim-warm" fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#cutLift)">
        <path d="M180 176 V292 M198 176 V292" stroke="#f0be49" stroke-width="9"/>
        <path d="M402 176 V292 M420 176 V292" stroke="#f0be49" stroke-width="9"/>
        <path d="M180 176 V292 M198 176 V292" stroke="#ff6c42" stroke-width="4"/>
        <path d="M402 176 V292 M420 176 V292" stroke="#ff6c42" stroke-width="4"/>
      </g>
      <!-- Horizontal infrared radiation waves from BOTH glowing walls straight onto the bread faces -->
      <g class="anim-flow" fill="none" stroke="#f0be49" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowSun)" filter="url(#cutLift)">
        <path d="M210 198 Q228 186 244 198 T268 198"/>
        <path d="M210 236 Q228 224 244 236 T268 236"/>
        <path d="M210 274 Q228 262 244 274 T268 274"/>
        <path d="M390 198 Q372 186 356 198 T332 198"/>
        <path d="M390 236 Q372 224 356 236 T332 236"/>
        <path d="M390 274 Q372 262 356 274 T332 274"/>
      </g>''',

    ("hair_dryer", "hot_air_nozzle_blast"): '''
      <g filter="url(#paperShadow)">
        <path d="M162 110 Q162 78 196 78 H426 Q460 78 460 112 V202 Q460 236 426 236 H344 L310 344 Q302 362 282 356 L232 340 Q216 334 222 314 L250 236 H196 Q162 236 162 202 Z" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4" stroke-linejoin="round"/>
      </g>
      <rect x="200" y="100" width="234" height="114" rx="18" fill="#223552"/>
      <!-- Spinning blue intake fan blades on right -->
      <g filter="url(#cutLift)">
        <circle cx="390" cy="157" r="36" fill="#cde3f2" stroke="#3b6fd8" stroke-width="3"/>
        <path d="M390 126 V188 M359 157 H421 M368 135 L412 179 M412 135 L368 179" stroke="#294f9f" stroke-width="5" stroke-linecap="round"/>
        <circle cx="390" cy="157" r="9" fill="#292620"/>
      </g>
      <!-- Glowing terracotta heating coil inside barrel -->
      <path class="anim-warm" d="M236 122 L262 192 L288 122 L314 192 L338 122" fill="none" stroke="#d94f30" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
      <path class="anim-warm" d="M236 122 L262 192 L288 122 L314 192 L338 122" fill="none" stroke="#f0be49" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Expanding hot air blast shooting out left nozzle -->
      <g class="anim-flow-fast" fill="none" stroke-linecap="round">
        <path d="M188 132 Q132 114 54 102" stroke="#d94f30" stroke-width="6" marker-end="url(#arrowWarm)"/>
        <path d="M188 157 H42" stroke="#f0be49" stroke-width="7" marker-end="url(#arrowSun)"/>
        <path d="M188 182 Q132 200 54 212" stroke="#d94f30" stroke-width="6" marker-end="url(#arrowWarm)"/>
      </g>''',

    ("tea_kettle", "white_mist_above_spout"): '''
      <g class="anim-warm">
        <ellipse cx="320" cy="340" rx="92" ry="11" fill="#d94f30"/>
      </g>
      <g filter="url(#paperShadow)">
        <!-- Handle & spout -->
        <path d="M430 144 Q492 122 512 178 Q522 232 454 248" fill="none" stroke="#292620" stroke-width="14" stroke-linecap="round"/>
        <path d="M214 216 L132 150 Q122 140 132 130 L152 122 L226 174 Z" fill="url(#metalBody)" stroke="#292620" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M196 164 Q196 106 320 98 Q444 106 444 164 L430 318 Q426 342 398 342 H242 Q214 342 210 318 Z" fill="url(#metalBody)" stroke="#292620" stroke-width="4"/>
        <path d="M262 100 Q262 66 320 66 Q378 66 378 100" fill="none" stroke="#292620" stroke-width="7" stroke-linecap="round"/>
      </g>
      <!-- Clear gap right at spout (invisible hot steam!) -->
      <path class="anim-flow-fast" d="M132 130 L102 108" fill="none" stroke="#f0be49" stroke-width="3.5" stroke-dasharray="5 5" opacity="0.85"/>
      <!-- Puffy condensed liquid mist cloud blooming further out -->
      <g class="anim-rise" filter="url(#cutLift)">
        <path d="M36 96 Q36 68 62 68 Q70 42 98 44 Q122 44 130 66 Q152 68 150 92 Q150 112 126 112 H58 Q36 112 36 96 Z" fill="#fffaf0" stroke="#96c3f0" stroke-width="3"/>
        <circle cx="72" cy="84" r="4" fill="#5a94cf"/><circle cx="96" cy="72" r="5" fill="#5a94cf"/><circle cx="118" cy="88" r="4" fill="#5a94cf"/>
      </g>''',

    ("plastic_bottle", "capped_resists_crushing"): '''
      <g filter="url(#paperShadow)">
        <path d="M254 52 H346 V82 Q346 98 364 108 Q390 124 394 156 L412 328 Q414 352 388 354 H212 Q186 352 188 328 L206 156 Q210 124 236 108 Q254 98 254 82 Z" fill="url(#glassBody)" stroke="#294f9f" stroke-width="4"/>
        <rect x="248" y="34" width="104" height="24" rx="7" fill="#294f9f"/>
      </g>
      <!-- Playful trapped air molecules pushing outward against squeeze -->
      <g class="anim-bob" fill="#f0be49" stroke="#9e6f14" stroke-width="2" filter="url(#cutLift)">
        <circle cx="246" cy="172" r="9"/><circle cx="348" cy="184" r="8"/><circle cx="298" cy="218" r="10"/>
        <circle cx="238" cy="264" r="8"/><circle cx="354" cy="276" r="9"/><circle cx="294" cy="310" r="8"/>
      </g>
      <!-- Outward internal resistance arrows vs inward squeeze arrows -->
      <g class="anim-flow" fill="none" stroke-width="6" stroke-linecap="round">
        <path d="M272 224 H214" stroke="#f0be49" marker-end="url(#arrowSun)"/>
        <path d="M328 224 H386" stroke="#f0be49" marker-end="url(#arrowSun)"/>
        <path d="M112 224 H178" stroke="#d94f30" marker-end="url(#arrowWarm)"/>
        <path d="M488 224 H422" stroke="#d94f30" marker-end="url(#arrowWarm)"/>
      </g>''',

    ("plastic_bottle", "crushed_after_descent"): '''
      <g filter="url(#paperShadow)">
        <path d="M254 52 H346 V82 Q346 98 364 108 L392 148 L352 214 L388 272 L374 346 Q372 356 352 356 H248 Q228 356 226 346 L212 272 L248 214 L208 148 L236 108 Q254 98 254 82 Z" fill="url(#glassBody)" stroke="#294f9f" stroke-width="4" stroke-linejoin="round"/>
        <rect x="248" y="34" width="104" height="24" rx="7" fill="#294f9f"/>
        <path d="M248 214 L352 214 M222 152 L376 152 M224 274 L374 274" stroke="#5a94cf" stroke-width="2.5" stroke-dasharray="6 5"/>
      </g>
      <!-- Heavy outside atmospheric cobalt arrows crushing inward -->
      <g class="anim-flow" fill="none" stroke="#294f9f" stroke-width="7.5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M104 166 H196"/><path d="M104 224 H228"/><path d="M104 282 H198"/>
        <path d="M496 166 H404"/><path d="M496 224 H372"/><path d="M496 282 H402"/>
      </g>''',

    ("sky", "blue_sky"): '''
      <!-- Sun at top-left sending ray into air molecules; blue scatters everywhere! -->
      <g filter="url(#cutLift)">
        <circle cx="88" cy="84" r="36" fill="#f0be49" stroke="#d19821" stroke-width="2.5"/>
        <circle cx="88" cy="84" r="22" fill="#ffe082" opacity="0.65"/>
      </g>
      <path class="anim-flow" d="M134 98 L286 156" fill="none" stroke="#e09a1e" stroke-width="7" stroke-linecap="round" marker-end="url(#arrowSun)"/>
      <!-- Red/yellow pass straight ahead -->
      <path class="anim-flow" d="M312 166 L526 236" fill="none" stroke="#d94f30" stroke-width="4.5" stroke-linecap="round" opacity="0.7" marker-end="url(#arrowWarm)"/>
      <!-- Blue light scatters radially in all directions -->
      <g class="anim-flow-fast" fill="none" stroke="#294f9f" stroke-width="5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M300 162 L248 268"/>
        <path d="M300 162 L352 274"/>
        <path d="M300 162 L416 112"/>
        <path d="M300 162 L212 96"/>
      </g>
      <g filter="url(#cutLift)">
        <circle cx="300" cy="162" r="14" fill="#fffaf0" stroke="#3b6fd8" stroke-width="3.5"/>
        <circle cx="378" cy="128" r="9" fill="#fffaf0" stroke="#3b6fd8" stroke-width="2.5"/>
        <circle cx="242" cy="222" r="8" fill="#fffaf0" stroke="#3b6fd8" stroke-width="2.5"/>
      </g>''',

    ("sky", "red_sunset"): '''
      <!-- Low setting sun traversing a long thick slice of atmosphere -->
      <g filter="url(#cutLift)">
        <circle cx="92" cy="272" r="44" fill="#d94f30"/>
        <circle cx="92" cy="272" r="30" fill="#f0be49"/>
      </g>
      <!-- Blue scatters away early along the long path -->
      <g class="anim-flow-fast" fill="none" stroke="#3b6fd8" stroke-width="4" stroke-linecap="round" opacity="0.75" marker-end="url(#arrowCold)">
        <path d="M220 248 L196 154"/>
        <path d="M294 236 L282 140"/>
        <path d="M366 226 L372 136"/>
      </g>
      <!-- Long warm coral/gold beam reaches viewer at right -->
      <path class="anim-flow" d="M138 264 L528 206" fill="none" stroke="#d94f30" stroke-width="8" stroke-linecap="round" marker-end="url(#arrowWarm)"/>
      <path class="anim-flow" d="M138 274 L524 218" fill="none" stroke="#f0be49" stroke-width="4.5" stroke-linecap="round"/>
      <g fill="#fffaf0" stroke="#d94f30" stroke-width="2.5">
        <circle cx="220" cy="248" r="8"/><circle cx="294" cy="236" r="8"/><circle cx="366" cy="226" r="8"/>
      </g>''',

    ("soap_bubble", "swirling_iridescent_colors"): '''
      <g filter="url(#paperShadow)">
        <circle cx="300" cy="194" r="144" fill="url(#glassBody)" stroke="#3b6fd8" stroke-width="4"/>
      </g>
      <g class="anim-shimmer" fill="none" stroke-linecap="round" opacity="0.82">
        <path d="M196 158 Q254 96 346 116 T412 184" stroke="#d94f30" stroke-width="14"/>
        <path d="M188 188 Q256 126 350 146 T416 212" stroke="#f0be49" stroke-width="13"/>
        <path d="M196 222 Q264 166 354 186 T404 242" stroke="#3f7d5b" stroke-width="12"/>
        <path d="M214 252 Q278 204 358 224 T392 268" stroke="#3b6fd8" stroke-width="12"/>
      </g>
      <path d="M204 126 Q234 86 286 78" fill="none" stroke="#fffaf0" stroke-width="10" stroke-linecap="round" opacity="0.9"/>
      <circle cx="192" cy="154" r="7" fill="#fffaf0" opacity="0.85"/>''',

    ("bar_magnet", "sticking_to_steel_surface"): '''
      <!-- Steel plate on right -->
      <g filter="url(#paperShadow)">
        <rect x="444" y="64" width="62" height="274" rx="14" fill="url(#metalBody)" stroke="#292620" stroke-width="4"/>
        <!-- Bi-color cardstock bar magnet -->
        <rect x="108" y="148" width="134" height="106" rx="14" fill="#d94f30" stroke="#292620" stroke-width="4"/>
        <rect x="234" y="148" width="134" height="106" rx="14" fill="#294f9f" stroke="#292620" stroke-width="4"/>
      </g>
      <circle cx="152" cy="201" r="10" fill="#fffaf0" opacity="0.85"/>
      <circle cx="324" cy="201" r="10" fill="#fffaf0" opacity="0.85"/>
      <!-- Closed magnetic field loops: right pole -> into steel -> return around to left pole (div B = 0) -->
      <g class="anim-flow" fill="none" stroke="#e09a1e" stroke-width="5" stroke-linecap="round" marker-end="url(#arrowSun)">
        <path d="M442 146 C398 68 174 68 174 146"/>
        <path d="M442 256 C398 334 174 334 174 256"/>
        <path d="M372 201 H438" stroke="#d94f30" stroke-width="7" marker-end="url(#arrowWarm)"/>
      </g>''',

    ("metal_spoon", "warm_handle_in_hot_soup"): '''
      <!-- Steaming terracotta soup bowl on left -->
      <g filter="url(#paperShadow)">
        <path d="M74 198 H326 L300 326 Q200 350 100 326 Z" fill="#fffaf0" stroke="#294f9f" stroke-width="4" stroke-linejoin="round"/>
        <ellipse cx="200" cy="198" rx="126" ry="30" fill="#fffdf8" stroke="#294f9f" stroke-width="4"/>
        <ellipse cx="200" cy="200" rx="106" ry="20" fill="#d94f30"/>
      </g>
      <!-- Metal spoon with continuous thermal gradient along handle -->
      <g filter="url(#cutLift)">
        <path d="M188 198 L492 108" stroke="url(#heatGrad)" stroke-width="22" stroke-linecap="round"/>
        <path d="M188 198 L492 108" stroke="#292620" stroke-width="3" fill="none"/>
        <circle cx="496" cy="107" r="14" fill="#cde3f2" stroke="#294f9f" stroke-width="3"/>
      </g>
      <!-- Heat conduction pulses traveling up the metal shaft -->
      <path class="anim-flow" d="M226 186 L464 116" fill="none" stroke="#fffaf0" stroke-width="5" stroke-linecap="round" marker-end="url(#arrowWarm)"/>
      <g class="anim-rise" fill="none" stroke="#f0be49" stroke-width="5" stroke-linecap="round">
        <path d="M148 158 Q138 128 154 102"/><path d="M204 148 Q216 118 200 92"/>
      </g>''',

    ("induction_cooktop", "boiling_pan_on_cool_glass"): '''
      <!-- Side cross-section: cool blue ceramic glass + copper coil below + glowing hot iron pan above! -->
      <g filter="url(#paperShadow)">
        <rect x="64" y="248" width="472" height="94" rx="18" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4"/>
        <rect x="64" y="232" width="472" height="24" rx="8" fill="#cde3f2" stroke="#3b6fd8" stroke-width="3.5"/>
      </g>
      <!-- Copper induction coil underneath cool glass -->
      <g fill="none" stroke="#d94f30" stroke-width="9" stroke-linecap="round">
        <ellipse cx="300" cy="296" rx="116" ry="18"/>
        <ellipse cx="300" cy="296" rx="74" ry="11" stroke="#f0be49" stroke-width="6"/>
      </g>
      <!-- Dark iron pan sitting on top with glowing hot base -->
      <g filter="url(#paperShadow)">
        <path d="M178 108 H422 L410 226 Q408 234 394 234 H206 Q192 234 190 226 Z" fill="#45413b" stroke="#292620" stroke-width="4"/>
        <path d="M192 146 H408 L402 218 H198 Z" fill="url(#waterFill)"/>
        <rect x="192" y="216" width="216" height="16" rx="6" fill="#d94f30" class="anim-warm"/>
      </g>
      <!-- Closed magnetic field loops: UP through center into pan base, returning DOWN outside (div B = 0) -->
      <g class="anim-flow" fill="none" stroke="#f0be49" stroke-width="5" stroke-linecap="round" marker-end="url(#arrowSun)">
        <path d="M222 198 C184 202 184 246 214 294"/>
        <path d="M378 198 C416 202 416 246 386 294"/>
        <path d="M300 284 V212"/>
      </g>''',

    ("flashlight", "straight_beam_in_dust"): '''
      <!-- Diverging golden cone of light blocked by an upright cut-paper book -->
      <polygon points="204,178 562,58 562,154 366,186 366,340 204,246" fill="#f0be49" opacity="0.28"/>
      <!-- Crisp dark geometric shadow cast straight behind the opaque book -->
      <polygon points="396,182 562,154 562,342 396,342" fill="#292620" opacity="0.56"/>
      <!-- Straight light rays: upper rays skim past the book, lower rays stop at its front cover -->
      <g class="anim-flow" fill="none" stroke="#e09a1e" stroke-width="4.5" stroke-linecap="round" marker-end="url(#arrowSun)">
        <path d="M214 188 L544 82"/>
        <path d="M214 202 L546 142"/>
        <path d="M214 220 L354 226"/>
        <path d="M214 236 L354 282"/>
      </g>
      <!-- Illuminated floating dust motes strictly inside the lit beam (none in shadow!) -->
      <g class="anim-bob" fill="#fffaf0" stroke="#e09a1e" stroke-width="2">
        <circle cx="272" cy="196" r="5"/><circle cx="318" cy="242" r="6"/><circle cx="332" cy="176" r="4.5"/>
        <circle cx="436" cy="128" r="5.5"/><circle cx="502" cy="112" r="6"/><circle cx="478" cy="148" r="4"/>
      </g>
      <!-- Opaque vertical cut-paper hardcover book standing inside the beam -->
      <g filter="url(#paperShadow)">
        <rect x="364" y="184" width="38" height="158" rx="7" fill="#d94f30" stroke="#992f1a" stroke-width="3.5"/>
        <rect x="386" y="190" width="12" height="146" rx="3" fill="#fffaf0" stroke="#c9b492" stroke-width="1.5"/>
        <path d="M372 210 H382 M372 224 H382 M372 308 H382" stroke="#f0be49" stroke-width="3" stroke-linecap="round"/>
      </g>
      <!-- Matte cobalt & cream flashlight body -->
      <g filter="url(#paperShadow)">
        <path d="M62 178 H166 L206 158 V266 L166 246 H62 Q48 246 48 232 V192 Q48 178 62 178 Z" fill="#294f9f" stroke="#1b3773" stroke-width="4" stroke-linejoin="round"/>
        <rect x="198" y="158" width="14" height="108" rx="6" fill="#f0be49"/>
        <rect x="104" y="170" width="28" height="12" rx="5" fill="#d94f30"/>
      </g>''',

    ("suction_cup", "sticking_firmly_to_window"): '''
      <!-- Vertical icy-blue glass window pane on right -->
      <g filter="url(#paperShadow)">
        <rect x="394" y="38" width="54" height="320" rx="12" fill="url(#glassBody)" stroke="#294f9f" stroke-width="4"/>
      </g>
      <!-- Compressed coral suction cup with empty evacuated pocket -->
      <g filter="url(#cutLift)">
        <path d="M394 112 Q274 116 258 200 Q274 284 394 288 Z" fill="#d94f30" stroke="#992f1a" stroke-width="4"/>
        <path d="M390 144 Q314 150 306 200 Q314 250 390 256 Z" fill="#fffaf0" opacity="0.9"/>
        <rect x="196" y="180" width="66" height="40" rx="12" fill="#d94f30" stroke="#992f1a" stroke-width="3.5"/>
      </g>
      <!-- Bold outside atmospheric cobalt arrows pushing cup onto glass -->
      <g class="anim-flow" fill="none" stroke="#294f9f" stroke-width="7.5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M126 112 L254 146"/>
        <path d="M98 200 H184"/>
        <path d="M126 288 L254 254"/>
      </g>''',

    ("airplane", "wings_generating_lift"): '''
      <!-- Clean Atelier airfoil cross-section in flight with true downward airflow deflection (downwash) -->
      <g class="anim-flow-fast" fill="none" stroke="#3b6fd8" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M56 176 Q178 106 334 134 T544 226"/>
        <path d="M56 138 Q186 78 342 104 T544 190" opacity="0.72"/>
        <path d="M56 246 Q228 260 384 254 T544 282" stroke="#5a94cf"/>
      </g>
      <g class="anim-bob" filter="url(#paperShadow)">
        <path d="M158 214 Q174 152 308 158 Q402 164 468 208 Q366 226 232 224 Q168 224 158 214 Z" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4.5" stroke-linejoin="round"/>
        <!-- Big warm coral Lift arrow -->
        <path d="M294 144 V54" fill="none" stroke="#d94f30" stroke-width="10" stroke-linecap="round" marker-end="url(#arrowWarm)"/>
      </g>''',

    ("hot_air_balloon", "inflated_rising_envelope"): '''
      <g class="anim-bob" filter="url(#paperShadow)">
        <!-- Striped Atelier cardstock balloon -->
        <path d="M300 44 Q426 44 442 158 Q450 232 348 266 L336 296 H264 L252 266 Q150 232 158 158 Q174 44 300 44 Z" fill="#d94f30" stroke="#292620" stroke-width="4"/>
        <path d="M238 56 Q216 158 264 266 H336 Q384 158 362 56 Q300 36 238 56 Z" fill="#f0be49"/>
        <path d="M276 48 Q266 158 286 266 H314 Q334 158 324 48 Z" fill="#fffaf0"/>
        <!-- Wicker basket -->
        <rect x="272" y="318" width="56" height="36" rx="8" fill="#c98e46" stroke="#292620" stroke-width="3.5"/>
        <line x1="276" y1="296" x2="280" y2="318" stroke="#292620" stroke-width="3"/>
        <line x1="324" y1="296" x2="320" y2="318" stroke="#292620" stroke-width="3"/>
        <!-- Warm burner flame -->
        <path class="anim-warm" d="M300 264 Q316 286 300 304 Q284 286 300 264 Z" fill="#f0be49" stroke="#d94f30" stroke-width="3"/>
      </g>
      <g class="anim-rise" fill="none" stroke="#d94f30" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowWarm)">
        <path d="M300 232 V128"/>
      </g>''',

    ("glass_prism", "rainbow_band_on_wall"): '''
      <!-- Incoming white/gold beam bending DOWNWARD toward the prism base (red least bent, blue most bent!) -->
      <path class="anim-flow" d="M48 226 L228 182" fill="none" stroke="#f0be49" stroke-width="10" stroke-linecap="round"/>
      <!-- Internal refracted fan inside glass -->
      <g fill="none" stroke-width="5" opacity="0.82">
        <path d="M228 182 L360 190" stroke="#d94f30"/>
        <path d="M228 182 L364 198" stroke="#f0be49"/>
        <path d="M228 182 L368 206" stroke="#3f7d5b"/>
        <path d="M228 182 L372 214" stroke="#3b6fd8"/>
      </g>
      <!-- Dispersed cut-paper rainbow fan bending further downward exiting right face -->
      <g class="anim-flow" fill="none" stroke-linecap="round">
        <path d="M360 190 L544 218" stroke="#d94f30" stroke-width="8"/>
        <path d="M364 198 L544 248" stroke="#f0be49" stroke-width="8"/>
        <path d="M368 206 L544 278" stroke="#3f7d5b" stroke-width="8"/>
        <path d="M372 214 L544 308" stroke="#3b6fd8" stroke-width="8"/>
      </g>
      <g filter="url(#paperShadow)">
        <path d="M168 326 L286 76 Q298 54 312 76 L432 326 Q442 342 418 342 H182 Q158 342 168 326 Z" fill="url(#glassBody)" stroke="#294f9f" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M298 86 L246 318" stroke="#eef7fc" stroke-width="6" stroke-linecap="round" opacity="0.7"/>
      </g>''',

    ("compact_disc", "rainbow_diffraction_sheen"): '''
      <g filter="url(#paperShadow)">
        <circle cx="300" cy="196" r="146" fill="#eef4fa" stroke="#294f9f" stroke-width="4"/>
      </g>
      <!-- Rainbow diffraction wedges across disc surface -->
      <g class="anim-shimmer" opacity="0.82">
        <path d="M300 196 L412 104 A144 144 0 0 1 440 162 Z" fill="#d94f30"/>
        <path d="M300 196 L440 162 A144 144 0 0 1 436 226 Z" fill="#f0be49"/>
        <path d="M300 196 L436 226 A144 144 0 0 1 394 298 Z" fill="#3f7d5b"/>
        <path d="M300 196 L186 286 A144 144 0 0 1 160 226 Z" fill="#3b6fd8"/>
        <path d="M300 196 L160 226 A144 144 0 0 1 174 144 Z" fill="#f0be49"/>
      </g>
      <circle cx="300" cy="196" r="102" fill="none" stroke="#fffaf0" stroke-width="2" stroke-dasharray="6 6" opacity="0.7"/>
      <circle cx="300" cy="196" r="46" fill="#fbf3e3" stroke="#294f9f" stroke-width="3.5"/>
      <circle cx="300" cy="196" r="22" fill="#efe2cb"/>''',

    ("radiator", "rising_warm_air_curtain"): '''
      <g filter="url(#paperShadow)">
        <rect x="114" y="138" width="372" height="202" rx="18" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4"/>
      </g>
      <g fill="#f5ede0" stroke="#d94f30" stroke-width="3.5">
        <rect x="142" y="156" width="34" height="166" rx="10"/>
        <rect x="196" y="156" width="34" height="166" rx="10"/>
        <rect x="250" y="156" width="34" height="166" rx="10"/>
        <rect x="304" y="156" width="34" height="166" rx="10"/>
        <rect x="358" y="156" width="34" height="166" rx="10"/>
        <rect x="412" y="156" width="34" height="166" rx="10"/>
      </g>
      <!-- Rising warm coral air currents above radiator -->
      <g class="anim-rise" fill="none" stroke-linecap="round" filter="url(#cutLift)">
        <path d="M188 128 Q174 96 192 66 T188 32" stroke="#d94f30" stroke-width="7" marker-end="url(#arrowWarm)"/>
        <path d="M300 124 Q316 92 296 62 T302 28" stroke="#e09a1e" stroke-width="7" marker-end="url(#arrowSun)"/>
        <path d="M412 128 Q398 96 416 66 T412 32" stroke="#d94f30" stroke-width="7" marker-end="url(#arrowWarm)"/>
      </g>''',

    ("aerosol_can", "cold_can_while_spraying"): '''
      <!-- Frosty cold halo around metal aerosol can -->
      <circle cx="242" cy="236" r="118" fill="#cde3f2" opacity="0.65"/>
      <g filter="url(#paperShadow)">
        <rect x="184" y="138" width="116" height="214" rx="20" fill="url(#metalBody)" stroke="#294f9f" stroke-width="4"/>
        <path d="M196 138 Q242 96 288 138 Z" fill="#dcecf8" stroke="#294f9f" stroke-width="4" stroke-linejoin="round"/>
        <rect x="226" y="88" width="32" height="28" rx="6" fill="#294f9f"/>
      </g>
      <!-- Liquid propellant evaporating inside can (absorbing heat -> icy blue!) -->
      <rect x="196" y="244" width="92" height="94" rx="10" fill="url(#waterFill)"/>
      <g class="anim-rise" fill="#eef7fc" stroke="#294f9f" stroke-width="2">
        <circle cx="222" cy="264" r="6"/><circle cx="252" cy="248" r="7"/><circle cx="236" cy="222" r="5"/>
      </g>
      <!-- Frost sparkles on outer can wall -->
      <g stroke="#294f9f" stroke-width="3" stroke-linecap="round">
        <path d="M158 210 V226 M150 218 H166"/>
        <path d="M164 280 V294 M157 287 H171"/>
        <path d="M322 252 V268 M314 260 H330"/>
      </g>
      <!-- Expanding gas spray jet shooting right from nozzle -->
      <polygon points="260,96 520,42 520,162 260,110" fill="#96c3f0" opacity="0.34"/>
      <g class="anim-flow-fast" fill="none" stroke="#3b6fd8" stroke-width="5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M266 100 L492 64"/>
        <path d="M266 104 L506 104"/>
        <path d="M266 108 L492 144"/>
      </g>''',

    ("drinking_straw", "liquid_rising_when_sipping"): '''
      <g filter="url(#paperShadow)">
        <path d="M180 126 H420 L398 338 Q395 356 372 356 H228 Q205 356 202 338 Z" fill="url(#glassBody)" stroke="#294f9f" stroke-width="4" stroke-linejoin="round"/>
      </g>
      <!-- Liquid inside glass -->
      <path d="M192 214 H408 L398 338 Q395 354 372 354 H228 Q205 354 202 338 Z" fill="url(#waterFill)"/>
      <ellipse cx="300" cy="214" rx="107" ry="11" fill="#cde3f2" stroke="#3b6fd8" stroke-width="2.5"/>
      <!-- Straw with rising liquid column inside -->
      <g filter="url(#cutLift)">
        <rect x="284" y="42" width="24" height="278" rx="10" fill="#fffaf0" stroke="#294f9f" stroke-width="3.5"/>
        <rect x="288" y="106" width="16" height="210" rx="6" fill="#d94f30"/>
      </g>
      <!-- Atmospheric pressure arrows pushing DOWN onto glass surface -->
      <g class="anim-flow" fill="none" stroke="#294f9f" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M228 112 V198"/>
        <path d="M368 112 V198"/>
      </g>
      <!-- Upward liquid rise arrow inside/beside straw -->
      <path class="anim-rise" d="M332 184 V78" fill="none" stroke="#d94f30" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowWarm)"/>''',

    ("kite", "rising_in_wind"): '''
      <!-- Incoming blue wind streamlines from left deflected DOWNWARD behind tilted kite -->
      <g class="anim-flow-fast" fill="none" stroke="#3b6fd8" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M46 130 Q196 124 282 152 Q368 182 536 272"/>
        <path d="M46 176 Q204 172 296 204 Q388 238 532 316"/>
        <path d="M46 222 Q196 222 294 252 Q382 280 502 336" stroke="#5a94cf"/>
      </g>
      <!-- Taut diagonal kite string pulling down-left to wooden spool anchor -->
      <line x1="322" y1="158" x2="104" y2="334" stroke="#292620" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="278" y1="100" x2="322" y2="158" stroke="#292620" stroke-width="2.5"/>
      <line x1="296" y1="192" x2="322" y2="158" stroke="#292620" stroke-width="2.5"/>
      <g filter="url(#cutLift)">
        <rect x="82" y="318" width="44" height="32" rx="8" fill="#c98e46" stroke="#292620" stroke-width="3"/>
        <line x1="92" y1="324" x2="92" y2="344" stroke="#fffaf0" stroke-width="4" stroke-linecap="round"/>
        <line x1="104" y1="324" x2="104" y2="344" stroke="#fffaf0" stroke-width="4" stroke-linecap="round"/>
        <line x1="116" y1="324" x2="116" y2="344" stroke="#fffaf0" stroke-width="4" stroke-linecap="round"/>
      </g>
      <!-- Tilted cut-paper diamond kite facing wind at positive angle of attack + coral Lift arrow -->
      <g class="anim-bob" filter="url(#paperShadow)">
        <!-- Flowing tail with little cut-paper bows -->
        <path d="M436 218 Q472 238 498 228 T552 246" fill="none" stroke="#292620" stroke-width="3" stroke-linecap="round"/>
        <polygon points="476,226 488,236 476,240 488,224" fill="#f0be49" stroke="#9e6f14" stroke-width="1.5"/>
        <polygon points="518,228 530,240 516,242 530,226" fill="#d94f30" stroke="#992f1a" stroke-width="1.5"/>
        <!-- Four-panel cut-paper diamond kite -->
        <polygon points="276,98 394,108 340,146" fill="#d94f30"/>
        <polygon points="276,98 340,146 296,192" fill="#f0be49"/>
        <polygon points="394,108 436,218 340,146" fill="#fffaf0"/>
        <polygon points="296,192 340,146 436,218" fill="#d94f30"/>
        <polygon points="276,98 394,108 436,218 296,192" fill="none" stroke="#292620" stroke-width="4" stroke-linejoin="round"/>
        <line x1="276" y1="98" x2="436" y2="218" stroke="#292620" stroke-width="2.5"/>
        <line x1="394" y1="108" x2="296" y2="192" stroke="#292620" stroke-width="2.5"/>
        <!-- Bold warm coral upward lift arrow -->
        <path d="M352 106 V36" fill="none" stroke="#d94f30" stroke-width="10" stroke-linecap="round" marker-end="url(#arrowWarm)"/>
      </g>''',

    ("party_balloon", "inflated_springy_wall"): '''
      <!-- Curly ribbon string below knot -->
      <path d="M300 326 Q286 346 306 364 Q318 376 298 390" fill="none" stroke="#294f9f" stroke-width="3.5" stroke-linecap="round"/>
      <!-- Plump coral cut-paper balloon shell -->
      <g filter="url(#paperShadow)">
        <path d="M300 36 Q424 36 444 152 Q458 242 356 296 L314 316 L326 328 H274 L286 316 L244 296 Q142 242 156 152 Q176 36 300 36 Z" fill="#d94f30" stroke="#992f1a" stroke-width="4" stroke-linejoin="round"/>
      </g>
      <!-- Translucent cutaway showing pressurized interior cavity -->
      <path d="M300 62 Q396 62 414 154 Q426 226 340 272 Q300 292 260 272 Q174 226 186 154 Q204 62 300 62 Z" fill="#fffaf0" opacity="0.88" stroke="#992f1a" stroke-width="2.5" stroke-dasharray="7 5"/>
      <!-- Stretched elastic wall highlight arcs -->
      <path d="M180 112 Q196 76 238 62" fill="none" stroke="#fffaf0" stroke-width="7" stroke-linecap="round" opacity="0.65"/>
      <path d="M138 148 Q132 184 146 218 M462 148 Q468 184 454 218" fill="none" stroke="#d94f30" stroke-width="4" stroke-linecap="round" opacity="0.5"/>
      <!-- Outward radial pressure arrows pushing on the stretched wall -->
      <g class="anim-flow" fill="none" stroke="#e09a1e" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowSun)">
        <path d="M300 114 V68"/>
        <path d="M242 154 L194 138"/>
        <path d="M358 154 L406 138"/>
        <path d="M244 212 L198 228"/>
        <path d="M356 212 L402 228"/>
        <path d="M300 232 V276"/>
      </g>
      <!-- Lively bouncing golden air particles inside the cutaway -->
      <g class="anim-bob" fill="#f0be49" stroke="#9e6f14" stroke-width="2.2" filter="url(#cutLift)">
        <circle cx="268" cy="124" r="9"/><circle cx="334" cy="118" r="8"/><circle cx="300" cy="168" r="10"/>
        <circle cx="242" cy="184" r="8.5"/><circle cx="360" cy="186" r="9"/><circle cx="272" cy="236" r="8"/>
        <circle cx="332" cy="232" r="8.5"/><circle cx="300" cy="206" r="7"/>
      </g>''',

    ("sink", "draining_water_and_p_trap"): '''
      <!-- Faucet pouring water into cutaway ceramic sink basin -->
      <g filter="url(#cutLift)">
        <path d="M132 104 V64 Q132 42 162 42 H198 Q220 42 220 64 V78" fill="none" stroke="#5a6575" stroke-width="14" stroke-linecap="round"/>
        <path d="M132 104 V64 Q132 42 162 42 H198 Q220 42 220 64 V78" fill="none" stroke="#d8d1c5" stroke-width="7" stroke-linecap="round"/>
      </g>
      <path class="anim-flow-fast" d="M220 84 Q226 116 238 144" fill="none" stroke="#3b6fd8" stroke-width="7" stroke-linecap="round"/>
      <!-- Cutaway sink basin -->
      <g filter="url(#paperShadow)">
        <path d="M84 102 H414 V120 H390 L372 154 Q366 168 346 168 H152 Q132 168 126 154 L108 120 H84 Z" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4" stroke-linejoin="round"/>
      </g>
      <!-- Water pooling slightly in basin toward drain -->
      <path d="M132 136 Q238 144 366 136 L358 156 Q354 162 342 162 H156 Q144 162 140 156 Z" fill="url(#waterFill)"/>
      <!-- Cutaway U-shaped P-trap pipe leading to right sewer outlet -->
      <g filter="url(#paperShadow)">
        <path d="M242 168 V276 A60 60 0 0 0 362 276 V236 Q362 214 388 214 H534" fill="none" stroke="#292620" stroke-width="50" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M242 168 V276 A60 60 0 0 0 362 276 V236 Q362 214 388 214 H534" fill="none" stroke="#f2ede4" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <!-- Visible blue WATER SEAL (garde d'eau) completely filling the U-bend! -->
      <path d="M242 232 V276 A60 60 0 0 0 362 276 V232" fill="none" stroke="#5a94cf" stroke-width="38" stroke-linecap="butt"/>
      <path d="M242 232 V276 A60 60 0 0 0 362 276 V232" fill="none" stroke="#96c3f0" stroke-width="20" stroke-linecap="butt" opacity="0.6"/>
      <line x1="223" y1="232" x2="261" y2="232" stroke="#294f9f" stroke-width="3"/>
      <line x1="343" y1="232" x2="381" y2="232" stroke="#294f9f" stroke-width="3"/>
      <!-- Draining flow arrow going down into left arm -->
      <path class="anim-flow-fast" d="M242 174 V264" fill="none" stroke="#294f9f" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowCold)"/>
      <!-- Wavy greenish-gray sewer gas wisps entering from right & BLOCKED at the water seal -->
      <g class="anim-bob" fill="none" stroke="#5f7f68" stroke-width="4.5" stroke-linecap="round">
        <path d="M524 204 Q492 194 460 206 T398 206"/>
        <path d="M518 220 Q486 230 454 218 T396 222"/>
      </g>
      <!-- Crisp blocked-barrier highlight where gas cannot cross the blue water seal -->
      <path d="M388 198 Q376 214 388 230" fill="none" stroke="#d94f30" stroke-width="4.5" stroke-linecap="round"/>
      <g fill="#6d8f76" opacity="0.82" class="anim-bob">
        <circle cx="436" cy="212" r="5"/><circle cx="484" cy="204" r="4.5"/><circle cx="512" cy="218" r="5"/>
      </g>''',

    ("wireless_charger", "contactless_battery_charging"): '''
      <!-- Sleek charging pad below with power cord stub -->
      <path d="M52 302 H122" fill="none" stroke="#292620" stroke-width="10" stroke-linecap="round"/>
      <g filter="url(#paperShadow)">
        <rect x="116" y="252" width="368" height="76" rx="26" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4"/>
        <rect x="148" y="268" width="304" height="44" rx="14" fill="#efe2cb" stroke="#c9b492" stroke-width="2"/>
      </g>
      <!-- Copper primary coil inside charging pad -->
      <g fill="none" stroke-linecap="round">
        <ellipse cx="300" cy="290" rx="108" ry="15" stroke="#d94f30" stroke-width="7"/>
        <ellipse cx="300" cy="290" rx="70" ry="10" stroke="#e09a1e" stroke-width="5.5"/>
        <ellipse cx="300" cy="290" rx="34" ry="5" stroke="#d94f30" stroke-width="4"/>
      </g>
      <!-- Smartphone resting just above pad across visible air gap -->
      <g filter="url(#paperShadow)">
        <rect x="150" y="68" width="300" height="154" rx="22" fill="#292620" stroke="#181613" stroke-width="4"/>
        <rect x="166" y="82" width="268" height="126" rx="14" fill="#eef4fa" stroke="#3b6fd8" stroke-width="2.5"/>
      </g>
      <!-- Internal secondary copper coil in lower half of phone -->
      <g fill="none" stroke-linecap="round">
        <ellipse cx="300" cy="182" rx="92" ry="13" stroke="#d94f30" stroke-width="6"/>
        <ellipse cx="300" cy="182" rx="56" ry="8" stroke="#e09a1e" stroke-width="4.5"/>
      </g>
      <!-- Glowing green charging battery bar & lightning bolt in upper display -->
      <g filter="url(#cutLift)">
        <rect x="218" y="98" width="154" height="52" rx="10" fill="#fffaf0" stroke="#292620" stroke-width="3.5"/>
        <rect x="372" y="113" width="12" height="22" rx="4" fill="#292620"/>
        <rect x="226" y="106" width="30" height="36" rx="5" fill="#3f7d5b"/>
        <rect x="262" y="106" width="30" height="36" rx="5" fill="#3f7d5b"/>
        <rect x="298" y="106" width="30" height="36" rx="5" fill="#5aa47a" class="anim-warm"/>
        <polygon points="350,104 334,126 346,126 338,144 362,120 350,120" fill="#f0be49" stroke="#9e6f14" stroke-width="1.5"/>
      </g>
      <!-- Closed pulsing golden magnetic field loops linking primary & secondary coils (div B = 0) -->
      <g class="anim-flow" fill="none" stroke="#e09a1e" stroke-width="5" stroke-linecap="round" marker-end="url(#arrowSun)">
        <path d="M214 184 C162 198 162 272 214 288"/>
        <path d="M386 184 C438 198 438 272 386 288"/>
        <path d="M244 192 C210 210 210 264 244 282" opacity="0.82"/>
        <path d="M356 192 C390 210 390 264 356 282" opacity="0.82"/>
        <path d="M300 278 V192" stroke="#d94f30" stroke-width="6.5" marker-end="url(#arrowWarm)"/>
      </g>''',

    ("radio_antenna", "wireless_signal_through_wall"): '''
      <!-- Interior plaster & wood-stud wall cross-section in center -->
      <g filter="url(#paperShadow)">
        <rect x="268" y="42" width="64" height="304" rx="10" fill="#efe2cb" stroke="#8a7355" stroke-width="4"/>
        <rect x="282" y="46" width="36" height="296" fill="#e2cfb0"/>
        <!-- Wooden studs inside wall cutaway -->
        <rect x="286" y="74" width="28" height="46" rx="4" fill="#c98e46" stroke="#8a5a20" stroke-width="2.5"/>
        <rect x="286" y="256" width="28" height="46" rx="4" fill="#c98e46" stroke="#8a5a20" stroke-width="2.5"/>
      </g>
      <!-- Wi-Fi router with upright antenna on left -->
      <g filter="url(#paperShadow)">
        <line x1="122" y1="248" x2="122" y2="122" stroke="#292620" stroke-width="9" stroke-linecap="round"/>
        <circle cx="122" cy="118" r="9" fill="#f0be49" stroke="#292620" stroke-width="3"/>
        <rect x="56" y="246" width="136" height="72" rx="16" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4"/>
      </g>
      <circle cx="92" cy="282" r="6" fill="#3f7d5b"/>
      <circle cx="116" cy="282" r="6" fill="#3b6fd8"/>
      <circle cx="140" cy="282" r="6" fill="#f0be49"/>
      <!-- Receiving smartphone on right -->
      <g filter="url(#paperShadow)">
        <rect x="446" y="114" width="96" height="176" rx="18" fill="#292620" stroke="#181613" stroke-width="4"/>
        <rect x="458" y="130" width="72" height="142" rx="10" fill="#eef4fa" stroke="#3b6fd8" stroke-width="2"/>
      </g>
      <!-- Wi-Fi signal icon lighting up on receiving phone screen -->
      <g fill="none" stroke="#3b6fd8" stroke-width="4.5" stroke-linecap="round" class="anim-warm">
        <path d="M474 188 Q494 170 514 188"/>
        <path d="M482 200 Q494 188 506 200"/>
      </g>
      <circle cx="494" cy="212" r="5" fill="#3f7d5b"/>
      <!-- Long golden-blue radio waves passing CLEANLY through the wall from antenna to phone -->
      <g class="anim-flow" fill="none" stroke-linecap="round">
        <path d="M138 136 Q182 88 226 136 T314 136 T402 136 L438 148" stroke="#e09a1e" stroke-width="6.5" marker-end="url(#arrowSun)"/>
        <path d="M138 186 Q182 234 226 186 T314 186 T402 186 L438 186" stroke="#3b6fd8" stroke-width="6" marker-end="url(#arrowCold)"/>
      </g>
      <!-- Expanding wavefront arcs centered on antenna crossing straight through the wall -->
      <g fill="none" stroke="#f0be49" stroke-width="3" opacity="0.6" stroke-dasharray="8 7">
        <path d="M168 88 A72 72 0 0 1 168 202"/>
        <path d="M236 66 A144 144 0 0 1 236 248"/>
        <path d="M358 66 A256 256 0 0 1 358 264" stroke="#3b6fd8"/>
      </g>''',

    ("cast_iron_pan", "hot_handle_on_stove"): '''
      <!-- Glowing gas burner flames under skillet on the left -->
      <g class="anim-warm">
        <path d="M100 332 Q118 296 136 332 Q158 290 180 332 Q204 288 228 332 Q250 292 272 332 Q286 300 300 332 Z" fill="#d94f30"/>
        <path d="M126 332 Q152 306 178 332 Q204 302 230 332 Q256 306 278 332 Z" fill="#f0be49"/>
      </g>
      <!-- Heavy dark cast-iron skillet body on left -->
      <g filter="url(#paperShadow)">
        <path d="M62 178 H344 L318 298 Q312 316 286 316 H120 Q94 316 88 298 Z" fill="#3f3b36" stroke="#292620" stroke-width="4.5" stroke-linejoin="round"/>
        <ellipse cx="203" cy="178" rx="141" ry="20" fill="#524d47" stroke="#292620" stroke-width="4"/>
        <ellipse cx="203" cy="180" rx="118" ry="12" fill="#d94f30" opacity="0.72" class="anim-warm"/>
        <!-- Hot bottom glow along skillet base -->
        <rect x="106" y="294" width="194" height="16" rx="7" fill="#d94f30" class="anim-warm"/>
      </g>
      <!-- Long metal handle painted with continuous thermal gradient (hot left -> cooler right) -->
      <g filter="url(#cutLift)">
        <path d="M328 206 L544 168 Q562 165 564 182 Q566 198 548 201 L330 232 Z" fill="url(#heatGrad)" stroke="#292620" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="536" cy="186" r="8" fill="#fbf3e3" stroke="#292620" stroke-width="3"/>
      </g>
      <!-- Animated warm heat-conduction pulses flowing rightward along the metal handle -->
      <path class="anim-flow" d="M338 218 L516 188" fill="none" stroke="#fffaf0" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowWarm)"/>
      <!-- Rising heat shimmer waves above skillet and hot handle base -->
      <g class="anim-rise" fill="none" stroke-width="5" stroke-linecap="round">
        <path d="M148 148 Q136 116 152 86" stroke="#d94f30"/>
        <path d="M210 142 Q224 110 206 78" stroke="#f0be49"/>
        <path d="M272 148 Q260 116 276 86" stroke="#d94f30"/>
        <path d="M378 182 Q370 156 384 134" stroke="#e09a1e"/>
        <path d="M438 172 Q432 150 444 132" stroke="#f0be49" opacity="0.78"/>
      </g>''',

    ("tv_screen", "darkening_through_polarized_glasses"): '''
      <!-- Glowing bright LCD TV screen in background -->
      <g filter="url(#paperShadow)">
        <path d="M254 294 L236 334 M346 294 L364 334 M192 336 H408" fill="none" stroke="#292620" stroke-width="10" stroke-linecap="round"/>
        <rect x="64" y="48" width="472" height="248" rx="22" fill="#292620" stroke="#181613" stroke-width="4"/>
        <rect x="82" y="66" width="436" height="212" rx="12" fill="#fffaf0" stroke="#3b6fd8" stroke-width="2.5"/>
      </g>
      <!-- Bright vertical polarized light stripes emitted by LCD screen -->
      <g class="anim-flow" fill="none" stroke="#f0be49" stroke-width="5.5" stroke-linecap="round">
        <path d="M116 80 V264"/><path d="M150 80 V264"/><path d="M184 80 V264"/>
        <path d="M218 80 V264"/><path d="M252 80 V264"/><path d="M286 80 V264"/>
        <path d="M320 80 V264"/><path d="M354 80 V264"/><path d="M388 80 V264"/>
        <path d="M422 80 V264"/><path d="M456 80 V264"/><path d="M490 80 V264"/>
      </g>
      <!-- Curved rotation indicator arrow comparing 0-deg aligned lens vs 90-deg crossed lens -->
      <path d="M276 116 Q300 94 324 116" fill="none" stroke="#d94f30" stroke-width="5" stroke-linecap="round" marker-end="url(#arrowWarm)"/>
      <!-- LEFT polarized lens: ALIGNED vertically (light passes brightly!) -->
      <g filter="url(#paperShadow)">
        <rect x="118" y="132" width="144" height="104" rx="26" fill="#fffaf0" fill-opacity="0.72" stroke="#292620" stroke-width="9"/>
        <path d="M84 156 L118 164" stroke="#292620" stroke-width="9" stroke-linecap="round"/>
      </g>
      <!-- Vertical transmission slits inside aligned left lens -->
      <g stroke="#e09a1e" stroke-width="3.5" stroke-linecap="round" opacity="0.88">
        <path d="M148 148 V220"/><path d="M174 148 V220"/><path d="M200 148 V220"/><path d="M226 148 V220"/>
      </g>
      <!-- RIGHT polarized lens: ROTATED 90 deg (horizontal slits block vertical light -> DARK!) -->
      <g filter="url(#paperShadow)">
        <rect x="362" y="112" width="104" height="144" rx="26" fill="#1b2230" fill-opacity="0.94" stroke="#292620" stroke-width="9"/>
        <path d="M466 158 L500 146" stroke="#292620" stroke-width="9" stroke-linecap="round"/>
      </g>
      <!-- Horizontal transmission slits inside crossed right lens -->
      <g stroke="#5a94cf" stroke-width="3" stroke-linecap="round" opacity="0.55">
        <path d="M380 144 H448"/><path d="M380 170 H448"/><path d="M380 196 H448"/><path d="M380 222 H448"/>
      </g>''',

    ("laptop_screen", "polarized_backlight_display"): '''
      <!-- Exploded 4-layer cut-paper LCD sandwich: Backlight -> Vertical Polarizer -> Twisted LC -> Horizontal Exit Polarizer -->
      <!-- Layer 1: Bright cream-gold backlight plate on left -->
      <g filter="url(#paperShadow)">
        <polygon points="56,114 114,82 114,296 56,328" fill="#fffaf0" stroke="#e09a1e" stroke-width="4" stroke-linejoin="round"/>
        <polygon points="66,124 104,102 104,284 66,306" fill="#f0be49" opacity="0.5" class="anim-warm"/>
      </g>
      <!-- Unpolarized rays leaving backlight -->
      <path class="anim-flow" d="M114 196 H172" fill="none" stroke="#e09a1e" stroke-width="5.5" stroke-linecap="round"/>
      <!-- Layer 2: Vertical polarizer grille -->
      <g filter="url(#paperShadow)">
        <polygon points="172,114 230,82 230,296 172,328" fill="url(#glassBody)" stroke="#294f9f" stroke-width="4" stroke-linejoin="round"/>
      </g>
      <g stroke="#294f9f" stroke-width="3.5" stroke-linecap="round">
        <line x1="186" y1="120" x2="186" y2="306"/>
        <line x1="201" y1="112" x2="201" y2="298"/>
        <line x1="216" y1="104" x2="216" y2="290"/>
      </g>
      <!-- Vertically polarized wave leaving Layer 2 -->
      <path class="anim-flow" d="M230 196 Q244 154 258 196 T286 196" fill="none" stroke="#d94f30" stroke-width="5.5" stroke-linecap="round"/>
      <!-- Layer 3: Twisted liquid-crystal pixel cells rotating polarization 90 deg -->
      <g filter="url(#paperShadow)">
        <polygon points="286,114 352,82 352,296 286,328" fill="#dcecf8" stroke="#3b6fd8" stroke-width="4" stroke-linejoin="round"/>
      </g>
      <!-- Twisted helical LC rods gradually rotating from vertical -> 45 deg -> horizontal -->
      <g stroke="#d94f30" stroke-width="5" stroke-linecap="round" class="anim-shimmer">
        <line x1="302" y1="158" x2="302" y2="192"/>
        <line x1="312" y1="184" x2="328" y2="206"/>
        <line x1="322" y1="218" x2="344" y2="218"/>
        <line x1="302" y1="242" x2="302" y2="274"/>
        <line x1="312" y1="262" x2="332" y2="278"/>
        <line x1="320" y1="128" x2="342" y2="128"/>
      </g>
      <!-- Horizontally rotated wave emerging from Layer 3 -->
      <path class="anim-flow" d="M352 196 Q368 184 384 196 T412 196" fill="none" stroke="#3b6fd8" stroke-width="5.5" stroke-linecap="round"/>
      <!-- Layer 4: Horizontal exit polarizer grille -->
      <g filter="url(#paperShadow)">
        <polygon points="412,114 470,82 470,296 412,328" fill="url(#glassBody)" stroke="#294f9f" stroke-width="4" stroke-linejoin="round"/>
      </g>
      <g stroke="#294f9f" stroke-width="3.5" stroke-linecap="round">
        <line x1="420" y1="146" x2="462" y2="122"/>
        <line x1="420" y1="184" x2="462" y2="160"/>
        <line x1="420" y1="222" x2="462" y2="198"/>
        <line x1="420" y1="260" x2="462" y2="236"/>
        <line x1="420" y1="296" x2="462" y2="272"/>
      </g>
      <!-- Controlled polarized light beam exiting cleanly toward viewer eye -->
      <path class="anim-flow-fast" d="M472 196 H526" fill="none" stroke="#e09a1e" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowSun)"/>
      <g filter="url(#cutLift)">
        <path d="M524 196 Q550 172 576 196 Q550 220 524 196 Z" fill="#fffaf0" stroke="#294f9f" stroke-width="3.5"/>
        <circle cx="550" cy="196" r="8.5" fill="#294f9f"/>
        <circle cx="552" cy="193" r="2.8" fill="#fffaf0"/>
      </g>''',

    ("pond_surface", "overlapping_ripples"): '''
      <!-- Serene angled cut-paper pond oval with sage lily pads -->
      <g filter="url(#paperShadow)">
        <ellipse cx="300" cy="222" rx="258" ry="132" fill="url(#waterFill)" stroke="#294f9f" stroke-width="4"/>
      </g>
      <g filter="url(#cutLift)">
        <path d="M98 258 A26 15 0 1 1 116 244 L104 252 Z" fill="#3f7d5b" stroke="#27523a" stroke-width="2.5"/>
        <path d="M494 178 A24 14 0 1 0 478 166 L488 174 Z" fill="#3f7d5b" stroke="#27523a" stroke-width="2.5"/>
      </g>
      <!-- Two separate falling water drops impacting the pond -->
      <g class="anim-sink" filter="url(#cutLift)">
        <path d="M226 88 Q214 110 226 118 Q238 110 226 88 Z" fill="#3b6fd8" stroke="#fffaf0" stroke-width="2.5"/>
        <path d="M374 88 Q362 110 374 118 Q386 110 374 88 Z" fill="#3b6fd8" stroke="#fffaf0" stroke-width="2.5"/>
      </g>
      <!-- System A: concentric ripple rings around left impact center (226, 222) -->
      <g class="anim-flow" fill="none" stroke="#fffaf0" stroke-width="4" opacity="0.92">
        <ellipse cx="226" cy="222" rx="34" ry="18"/>
        <ellipse cx="226" cy="222" rx="68" ry="36"/>
        <ellipse cx="226" cy="222" rx="102" ry="54"/>
        <ellipse cx="226" cy="222" rx="136" ry="72" stroke="#eef7fc" opacity="0.8"/>
      </g>
      <!-- System B: concentric ripple rings around right impact center (374, 222) -->
      <g class="anim-flow" fill="none" stroke="#294f9f" stroke-width="3.5" opacity="0.86">
        <ellipse cx="374" cy="222" rx="34" ry="18"/>
        <ellipse cx="374" cy="222" rx="68" ry="36"/>
        <ellipse cx="374" cy="222" rx="102" ry="54"/>
        <ellipse cx="374" cy="222" rx="136" ry="72" opacity="0.72"/>
      </g>
      <!-- Bright golden-cream highlighted constructive interference crests where rings cross! -->
      <g class="anim-bob" filter="url(#cutLift)">
        <circle cx="300" cy="185" r="8" fill="#f0be49" stroke="#fffaf0" stroke-width="3"/>
        <circle cx="300" cy="259" r="8" fill="#f0be49" stroke="#fffaf0" stroke-width="3"/>
        <circle cx="300" cy="162" r="7" fill="#fffaf0" stroke="#e09a1e" stroke-width="2.5"/>
        <circle cx="300" cy="282" r="7" fill="#fffaf0" stroke="#e09a1e" stroke-width="2.5"/>
        <circle cx="280" cy="200" r="6" fill="#f0be49" stroke="#fffaf0" stroke-width="2"/>
        <circle cx="320" cy="244" r="6" fill="#f0be49" stroke="#fffaf0" stroke-width="2"/>
        <circle cx="320" cy="200" r="6" fill="#f0be49" stroke="#fffaf0" stroke-width="2"/>
        <circle cx="280" cy="244" r="6" fill="#f0be49" stroke="#fffaf0" stroke-width="2"/>
      </g>''',

    ("bicycle_pump", "warm_cylinder_after_pumping"): '''
      <!-- Flexible pump hose extending right from base -->
      <path d="M354 328 H474 Q498 328 498 304 V276" fill="none" stroke="#292620" stroke-width="10" stroke-linecap="round"/>
      <rect x="490" y="256" width="16" height="24" rx="4" fill="#e09a1e" stroke="#292620" stroke-width="2.5"/>
      <!-- Warm coral heat waves radiating out from compressed bottom chamber -->
      <g class="anim-warm" fill="none" stroke="#d94f30" stroke-width="5" stroke-linecap="round">
        <path d="M216 254 Q202 278 216 302"/>
        <path d="M192 260 Q178 278 192 296" stroke="#f0be49"/>
        <path d="M384 254 Q398 278 384 302"/>
        <path d="M408 260 Q422 278 408 296" stroke="#f0be49"/>
      </g>
      <!-- Cutaway vertical bicycle pump barrel & footplate -->
      <g filter="url(#paperShadow)">
        <rect x="192" y="324" width="216" height="24" rx="10" fill="#292620"/>
        <rect x="236" y="136" width="128" height="190" rx="14" fill="url(#metalBody)" stroke="#292620" stroke-width="4"/>
        <!-- Inner cylinder cutaway -->
        <rect x="252" y="146" width="96" height="172" rx="8" fill="#eef4fa" stroke="#5a6575" stroke-width="2"/>
      </g>
      <!-- Glowing warm coral-orange compressed bottom chamber -->
      <rect x="254" y="232" width="92" height="84" rx="6" fill="#d94f30" opacity="0.82" class="anim-warm"/>
      <rect x="254" y="232" width="92" height="84" rx="6" fill="url(#heatPocket)"/>
      <!-- Crowded bouncing golden air particles compressed in the bottom chamber -->
      <g class="anim-bob" fill="#f0be49" stroke="#992f1a" stroke-width="2" filter="url(#cutLift)">
        <circle cx="272" cy="252" r="7.5"/><circle cx="300" cy="248" r="8"/><circle cx="328" cy="254" r="7.5"/>
        <circle cx="284" cy="276" r="8"/><circle cx="316" cy="276" r="7.5"/><circle cx="268" cy="296" r="7"/>
        <circle cx="298" cy="298" r="8"/><circle cx="328" cy="296" r="7.5"/>
      </g>
      <!-- T-handle, steel rod, and rubber piston plunger pushed downward -->
      <g filter="url(#cutLift)">
        <line x1="300" y1="74" x2="300" y2="218" stroke="#5a6575" stroke-width="11" stroke-linecap="round"/>
        <rect x="254" y="214" width="92" height="20" rx="6" fill="#292620"/>
        <rect x="206" y="52" width="188" height="26" rx="12" fill="#d94f30" stroke="#292620" stroke-width="4"/>
      </g>
      <!-- Bold downward compression arrow on T-handle -->
      <g class="anim-sink" fill="none" stroke="#294f9f" stroke-width="8.5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M188 94 V196"/>
        <path d="M412 94 V196"/>
      </g>''',

    ("heat_pump", "outdoor_unit_blowing_cold_air"): '''
      <!-- Warm cozy indoor aura on right side of house wall -->
      <rect x="316" y="54" width="244" height="290" rx="16" fill="#fff1cf" opacity="0.62"/>
      <!-- Insulated split house wall in center -->
      <g filter="url(#paperShadow)">
        <rect x="284" y="42" width="32" height="306" rx="8" fill="#efe2cb" stroke="#8a7355" stroke-width="4"/>
        <path d="M284 42 L436 22 L564 62" fill="none" stroke="#8a7355" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <!-- LEFT: Outdoor unit blowing icy-blue cold air out after capturing outdoor heat -->
      <g filter="url(#paperShadow)">
        <rect x="122" y="130" width="136" height="172" rx="18" fill="url(#metalBody)" stroke="#294f9f" stroke-width="4"/>
      </g>
      <g filter="url(#cutLift)">
        <circle cx="190" cy="216" r="46" fill="#dcecf8" stroke="#294f9f" stroke-width="3.5"/>
        <path d="M190 176 V256 M150 216 H230 M162 188 L218 244 M218 188 L162 244" stroke="#3b6fd8" stroke-width="5" stroke-linecap="round"/>
        <circle cx="190" cy="216" r="10" fill="#292620"/>
      </g>
      <!-- Cold blue air blast leaving outdoor unit to the left -->
      <g class="anim-flow-fast" fill="none" stroke="#294f9f" stroke-width="6" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M116 176 L46 158"/>
        <path d="M116 216 H40"/>
        <path d="M116 256 L46 274"/>
      </g>
      <g stroke="#3b6fd8" stroke-width="2.5" stroke-linecap="round">
        <path d="M74 128 V142 M67 135 H81"/><path d="M78 290 V304 M71 297 H85"/>
      </g>
      <!-- Closed heat-pump loop with compressor boosting heat into the house -->
      <path class="anim-flow" d="M236 158 H366" fill="none" stroke="#d94f30" stroke-width="7" stroke-linecap="round" marker-end="url(#arrowWarm)"/>
      <path class="anim-flow" d="M366 266 H236" fill="none" stroke="#3b6fd8" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowCold)"/>
      <!-- Compressor pump node -->
      <g filter="url(#cutLift)">
        <circle cx="300" cy="158" r="22" fill="#f0be49" stroke="#292620" stroke-width="3.5"/>
        <polygon points="292,148 312,158 292,168" fill="#d94f30"/>
      </g>
      <!-- RIGHT: Indoor unit radiating cozy coral-gold warmth into the house -->
      <g filter="url(#paperShadow)">
        <rect x="360" y="118" width="144" height="106" rx="18" fill="url(#cardBody)" stroke="#d94f30" stroke-width="4"/>
        <line x1="382" y1="196" x2="482" y2="196" stroke="#d94f30" stroke-width="5" stroke-linecap="round"/>
      </g>
      <g class="anim-flow" fill="none" stroke-linecap="round">
        <path d="M398 228 Q390 272 414 316" stroke="#d94f30" stroke-width="6.5" marker-end="url(#arrowWarm)"/>
        <path d="M440 228 Q456 272 478 316" stroke="#e09a1e" stroke-width="6.5" marker-end="url(#arrowSun)"/>
        <path d="M480 224 Q514 256 544 288" stroke="#d94f30" stroke-width="6" marker-end="url(#arrowWarm)"/>
      </g>''',

    ("air_conditioner", "dripping_condensate_pipe"): '''
      <!-- Insulated split house wall dividing Indoors (left) and Outdoors (right) -->
      <g filter="url(#paperShadow)">
        <rect x="292" y="42" width="32" height="306" rx="8" fill="#efe2cb" stroke="#8a7355" stroke-width="4"/>
      </g>
      <!-- Heat-transfer loop: warm red heat rejected rightward -> outdoor unit; cool blue returns left -->
      <path class="anim-flow" d="M242 120 H364" fill="none" stroke="#d94f30" stroke-width="7" stroke-linecap="round" marker-end="url(#arrowWarm)"/>
      <path class="anim-flow" d="M364 156 H242" fill="none" stroke="#3b6fd8" stroke-width="6" stroke-linecap="round" marker-end="url(#arrowCold)"/>
      <!-- LEFT: Indoor AC unit with cold evaporator coil & condensate drip pan -->
      <g filter="url(#paperShadow)">
        <rect x="74" y="76" width="186" height="122" rx="18" fill="url(#cardBody)" stroke="#294f9f" stroke-width="4"/>
        <rect x="96" y="96" width="142" height="62" rx="10" fill="#dcecf8" stroke="#3b6fd8" stroke-width="2.5"/>
      </g>
      <!-- Cold blue evaporator coil inside indoor AC -->
      <path d="M112 112 H222 M112 128 H222 M112 144 H222" fill="none" stroke="#294f9f" stroke-width="6" stroke-linecap="round"/>
      <!-- Drip pan + dedicated condensate drain pipe running down wall -->
      <path d="M108 166 H232 Q242 166 242 178 V292 Q242 308 260 308 H274" fill="none" stroke="#3b6fd8" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M108 166 H232 Q242 166 242 178 V292 Q242 308 260 308 H274" fill="none" stroke="#eef7fc" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Blue water droplets condensing on cold coil & dripping out condensate pipe! -->
      <g class="anim-sink" filter="url(#cutLift)">
        <path d="M148 148 Q140 160 148 164 Q156 160 148 148 Z" fill="#3b6fd8"/>
        <path d="M196 148 Q188 160 196 164 Q204 160 196 148 Z" fill="#3b6fd8"/>
        <path d="M276 314 Q264 334 276 342 Q288 334 276 314 Z" fill="#3b6fd8" stroke="#fffaf0" stroke-width="2.5"/>
      </g>
      <!-- Cool blue air blowing out of indoor AC into the room -->
      <g class="anim-flow-fast" fill="none" stroke="#3b6fd8" stroke-width="6" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M124 202 Q96 240 58 272"/>
        <path d="M166 202 Q144 252 122 296"/>
        <path d="M204 202 Q196 248 188 288" stroke="#5a94cf"/>
      </g>
      <!-- RIGHT: Outdoor condenser unit rejecting warm red heat outside -->
      <g filter="url(#paperShadow)">
        <rect x="354" y="108" width="144" height="176" rx="18" fill="url(#metalBody)" stroke="#292620" stroke-width="4"/>
      </g>
      <g filter="url(#cutLift)">
        <circle cx="426" cy="196" r="46" fill="#f7d9cf" stroke="#d94f30" stroke-width="3.5"/>
        <path d="M426 156 V236 M386 196 H466 M398 168 L454 224 M454 168 L398 224" stroke="#d94f30" stroke-width="5" stroke-linecap="round"/>
        <circle cx="426" cy="196" r="10" fill="#292620"/>
      </g>
      <!-- Warm coral-gold heat exhaust waves blowing out right -->
      <g class="anim-flow-fast" fill="none" stroke-linecap="round">
        <path d="M504 158 L564 142" stroke="#d94f30" stroke-width="6" marker-end="url(#arrowWarm)"/>
        <path d="M504 196 H570" stroke="#e09a1e" stroke-width="6.5" marker-end="url(#arrowSun)"/>
        <path d="M504 234 L564 250" stroke="#d94f30" stroke-width="6" marker-end="url(#arrowWarm)"/>
      </g>''',

    ("smartphone", "wireless_signal_through_air"): '''
      <!-- Left: Smartphone with luminous internal antenna coil -->
      <g filter="url(#paperShadow)">
        <rect x="64" y="74" width="154" height="258" rx="26" fill="#292620" stroke="#292620" stroke-width="4"/>
        <rect x="78" y="96" width="126" height="214" rx="14" fill="#eef4fc"/>
        <line x1="122" y1="84" x2="160" y2="84" stroke="#8b96a8" stroke-width="4" stroke-linecap="round"/>
      </g>
      <!-- Speech bubble message on phone screen + glowing internal copper antenna strip -->
      <rect x="94" y="128" width="94" height="44" rx="12" fill="#3b6fd8" opacity="0.88"/>
      <line x1="108" y1="146" x2="170" y2="146" stroke="#fffaf0" stroke-width="4" stroke-linecap="round"/>
      <line x1="108" y1="158" x2="152" y2="158" stroke="#fffaf0" stroke-width="4" stroke-linecap="round"/>
      <path class="anim-warm" d="M188 118 V204" fill="none" stroke="#e09a1e" stroke-width="8" stroke-linecap="round"/>
      <!-- Animated electromagnetic wave arcs radiating from smartphone antenna to relay tower -->
      <g class="anim-flow" fill="none" stroke-linecap="round">
        <path d="M236 130 Q268 176 236 222" stroke="#e09a1e" stroke-width="6"/>
        <path d="M274 106 Q316 176 274 246" stroke="#d94f30" stroke-width="6.5"/>
        <path d="M316 84 Q368 176 316 268" stroke="#e09a1e" stroke-width="6"/>
        <path d="M224 176 Q260 132 296 176 T368 176 T436 176" stroke="#3b6fd8" stroke-width="5.5" marker-end="url(#arrowCold)"/>
      </g>
      <!-- Right: Distant relay antenna / Wi-Fi mast receiving signal -->
      <g filter="url(#paperShadow)">
        <path d="M476 334 L506 116 L536 334" fill="none" stroke="#292620" stroke-width="7" stroke-linejoin="round"/>
        <line x1="484" y1="266" x2="528" y2="266" stroke="#292620" stroke-width="5"/>
        <line x1="492" y1="202" x2="520" y2="202" stroke="#292620" stroke-width="5"/>
        <circle cx="506" cy="108" r="14" fill="#d94f30" stroke="#292620" stroke-width="3.5" class="anim-warm"/>
      </g>''',

    ("remote_control", "invisible_infrared_beam"): '''
      <!-- Left: Angled TV remote control with pulsing infrared LED at front tip -->
      <g filter="url(#paperShadow)">
        <rect x="48" y="156" width="212" height="92" rx="22" fill="#3a3630" stroke="#292620" stroke-width="4"/>
        <circle cx="96" cy="202" r="14" fill="#d94f30" stroke="#fffaf0" stroke-width="2.5"/>
        <rect x="128" y="178" width="24" height="16" rx="5" fill="#d8d1c5"/>
        <rect x="162" y="178" width="24" height="16" rx="5" fill="#d8d1c5"/>
        <rect x="196" y="178" width="24" height="16" rx="5" fill="#d8d1c5"/>
        <rect x="128" y="208" width="24" height="16" rx="5" fill="#d8d1c5"/>
        <rect x="162" y="208" width="24" height="16" rx="5" fill="#d8d1c5"/>
        <rect x="196" y="208" width="24" height="16" rx="5" fill="#d8d1c5"/>
        <!-- Front IR LED dome -->
        <path d="M260 186 Q280 186 280 202 Q280 218 260 218 Z" fill="#d94f30" stroke="#292620" stroke-width="3" class="anim-warm"/>
      </g>
      <!-- Pulsing straight infrared binary light cone traveling to TV sensor -->
      <polygon points="278,196 462,152 462,252 278,208" fill="#d94f30" opacity="0.16" class="anim-warm"/>
      <g class="anim-flow-fast" fill="none" stroke-linecap="round">
        <path d="M284 202 H458" stroke="#d94f30" stroke-width="8" stroke-dasharray="14 10 6 10" marker-end="url(#arrowWarm)"/>
        <path d="M286 190 L452 164" stroke="#e09a1e" stroke-width="4" stroke-dasharray="10 12"/>
        <path d="M286 214 L452 240" stroke="#e09a1e" stroke-width="4" stroke-dasharray="10 12"/>
      </g>
      <!-- Right: TV bezel with glowing IR receiver eye -->
      <g filter="url(#paperShadow)">
        <rect x="466" y="88" width="96" height="224" rx="16" fill="#292620"/>
        <rect x="480" y="106" width="68" height="170" rx="8" fill="#cde3f2"/>
        <circle cx="476" cy="202" r="10" fill="#f0be49" stroke="#d94f30" stroke-width="3" class="anim-warm"/>
      </g>''',

    ("sports_ball", "inflated_bouncy_air_cushion"): '''
      <!-- Ground floor bounce impact lines -->
      <path d="M126 338 H474" stroke="#292620" stroke-width="5" stroke-linecap="round"/>
      <ellipse cx="300" cy="340" rx="116" ry="11" fill="#cbb899" opacity="0.65"/>
      <!-- Bouncing cutaway soccer ball slightly compressed on impact -->
      <g class="anim-bob" filter="url(#paperShadow)">
        <ellipse cx="300" cy="202" rx="126" ry="120" fill="url(#cardBody)" stroke="#292620" stroke-width="5"/>
        <!-- Inner translucent air cavity -->
        <ellipse cx="300" cy="202" rx="102" ry="96" fill="#e8f3fc" stroke="#3b6fd8" stroke-width="2.5" stroke-dasharray="6 5"/>
        <!-- Iconic pentagon patches around edge -->
        <polygon points="300,84 328,104 316,126 284,126 272,104" fill="#292620"/>
        <polygon points="184,182 206,166 220,192 204,218 182,208" fill="#292620"/>
        <polygon points="416,182 394,166 380,192 396,218 418,208" fill="#292620"/>
      </g>
      <!-- Crowded bouncing air molecules pushing outward like springs -->
      <g class="anim-bob" fill="#f0be49" stroke="#9e6f14" stroke-width="2.2" filter="url(#cutLift)">
        <circle cx="256" cy="170" r="9"/><circle cx="344" cy="172" r="9"/>
        <circle cx="300" cy="204" r="10"/><circle cx="252" cy="236" r="9"/>
        <circle cx="348" cy="238" r="9"/><circle cx="300" cy="264" r="9"/>
      </g>
      <!-- Outward pressure arrows + bold upward rebound arrow -->
      <g class="anim-flow" fill="none" stroke="#3b6fd8" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M254 202 H208"/>
        <path d="M346 202 H392"/>
        <path d="M300 242 V284"/>
      </g>
      <g class="anim-rise" fill="none" stroke="#d94f30" stroke-width="8.5" stroke-linecap="round" marker-end="url(#arrowWarm)">
        <path d="M466 286 V112"/>
        <path d="M134 286 V112"/>
      </g>''',

    ("bicycle", "firm_pressurized_tires"): '''
      <!-- Road surface -->
      <rect x="36" y="330" width="528" height="24" rx="10" fill="#45413b"/>
      <!-- Bicycle wheel rim & pressurized rubber tire cutaway -->
      <g filter="url(#paperShadow)">
        <circle cx="300" cy="194" r="134" fill="#292620"/>
        <circle cx="300" cy="194" r="98" fill="#e8f3fc" stroke="#3b6fd8" stroke-width="4"/>
        <circle cx="300" cy="194" r="68" fill="#fffaf0" stroke="#5a6575" stroke-width="6"/>
      </g>
      <!-- Spokes & hub -->
      <g stroke="#5a6575" stroke-width="3" opacity="0.72">
        <line x1="300" y1="126" x2="300" y2="262"/><line x1="232" y1="194" x2="368" y2="194"/>
        <line x1="252" y1="146" x2="348" y2="242"/><line x1="348" y1="146" x2="252" y2="242"/>
        <circle cx="300" cy="194" r="14" fill="#d94f30" stroke="#292620" stroke-width="3"/>
      </g>
      <!-- Pressurized golden air particles inside the circular inner tube pushing outward! -->
      <g class="anim-bob" fill="#f0be49" stroke="#9e6f14" stroke-width="2" filter="url(#cutLift)">
        <circle cx="300" cy="112" r="7.5"/><circle cx="358" cy="136" r="7.5"/><circle cx="382" cy="194" r="7.5"/>
        <circle cx="358" cy="252" r="7.5"/><circle cx="300" cy="276" r="7.5"/><circle cx="242" cy="252" r="7.5"/>
        <circle cx="218" cy="194" r="7.5"/><circle cx="242" cy="136" r="7.5"/>
      </g>
      <!-- Radial outward pressure arrows + ground contact support arrows -->
      <g class="anim-flow" fill="none" stroke="#d94f30" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowWarm)">
        <path d="M300 120 V80"/>
        <path d="M374 194 H414"/>
        <path d="M226 194 H186"/>
        <path d="M300 268 V308"/>
      </g>
      <g class="anim-rise" fill="none" stroke="#294f9f" stroke-width="7.5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M244 352 V304"/>
        <path d="M356 352 V304"/>
      </g>''',

    ("boat", "hollow_hull_floating_on_water"): '''
      <!-- Translucent blue water body filling lower half -->
      <path d="M20 226 Q110 212 200 226 T380 226 T580 226 V366 H20 Z" fill="url(#waterFill)" stroke="#294f9f" stroke-width="3.5"/>
      <!-- Floating cutaway boat hull with bright airy hollow interior -->
      <g class="anim-bob" filter="url(#paperShadow)">
        <!-- Mast and crisp coral sail -->
        <line x1="296" y1="48" x2="296" y2="206" stroke="#292620" stroke-width="7" stroke-linecap="round"/>
        <path d="M302 58 L434 186 H302 Z" fill="#f7d9cf" stroke="#d94f30" stroke-width="4" stroke-linejoin="round"/>
        <path d="M290 86 L204 186 H290 Z" fill="#fffaf0" stroke="#294f9f" stroke-width="3.5" stroke-linejoin="round"/>
        <!-- Outer hull shell -->
        <path d="M126 198 H474 L424 282 Q410 296 384 296 H216 Q190 296 176 282 Z" fill="#d94f30" stroke="#292620" stroke-width="4.5" stroke-linejoin="round"/>
        <!-- Hollow air-filled inner pocket (why average density < water!) -->
        <path d="M164 208 H436 L400 272 Q390 280 374 280 H226 Q210 280 200 272 Z" fill="#fffaf0" stroke="#3b6fd8" stroke-width="2.5" stroke-dasharray="6 5"/>
      </g>
      <!-- Downward weight arrow (gravity) balanced by BIG upward Archimedes buoyancy arrows! -->
      <g class="anim-sink" fill="none" stroke="#d94f30" stroke-width="7.5" stroke-linecap="round" marker-end="url(#arrowWarm)">
        <path d="M300 216 V274"/>
      </g>
      <g class="anim-rise" fill="none" stroke="#294f9f" stroke-width="8.5" stroke-linecap="round" marker-end="url(#arrowCold)">
        <path d="M214 352 V298"/>
        <path d="M300 356 V300"/>
        <path d="M386 352 V298"/>
      </g>''',

    ("car", "headlight_straight_beam"): '''
      <!-- Dusk road background band -->
      <rect x="26" y="294" width="548" height="58" rx="12" fill="#3a3630"/>
      <line x1="60" y1="324" x2="540" y2="324" stroke="#f0be49" stroke-width="4" stroke-dasharray="28 22" opacity="0.72"/>
      <!-- Luminous golden collimated headlight beam cone -->
      <polygon points="222,146 566,94 566,306 222,254" fill="#f0be49" opacity="0.28" class="anim-warm"/>
      <!-- Left: Car front hood & parabolic headlamp cutaway -->
      <g filter="url(#paperShadow)">
        <path d="M36 120 H164 Q216 120 228 164 L232 276 Q232 294 212 294 H36 Z" fill="#f7d9cf" stroke="#d94f30" stroke-width="4.5" stroke-linejoin="round"/>
        <circle cx="116" cy="296" r="46" fill="#292620"/><circle cx="116" cy="296" r="22" fill="#d8d1c5"/>
        <!-- Parabolic silver mirror inside headlamp housing -->
        <path d="M214 144 Q124 148 124 200 Q124 252 214 256" fill="#eef7fc" stroke="#294f9f" stroke-width="6" stroke-linecap="round"/>
        <!-- Glowing bulb right at focal point F -->
        <circle cx="164" cy="200" r="15" fill="#f0be49" stroke="#d94f30" stroke-width="3.5" class="anim-warm"/>
      </g>
      <!-- Straight light rays reflecting off the parabolic mirror into parallel forward beams! -->
      <g class="anim-flow-fast" fill="none" stroke="#e09a1e" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#arrowSun)">
        <path d="M164 200 L144 162 L542 162"/>
        <path d="M178 200 H552"/>
        <path d="M164 200 L144 238 L542 238"/>
      </g>''',
}


# Clean Atelier-styled physics overlays for remaining object-states (no white-on-cream ghosting!)
EFFECTS = {
    "aerodynamic_lift": '<path class="anim-flow" d="M74 148 C184 106 404 106 526 148 M74 252 C184 294 404 294 526 252" fill="none" stroke="#3b6fd8" stroke-width="6" stroke-linecap="round" marker-end="url(#arrowCold)"/><path d="M300 232 V136" fill="none" stroke="#d94f30" stroke-width="9" stroke-linecap="round" marker-end="url(#arrowWarm)"/>',
    "air_is_matter": '<g class="anim-bob" fill="#f0be49" stroke="#9e6f14" stroke-width="2.2" filter="url(#cutLift)"><circle cx="204" cy="156" r="9"/><circle cx="258" cy="222" r="8"/><circle cx="312" cy="144" r="10"/><circle cx="372" cy="228" r="9"/><circle cx="408" cy="166" r="7"/><circle cx="292" cy="276" r="8"/></g>',
    "atmospheric_pressure": '<g class="anim-flow" fill="none" stroke="#294f9f" stroke-width="7" stroke-linecap="round" marker-end="url(#arrowCold)"><path d="M84 200 H176"/><path d="M516 200 H424"/><path d="M300 38 V106"/></g>',
    "convection_and_buoyancy": '<g class="anim-rise" fill="none" stroke="#d94f30" stroke-width="7" stroke-linecap="round" marker-end="url(#arrowWarm)"><path d="M232 276 C194 226 208 168 242 132 T248 64"/><path d="M368 276 C406 226 392 168 358 132 T352 64"/></g>',
    "dielectric_heating": '<path class="anim-flow" d="M116 144 Q146 114 176 144 T236 144 T296 144 T356 144 T416 144 T476 144 M116 248 Q146 218 176 248 T236 248 T296 248 T356 248 T416 248 T476 248" fill="none" stroke="#e09a1e" stroke-width="7" stroke-linecap="round"/>',
    "electromagnetic_induction": '<g class="anim-flow" fill="none" stroke="#e09a1e" stroke-width="6" stroke-linecap="round"><path d="M192 118 C134 166 134 238 192 286"/><path d="M408 118 C466 166 466 238 408 286"/><path d="M300 264 V128" stroke="#d94f30" stroke-width="7" marker-end="url(#arrowWarm)"/></g>',
    "electromagnetic_waves": '<path class="anim-flow" d="M80 198 Q114 128 148 198 T216 198 T284 198 T352 198 T420 198 T488 198" fill="none" stroke="#e09a1e" stroke-width="7.5" stroke-linecap="round" marker-end="url(#arrowSun)"/>',
    "heat_conduction": '<path class="anim-warm" d="M126 198 H474" fill="none" stroke="url(#heatGrad)" stroke-width="14" stroke-linecap="round"/><path class="anim-flow" d="M168 198 H264 M336 198 H432" fill="none" stroke="#fffaf0" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowWarm)"/>',
    "joule_heating_radiation": '<path class="anim-warm" d="M188 112 L228 142 L188 172 L228 202 L188 232 L228 262 L188 292" fill="none" stroke="#d94f30" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/><path class="anim-flow" d="M268 152 Q294 134 320 152 T372 152 T424 152 M268 228 Q294 210 320 228 T372 228 T424 228" fill="none" stroke="#e09a1e" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowSun)"/>',
    "lcd_polarization": '<g class="anim-flow" fill="none" stroke-linecap="round"><path d="M168 134 H432 M168 164 H432 M168 194 H432" stroke="#3b6fd8" stroke-width="6"/><path d="M300 94 V294" stroke="#d94f30" stroke-width="7" marker-end="url(#arrowWarm)"/></g>',
    "light_as_waves": '<path class="anim-flow" d="M74 198 Q102 146 130 198 T186 198 T242 198 T298 198 T354 198 T410 198 T466 198 T522 198" fill="none" stroke="#e09a1e" stroke-width="7" stroke-linecap="round"/>',
    "light_travels_straight": '<g class="anim-flow" fill="none" stroke="#e09a1e" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowSun)"><path d="M96 286 L504 114"/><path d="M96 200 H504"/><path d="M96 114 L504 286"/></g>',
    "magnetism_basics": '<g class="anim-flow" fill="none" stroke="#e09a1e" stroke-width="6" stroke-linecap="round"><path d="M126 198 C126 76 474 76 474 198 C474 320 126 320 126 198"/></g>',
    "phase_change_latent_heat": '<g class="anim-rise" fill="none" stroke="#3b6fd8" stroke-width="6" stroke-linecap="round" marker-end="url(#arrowCold)"><path d="M224 284 Q208 238 230 194 T224 116"/><path d="M300 284 Q316 238 294 194 T300 110"/><path d="M376 284 Q360 238 382 194 T376 116"/></g>',
    "pressure_temperature_link": '<g class="anim-flow" fill="none" stroke-width="7" stroke-linecap="round"><path d="M92 200 H198" stroke="#294f9f" marker-end="url(#arrowCold)"/><path d="M508 200 H402" stroke="#294f9f" marker-end="url(#arrowCold)"/><path d="M244 156 Q300 116 356 156 M244 244 Q300 284 356 244" stroke="#d94f30"/></g>',
    "rayleigh_scattering": '<path class="anim-flow" d="M94 294 L300 196 L496 92" fill="none" stroke="#e09a1e" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowSun)"/><path class="anim-flow-fast" d="M300 196 L484 296 M300 196 L216 94" fill="none" stroke="#294f9f" stroke-width="5.5" stroke-linecap="round" marker-end="url(#arrowCold)"/>',
    "refraction_and_dispersion": '<path class="anim-flow" d="M78 144 H294 L498 228 M78 256 H294 L498 172" fill="none" stroke="#e09a1e" stroke-width="6.5" stroke-linecap="round" marker-end="url(#arrowSun)"/>',
    "thin_film_interference": '<g class="anim-shimmer" fill="none" stroke-linecap="round"><path d="M116 196 Q162 118 214 196 T312 196 T410 196 T496 196" stroke="url(#spectrumGrad)" stroke-width="11"/><path d="M116 218 Q162 296 214 218 T312 218 T410 218 T496 218" stroke="url(#spectrumGrad)" stroke-width="9" opacity="0.72"/></g>',
    "vapor_compression_cycle": '<path class="anim-flow" d="M168 114 H432 V284 H168 Z" fill="none" stroke="#d94f30" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/>',
}


def _svg(object_id: str, state: str, mechanism_id: str) -> str:
    if object_id not in SHAPES:
        raise ValueError(f"No AR silhouette is defined for ontology object {object_id!r}")
    title = html.escape(f"{object_id.replace('_', ' ')} · {state.replace('_', ' ')}")
    stage = _stage_layer(object_id, state)

    if (object_id, state) in STATE_SCENES:
        body = STATE_SCENES[(object_id, state)]
    else:
        outline, details = SHAPES[object_id]
        family = OBJECT_FAMILY.get(object_id, "paper")
        fill, stroke = FAMILY_SHELL[family]
        effect = EFFECTS.get(mechanism_id, EFFECTS["electromagnetic_waves"])
        detail_stroke = "#5478c1" if family == "paper" else stroke
        body = f'''
      <g filter="url(#paperShadow)">
        <path d="{outline}" fill="{fill}" fill-rule="evenodd" stroke="{stroke}" stroke-width="4" stroke-linejoin="round"/>
      </g>
      <g fill="none" stroke="{detail_stroke}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.78">{details}</g>
      {effect}'''

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400" preserveAspectRatio="none" role="img" aria-labelledby="title">
  <title id="title">{title}</title>
  <defs>
    <filter id="paperShadow" x="-12%" y="-12%" width="124%" height="130%">
      <feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#292620" flood-opacity="0.16"/>
    </filter>
    <filter id="cutLift" x="-15%" y="-15%" width="130%" height="135%">
      <feDropShadow dx="1" dy="2.5" stdDeviation="1.6" flood-color="#292620" flood-opacity="0.18"/>
    </filter>
    <linearGradient id="cardBody" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fffaf0"/>
      <stop offset="100%" stop-color="#efe2cb"/>
    </linearGradient>
    <linearGradient id="metalBody" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f2ede4"/>
      <stop offset="100%" stop-color="#d8d1c5"/>
    </linearGradient>
    <linearGradient id="glassBody" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#eef7fc" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#cde3f2" stop-opacity="0.78"/>
    </linearGradient>
    <linearGradient id="waterFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#96c3f0" stop-opacity="0.86"/>
      <stop offset="100%" stop-color="#5a94cf" stop-opacity="0.92"/>
    </linearGradient>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#cce3f5"/>
      <stop offset="72%" stop-color="#f7efe0"/>
      <stop offset="100%" stop-color="#fbf3e3"/>
    </linearGradient>
    <linearGradient id="sunsetGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#5a76a8"/>
      <stop offset="45%" stop-color="#e89a72"/>
      <stop offset="85%" stop-color="#fae0c3"/>
      <stop offset="100%" stop-color="#fbf3e3"/>
    </linearGradient>
    <linearGradient id="heatGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#d94f30"/>
      <stop offset="50%" stop-color="#f0be49"/>
      <stop offset="100%" stop-color="#5a94cf"/>
    </linearGradient>
    <linearGradient id="spectrumGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#d94f30"/>
      <stop offset="33%" stop-color="#f0be49"/>
      <stop offset="66%" stop-color="#3f7d5b"/>
      <stop offset="100%" stop-color="#3b6fd8"/>
    </linearGradient>
    <radialGradient id="heatPocket" cx="50%" cy="55%" r="55%">
      <stop offset="0%" stop-color="#f0be49" stop-opacity="0.5"/>
      <stop offset="65%" stop-color="#d94f30" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#d94f30" stop-opacity="0"/>
    </radialGradient>
    <marker id="arrowWarm" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M1 1 L11 6 L1 11 Z" fill="#d94f30"/>
    </marker>
    <marker id="arrowSun" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M1 1 L11 6 L1 11 Z" fill="#e09a1e"/>
    </marker>
    <marker id="arrowCold" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M1 1 L11 6 L1 11 Z" fill="#294f9f"/>
    </marker>
  </defs>
  <style>
    @media(prefers-reduced-motion:no-preference){{
      .anim-flow{{stroke-dasharray:14 10;animation:flowDash 2.4s linear infinite}}
      .anim-flow-fast{{stroke-dasharray:10 8;animation:flowDash 1.5s linear infinite}}
      .anim-rise{{animation:floatRise 3s ease-in-out infinite}}
      .anim-sink{{animation:floatSink 3.2s ease-in-out infinite}}
      .anim-bob{{animation:gentleBob 3.4s ease-in-out infinite}}
      .anim-warm{{animation:warmGlow 2.2s ease-in-out infinite alternate}}
      .anim-shimmer{{animation:shimmerDrift 3.8s ease-in-out infinite alternate}}
    }}
    @keyframes flowDash{{to{{stroke-dashoffset:-48}}}}
    @keyframes floatRise{{0%{{transform:translateY(5px);opacity:.45}}50%{{opacity:1}}100%{{transform:translateY(-8px);opacity:.35}}}}
    @keyframes floatSink{{0%{{transform:translateY(-6px);opacity:.45}}50%{{opacity:1}}100%{{transform:translateY(7px);opacity:.35}}}}
    @keyframes gentleBob{{0%,100%{{transform:translateY(0)}}50%{{transform:translateY(-5px)}}}}
    @keyframes warmGlow{{from{{opacity:.74}}to{{opacity:1}}}}
    @keyframes shimmerDrift{{from{{opacity:.72}}to{{opacity:1}}}}
    @media(prefers-reduced-motion:reduce){{*{{animation:none!important}}}}
  </style>
  {stage}
  {body}
</svg>'''


def generate_object_ar_illustrations(nodes: list[object], output_dir: Path) -> int:
    """Write one Atelier Pop-Up SVG illustration for each (object, state, mechanism) triple."""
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
