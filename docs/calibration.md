# Camera calibration

A wide-angle camera bends the picture and looks at the bed from an angle, so the live view does not line up with the real bed. Calibration teaches Burnbox how the camera sees the bed, and then redraws the picture in bed millimetres. After that the camera underlay (the `C` key) sits exactly under the grid and rulers, and a click on the picture is a real position on the bed.

It uses the printed **Ortur calibration mat**: 30 × 20 white dots, 10 mm apart, each 6.15 mm wide. You click a few dots in a camera picture, Burnbox finds the rest, and it fits a model of the camera: perspective plus lens distortion. The result is saved in your configuration as a named **profile**, so it survives restarts and updates.

## What you need

- The calibration mat, lying flat on the bed. It covers 290 × 190 mm of dots; the margin around them is 15 mm or so, so the mat is bigger than the bed. It does not have to be centred, but it must not move while you calibrate.
- A camera set up in [Device settings, Camera](/machine) (a USB camera or a network URL) and saved.
- The laser connected and **homed**, if you want to use it to check the result. Homing is not needed to place the dots, only for the laser tools.

## Open it

Any of these:

- Camera view on (`C`), then the **Calibrate** chip next to *Fit bed* (it reads **Calibration** once you have a profile).
- Machine sheet, camera column, **Calibrate camera…**
- Device settings, Camera, **Calibrate camera…** (it says *Calibration profiles…* once you have one).

The calibration opens over the whole app. It works on the camera you have **saved**: if you just picked another camera, save first. `Esc` closes it (it asks first if there are unsaved changes), unless something is moving: then `Esc` stops it.

## Step by step

### 1. Mat setup

On the **Mat setup** tab:

| Field | Meaning |
|---|---|
| Dots in X / Y | 30 and 20 for the Ortur mat. |
| Spacing | Distance between dots, 10 mm. Use 0.05 mm steps if your mat is a little off. |
| Dot width | 6.15 mm. Burnbox uses it to tell dots from other bright things in the picture. |
| Lower-left X / Y | Where the **front-left dot** (column 1, row 1) sits on the bed, in mm. By default the mat is assumed to be centred. |

Changing the number of dots or the spacing clears the dots you picked, because they would mean something else. Changing the position keeps them and refits.

The line under the fields shows which part of the bed the dots cover, and turns red if it reaches outside the bed.

