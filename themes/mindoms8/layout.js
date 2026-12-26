// themes/mindoms8/layout.js
// Tessera's layout, as plain functions: how big a row is, where each tile
// goes, whether the belt has to move, and how fast. No drawing here; the
// page (index.html) does that with what these work out. Kept apart so the
// sums can be tested without a browser (test/tessera.test.js).
//
// THE SCREEN
//
//   Roof     the top 15%, the theme's own (empty for now)
//   Belt     everything between: the tiles
//   Plinth   the bottom 10%, the theme's own (empty for now)
//
// ROWS AND TOWERS
//
// The belt holds a number of rows the user picks (4 to 9). A Small tile is
// one row high and one row wide, and every other size is counted in Smalls,
// the way Metro counted them:
//
//   Small 1 x 1    Medium 2 x 2    Wide 4 x 2    Large 4 x 4
//
// Those come from editor.json, the file OmniCore draws the face editor from
// (OmniCore 2.1.0), so the editor and the belt can never disagree. In Node
// it's read when this file loads; in the browser the page reads it and
// hands it over (useEditor) before laying anything out.
//
// The gap between tiles is a seventh of a row, Metro's own proportion (a
// 10px gap to a 70px tile), so the whole grid grows and shrinks together
// and always fills the belt from top to bottom.
//
// Tiles go into TOWERS, columns four Smalls wide (the width of a Wide or a
// Large tile), filled from the top, the way the Windows 8 Start screen
// filled its columns. Inside a tower, Medium, Wide and Large tiles sit on a
// grid of 2 x 2 cells, and Small tiles fill a cell four at a time. Each
// tile, in the face's order, goes into the first tower from the left with
// room for it, and a new tower starts on the right when none has. So the
// tiles read in the face's order, left to right, except that a later tile
// moves left to fill a gap an earlier, bigger one couldn't (as Metro closed
// up its gaps), rather than leave a hole. The towers are also what flies
// in, one after another, when the face opens.
//
// Works in the browser (window.TesseraLayout) and in Node (require).

