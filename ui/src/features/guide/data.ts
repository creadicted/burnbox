// Text and numbers of the settings guide. Typical values are for 20 W diode lasers.

/** Energy per millimetre (relative) → what it looks like on 3 mm plywood. Rough model for intuition only. */
export const LV: [number, string][] = [[.03,'Nothing visible'],[.08,'Light engraving'],[.25,'Medium to dark engraving'],[.8,'Very dark, slightly sunken'],[2.5,'Deep score line, not through'],[5,'Almost through: add a pass'],[13,'Cuts through 3 mm plywood'],[1e9,'Through, but edges char: go faster']]

export const energy = (power: number, speed: number, passes: number) => (power / 100) * passes * 1000 / Math.max(speed, 1)
export const level = (power: number, speed: number, passes: number) => {
  const e = energy(power, speed, passes)
  return (LV.find((l) => e < l[0]) ?? LV[LV.length - 1])[1]
}

export type Illustration = 'energy' | 'interval' | 'overscan' | ''
/** key, title, unit, typical range, description, label A, text A, label B, text B, illustration */
export type Setting = [string, string, string, string, string, string, string, string, string, Illustration]
export const SET = [
 ['power','Power','%','Cut 100, engrave 20 to 60','How hard the laser fires, as a share of full output ($30, S1000 on the R2). Power and speed work as a pair: what counts is the energy each millimetre receives, so try the simulator below.','If too high','Wide charred kerf, flames, engravings that bleed and smear','If too low','Pale engraving, cuts that stay attached','energy'],
 ['speed','Speed','mm/min','Cut 150 to 500, engrave 2000 to 6000','How fast the head moves while firing. Half the speed is roughly double the energy per millimetre. Fast engraving looks crisper; very slow cuts char the edges.','If too fast','Pale engraving, cuts do not go through','If too slow','Charring, wide kerf, flare-ups, longer jobs','energy'],
 ['passes','Passes','×','1 to 3','Runs the same path again. For thick material two faster passes beat one slow one: less charring and a narrower kerf. Each pass costs the full time again.','Too many','Wasted time, wider kerf, scorched edges','Too few','Parts stay attached at the bottom layer','energy'],
 ['interval','Line interval','mm','0.08 to 0.15, default 0.1','Gap between raster lines when engraving images. 0.1 mm is 254 lines per inch, close to the width of one burnt line on the R2. Halving the gap doubles the time.','If too wide','Visible stripes, pale image, but faster','If too narrow','Lines overlap, image goes dark and muddy, much slower','interval'],
 ['overscan','Overscan','mm','2 to 5, default 3','For images, the head runs a little past each edge so it is at full speed when the laser fires. Burnbox needs that room on the bed, which is why it refuses a job right at the edge.','If too large','Needs more free space around the job, slightly slower','If too small','Darker bands along the left and right edges of images','overscan'],
 ['air','Air assist','','On for cutting, either for engraving','Blows smoke and flame out of the cut. Cleaner edges, deeper cuts and a cleaner lens. Burnbox switches it with M8 and M9 at the start and end of a job.','When on','Slightly lighter engraving on soft woods','When off','Flames, sooty edges, smoke residue on the lens',''],
 ['frame','Frame power','%','0.5 to 1','Brightness of the dot while framing. With laser mode on, 1 % glows enough to follow without marking the wood.','Above 2 %','Leaves a faint line on light wood','At 0','The dot is invisible, framing shows nothing',''],
 ['$32','Laser mode','$32','Must be 1','Tells GRBL the tool is a laser: it switches off during travel moves and scales power down in corners. Burnbox checks it on connect and offers a Fix button.','If 0','Burnt dots at every corner and pause, jerky motion','Fix','Burnbox sends $32=1 and re-reads the settings',''],
 ['$30','Max power','$30','1000 on the R2','The S value that means 100 %. Burnbox reads it and scales every power setting to it.','If it does not match','Every power percentage is wrong, usually far too strong','Normal','Leave it at the factory value',''],
 ['$22','Homing','$22','1, enabled','Lets the R2 find 0,0 with its end stops. Positions on the bed only match the machine after homing.','If off','Jobs land in the wrong place after a restart','When on','Home once after switching on, Burnbox reminds you','']] as Setting[]

/** symptom, cause, fix */
export const FIX: [string, string, string][] = [['Cut does not go through','Not enough energy, dirty lens, wrong focus','Add one pass or slow the cut by 50 mm/min. Clean the lens, check the focus spacer.'],['Black, sooty cut edges','Too slow, flames','Go faster with one extra pass. Air assist on.'],['Brown haze around engravings','Smoke settling on the surface','Air assist on, masking tape on the wood, wipe with a damp cloth.'],['Engraving too pale','Too little energy','Raise power by 10 or lower speed by a third.'],['Photo looks dark and muddy','Lines overlap, threshold too low','Line interval 0.12, dither on, lighter threshold.'],['Dark stripes at image edges','Overscan too small','Overscan up to 4 mm.'],['Burnt dots at corners','Laser mode off','Set $32 to 1 in the Machine screen.'],['Job lands in the wrong place','Not homed since power-on','Home first, check that $22 is enabled.'],['Wavy or doubled lines','Loose belts or too fast','Tighten the belts, engrave below 6000 mm/min.'],['Parts shift before the cut ends','Sheet not flat','Pin the sheet down. Burnbox already cuts inner shapes first.']]

export const NEVER = 'PVC and vinyl (chlorine gas, corrodes the machine), polycarbonate, ABS, fibreglass, foam and polystyrene (fire). Clear and blue acrylic let the diode light pass through and will not cut.'

/** Colour of plywood after a burn of the given energy. */
export function woodBurn(e: number) {
  const t = 1 - Math.exp(-e * 5)
  const a = [201, 167, 122], b = [43, 22, 7]
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`
}

