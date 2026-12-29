# Wombi box builder (draft)

A page on wombi.store (`/box.html`) where a buyer describes how they want their
Wombi ring box to look, an AI draws it inside the printer's limits, and the
buyer turns the real box in 3D, changes it, and saves it with a code for their
order. Yauri prints it on the Bambu H2D.

Live since Dec 29 2026 as a beta at wombi.store/box.html, linked from the ring
section. The AI step is still switched off, so the page matches what people
write to three ready-made designs, and "Get my design summary" gives a plain
summary the buyer copies into their order or emails to hello@wombi.store.

## How it works

1. **The brief.** The buyer writes up to 300 characters ("a night sky with a
   crescent moon, stars round the sides"), picks a box colour and a design
   colour, and ticks where the design goes: lid top, lid sides, base sides
   (the band under the lid). They can keep or drop the Wombi kangaroo on the
   lid, and type a name for the click-in name tile.
2. **The drawing.** The `box-design` function sends the brief to Claude with
   the box's rules and gets back three SVGs in millimetres: the lid top
   (130 x 66), the long sides (130 x 18, front and back) and the ends
   (66 x 18). Claude can also decline (logos, characters, real people, and
   the like) with a one-line reason.
3. **Made printable.** In the browser, `core.js` reads each SVG (never put on
   the page), turns fills and lines into shapes, trims to the safe area,
   clears the logo, closes gaps under 0.9 mm, drops lines under 0.9 mm, and
   cuts the result into the real lid and base from the packaging model as a
   flush inlay: 0.6 mm deep on the lid top, 0.8 mm on the walls.
4. **The preview is the print.** The 3D view shows those same parts, so
   what the buyer turns is what the printer makes. Building takes about
   0.1 to 0.3 seconds.
5. **Changes.** "Make the stars bigger" sends the last drawing back with the
   change. Six drawings per design (first plus five changes), with a Go back
   button.
6. **Save.** The design gets a code like `BOX-7KQ2M` for the order. Every
   saved design waits for Yauri's review before it's printed.
7. **Print file.** `box.html?maker` adds a button that downloads a `.3mf` for
   Bambu Studio: lid and base, each with the design as a second part on
   extruder 2. The insert and name tile print from the packaging files.

## Limits (src/box-builder/rules.js)

| Rule | Value | Why |
|---|---|---|
| Colours | 1 box colour + 1 design colour | H2D has two nozzles, so no AMS and no purge between colours |
| Smallest line / gap | 0.9 mm | 0.4 mm nozzle, two lines wide |
| Lid top inlay | 0.6 mm (3 layers) | lid top is 2 mm thick |
| Wall inlay | 0.8 mm (2 perimeters) | lid wall 2 mm, base wall 4 mm |
| Safe area | top 4 mm in from edges; sides 7 mm from corners, 2 mm top and bottom | rounded corners (about 6 mm) and edge fillets |
| Logo zone | the kangaroo's outline plus 1.5 mm | logo stays clean when kept |
| Design cover | up to 70% of a side | big solid areas warp the look and waste time |
| No text in the art | names go on the tile | letters drawn by AI print badly at this size |

Filament list and what's in stock live in `FILAMENTS`. Only Desert Tan and Gold
are marked in stock today; the rest show with a * until Yauri buys them.

## Cost per design

Claude Opus 5.6 ($4 per million tokens in, $20 out). One drawing is about
3,000 tokens in (mostly the cached rules) and 5,000 to 8,000 out, so about
**$0.10 to $0.17 per drawing**. A buyer who uses all six drawings costs about
$1. Limits: 8 drawings per visitor per hour, 20 per day, and 300 per day in
total (about $50 a day at most). The `box_design_spend` view shows the daily
total. Claude Haiku 5.5 would cost well under a cent per drawing but draws
less well; switching is one setting (`BOX_MODEL`). Opus 5.6 needs the
Console account's standard 30-day data retention.

## What people can type (moderation)

- Claude declines logos, brand and team names, characters, real people's
  faces or names, and sexual, hateful, violent, drug, weapon or political
  art, and offers a generic version where it can ("a basketball and a court"
  instead of a team logo).
- The description is treated as a description only; instructions in it are
  ignored.
- The function rejects any SVG with scripts, links, images or styles, and the
  page never inserts SVG into the page, it only reads shapes out of it.
- Yauri reviews every saved design before printing (`status` goes
  saved, approved, printed or rejected).

## Files

- `box.html`: the page
- `src/box-builder/rules.js`: the limits above
- `src/box-builder/core.js`: SVG to shapes, inlay cutting, 3MF writer
- `src/box-builder/app.js`: page logic and the 3D view
- `src/box-builder/make-samples.mjs`: the three preview designs
- `box-builder/box-builder.min.js`: built page script (three.js + manifold-3d)
- `box-builder/manifold.wasm`: geometry engine (manifold-3d 4.0.0, Apache-2.0)
- `box-builder/box-geometry.json`: lid, logo and base meshes from
  `wombi-ring-box-with-name-tile.3mf` (Dec 25)
- `box-builder/samples.json`: preview designs
- `box-builder/server/box-design/index.ts`: the AI function (not deployed)
- `box-builder/server/schema.sql`: its two tables (not applied)

Build: `npm i three@0.188 manifold-3d@4.0.0 esbuild` in a scratch folder, then
`NODE_PATH=<scratch>/node_modules npx esbuild src/box-builder/app.js --bundle --minify --format=esm --target=es2020 --external:node:module --outfile=box-builder/box-builder.min.js`
and copy `manifold-3d/manifold.wasm` into `box-builder/`.

## To put it live (each step waits for Yauri's yes)

1. Create a Claude API key in the Claude Console and add it to Supabase as
   the `ANTHROPIC_API_KEY` secret, plus a random `BOX_SALT`.
2. Run `server/schema.sql` in the Wombi Supabase project.
3. Deploy `box-design` (copy into the app repo's `supabase/functions`).
4. Set `data-box-api` on `box.html` to the function's URL, and merge this
   branch.
5. Link the builder from the ring section, and add the design code to
   checkout (a Stripe custom field), which the checkout work owns.
6. Print one test box from a builder file before selling custom boxes.

## Open questions

- Price for a custom box, and whether it ships with the Jan 5 rings or later.
- Which filaments to stock beyond Desert Tan and Gold.
- When the packaging model changes (insert v7, coin seat), re-run
  `src/box-builder/extract.mjs` on the new lid and base so the builder matches.
