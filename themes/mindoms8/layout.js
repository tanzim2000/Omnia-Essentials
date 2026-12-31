// themes/mindoms8/layout.js
// Tessera's layout, as plain functions: how big a row is, where each tile
// goes, whether an order leaves holes, whether the belt has to move, and
// how fast. No drawing here; the page (index.html) does that with what
// these work out. Kept apart so the sums can be tested without a browser
// (test/tessera.test.js).
//
// THE SCREEN
//
//   Roof     the top 15%, the theme's own (empty for now)
//   Belt     everything between: the tiles
//   Plinth   the bottom 10%, the theme's own (empty for now)
//
// ROWS AND COLUMNS
//
// The belt is a grid of square cells: as many rows as the user picks (4 to
// 9), and as many columns as the tiles need. A row is one Small tile high,
// a column one Small wide, and every other size is a shape counted in
// cells, the way Metro counted them:
//
//   Small 1 x 1    Medium 2 x 2    Wide 4 x 2    Large 4 x 4
//
// The shapes come from editor.json (OmniCore 2.1.0), the file OmniCore
// reads for the Advanced Editor, so nothing about a size is written twice.
// In Node it's read when this file loads; in the browser the page reads it
// and hands it over (useEditor) before laying anything out.
//
// The gap between tiles is a seventh of a row, Metro's own proportion (a
// 10px gap to a 70px tile), so the whole grid grows and shrinks together
// and always fills the belt from top to bottom.
//
// Each tile, in the face's order, takes the first place it fits: down the
// first column from the top, then the next column to the right, and so
// on. So the tiles read in the face's order, top to bottom and left to
// right, and a later tile moves back to fill a space an earlier, bigger
// one couldn't use, rather than leave a hole.
//
// HOLES
//
// Some orders still leave one: a Wide and then a Large on four rows puts
// the Large beside the Wide, and the two rows under the Wide stay empty,
// where the other order would have none. In the Advanced Editor Tessera
// says no to an order like that (accepts, below), so the face is never
// left with a hole a different order would have filled.
//
// Works in the browser (window.TesseraLayout) and in Node (require).

