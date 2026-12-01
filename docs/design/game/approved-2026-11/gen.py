import re, sys
import os
D = os.path.dirname(os.path.abspath(__file__)) + "/"
INK = "#17131F"
W = {"l": "6", "ll": "8", "m": "4.5", "s": "3"}

def declass(svg):
    def fix(m):
        tag = m.group(0)
        cm = re.search(r'\sclass="([^"]*)"', tag)
        if not cm: return tag
        cls = cm.group(1).split()
        tag = tag.replace(cm.group(0), "")
        add = []
        if "ink" in cls:
            add += [f'stroke="{INK}"', 'stroke-linecap="round"', 'stroke-linejoin="round"']
        for k in ("ll", "l", "m", "s"):
            if k in cls: add.append(f'stroke-width="{W[k]}"'); break
        if "n" in cls:
            tag = re.sub(r'\sfill="[^"]*"', "", tag); add.append('fill="none"')
        if "t" in cls: return ""
        end = "/>" if tag.endswith("/>") else ">"
        return tag[: -len(end)] + " " + " ".join(add) + end
    return re.sub(r"<[a-zA-Z][^<>]*>", fix, svg)

def body(name):
    s = open(D + name + ".svg").read()
    s = re.sub(r"<defs>.*?</defs>", lambda m: re.sub(r"<style>.*?</style>", "", m.group(0), flags=re.S), s, flags=re.S)
    inner = s[s.index(">", s.index("<svg")) + 1 : s.rindex("</svg>")]
    return inner

def drop(s, *needles):
    out = []
    for line in s.split("\n"):
        if any(n in line for n in needles): continue
        out.append(line)
    return "\n".join(out)

def grab(s, start_marker, open_tag_prefix):
    i = s.index(start_marker); j = s.index(open_tag_prefix, i)
    # find the matching </g>
    depth, k = 0, j
    while True:
        o = s.find("<g", k); c = s.find("</g>", k)
        if o != -1 and o < c: depth += 1; k = o + 2
        else:
            depth -= 1; k = c + 4
            if depth == 0: break
    return s[i:k], s[:i] + "${p.weapon}" + s[k:]

BG = ['<rect y="-20"', 'cy="262" r="176"', 'opacity=".55"', 'opacity=".5"><circle', 'stroke-dasharray="4 16"', '<g fill="#13BFC0"><path d="M60 120']

def tokens(s, mapping):
    for hexv, tok in mapping.items():
        s = re.sub(re.escape(hexv), "${" + tok + "}", s, flags=re.I)
    return s

def ids(s, names):
    for n in names:
        s = s.replace(f'id="{n}"', f'id="${{p.u}}-{n}"').replace(f"url(#{n})", f"url(#${{p.u}}-{n})")
    return s

def esc(s): return s.replace("`", "\\`")

out = ['/* Generated from the approved vector sketches (docs/design/game/APPROVED-TEEN-2026-11.md). Do not edit by hand:',
       ' * the drawing lives in these SVG strings; colours and slots are filled in by ApprovedArt.tsx. */', '']

HERO_MAP = {"#F7C79A": "p.skin", "#F2B98A": "p.skin", "#E09A68": "p.skinShade",
            "#13BFC0": "p.coat", "#17A5A8": "p.coat", "#0E8E90": "p.coatShade",
            "#FF2E7E": "p.scarf", "#C4175C": "p.scarfShade", "#241B3A": "p.hair", "#5B4A8C": "p.hairHi",
            "#3B3F8F": "p.legs", "#2A2C6B": "p.legsShade"}
GIRL_MAP = {"#C98A55": "p.skin", "#A86A3C": "p.skinShade", "#FF7A2F": "p.coat", "#C9541A": "p.coatShade",
            "#6B4CFF": "p.scarf", "#4A31C4": "p.scarfShade", "#E8457A": "p.hair", "#B82A5C": "p.hairShade", "#FF8FB3": "p.hairHi",
            "#2B2440": "p.legs", "#1B1630": "p.legsShade", "#8A5CFF": "p.eyes"}