(function (root) {
	"use strict";

	// Four Smalls: a Wide or a Large tile's width
	var TOWER = 4;

	// How many rows a belt can have, and how many it has when nothing was picked
	var ROWS_MIN = 4;
	var ROWS_MAX = 9;
	var ROWS_STANDARD = 5;

	// The gap is a seventh of a row (10px to 70px)
	var GAP_SHARE = 1 / 7;

	// Each size, in Smalls: wide, tall, by its name in lower case
	// ("small"). Filled from editor.json by useEditor().
	var SPANS = {};

	// Take each size's span from editor.json's sizes. Also hands back how
	// many pieces each size shows at once (`fits`), by the same names, for
	// the page's paging.
	function useEditor(editor) {
		var fits = {};
		for (var key in SPANS) delete SPANS[key];

		((editor && editor.sizes) || []).forEach(function (size) {
			var name = String(size.name).toLowerCase();
			SPANS[name] = { w: size.span[0], h: size.span[1] };
			fits[name] = size.fits;
		});

		return fits;
	}

	// The fly-in (the Windows 8 sign-in, timed as Microsoft's own animation
	// library timed it, WinJS.UI.Animation.enterPage): each tower 83ms after
	// the one before, never more than 333ms after the first
	var FLY_STEP_MS = 83;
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

	// One tower: which of its places are taken, row by row, four across
	function emptyTower(rows) {
		var taken = [];

		for (var r = 0; r < rows; r++) {
			taken.push([false, false, false, false]);
		}

		return taken;
	}

	function isFree(tower, row, col, span) {
		for (var r = row; r < row + span.h; r++) {
			if (r >= tower.length) return false;

			for (var c = col; c < col + span.w; c++) {
				if (c >= TOWER || tower[r][c]) return false;
			}
		}

		return true;
	}

	function take(tower, row, col, span) {
		for (var r = row; r < row + span.h; r++) {
			for (var c = col; c < col + span.w; c++) {
				tower[r][c] = true;
			}
		}
	}

	// Where a tile of this size goes in a tower, or null when it doesn't fit.
	//
	// Medium, Wide and Large tiles sit on the 2 x 2 cells: the first free
	// one from the top, left before right. Small tiles fill a cell four at
	// a time (top left, top right, bottom left, bottom right) before the
	// next cell, so they stay together as a square of four, as in Metro.
	// With an odd number of rows, the last row is half a cell, and only
	// Small tiles fit there.
	function findPlace(tower, size) {
		var span = SPANS[size];
		var rows = tower.length;

		if (size === "small") {
			for (var cellRow = 0; cellRow * 2 < rows; cellRow++) {
				for (var cellCol = 0; cellCol < TOWER / 2; cellCol++) {
					for (var quarter = 0; quarter < 4; quarter++) {
						var row = cellRow * 2 + (quarter >> 1);
						var col = cellCol * 2 + (quarter & 1);

						if (row < rows && isFree(tower, row, col, span)) {
							return { row: row, col: col };
						}
					}
				}
			}

			return null;
		}

		for (var r = 0; r + span.h <= rows; r += 2) {
			for (var c = 0; c + span.w <= TOWER; c += 2) {
				if (isFree(tower, r, c, span)) {
					return { row: r, col: c };
				}
			}
		}

		return null;
	}

	// Where every tile goes, in the face's order.
	//
	//   sizes   each tile's size: "small", "medium", "wide" or "large"
	//   rows    how many rows the belt has
	//
	// Returns:
	//
	//   placements  one for each tile that fits, in order:
	//               { index, tower, col, row, w, h }, where col and row are
	//               counted from the left and top of the whole grid
	//   towers      how many towers there are
	//   columns     how many Smalls wide the grid is, up to the last tile
	//               (the last tower can be narrower than four)
	//
	// A tile of a size this doesn't know, or one taller than the belt, is
	// left out.
	function pack(sizes, rows) {
		var placements = [];
		var towers = [];

		for (var index = 0; index < sizes.length; index++) {
			var size = sizes[index];
			var span = SPANS[size];

			if (!span || span.h > rows) {
				continue;
			}

			// The first tower from the left with room for it
			var tower = -1;
			var place = null;

			for (var t = 0; t < towers.length && !place; t++) {
				place = findPlace(towers[t], size);
				if (place) tower = t;
			}

			// None has: a new one, on the right
			if (!place) {
				towers.push(emptyTower(rows));
				tower = towers.length - 1;
				place = findPlace(towers[tower], size);
			}

			take(towers[tower], place.row, place.col, span);

			placements.push({
				index: index,
				tower: tower,
				col: tower * TOWER + place.col,
				row: place.row,
				w: span.w,
				h: span.h
			});
		}

		var columns = 0;

		for (var i = 0; i < placements.length; i++) {
			columns = Math.max(columns, placements[i].col + placements[i].w);
		}

		return { placements: placements, towers: towers.length, columns: columns };
	}

	// How many rows the grid takes up, for centring it in the belt.
	//
	// With an odd number of rows, the last row is half a 2 x 2 cell, and only
	// Small tiles can go there. When none does, that row would be an empty
	// strip along the bottom, so the grid is drawn a row shorter instead and
	// the belt centres it: half a row of room above, half below. Otherwise
	// it's every row, filled from the top as Metro filled them.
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

	// What the belt does, for a grid this many Smalls wide on a screen this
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

	// When a tower starts flying in, in milliseconds after the first
	function flyDelay(tower) {
		return Math.min(tower * FLY_STEP_MS, FLY_CAP_MS);
	}

	// How far to the right a tower starts flying in from, in pixels. The
	// first comes from half a screen away, each later one from three
	// quarters of a tower further, so they arrive one after another like
	// the Windows 8 sign-in; never more than a screen and a half.
	function flyFrom(tower, viewWidth, row) {
		return Math.min(viewWidth * 0.5 + tower * row * TOWER * 0.75, viewWidth * 1.5);
	}

	var api = {
		TOWER: TOWER,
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