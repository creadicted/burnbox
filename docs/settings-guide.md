# Settings guide and test grid

The book icon in the top bar opens the guide: **Basics**, **Starting values**, **Test grid** and **Fix problems**.

![Guide basics](/screenshots/10-guide-basics.png)

## Test grid

Find your settings in a few small rounds on one scrap, instead of one big board.

![Test grid](/screenshots/11-guide-test-grid.png)

1. **Round 1** is a board of 5 × 5 squares of 5 mm (about 42 × 42 mm), centred on the values of your material: engrave squares vary power across and speed down; cut squares vary the number of passes across and speed down. *Engrave grid* and *Cut grid* burn one grid, *Both* puts them side by side (about 92 × 42 mm). It is placed in the front left corner of the bed (move it with the job position fields if your scrap lies elsewhere). Frame it, then hold Start.
2. **Click the square you like on the bed**: the darkest even one for engraving, the first clean cut-out for cutting. The test grid panel in the inspector shows its settings.
3. **Refine around it** (in that panel) loads the next round as a new job: the same 5 × 5 board, centred on your square with half the step between squares, placed to the right of the last board (on a new row behind it when the row is full). If your square was on the edge of the grid, the step stays the same and the range moves past that edge, because the best setting lies further out. Power never goes above 100 %. Each round is numbered in its title (for example *ENGRAVE 2*).
4. Repeat until two neighbouring squares look the same, then **Save** the one you picked into your material.

*Start over* (in the panel, or *Burn a new test grid* in the guide) begins a new session with round 1, placed after the boards already on the bed so nothing is burned over. The grid is loaded as a normal job, so Frame, Start and Stop work as usual.