(function (root) {
	"use strict";

	// How many rows a belt can have, and how many it has when nothing was picked
	var ROWS_MIN = 4;
	var ROWS_MAX = 9;
	var ROWS_STANDARD = 5;

	// The gap is a seventh of a row (10px to 70px)
	var GAP_SHARE = 1 / 7;

	// Each size's shape, in cells: wide, tall, by its name in lower case
	// ("small"). Filled from editor.json by useEditor().
	var SPANS = {};

	// Take each size's shape from editor.json's sizes
	function useEditor(editor) {
		for (var key in SPANS) delete SPANS[key];

		((editor && editor.sizes) || []).forEach(function (size) {
			if (!size || !Array.isArray(size.shape)) return;
			SPANS[String(size.name).toLowerCase()] = { w: size.shape[0], h: size.shape[1] };
		});

		return SPANS;
	}

	// The fly-in (the Windows 8 sign-in, timed after Microsoft's own
	// animation library, WinJS.UI.Animation.enterPage): each column 42ms
	// after the one before (half of WinJS's 83ms, as a column is narrower
	// than what Metro flew in as one), never more than 333ms after the first
	var FLY_STEP_MS = 42;
	var FLY_CAP_MS = 333;

	// The number of rows the user picked, as a whole number from 4 to 9.
	// Settings arrive as text ("5"); anything unusable is the standard 5.
	function rowsOf(value) {
		var rows = parseInt(value, 10);

		if (!isFinite(rows)) {
			return ROWS_STANDARD;
		}

		return Math.max(ROWS_MIN, Math.min(ROWS_MAX, rows));
	}

	// How tall one row (one Small tile) is, in pixels, for a belt this tall:
	// rows of tiles plus a gap between each two of them fill it exactly.
	//
	//   rows x row + (rows - 1) x row / 7 = belt height
	function rowSize(beltHeight, rows) {
		if (!(beltHeight > 0)) {
			return 0;
		}

		return beltHeight / (rows + (rows - 1) * GAP_SHARE);
	}

	// The gap between two tiles, for rows this tall
	function gapSize(row) {
		return row * GAP_SHARE;
	}

	// Where every tile goes, in the face's order.
	//
	//   sizes   each tile's size, by name in lower case ("wide")
	//   rows    how many rows the belt has
	//
	// Returns:
	//
	//   placements  one for each tile that fits, in order:
	//               { index, col, row, w, h }, counted from the left and
	//               the top of the grid
	//   columns     how many columns wide the grid is, up to the last tile
	//   holes       how many empty cells are left behind: in a column
	//               before the last tile's first one
	//
	// A tile of a size this doesn't know, or one taller than the belt, is
	// left out.
	function pack(sizes, rows) {
		var taken = {};
		var placements = [];
		var columns = 0;
		var lastStart = -1;

		var free = function (col, row, span) {
			for (var r = row; r < row + span.h; r++) {
				for (var c = col; c < col + span.w; c++) {
					if (taken[c + "," + r]) return false;
				}
			}
			return true;
		};

		for (var index = 0; index < sizes.length; index++) {
			var span = SPANS[sizes[index]];

			if (!span || span.h > rows) {
				continue;
			}

			// The first place it fits: down each column, then the next
			var place = null;

			for (var col = 0; !place; col++) {
				for (var row = 0; row + span.h <= rows && !place; row++) {
					if (free(col, row, span)) place = { col: col, row: row };
				}
			}

			for (var r = place.row; r < place.row + span.h; r++) {
				for (var c = place.col; c < place.col + span.w; c++) {
					taken[c + "," + r] = true;
				}
			}

			placements.push({ index: index, col: place.col, row: place.row, w: span.w, h: span.h });
			columns = Math.max(columns, place.col + span.w);
			lastStart = Math.max(lastStart, place.col);
		}

		var holes = 0;

		for (var hc = 0; hc < lastStart; hc++) {
			for (var hr = 0; hr < rows; hr++) {
				if (!taken[hc + "," + hr]) holes++;
			}
		}

		return { placements: placements, columns: columns, holes: holes };
	}

	// Whether Tessera takes an order of tiles: when it leaves no more holes
	// than the same tiles would in a tidier order (the tallest first, or
	// the biggest first). A hole no order could fill (a single row left
	// under Wide tiles on an odd number of rows, say) doesn't count against
	// any order, so there's always one it takes.
	function accepts(sizes, rows) {
		var holes = pack(sizes, rows).holes;
		if (holes === 0) return true;

		var spanOf = function (size) { return SPANS[size] || { w: 0, h: 0 }; };
		var tallest = sizes.slice().sort(function (a, b) {
			return spanOf(b).h - spanOf(a).h || spanOf(b).w - spanOf(a).w;
		});
		var biggest = sizes.slice().sort(function (a, b) {
			return spanOf(b).w * spanOf(b).h - spanOf(a).w * spanOf(a).h;
		});

		return holes <= Math.min(pack(tallest, rows).holes, pack(biggest, rows).holes);
	}

	// How many rows the grid takes up, for centring it in the belt.
	//
	// With an odd number of rows and nothing in the last one (only Small
	// tiles can make use of a single row under the others), that row would
	// be an empty strip along the bottom, so the grid is drawn a row shorter
	// instead and the belt centres it: half a row of room above, half below.
	// Otherwise it's every row, filled from the top as Metro filled them.
	//
	//   placements  from pack()
	//   rows        how many rows the belt has
	function gridRows(placements, rows) {
		if (rows % 2 === 0) {
			return rows;
		}

		for (var i = 0; i < placements.length; i++) {
			if (placements[i].row + placements[i].h >= rows) {
				return rows;
			}
		}

		return rows - 1;
	}

	// What the belt does, for a grid this many columns wide on a screen this
	// wide.
	//
	//   columns    from pack()
	//   row        rowSize()
	//   viewWidth  the belt's width: the whole screen
	//
	// Returns:
	//
	//   width     how wide the grid is, in pixels
	//   margin    the room left of the tiles when they rest (one Small)
	//   looping   true when they don't all fit, margins included: then the
	//             belt moves for good, round and round
	//   spacing   when looping, the room between the end of the tiles and
	//             their start coming round again: the same gap as between
	//             any two tiles, so there's no seam and no end to see. The
	//             belt simply goes round.
	//   period    how far the belt moves before it looks the same again
	//   copies    how many copies of the grid it takes for the screen never
	//             to show an empty end (1 when it isn't looping)
	function beltPlan(columns, row, viewWidth) {
		var gap = gapSize(row);
		var width = columns > 0 ? columns * row + (columns - 1) * gap : 0;
		var margin = row;
		var looping = width > 0 && width + 2 * margin > viewWidth;
		var spacing = gap;
		var period = width + spacing;

		// The screen must always fall inside the copies, wherever the belt is
		// in its loop. Moving one period at most, that's the screen's width
		// plus one period, and one more copy to spare.
		var copies = looping ? Math.ceil(viewWidth / period) + 2 : 1;

		return {
			width: width,
			margin: margin,
			looping: looping,
			spacing: spacing,
			period: period,
			copies: copies
		};
	}

	// How fast the belt drifts, in pixels a second, from Auto Scroll Speed
	// (a slider: 0 at "Slower", 50 at "Slow", 100 at "Fast"; the user never
	// sees these numbers). Counted in rows, so it looks the same on any
	// screen: from 8% of a row a second to 40%, with "Slow" at about 18%.
	// Even "Fast" stays slow enough to read a number as it passes.
	function driftSpeed(value, row) {
		var amount = Number(value);

		if (!isFinite(amount)) {
			amount = 50;
		}

		amount = Math.max(0, Math.min(100, amount));

		return row * 0.08 * Math.pow(5, amount / 100);
	}

	// When a column starts flying in, in milliseconds after the first
	function flyDelay(column) {
		return Math.min(column * FLY_STEP_MS, FLY_CAP_MS);
	}

	// How far to the right a column starts flying in from, in pixels. The
	// first comes from half a screen away, each later one from three
	// quarters of a row further, so they arrive one after another like the
	// Windows 8 sign-in; never more than a screen and a half.
	function flyFrom(column, viewWidth, row) {
		return Math.min(viewWidth * 0.5 + column * row * 0.75, viewWidth * 1.5);
	}

	var api = {
		ROWS_MIN: ROWS_MIN,
		ROWS_MAX: ROWS_MAX,
		ROWS_STANDARD: ROWS_STANDARD,
		SPANS: SPANS,
		useEditor: useEditor,
		FLY_STEP_MS: FLY_STEP_MS,
		FLY_CAP_MS: FLY_CAP_MS,
		rowsOf: rowsOf,
		rowSize: rowSize,
		gapSize: gapSize,
		pack: pack,
		accepts: accepts,
		gridRows: gridRows,
		beltPlan: beltPlan,
		driftSpeed: driftSpeed,
		flyDelay: flyDelay,
		flyFrom: flyFrom
	};

	if (typeof module === "object" && module.exports) {
		// In Node (the tests), editor.json sits beside this file
		useEditor(require("./editor.json"));
		module.exports = api;
	} else {
		root.TesseraLayout = api;
	}
})(typeof window !== "undefined" ? window : this);
