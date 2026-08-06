# Planform room planner

A private, local furniture planning app calibrated to the supplied floor plan.

## Run it

1. Open PowerShell in this folder.
2. Run `npm run dev`.
3. Open `http://localhost:3000` in a browser.

Furniture, labels, positions, and the project name save automatically in that browser. Use **Export PDF** to download a clean, scaled copy of the current layout.

Use **Calibrate from two points** to click both ends of a known measurement on the drawing and enter its real length. Recalibration preserves every furniture item’s position relative to the plan.

The **Saved layouts** section supports named layouts, blank alternatives, duplicates, and portable JSON backup/import. Imported backups are added alongside existing layouts rather than replacing them.

## Controls

- Drag furniture to move it; placement snaps in millimetres.
- Select a piece to edit its label, exact dimensions, position, rotation, and colour.
- Press `R` to rotate 15°, arrow keys to nudge, and `Delete` to remove.
- Create reusable furniture from the **+** button in the furniture collection.
- The starter collection includes the requested 2,200 × 850 mm dining table, 2,500 × 1,000 mm lounge, and 2,500 × 950 mm island bench.
