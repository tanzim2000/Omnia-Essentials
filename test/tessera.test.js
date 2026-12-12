// test/tessera.test.js
// In short: Tessera: its layout sums, its settings and its page
// Tests: themes/mindoms8
//
// The Tessera theme (themes/mindoms8): its layout sums (layout.js), its
// settings, and the page that draws them. The motion itself runs in a
// browser and was checked there; what's held here is everything it rests
// on. Run from the repo's root:
//
//   npm test -- tessera

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const THEME = path.join(__dirname, "..", "themes", "mindoms8");
const Layout = require("../themes/mindoms8/layout.js");

const read = (name) => fs.readFileSync(path.join(THEME, name), "utf8");
const json = (name) => JSON.parse(read(name));

// A packed grid drawn as text, one letter per tile in the face's order,
// "." for an empty place: what the tests compare
function drawn(sizes, rows) {
	const packed = Layout.pack(sizes, rows);
	const grid = Array.from({ length: rows }, () => Array(packed.columns).fill("."));

	for (const tile of packed.placements) {
		for (let r = tile.row; r < tile.row + tile.h; r++) {
			for (let c = tile.col; c < tile.col + tile.w; c++) {
				grid[r][c] = String.fromCharCode(65 + tile.index);
			}
		}
	}

	return grid.map((row) => row.join(""));
}

// --- Rows and sizes ------------------------------------------------------------

test("rows: 4 to 9, 6 when nothing usable was picked", () => {
	assert.equal(Layout.rowsOf("4"), 4);
	assert.equal(Layout.rowsOf("9"), 9);
	assert.equal(Layout.rowsOf(3), 4, "never fewer than 4: a Large tile always fits");
	assert.equal(Layout.rowsOf("12"), 9);
	assert.equal(Layout.rowsOf(undefined), 6);
	assert.equal(Layout.rowsOf("lots"), 6);
});

test("a row fills the belt exactly, with a seventh of a row between tiles", () => {
	for (const rows of [4, 6, 9]) {
		const row = Layout.rowSize(675, rows);
		const filled = rows * row + (rows - 1) * Layout.gapSize(row);
		assert.ok(Math.abs(filled - 675) < 1e-9, `${rows} rows fill it`);
	}

	assert.equal(Layout.gapSize(70), 10, "Metro's own: 10px to a 70px tile");
	assert.equal(Layout.rowSize(0, 6), 0, "no belt yet, no row");
});

test("the four Metro sizes, counted in Small tiles", () => {
	assert.deepEqual(Layout.SPANS, {
		small: { w: 1, h: 1 },
		medium: { w: 2, h: 2 },
		wide: { w: 4, h: 2 },
		large: { w: 4, h: 4 }
	});
});

// --- Packing into towers -----------------------------------------------------------

test("towers: four Smalls wide, filled from the top, Smalls in squares of four", () => {
	assert.deepEqual(drawn(["medium", "medium", "wide", "small", "small", "small", "small", "small"], 6), [
		"AABB",
		"AABB",
		"CCCC",
		"CCCC",
		"DEH.",
		"FG.."
	]);
});

test("towers: a tile that fits nowhere starts a new tower on the right", () => {
	assert.deepEqual(drawn(["wide", "medium", "medium", "large"], 4), [
		"AAAADDDD",
		"AAAADDDD",
		"BBCCDDDD",
		"BBCCDDDD"
	]);
});

test("towers: a later tile fills a gap an earlier one left, rather than leave a hole", () => {
	// The Large can't go under the four Smalls, so it starts a new tower;
	// the Wide after it goes back to fill the space under the Smalls
	assert.deepEqual(drawn(["small", "small", "small", "small", "large", "wide"], 4), [
		"AB..EEEE",
		"CD..EEEE",
		"FFFFEEEE",
		"FFFFEEEE"
	]);
});

test("towers: with an odd number of rows, only Smalls go in the last half-row", () => {
	assert.deepEqual(drawn(["medium", "medium", "medium", "medium", "small", "medium"], 5), [
		"AABBFF",
		"AABBFF",
		"CCDD..",
		"CCDD..",
		"E....."
	]);
});

test("towers: the grid ends at its last tile, and an unknown size is left out", () => {
	const packed = Layout.pack(["medium", "giant", "small"], 6);
	assert.equal(packed.columns, 3, "a Medium and a Small beside it: three Smalls wide");
	assert.deepEqual(packed.placements.map((t) => t.index), [0, 2], "the giant isn't placed");
	assert.deepEqual(Layout.pack([], 6), { placements: [], towers: 0, columns: 0 });
});

// --- The belt ----------------------------------------------------------------------

test("the belt rests when every tile fits, margins and all", () => {
	const plan = Layout.beltPlan(12, 100, 1600);
	assert.equal(plan.looping, false);
	assert.equal(plan.copies, 1);
	assert.equal(plan.margin, 100, "one Small in from the left edge");
	assert.ok(Math.abs(plan.width - (12 * 100 + 11 * 100 / 7)) < 1e-9);
});

