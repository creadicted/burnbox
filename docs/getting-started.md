# Getting started

[Install it first](/install) on a Raspberry Pi, Windows, macOS or Linux. Burnbox is a single program that talks to the laser over USB and serves its control screen to any browser on your network.

::: tip No laser at hand?
Start it with `-sim` (`go run . -sim`, or `make dev`) to use the built-in simulator. Every screenshot in this documentation was taken against it.
:::

## The workspace

![Empty bed](/screenshots/13-plain-bed.png)

- **Top bar**: the three steps (Place, Frame, Burn), the material chip, the machine chip, the settings guide and the day/night scheme.
- **Tool bar** (left): select, pan, measure, inspect, frame an area, move the laser, camera, material preview, grid and snap, open a file, undo.
- **Bed**: your work area, drawn to scale with rulers.
- **Inspector** (right): the file, its position, the laser controls and the run bar.

Open an SVG, an image (PNG, JPG) or a G-code file with the **Open file** tool, or drop it on the bed, then continue with [Place](/place).

## Light and dark

The **Workshop** scheme is a light theme for bright rooms. Switch with the sun button in the top bar.

![Workshop scheme](/screenshots/12-workshop-scheme.png)