**Which dot is column 1, row 1?** The one at the **front-left** of the bed, close to where the laser head goes when it homes (X 0, Y 0). Do not go by the lower-left of the picture: many cameras show the bed mirrored or turned (see [Orientation](#orientation)).

### 2. Click the corner dots

Click the dots in the picture as the instruction bar asks. It names the dot (`column 1, row 1, front-left`) and its position in mm. The order is the four corners first, then the middle of each edge, the centre and four more spread across the mat: 13 dots, which pin down the lens curvature. Four corners are enough to straighten the perspective.

The picture is a snapshot. Use **New snapshot** if the lighting changed. Use **Undo** or **Start over** for mistakes, or drag a dot to move it.

Once four dots are placed the bar shows the fit: the **average error in mm** (green below 1 mm, red above). A faint white dot per mat position shows where the fit expects every dot, which helps you see whether the next click lands on a real dot.

### 3. Find all dots

Press **Find all dots**. Burnbox looks for light, round blobs the size of a dot in the picture, matches each to its place on the mat, refits, and repeats a few times. On a good picture it finds all 600 dots in well under a second and the error drops to a fraction of a millimetre. Dots hidden behind the gantry or the cable chain are simply left out; the fit uses the rest.

If it cannot find them: check *Dot width*, check the mat position, or make the picture less washed out. You can also keep clicking dots by hand: after the 13 guided dots, a click snaps to the nearest dot that is still free.

### 4. Check the orientation

See [Orientation](#orientation) below. This is the step that catches a flipped or mirrored picture.

### 5. Save

Press **Save profile** (or **Save changes** for an existing one). The profile is written to `burnbox.json` with the mat and every picked dot, so you can open it again and edit it.

## The calibration view

**Header:** a red **Stop** button whenever the head moves, a job runs or the laser fires (`Esc` does the same, and only closes the view when nothing moves), the laser position (or *laser offline* / *not homed*), **Reconnect** while the laser is offline, **Home**, the zoom controls, **Hide panel** (gives the picture the full width) and the three tabs.

**Profile bar:** the profile you are editing, its name, whether it is in use, and the save buttons. See [Profiles](#profiles).

**Tabs:**

- **Mat setup**: the fields above.
- **Dots (n)**: the tools and a list of every placed dot with its column and row, its mat position in mm and its error in mm. The tab opens by itself when you place the first dot. Clicking a row highlights the dot in the picture; the ✕ removes it. For the selected dot: **Move laser here** and **It is under the laser** (below).
- **Laser**: position fields, the direction pad with **Home**, step, speed and continuous jog, plus **Park at back** / **Park at front**. Use it to move the head out of the camera's view when it hides part of the mat. The picture refreshes when the head stops.

**Zoom and pan:** the mouse wheel (or a pinch) zooms around the pointer, up to 12×. The − / + buttons and the keys `-`, `+`, `0` (fit) zoom around the middle. Move the picture with a right-drag, a middle-drag or Space + drag. A plain left-drag places and moves dots.

**Markers:** placed dots show as rings, labelled `column,row` (up to 60 dots). The **green crosshair** labelled *laser* is where the calibration thinks the laser head is. It only shows when the laser is connected and homed.

## Orientation

A camera does not have to look at the bed the way you do. It can show it mirrored, upside down or turned. Dots numbered the wrong way round fit **just as well** as the right way, so the error does not tell you. The calibrated picture then looks flipped against the laser: for example, you home the laser and the picture shows it moving to the upper-left corner while the head icon says lower-left.

Only the laser knows where the head really is. On the **Dots** tab:

1. Home the laser. The head parks at the front-left.
2. Press **Check with the laser**, then click the laser head in the picture.
3. Burnbox tries every numbering (as picked, rows flipped, columns flipped, turned 180°), and tells you which one puts the head where the controller says it is. Press **Apply** to relabel the dots.

**Flip rows**, **Flip columns** and **Turn 180°** do the same relabelling by hand. They never move a dot; only which mat dot each one is changes. After applying, the green crosshair should sit on the real head.

## Checking and adjusting with the laser

The laser is the ground truth. Select a dot in the list, then:

- **Move laser here** sends the head to that dot's mat position. If the head lands on the dot, the mat position is right.
- **It is under the laser** says that this dot is under the head right now: the mat position (*Lower-left X / Y*) is set from the head position. Picked dots are kept and the fit follows. Use it when the mat is not where you typed it, or to fine-tune. **Lower-left dot is under the laser** on the Mat setup tab does the same for column 1, row 1.

Both need the laser connected, **homed and standing still**. Before homing the position the controller reports means nothing, and while the head moves it is a moving target, so these stay off (the header says *not homed*). *Check with the laser* is cancelled if the head starts moving, and it refuses a snapshot taken with the head somewhere else: press **New snapshot** and check again.

## Profiles

You can keep several calibrations, for example one per camera mount or lens, and the old ones are never lost. The **profile bar** has:

- A **profile list**; *＋ New profile* starts an empty one.
- The **name**; edit it and press **Rename** (or Enter). A rename saves only the name, so it works for a profile that has no dots.
- **Use this profile**: makes it the calibration in use. The one in use is marked *(in use)*.
- **Save changes** / **Save profile**: stores the dots on screen into this profile. A new profile becomes the one in use.
- **Save as new**: a copy with the changes, leaving the original as it was.
- **Delete**: removes the profile (it asks first). If it was in use, no calibration is in use afterwards.

Up to 20 profiles. Switching profile while there are unsaved changes asks first. A profile remembers the camera it was made for. If you pick another camera in the settings, the profile in use is dropped (the profiles stay), and the profile bar says *made for another camera* when you open a profile from a different one.

A calibration saved by an earlier version becomes the first profile, called *Calibration*. It has no stored dots, so you can use, rename and delete it, but to refine it make a new profile.

## Using the calibration

With the camera view on (`C`) and a profile in use, the underlay is the **calibrated** picture. The chip next to *Fit bed* switches between **Calibrated** and **Raw picture**, which is the picture exactly as the camera sends it, stretched to the bed. Use *Raw* to see what the camera sees, or to rule out the calibration if something looks wrong.

If the calibration cannot be applied, the chip reads **Raw (not calibrated)** and a warning on the bed says why. This happens without WebGL, or with a network camera on another address that does not allow reading its picture. What you see is then the raw picture and is *not* where things are on the bed.

Because the picture matches the bed when it is calibrated, the **Move laser** tool (`J`) and the bed rulers all work on what you see.

## Copy table

**Copy table** (Dots tab) copies the calibration as text, for a bug report:

```
Burnbox camera calibration: Calibration 1
camera: /dev/video0   frame: 1280 x 720 px
mat: 30 x 20 dots, spacing 10 mm, dot 6.15 mm, lower-left dot at X 5 Y 10 mm
fit: rms 0.312 mm, k1 -0.09914, k2 -0.00314
H: 224.829, 33.85754, ...
laser (bed): X 0.00 Y 0.00, homed, appears at px 223.4, 119.1
dots: 600
column,row,X_mm,Y_mm,px_x,px_y,error_mm
1,1,5,10,121.3,658.2,0.3
...
```

Each line is a dot: its column and row, where the mat says it is (mm), where you or Burnbox put it in the picture (pixels) and how far the fit puts it from the mat position (mm). The copy also works when Burnbox is opened over plain `http`, which is how a Raspberry Pi is normally reached.

## Troubleshooting

| What you see | What to do |
|---|---|
| *Find all dots* finds few or none | Check *Dot width* and the mat position. A washed-out picture (a bright light on the glossy mat) hides the dots; reduce the glare. |
| Error above 1 mm | A wrongly clicked dot. Open the Dots tab, look for rows in red (over 2 mm) and fix or remove them. |
| The head is in the wrong corner of the calibrated picture | Orientation. Use **Check with the laser**. |
| The head is near, but not on, the right place | The mat is not where you typed it. Use **It is under the laser** on a dot under the head, or nudge *Lower-left X / Y* in 0.1 mm steps. |
| Laser tools are off | *not homed*: press **Home** in the header. *laser offline*: **Reconnect**. |
| The browser will not let Burnbox read the picture | A network camera on another address must allow it (CORS). The built-in USB stream always works. Until then you can still place the dots by hand. |
| A note says the dots were *scaled* or *not loaded* | The camera now sends another resolution than when the profile was made. With the same shape the dots are scaled (check them, then save); with a different shape they cannot be carried over, so start the dots again. *Use this profile* also warns about a profile made for another shape. |
| The calibrated picture is empty | The calibration places the bed outside the camera picture. Switch to *Raw picture* to see the camera, then re-check the mat position and orientation. |

## Where it is stored

In `burnbox.json`, under `camera`: `calibrations` (the profiles, each with its mat, picked dots and fit), `activeCalibration` (the ID of the one in use) and `calibration` (a copy of the one in use, set by Burnbox). The file is kept when you update or redeploy. Saving a calibration does not interrupt the live camera picture.