test("the belt loops when they don't, with enough copies never to show an empty end", () => {
	for (const [columns, viewWidth] of [[14, 1600], [24, 1600], [40, 1600], [14, 900]]) {
		const plan = Layout.beltPlan(columns, 100, viewWidth);
		assert.equal(plan.looping, true, `${columns} columns on ${viewWidth}`);
		assert.equal(plan.period, plan.width + plan.spacing);

		// Wherever it is in its loop (up to a whole period along), the screen
		// falls inside the copies
		assert.ok(plan.copies * plan.period >= plan.period + viewWidth, "enough copies");

		// A belt stepping a screen at a time goes one step past a period at
		// most before jumping back: still inside
		const step = viewWidth - 2 * plan.margin;
		assert.ok(step <= plan.period, "a step is never more than a period");
	}
});

test("Auto Scroll Speed: from Slower to Fast, always slow enough to read", () => {
	assert.equal(Layout.driftSpeed(0, 100), 8);
	assert.ok(Math.abs(Layout.driftSpeed(50, 100) - 17.89) < 0.01, "Slow, in the middle");
	assert.ok(Math.abs(Layout.driftSpeed(100, 100) - 40) < 1e-9);
	assert.equal(Layout.driftSpeed(200, 100), Layout.driftSpeed(100, 100), "held to the slider's end");
	assert.equal(Layout.driftSpeed("nonsense", 100), Layout.driftSpeed(50, 100));
	assert.equal(Layout.driftSpeed(50, 200), 2 * Layout.driftSpeed(50, 100), "counted in rows, the same on any screen");
});

test("the fly-in: towers 83ms apart, never more than 333ms after the first", () => {
	assert.deepEqual([0, 1, 2, 3, 4, 9].map(Layout.flyDelay), [0, 83, 166, 249, 332, 333]);
	assert.equal(Layout.flyFrom(0, 1600, 100), 800, "the first from half a screen away");
	assert.ok(Layout.flyFrom(1, 1600, 100) > Layout.flyFrom(0, 1600, 100), "each later one from further");
	assert.equal(Layout.flyFrom(50, 1600, 100), 2400, "never more than a screen and a half");
});

// --- Its files ---------------------------------------------------------------------

test("theme.json: Tessera, inspired by the Windows 8 Start screen, and not Microsoft's", () => {
	const manifest = json("theme.json");
	assert.equal(manifest.name, "Tessera");
	assert.match(manifest.description, /inspired by the Windows 8 Start screen/);
	assert.match(manifest["complete-description"], /Windows is a trademark of Microsoft/);
});

test("settings.json: Rows 4 to 9 and Auto Scroll Speed; no Tile size for the whole face", () => {
	const settings = json("settings.json").settings;
	const byKey = Object.fromEntries(settings.map((field) => [field.key, field]));

	assert.deepEqual(byKey.rows.options, ["4", "5", "6", "7", "8", "9"]);
	assert.equal(byKey.rows.default, "6");

	assert.equal(byKey.autoScrollSpeed.type, "slider");
	assert.equal(byKey.autoScrollSpeed.label, "Auto Scroll Speed");
	assert.deepEqual(byKey.autoScrollSpeed.labels, ["Slower", "Slow", "Fast"], "never Normal: Fast still isn't fast");
	assert.equal(byKey.autoScrollSpeed.default, 50);

	assert.ok(!byKey.tileSize, "replaced by Rows");
	for (const kept of ["accent", "gentleMotion", "simplifyAnimation", "background", "backgroundColor", "backgroundColor2", "wallpaper"]) {
		assert.ok(byKey[kept], kept);
	}
});

test("instance-settings.json: each tile's own size, the four Metro sizes and Hidden", () => {
	const [size] = json("instance-settings.json").settings;
	assert.equal(size.key, "size");
	assert.deepEqual(size.options, ["Hidden", "Small", "Medium", "Wide", "Large"]);
	assert.equal(size.hiddenValue, "Hidden");
});

test("index.html: draws with layout.js, flies in on OmniCore's signal, fades out on leaving", () => {
	const page = read("index.html");

	assert.ok(page.includes('<script src="layout.js"></script>'));
	assert.ok(page.includes('<header class="roof"') && page.includes('<main class="belt') && page.includes('<footer class="plinth"'));
	assert.ok(page.includes('"omnicore:revealed"'), "the entrance waits for the face to fade in");
	assert.ok(page.includes('"omnicore:leaving"') && page.includes('"omnicore:stayed"'));
	assert.ok(page.includes("cubic-bezier(0.1, 0.9, 0.2, 1)"), "WinJS's own curve");
	assert.ok(page.includes("calc(1000ms * var(--speed))") && page.includes("calc(170ms * var(--speed))"));
	assert.ok(page.includes("transition: opacity 117ms linear"), "the exit");
	assert.ok(!/tileSize|TILE_UNITS/.test(page), "the old Tile size is gone");

	// Its script is a working program
	const scripts = page.match(/<script>([\s\S]*?)<\/script>/g);
	assert.doesNotThrow(() => new vm.Script(scripts[scripts.length - 1].replace(/<\/?script>/g, "")));
});

test("the old windows8 folder is gone", () => {
	assert.ok(!fs.existsSync(path.join(__dirname, "..", "themes", "windows8")));
});