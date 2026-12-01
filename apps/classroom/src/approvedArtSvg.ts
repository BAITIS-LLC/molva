/* Generated from the approved vector sketches (docs/design/game/APPROVED-TEEN-2026-11.md). Do not edit by hand:
 * the drawing lives in these SVG strings; colours and slots are filled in by ApprovedArt.tsx. */

export interface HeroPalette { u: string; skin: string; skinShade: string; coat: string; coatShade: string; scarf: string; scarfShade: string; hair: string; hairShade: string; hairHi: string; legs: string; legsShade: string; eyes: string; weapon: string }
export const scoutSvg = (p: HeroPalette) => `
<defs>
  
  <clipPath id="${p.u}-face"><path d="M134 146Q130 84 200 80Q270 84 266 146Q264 184 232 206L206 222Q200 225 194 222L168 206Q136 184 134 146Z"/></clipPath>
  <clipPath id="${p.u}-jk"><path d="M150 232Q200 220 250 232L264 352Q200 366 136 352Z"/></clipPath>
</defs>
<!-- halftone burst -->
<ellipse cx="200" cy="522" rx="110" ry="14" fill="#17131F" opacity=".18"/>

<!-- scarf tail -->
<path d="M160 236Q110 236 78 262L96 270L70 288Q118 292 168 256Z" fill="${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M150 250Q112 262 84 282Q120 284 164 258Z" fill="${p.scarfShade}"/>

<g transform="translate(0 -16)"><!-- back hair -->
<path d="M124 168Q96 150 112 110L92 100Q112 78 134 76L128 50Q160 46 176 60L190 34Q214 44 222 62L250 44Q262 64 258 80L290 78Q292 108 276 124L300 140Q288 164 270 170Z" fill="${p.hair}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>

</g>
<g transform="translate(0 22)"><!-- legs: wide stance, tapered, one knee bent -->
<path d="M150 322Q128 372 118 438L150 446Q166 392 198 338Z" fill="${p.legs}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M172 334Q150 388 138 443L150 446Q166 392 198 338Z" fill="${p.legsShade}"/>
<path d="M204 338Q236 366 250 392Q256 416 262 440L294 432Q290 396 276 372Q266 344 250 322Z" fill="${p.legs}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M236 336Q262 370 270 398Q278 420 282 435L294 432Q290 396 276 372Q266 344 250 322Z" fill="${p.legsShade}"/>
<path d="M114 430L154 438L150 454L110 446Z" fill="#EAF6FF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><path d="M258 432L296 422L300 438L262 448Z" fill="#EAF6FF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<!-- chunky sneakers -->
<path d="M104 448L154 456Q160 478 152 494L74 494Q70 470 104 448Z" fill="${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M72 484L154 484L152 498L74 498Z" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M74 484Q78 470 96 468Q92 478 96 484Z" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M112 460L134 464M108 470L130 474" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<path d="M260 448L302 438Q332 456 336 486L262 494Q252 470 260 448Z" fill="${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M260 484L336 476L338 490L262 498Z" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M336 476Q334 462 318 458Q322 470 316 478Z" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M276 456L298 452M278 466L300 462" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>

</g>
<path d="M146 236Q200 196 254 236Q232 252 200 252Q168 252 146 236Z" fill="${p.coatShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M184 190L184 240L216 240L216 190Z" fill="${p.skin}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M204 192L214 192L214 238L204 238Z" fill="${p.skinShade}"/>
<!-- left arm (on hip) -->
<path d="M152 240Q108 266 106 316Q108 338 140 344L150 322Q132 318 138 300Q146 274 164 258Z" fill="${p.coat}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M134 324Q152 320 158 334Q156 348 140 348Q126 342 134 324Z" fill="${p.skin}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>

<!-- torso: tee + open jacket -->
<path d="M150 232Q200 220 250 232L264 352Q200 366 136 352Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<g clip-path="url(#${p.u}-jk)">
  <path d="M186 268l6 12 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2z" fill="#FFB81A" transform="translate(14 0)" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
  <path d="M130 220L176 226L158 366L128 366Z" fill="${p.coat}"/><path d="M270 220L224 226L242 366L272 366Z" fill="${p.coat}"/>
  <path d="M130 220L150 222L138 366L128 366Z" fill="${p.coatShade}"/><path d="M252 226L270 220L272 366L248 366Z" fill="${p.coatShade}"/>
  <path d="M176 226L158 362M224 226L242 362" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>
  <rect x="130" y="318" width="140" height="26" fill="#17131F" opacity=".0"/>
</g>
<path d="M150 232Q200 220 250 232L264 352Q200 366 136 352Z" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>
<!-- belt -->
<path d="M138 340Q200 354 262 340L264 356Q200 370 136 356Z" fill="#17131F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<rect x="190" y="344" width="20" height="16" rx="3" fill="#FFB81A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>

<!-- right arm bent up to the grip -->
<path d="M244 236Q280 244 292 276Q296 292 284 300L266 290Q262 270 240 262Z" fill="${p.coat}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M270 262Q284 280 284 300L266 290Q264 276 256 268Z" fill="${p.coatShade}"/>
<path d="M284 300Q306 296 312 270L296 258Q288 272 270 276Z" fill="${p.coat}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
${p.weapon}
<path d="M290 244Q312 236 320 254Q322 272 304 278Q286 272 290 244Z" fill="${p.skin}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M298 250L312 250M298 258L314 258M299 266L312 266" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<!-- scarf wrap -->
<path d="M154 224Q200 244 248 224Q256 238 246 250Q200 266 156 250Q146 238 154 224Z" fill="${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M162 244Q200 258 242 244L246 250Q200 266 156 250Z" fill="${p.scarfShade}"/>

<g transform="translate(0 -16)">
<!-- ears -->
<path d="M134 150Q118 144 122 164Q126 180 140 176Z" fill="${p.skin}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M266 150Q282 144 278 164Q274 180 260 176Z" fill="${p.skinShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>

<!-- head -->
<path d="M134 146Q130 84 200 80Q270 84 266 146Q264 184 232 206L206 222Q200 225 194 222L168 206Q136 184 134 146Z" fill="${p.skin}"/>
<g clip-path="url(#${p.u}-face)"><path d="M236 70L290 70L290 230L206 230Q250 190 236 70Z" fill="${p.skinShade}"/></g>
<path d="M134 146Q130 84 200 80Q270 84 266 146Q264 184 232 206L206 222Q200 225 194 222L168 206Q136 184 134 146Z" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>

<!-- eyes: big anime ovals -->
<g>
  <ellipse cx="172" cy="158" rx="17" ry="22" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
  <ellipse cx="175" cy="161" rx="12" ry="17" fill="${p.coat}"/><ellipse cx="175" cy="164" rx="7" ry="11" fill="#17131F"/>
  <circle cx="169" cy="151" r="5.5" fill="#FFFFFF"/><circle cx="180" cy="170" r="2.6" fill="#FFFFFF"/>
  <path d="M152 148Q168 132 192 142" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="8" fill="none"/><path d="M152 148L146 144" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
  <ellipse cx="230" cy="158" rx="16" ry="22" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
  <ellipse cx="232" cy="161" rx="11.5" ry="17" fill="${p.coat}"/><ellipse cx="232" cy="164" rx="7" ry="11" fill="#17131F"/>
  <circle cx="226" cy="151" r="5.5" fill="#FFFFFF"/><circle cx="237" cy="170" r="2.6" fill="#FFFFFF"/>
  <path d="M212 142Q234 132 250 148" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="8" fill="none"/><path d="M250 148L256 144" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
</g>
<!-- brows -->
<path d="M148 124L192 138" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/><path d="M210 138L254 122" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>
<!-- nose, mouth, blush -->
<path d="M202 180L198 186" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<path d="M184 198Q204 208 226 190" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/><path d="M226 190L230 184" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<path d="M150 186L156 180M158 188L164 182M242 186L248 180M250 188L256 182" stroke="#FF6B8B" style="stroke:#FF6B8B" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<!-- front hair -->
<path d="M128 152Q118 96 160 78Q200 62 244 78Q282 96 272 150L262 120L250 142L238 108L222 136L206 100L190 134L176 104L160 138L148 112Z" fill="${p.hair}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M170 84Q200 72 232 84L226 96Q200 86 176 96Z" fill="${p.hairHi}"/>
<path d="M246 82Q262 94 266 112" style="stroke:${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>
<!-- ahoge -->
<path d="M196 70Q186 44 208 30Q204 50 214 68Z" fill="${p.hair}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
</g>
`;
export const mageSvg = (p: HeroPalette) => `
<defs>
  
  <clipPath id="${p.u}-face"><path d="M134 146Q130 84 200 80Q270 84 266 146Q264 184 232 206L206 222Q200 225 194 222L168 206Q136 184 134 146Z"/></clipPath>
  <clipPath id="${p.u}-jk"><path d="M150 232Q200 220 250 232L264 352Q200 366 136 352Z"/></clipPath>
</defs>
<!-- halftone burst -->
<ellipse cx="200" cy="522" rx="110" ry="14" fill="#17131F" opacity=".18"/>

<!-- scarf tail -->
<path d="M160 236Q110 236 78 262L96 270L70 288Q118 292 168 256Z" fill="${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M150 250Q112 262 84 282Q120 284 164 258Z" fill="${p.scarfShade}"/>

<g transform="translate(0 -16)"><!-- back hair: twin tails -->
<path d="M130 110Q70 120 62 190Q58 250 86 300Q92 270 104 262Q100 300 122 330Q120 260 140 200Z" fill="${p.hair}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M112 140Q84 190 100 260Q104 220 120 200Z" fill="${p.hairShade}"/>
<path d="M270 110Q330 120 338 190Q342 250 314 300Q308 270 296 262Q300 300 278 330Q280 260 260 200Z" fill="${p.hair}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M300 150Q322 200 306 262Q300 222 284 204Z" fill="${p.hairShade}"/>
<circle cx="128" cy="112" r="10" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><circle cx="272" cy="112" r="10" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M128 160Q116 96 160 76Q200 60 244 76Q284 96 272 160Z" fill="${p.hair}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
</g>
<g transform="translate(0 22)"><!-- legs: wide stance, tapered, one knee bent -->
<path d="M150 322Q128 372 118 438L150 446Q166 392 198 338Z" fill="${p.legs}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M172 334Q150 388 138 443L150 446Q166 392 198 338Z" fill="${p.legsShade}"/>
<path d="M204 338Q236 366 250 392Q256 416 262 440L294 432Q290 396 276 372Q266 344 250 322Z" fill="${p.legs}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M236 336Q262 370 270 398Q278 420 282 435L294 432Q290 396 276 372Q266 344 250 322Z" fill="${p.legsShade}"/>
<path d="M114 430L154 438L150 454L110 446Z" fill="#EAF6FF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><path d="M258 432L296 422L300 438L262 448Z" fill="#EAF6FF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<!-- chunky sneakers -->
<path d="M104 448L154 456Q160 478 152 494L74 494Q70 470 104 448Z" fill="${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M72 484L154 484L152 498L74 498Z" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M74 484Q78 470 96 468Q92 478 96 484Z" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M112 460L134 464M108 470L130 474" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<path d="M260 448L302 438Q332 456 336 486L262 494Q252 470 260 448Z" fill="${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M260 484L336 476L338 490L262 498Z" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M336 476Q334 462 318 458Q322 470 316 478Z" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M276 456L298 452M278 466L300 462" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>

</g>
<path d="M146 236Q200 196 254 236Q232 252 200 252Q168 252 146 236Z" fill="${p.coatShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M184 190L184 240L216 240L216 190Z" fill="${p.skin}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M204 192L214 192L214 238L204 238Z" fill="${p.skinShade}"/>
<!-- left arm (on hip) -->
<path d="M152 240Q108 266 106 316Q108 338 140 344L150 322Q132 318 138 300Q146 274 164 258Z" fill="${p.coat}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M134 324Q152 320 158 334Q156 348 140 348Q126 342 134 324Z" fill="${p.skin}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>

<!-- torso: tee + open jacket -->
<path d="M150 232Q200 220 250 232L264 352Q200 366 136 352Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<g clip-path="url(#${p.u}-jk)">
  <path d="M186 268l6 12 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2z" fill="#FFB81A" transform="translate(14 0)" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
  <path d="M130 220L176 226L158 366L128 366Z" fill="${p.coat}"/><path d="M270 220L224 226L242 366L272 366Z" fill="${p.coat}"/>
  <path d="M130 220L150 222L138 366L128 366Z" fill="${p.coatShade}"/><path d="M252 226L270 220L272 366L248 366Z" fill="${p.coatShade}"/>
  <path d="M176 226L158 362M224 226L242 362" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>
  <rect x="130" y="318" width="140" height="26" fill="#17131F" opacity=".0"/>
</g>
<path d="M150 232Q200 220 250 232L264 352Q200 366 136 352Z" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>
<!-- belt -->
<path d="M134 350Q200 366 266 350L282 402Q200 424 118 402Z" fill="${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M236 358L266 350L282 402L250 410Z" fill="${p.scarfShade}"/><path d="M170 362L160 408M200 366L200 414M230 362L240 408" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<path d="M138 340Q200 354 262 340L264 356Q200 370 136 356Z" fill="#17131F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<rect x="190" y="344" width="20" height="16" rx="3" fill="#FFB81A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>

<!-- right arm bent up to the grip -->
<path d="M244 236Q280 244 292 276Q296 292 284 300L266 290Q262 270 240 262Z" fill="${p.coat}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M270 262Q284 280 284 300L266 290Q264 276 256 268Z" fill="${p.coatShade}"/>
<path d="M284 300Q306 296 312 270L296 258Q288 272 270 276Z" fill="${p.coat}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
${p.weapon}


<path d="M290 244Q312 236 320 254Q322 272 304 278Q286 272 290 244Z" fill="${p.skin}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M298 250L312 250M298 258L314 258M299 266L312 266" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<!-- scarf wrap -->
<path d="M154 224Q200 244 248 224Q256 238 246 250Q200 266 156 250Q146 238 154 224Z" fill="${p.scarf}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M162 244Q200 258 242 244L246 250Q200 266 156 250Z" fill="${p.scarfShade}"/>

<g transform="translate(0 -16)">
<!-- ears -->
<path d="M134 150Q118 144 122 164Q126 180 140 176Z" fill="${p.skin}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M266 150Q282 144 278 164Q274 180 260 176Z" fill="${p.skinShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>

<!-- head -->
<path d="M134 146Q130 84 200 80Q270 84 266 146Q264 184 232 206L206 222Q200 225 194 222L168 206Q136 184 134 146Z" fill="${p.skin}"/>
<g clip-path="url(#${p.u}-face)"><path d="M236 70L290 70L290 230L206 230Q250 190 236 70Z" fill="${p.skinShade}"/></g>
<path d="M134 146Q130 84 200 80Q270 84 266 146Q264 184 232 206L206 222Q200 225 194 222L168 206Q136 184 134 146Z" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>

<!-- eyes: big anime ovals -->
<g>
  <ellipse cx="172" cy="158" rx="17" ry="22" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
  <ellipse cx="175" cy="161" rx="12" ry="17" fill="${p.eyes}"/><ellipse cx="175" cy="164" rx="7" ry="11" fill="#17131F"/>
  <circle cx="169" cy="151" r="5.5" fill="#FFFFFF"/><circle cx="180" cy="170" r="2.6" fill="#FFFFFF"/>
  <path d="M152 148Q168 132 192 142" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="8" fill="none"/><path d="M152 148L143 142M156 142L149 134" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
  <ellipse cx="230" cy="158" rx="16" ry="22" fill="#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
  <ellipse cx="232" cy="161" rx="11.5" ry="17" fill="${p.eyes}"/><ellipse cx="232" cy="164" rx="7" ry="11" fill="#17131F"/>
  <circle cx="226" cy="151" r="5.5" fill="#FFFFFF"/><circle cx="237" cy="170" r="2.6" fill="#FFFFFF"/>
  <path d="M212 142Q234 132 250 148" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="8" fill="none"/><path d="M250 148L259 142M246 142L253 134" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
</g>
<!-- brows -->
<path d="M150 128Q170 124 190 134" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/><path d="M212 134Q232 124 252 128" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>
<!-- nose, mouth, blush -->
<path d="M202 180L198 186" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<path d="M184 198Q204 208 226 190" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/><path d="M226 190L230 184" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<path d="M150 186L156 180M158 188L164 182M242 186L248 180M250 188L256 182" stroke="#FF6B8B" style="stroke:#FF6B8B" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<!-- front hair: swept bangs -->
<path d="M128 156Q116 96 160 78Q200 62 244 78Q284 96 272 156L262 124Q240 140 214 112Q222 134 204 142Q172 146 152 118Q142 132 140 150Z" fill="${p.hair}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M168 86Q200 74 234 86L228 98Q200 88 174 98Z" fill="${p.hairHi}"/>
<path d="M196 70Q190 48 210 36Q206 54 214 68Z" fill="${p.hair}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
</g>
`;
export interface WeaponPalette { metal: string; metalShade: string; guard: string; grip: string; gem: string }
export const swordSvg = (w: WeaponPalette) => `<!-- sword resting on the shoulder, blade up-right -->
<g transform="translate(20 -8) rotate(52 290 262)">
  <path d="M280 30L290 6L300 30L304 232L276 232Z" fill="${w.metal}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <path d="M290 12L300 30L304 232L290 232Z" fill="${w.metalShade}"/>
  <path d="M290 40L290 220" style="stroke:#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
  <rect x="254" y="230" width="72" height="16" rx="7" fill="${w.guard}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <rect x="280" y="246" width="20" height="46" rx="7" fill="${w.grip}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <circle cx="290" cy="298" r="10" fill="${w.gem}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
</g>`;
export const staffSvg = (w: WeaponPalette) => `<!-- staff in the fist -->
<g transform="translate(20 -8) rotate(14 290 262)">
  <rect x="283" y="96" width="14" height="270" rx="7" fill="${w.grip}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <path d="M291 102L297 102L297 360L291 360Z" fill="${w.metalShade}"/>
  <path d="M268 108Q258 66 290 56Q322 66 312 108Q300 118 290 118Q280 118 268 108Z" fill="${w.guard}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <circle cx="290" cy="84" r="14" fill="${w.gem}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><circle cx="285" cy="79" r="4.5" fill="#FFFFFF"/>
  <path d="M250 62L260 72M330 62L320 72M290 30L290 42" style="stroke:${w.guard}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>
</g>`;
export interface RobotPalette { armor: string; armorShade: string; joint: string; jointShade: string; trim: string; crystal: string; crystalShade: string; dark: string; darkShade: string }
export const robotSvg = (p: RobotPalette) => `
<defs></defs>
<!-- magic ring behind -->
<ellipse cx="200" cy="524" rx="140" ry="15" fill="#17131F" opacity=".2"/>

<!-- legs -->
<path d="M132 384L120 452L176 452L182 392Z" fill="${p.dark}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M160 388L154 452L176 452L182 392Z" fill="${p.darkShade}"/>
<path d="M268 384L280 452L224 452L218 392Z" fill="${p.dark}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M252 388L262 452L280 452L268 384Z" fill="${p.darkShade}"/>
<circle cx="150" cy="420" r="11" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><circle cx="250" cy="420" r="11" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M104 452L186 452Q196 480 190 508L92 508Q88 476 104 452Z" fill="${p.armor}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M160 454L186 452Q196 480 190 508L166 508Z" fill="${p.armorShade}"/>
<path d="M296 452L214 452Q204 480 210 508L308 508Q312 476 296 452Z" fill="${p.armor}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M276 454L296 452Q312 476 308 508L284 508Z" fill="${p.armorShade}"/>
<path d="M92 494L190 494L190 510L92 510Z" fill="${p.joint}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><path d="M210 494L308 494L308 510L210 510Z" fill="${p.joint}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>

<!-- left arm: shield of light -->
<path d="M96 220Q60 232 54 282L52 330L92 334L96 290Q100 268 112 258Z" fill="${p.armor}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<circle cx="92" cy="216" r="30" fill="${p.joint}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M92 190A28 28 0 0 1 92 244Z" fill="${p.jointShade}"/><circle cx="92" cy="216" r="10" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M40 326L104 332L100 376Q70 392 40 370Z" fill="${p.dark}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M22 300L70 282L118 300Q120 372 70 404Q20 372 22 300Z" fill="${p.crystal}" opacity=".92" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M70 300L70 384M40 330L100 330" style="stroke:#FFFFFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>

<!-- right arm: big fist raised with rune -->
<path d="M304 220Q346 214 354 170L358 130L318 122L312 164Q306 186 288 200Z" fill="${p.armor}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M338 126L358 130L354 170Q348 204 322 216Q340 180 338 126Z" fill="${p.armorShade}"/>
<circle cx="308" cy="216" r="30" fill="${p.joint}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M308 190A28 28 0 0 1 308 244Z" fill="${p.jointShade}"/><circle cx="308" cy="216" r="10" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M302 60Q340 44 372 62L378 112Q344 134 304 116Z" fill="${p.dark}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M350 54Q364 56 372 62L378 112Q366 122 352 126Z" fill="${p.darkShade}"/>
<path d="M318 70L318 108M336 64L336 112M354 64L354 112" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>
<path d="M300 30L310 44M340 14L340 32M380 30L370 44" style="stroke:${p.trim}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>

<!-- torso -->
<path d="M110 196L290 196L304 250L270 392L130 392L96 250Z" fill="${p.armor}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M250 196L290 196L304 250L270 392L236 392Q270 300 250 196Z" fill="${p.armorShade}"/>
<path d="M118 206L282 206L274 232L126 232Z" fill="${p.trim}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M140 330L170 380M260 330L230 380" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>
<!-- crystal core -->
<circle cx="200" cy="296" r="44" fill="${p.dark}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M200 258L228 296L200 334L172 296Z" fill="${p.crystal}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><path d="M200 258L228 296L200 334Z" fill="${p.crystalShade}"/><path d="M186 286L198 270L198 290Z" fill="#FFFFFF"/>
<path d="M162 296L148 296M238 296L252 296M200 248L200 240M200 344L200 352" style="stroke:#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<!-- belt -->
<path d="M128 372L272 372L268 396L132 396Z" fill="#17131F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><rect x="186" y="374" width="28" height="20" rx="4" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>

<!-- neck + head -->
<rect x="180" y="170" width="40" height="30" fill="${p.dark}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M116 80Q116 40 200 36Q284 40 284 80L278 150Q240 178 200 178Q160 178 122 150Z" fill="${p.armor}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M250 40Q284 50 284 80L278 150Q262 164 244 170Q266 110 250 40Z" fill="${p.armorShade}"/>
<!-- visor -->
<path d="M132 92L268 92L262 136Q200 152 138 136Z" fill="#17131F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M150 104L186 108L182 128L154 124Z" fill="${p.crystal}"/><path d="M250 104L214 108L218 128L246 124Z" fill="${p.crystal}"/>
<path d="M156 108L170 110L168 116L156 114Z" fill="#FFFFFF"/><path d="M222 110L236 108L236 114L222 116Z" fill="#FFFFFF"/>
<!-- crest, antenna-horns, wizard star -->
<path d="M186 40L200 -6L214 40Z" fill="${p.joint}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M118 84Q86 70 84 30Q110 40 130 64Z" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M282 84Q314 70 316 30Q290 40 270 64Z" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M200 58l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M170 156L230 156" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/><path d="M184 156L184 166M200 156L200 168M216 156L216 166" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
<!-- scarf/cape -->
<path d="M124 190Q200 214 276 190L282 206Q200 232 118 206Z" fill="${p.joint}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
`;
export interface MonsterPalette { u: string; body: string; bodyShade: string; belly: string; bellyShade: string; horn: string; hornShade: string; spike: string; socket: string; eye: string; mouth: string; eyesSvg: string; extraBack: string; extraFront: string }
export const monsterSvg = (p: MonsterPalette) => `
<defs>
<clipPath id="${p.u}-body"><path d="M70 250Q84 190 140 172Q200 150 260 172Q316 190 330 250Q322 330 286 380Q276 440 256 472Q200 494 144 472Q124 440 114 380Q78 330 70 250Z"/></clipPath>
<clipPath id="${p.u}-head"><path d="M90 170Q80 80 200 70Q320 80 310 170Q306 250 200 262Q94 250 90 170Z"/></clipPath></defs>
<ellipse cx="200" cy="524" rx="130" ry="15" fill="#17131F" opacity=".22"/>

${p.extraBack}<!-- tail -->
<path d="M286 430Q360 440 366 380Q368 350 346 340L352 366Q350 400 300 396Z" fill="${p.bodyShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M346 340L318 318L352 300L340 326L372 318Z" fill="${p.horn}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>

<!-- legs -->
<path d="M134 440Q110 470 112 506L176 506Q182 474 170 450Z" fill="${p.bodyShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M266 440Q290 470 288 506L224 506Q218 474 230 450Z" fill="${p.bodyShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M108 506L120 490L132 506L144 490L156 506L168 490L180 506Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M220 506L232 490L244 506L256 490L268 506L280 490L292 506Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>

<!-- body -->
<path d="M70 250Q84 190 140 172Q200 150 260 172Q316 190 330 250Q322 330 286 380Q276 440 256 472Q200 494 144 472Q124 440 114 380Q78 330 70 250Z" fill="${p.body}"/>
<g clip-path="url(#${p.u}-body)">
  <path d="M250 150L330 150L330 500L230 500Q290 400 250 150Z" fill="${p.bodyShade}"/>
  <path d="M150 300Q200 270 250 300Q262 400 236 462Q200 480 164 462Q138 400 150 300Z" fill="${p.belly}"/>
  <path d="M226 290Q250 296 250 300Q262 400 236 462L220 470Q244 390 226 290Z" fill="${p.bellyShade}"/>
  <path d="M158 340Q200 326 242 340M160 384Q200 370 240 384M168 428Q200 416 232 428" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
</g>
<path d="M70 250Q84 190 140 172Q200 150 260 172Q316 190 330 250Q322 330 286 380Q276 440 256 472Q200 494 144 472Q124 440 114 380Q78 330 70 250Z" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>

<!-- arms raised with claws -->
<path d="M84 290Q40 270 34 214Q34 196 50 190L76 200Q74 232 104 250Z" fill="${p.body}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M30 196Q28 172 50 166Q76 166 84 190Q78 212 54 214Q36 212 30 196Z" fill="${p.body}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M32 178L14 128L46 166Z M50 166L48 112L66 166Z M68 170L86 122L82 184Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M316 290Q360 270 366 214Q366 196 350 190L324 200Q326 232 296 250Z" fill="${p.bodyShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M370 196Q372 172 350 166Q324 166 316 190Q322 212 346 214Q364 212 370 196Z" fill="${p.bodyShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M368 178L386 128L354 166Z M350 166L352 112L334 166Z M332 170L314 122L318 184Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>

<path d="M84 222L58 196L98 196Z M104 200L88 168L124 182Z" fill="${p.spike}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M316 222L342 196L302 196Z M296 200L312 168L276 182Z" fill="${p.spike}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<!-- horns -->
<path d="M118 108Q84 80 92 26Q120 44 150 84Z" fill="${p.horn}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M112 96Q96 70 98 40Q116 60 134 86Z" fill="${p.hornShade}"/>
<path d="M282 108Q316 80 308 26Q280 44 250 84Z" fill="${p.horn}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M290 96Q304 70 302 40Q286 60 270 86Z" fill="${p.hornShade}"/>
<!-- ears -->
<path d="M92 150Q50 130 44 96Q80 100 106 124Z" fill="${p.body}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M308 150Q350 130 356 96Q320 100 294 124Z" fill="${p.bodyShade}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>

<!-- head -->
<path d="M90 170Q80 80 200 70Q320 80 310 170Q306 250 200 262Q94 250 90 170Z" fill="${p.body}"/>
<g clip-path="url(#${p.u}-head)"><path d="M262 60L330 60L330 270L236 270Q290 200 262 60Z" fill="${p.bodyShade}"/></g>
<path d="M90 170Q80 80 200 70Q320 80 310 170Q306 250 200 262Q94 250 90 170Z" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>
<!-- mane spikes -->
<path d="M150 78L164 44L182 72L200 34L218 72L236 44L250 78Q200 64 150 78Z" fill="${p.spike}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>

<path d="M104 126L190 152Q186 204 146 202Q108 194 104 126Z" fill="${p.socket}"/><path d="M296 126L210 152Q214 204 254 202Q292 194 296 126Z" fill="${p.socket}"/>
${p.eyesSvg}<!-- nose -->
<path d="M190 190L200 198L210 190Z" fill="#17131F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
<!-- mouth: jagged grin -->
<path d="M120 204Q200 232 280 204Q274 250 200 254Q126 250 120 204Z" fill="${p.mouth}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<path d="M128 208L142 230L156 214L170 236L186 220L200 240L214 220L230 236L244 214L258 230L272 208Q200 230 128 208Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M158 250L170 234L184 252Z M216 252L230 234L242 250Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
<path d="M176 244Q200 236 224 244Q200 252 176 244Z" fill="#FF6B8B"/>
${p.extraFront}`;
export const monsterEyesSvg = (p: MonsterPalette) => `<!-- eyes: angry slanted, glowing -->
<path d="M114 138L184 160Q178 192 148 190Q118 184 114 138Z" fill="${p.eye}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<ellipse cx="156" cy="168" rx="4" ry="15" fill="#17131F" transform="rotate(-12 156 168)"/><circle cx="146" cy="160" r="4.5" fill="#FFFFFF"/>
<path d="M286 138L216 160Q222 192 252 190Q282 184 286 138Z" fill="${p.eye}" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
<ellipse cx="244" cy="168" rx="4" ry="15" fill="#17131F" transform="rotate(12 244 168)"/><circle cx="234" cy="160" r="4.5" fill="#FFFFFF"/>
<path d="M106 126L188 154" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="8" fill="none"/><path d="M294 126L212 154" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="8" fill="none"/>
`;
export const itemSvg: Record<string, string> = {
  sword: `<g transform="translate(100 105) rotate(40)">
  <path d="M-11 -70L0 -94L11 -70L13 34L-13 34Z" fill="#EAF6FF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M0 -88L11 -70L13 34L0 34Z" fill="#9DBDE6"/>
  <path d="M0 -64L0 26" style="stroke:#fff" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
  <rect x="-34" y="32" width="68" height="15" rx="7" fill="#FFB81A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <rect x="-9" y="47" width="18" height="34" rx="6" fill="#7B4B2A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><circle cx="0" cy="86" r="9" fill="#FF2E7E" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
</g>
<path d="M40 60L52 70M36 86L50 88" style="stroke:#fff" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>`,
  shield: `<g transform="translate(300 105)">
  <path d="M-52 -54L0 -70L52 -54Q56 30 0 70Q-56 30 -52 -54Z" fill="#13BFC0" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <path d="M0 -70L52 -54Q56 30 0 70Z" fill="#0E8E90"/>
  <path d="M-30 -36L0 -46L30 -36Q32 18 0 44Q-32 18 -30 -36Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
  <path d="M0 -26l6 13 14 2-10 10 2 14-12-7-12 7 2-14-10-10 14-2z" fill="#FFB81A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
  <circle cx="-40" cy="-44" r="4" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/><circle cx="40" cy="-44" r="4" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
</g>`,
  potion: `<g transform="translate(500 105)">
  <path d="M-14 -62L14 -62L14 -30Q46 -10 46 26Q46 66 0 66Q-46 66 -46 26Q-46 -10 -14 -30Z" fill="#EAF6FF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <path d="M-42 10Q-20 -4 0 10Q20 24 44 10Q50 62 0 64Q-50 62 -42 10Z" fill="#FF2E7E"/>
  <path d="M20 16Q34 14 44 10Q50 62 0 64Q36 50 20 16Z" fill="#C4175C"/>
  <path d="M-14 -62L14 -62L14 -30Q46 -10 46 26Q46 66 0 66Q-46 66 -46 26Q-46 -10 -14 -30Z" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>
  <rect x="-20" y="-78" width="40" height="18" rx="6" fill="#7B4B2A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <path d="M0 22q-12-14-12-22a7 7 0 0 1 12-4a7 7 0 0 1 12 4q0 8-12 22z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
  <path d="M-30 -6Q-34 8 -30 22" style="stroke:#fff" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
  <circle cx="18" cy="-44" r="4" fill="#FF2E7E" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/><circle cx="30" cy="-66" r="6" fill="#FF2E7E" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
</g>`,
  staff: `<g transform="translate(100 325) rotate(20)">
  <rect x="-7" y="-30" width="14" height="110" rx="7" fill="#7B4B2A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M1 -26L7 -26L7 76L1 76Z" fill="#5A3519"/>
  <path d="M-24 -30Q-34 -72 0 -82Q34 -72 24 -30Q12 -20 0 -20Q-12 -20 -24 -30Z" fill="#FFD23F" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <circle cx="0" cy="-54" r="15" fill="#6B4CFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><circle cx="-5" cy="-59" r="5" fill="#fff"/>
</g>
<path d="M92 232L96 244M132 236L124 246M62 246L72 252" style="stroke:#6B4CFF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5" fill="none"/>`,
  scroll: `<g transform="translate(300 325) rotate(-8)">
  <path d="M-50 -46L44 -46L44 44L-50 44Z" fill="#FFF8EC" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><path d="M26 -46L44 -46L44 44L26 44Z" fill="#F0DDB8"/>
  <rect x="-60" y="-60" width="114" height="20" rx="10" fill="#FFB81A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/><rect x="-60" y="38" width="114" height="20" rx="10" fill="#FFB81A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <path d="M-34 -22L24 -22M-34 -6L10 -6M-34 10L24 10M-34 26L-4 26" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
  <path d="M22 18l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" fill="#FF2E7E" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
</g>`,
  helmet: `<g transform="translate(500 325)">
  <path d="M-56 30Q-60 -58 0 -62Q60 -58 56 30L30 36L30 -4L-30 -4L-30 36Z" fill="#EAF6FF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <path d="M22 -58Q60 -44 56 30L30 36L30 -4L22 -4Z" fill="#9DBDE6"/>
  <path d="M-56 30Q-60 -58 0 -62Q60 -58 56 30L30 36L30 -4L-30 -4L-30 36Z" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>
  <path d="M-8 -62Q0 -96 30 -92Q10 -80 8 -62Z" fill="#FF2E7E" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>
  <rect x="-8" y="-4" width="16" height="34" fill="#EAF6FF" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
  <path d="M-58 6L-30 6L-30 20L-58 22Z" fill="#FFB81A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/><path d="M58 6L30 6L30 20L58 22Z" fill="#E8A21A" stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"/>
</g>
<text x="100" y="208">Меч</text><text x="300" y="208">Щит</text><text x="500" y="208">Зелье</text><text x="100" y="428">Посох</text><text x="300" y="428">Свиток подсказки</text><text x="500" y="428">Шлем</text></g>`,
};