# --- heroes
hero = declass(drop(body("hero"), *BG))
sword, hero = grab(hero, "<!-- sword resting", "<g transform")
girl = declass(drop(body("girl"), *BG))
staff, girl = grab(girl, "<!-- staff in the fist", "<g transform")
# the girl's eye colour is its own token; the scout's iris follows the coat
hero = tokens(ids(hero, ["face", "jk"]), HERO_MAP)
girl = tokens(ids(girl, ["face", "jk"]), GIRL_MAP)
out.append("export interface HeroPalette { u: string; skin: string; skinShade: string; coat: string; coatShade: string; scarf: string; scarfShade: string; hair: string; hairShade: string; hairHi: string; legs: string; legsShade: string; eyes: string; weapon: string }")
out.append(f"export const scoutSvg = (p: HeroPalette) => `{esc(hero)}`;")
out.append(f"export const mageSvg = (p: HeroPalette) => `{esc(girl)}`;")
# weapons share the hand frame of both figures
out.append("export interface WeaponPalette { metal: string; metalShade: string; guard: string; grip: string; gem: string }")
sword = tokens(sword, {"#EAF6FF": "w.metal", "#9DBDE6": "w.metalShade", "#FFB81A": "w.guard", "#7B4B2A": "w.grip", "#FF2E7E": "w.gem"})
staff = tokens(staff, {"#7B4B2A": "w.grip", "#5A3519": "w.metalShade", "#FFD23F": "w.guard", "#7FE3D2": "w.gem"})
out.append(f"export const swordSvg = (w: WeaponPalette) => `{esc(sword)}`;")
out.append(f"export const staffSvg = (w: WeaponPalette) => `{esc(staff)}`;")

# --- robot
robot = declass(drop(body("robot"), *BG))
ROBOT_MAP = {"#EAF6FF": "p.armor", "#A9C6E8": "p.armorShade", "#FF2E7E": "p.joint", "#C4175C": "p.jointShade",
             "#13BFC0": "p.trim", "#7FE3D2": "p.crystal", "#2FBFA8": "p.crystalShade", "#3B3F8F": "p.dark", "#2A2C6B": "p.darkShade"}
robot = tokens(robot, ROBOT_MAP)
out.append("export interface RobotPalette { armor: string; armorShade: string; joint: string; jointShade: string; trim: string; crystal: string; crystalShade: string; dark: string; darkShade: string }")
out.append(f"export const robotSvg = (p: RobotPalette) => `{esc(robot)}`;")

# --- monster: eyes are a slot so the defeated boss can show dizzy eyes
mon = declass(drop(body("monster"), *BG))
i = mon.index("<!-- eyes: angry"); j = mon.index("<!-- nose -->")
eyes = mon[i:j]; mon = mon[:i] + "${p.eyesSvg}" + mon[j:]
i = mon.index("<!-- scar + anger mark -->"); mon = mon[:i] + "${p.extraFront}"
mon = mon.replace("<!-- tail -->", "${p.extraBack}<!-- tail -->", 1)
MON_MAP = {"#E8356B": "p.body", "#B3264F": "p.bodyShade", "#FFB88A": "p.belly", "#E88E5C": "p.bellyShade",
           "#FFD23F": "p.horn", "#E8A21A": "p.hornShade", "#3A2466": "p.spike", "#7A1638": "p.socket", "#FFF36B": "p.eye", "#3A0F2A": "p.mouth"}
mon = tokens(ids(mon, ["body", "head"]), MON_MAP)
eyes = tokens(eyes, MON_MAP)
out.append("export interface MonsterPalette { u: string; body: string; bodyShade: string; belly: string; bellyShade: string; horn: string; hornShade: string; spike: string; socket: string; eye: string; mouth: string; eyesSvg: string; extraBack: string; extraFront: string }")
out.append(f"export const monsterSvg = (p: MonsterPalette) => `{esc(mon)}`;")
out.append(f"export const monsterEyesSvg = (p: MonsterPalette) => `{esc(eyes)}`;")

# --- items: one string each, in the sheet's own coordinates
items = declass(open(D + "items.svg").read())
items = items[items.index("</g>", items.index('<g id="tiles">')) + 4 :]
parts = re.split(r"\n<!-- (\w+)[^>]*-->\n", items)
names = {"sword": "sword", "shield": "shield", "potion": "potion", "staff": "staff", "scroll": "scroll", "helmet": "helmet"}
lst = []
for k in range(1, len(parts), 2):
    nm = parts[k]; seg = parts[k + 1]
    seg = re.sub(r"<g [^>]*font[^>]*>.*$", "", seg, flags=re.S)  # drop the caption row
    seg = seg.split("</svg>")[0].strip()
    lst.append(f'  {names.get(nm, nm)}: `{esc(seg)}`,')
out.append("export const itemSvg: Record<string, string> = {\n" + "\n".join(lst) + "\n};")
open(sys.argv[1], "w").write("\n".join(out) + "\n")
print("ok", len("\n".join(out)))
