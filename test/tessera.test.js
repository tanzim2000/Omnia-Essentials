// test/tessera.test.js
// In short: Tessera: its layout sums, its settings and its page
// Tests: themes/mindoms8
//
// The Tessera theme (themes/mindoms8): its layout sums (layout.js), its
// colour sums (colour.js), its settings, each tile's own colour, its
// clocks, and the page that draws them. The motion itself runs in a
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
const Colour = require("../themes/mindoms8/colour.js");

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

test("rows: 4 to 9, 5 when nothing usable was picked", () => {
	assert.equal(Layout.rowsOf("4"), 4);
	assert.equal(Layout.rowsOf("9"), 9);
	assert.equal(Layout.rowsOf(3), 4, "never fewer than 4: a Large tile always fits");
	assert.equal(Layout.rowsOf("12"), 9);
	assert.equal(Layout.rowsOf(undefined), 5);
	assert.equal(Layout.rowsOf("lots"), 5);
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

// --- Packing, column by column ------------------------------------------------------

test("packing: each tile in the first place it fits, down each column, then the next", () => {
	assert.deepEqual(drawn(["medium", "medium", "wide", "small", "small", "small", "small", "small"], 6), [
		"AADH",
		"AAE.",
		"BBF.",
		"BBG.",
		"CCCC",
		"CCCC"
	]);
});

test("packing: a tile that fits nowhere yet goes to the right", () => {
	assert.deepEqual(drawn(["wide", "medium", "medium", "large"], 4), [
		"AAAADDDD",
		"AAAADDDD",
		"BBCCDDDD",
		"BBCCDDDD"
	]);
});

test("packing: a later tile fills a space an earlier one left, rather than leave a hole", () => {
	// The Large can't go under the Wide, so it goes beside it; the Smalls
	// after it go back to fill the space under the Wide
	assert.deepEqual(drawn(["wide", "large", "small", "small", "small", "small"], 4), [
		"AAAABBBB",
		"AAAABBBB",
		"CE..BBBB",
		"DF..BBBB"
	]);
	assert.equal(Layout.pack(["wide", "large", "small", "small", "small", "small"], 4).holes, 4, "the two columns of Smalls still leave four");
});

test("packing: with an odd number of rows, only Smalls go in the last row under the others", () => {
	assert.deepEqual(drawn(["medium", "medium", "medium", "medium", "small", "medium"], 5), [
		"AACCFF",
		"AACCFF",
		"BBDD..",
		"BBDD..",
		"E....."
	]);
});

test("holes: an order that leaves one another order wouldn't is refused", () => {
	assert.equal(Layout.pack(["wide", "large"], 4).holes, 8, "the two rows under the Wide");
	assert.equal(Layout.accepts(["wide", "large"], 4), false);
	assert.equal(Layout.accepts(["large", "wide"], 4), true, "the Large first: nothing left empty");
	assert.equal(Layout.accepts(["wide", "large", "wide"], 4), true, "a second Wide fills it");
	assert.equal(Layout.accepts([], 4), true);

	// A hole no order could fill counts against none
	assert.equal(Layout.accepts(["wide", "wide", "wide"], 5), true, "the single row under the Wides takes only Smalls");
	assert.equal(Layout.accepts(["wide", "wide", "wide", "small"], 5), true);
	assert.equal(Layout.accepts(["small", "wide", "large"], 4), false, "a Small and a Wide stacked leave a row the Large can't use");
});

test("centring: an odd belt whose last half-row is empty draws a row shorter, so it's centred", () => {
	const rowsOf = (sizes, rows) => Layout.gridRows(Layout.pack(sizes, rows).placements, rows);

	// 5 rows of Wides: the fifth row, half a cell, has nothing in it
	assert.equal(rowsOf(["wide", "wide", "wide", "wide"], 5), 4);
	assert.equal(rowsOf(["large", "medium", "medium"], 7), 6);

	// A Small in the last half-row: every row, from the top
	assert.equal(rowsOf(["medium", "medium", "medium", "medium", "small"], 5), 5);

	// An even number of rows has no half-row: every row, from the top, as
	// Metro filled them
	assert.equal(rowsOf(["wide"], 6), 6);
	assert.equal(rowsOf([], 4), 4);
});

test("packing: the grid ends at its last tile, and an unknown size is left out", () => {
	const packed = Layout.pack(["medium", "giant", "small", "small", "small", "small", "small"], 4);
	assert.equal(packed.columns, 3, "a Medium, four Smalls under it and one more beside it: three columns");
	assert.deepEqual(packed.placements.map((t) => t.index), [0, 2, 3, 4, 5, 6], "the giant isn't placed");
	assert.deepEqual(Layout.pack([], 6), { placements: [], columns: 0, holes: 0 });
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
		assert.equal(plan.spacing, Layout.gapSize(100), "no seam: where it loops, the gap is any other gap");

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

test("the fly-in: columns 42ms apart, never more than 333ms after the first", () => {
	assert.deepEqual([0, 1, 2, 4, 7, 9].map(Layout.flyDelay), [0, 42, 84, 168, 294, 333]);
	assert.equal(Layout.flyFrom(0, 1600, 100), 800, "the first from half a screen away");
	assert.ok(Layout.flyFrom(1, 1600, 100) > Layout.flyFrom(0, 1600, 100), "each later one from further");
	assert.equal(Layout.flyFrom(50, 1600, 100), 2400, "never more than a screen and a half");
});

// --- Colours ---------------------------------------------------------------------

// Pixels as a canvas gives them: red, green, blue, alpha, for each of
// `count` pixels of each colour
function pixels(...parts) {
	const out = [];
	for (const [count, [r, g, b]] of parts) {
		for (let i = 0; i < count; i++) out.push(r, g, b, 255);
	}
	return Uint8ClampedArray.from(out);
}

test("the wallpaper's colours: overall is its most common, vivid its most eye-catching", () => {
	// Mostly a dull blue-grey sky, a little bright orange
	const sunset = pixels([2000, [70, 80, 100]], [250, [60, 70, 90]], [54, [250, 120, 20]]);
	const { overall, vivid } = Colour.pickColours(sunset);

	assert.equal(vivid, "#fa7814", "the orange, though it's only a little of it");
	const [r, , b] = Colour.rgbOf(overall);
	assert.ok(b > r && r < 100, "overall is the sky: " + overall);
});

test("the wallpaper's colours: a few bright pixels can't win, and grey has no vivid colour", () => {
	// Half a percent is the least that counts: 5 of 2304 pixels is less
	const speck = pixels([2299, [40, 40, 40]], [5, [255, 0, 0]]);
	assert.equal(Colour.pickColours(speck).vivid, Colour.pickColours(speck).overall);

	const grey = pixels([1000, [128, 128, 128]], [1000, [200, 200, 200]]);
	assert.equal(Colour.pickColours(grey).vivid, Colour.pickColours(grey).overall, "no real colour: the overall one");

	assert.equal(Colour.pickColours([]), null, "no pixels, no colours");
});

test("inverted: the other side of the colour wheel, just as strong and as bright", () => {
	const hsv = (hex) => {
		const [r, g, b] = Colour.rgbOf(hex).map((v) => v / 255);
		const most = Math.max(r, g, b);
		const least = Math.min(r, g, b);
		return { s: most ? (most - least) / most : 0, v: most };
	};

	// A blue turns orange, an orange blue, as strong and bright as before
	assert.equal(Colour.invert("#0078d7"), "#d75f00");
	assert.equal(Colour.invert(Colour.invert("#0078d7")), "#0078d7", "and back again");
	for (const hex of ["#0078d7", "#e81123", "#107c10", "#5c2d91"]) {
		const before = hsv(hex);
		const after = hsv(Colour.invert(hex));
		assert.ok(Math.abs(before.s - after.s) < 0.01 && Math.abs(before.v - after.v) < 0.01, hex);
	}

	// Next to no hue: light and dark swap instead, so a near-black
	// background doesn't get near-black tiles
	assert.equal(Colour.invert("#1d1d1d"), "#e2e2e2");
	assert.equal(Colour.invert("#ffffff"), "#000000");
	assert.equal(Colour.invert("nonsense"), "nonsense");
});

test("a background of plain colours: Dominant is them mixed, Vibrant the liveliest", () => {
	assert.deepEqual(Colour.fromColours(["#1d1d1d"]), { dominant: "#1d1d1d", vibrant: "#1d1d1d" });
	assert.deepEqual(Colour.fromColours(["#000000", "#0078d7"]), { dominant: "#003c6c", vibrant: "#0078d7" });
	assert.equal(Colour.fromColours([]), null);
	assert.equal(Colour.fromColours(["nope"]), null);
});

test("the text on a tile: white where it reads (3 to 1 at least), black on a pale tile", () => {
	// Every accent but Teal: white, as Metro drew them (Blue is nearly even
	// between the two, and stays white)
	for (const accent of ["#0078d7", "#107c10", "#d83b01", "#e81123", "#5c2d91", "#b4009e", "#515c6b"]) {
		assert.equal(Colour.textFor(accent), "#ffffff", accent);
	}

	// Too light for white
	for (const pale of ["#00b294", "#ffe066", "#f2f2f2", "#9be7ff"]) {
		assert.equal(Colour.textFor(pale), "#000000", pale);
	}

	// The rule itself: white exactly when it has 3 to 1
	for (const shade of ["#777777", "#888888", "#969696", "#a0a0a0"]) {
		const white = 1.05 / (Colour.luminance(shade) + 0.05);
		assert.equal(Colour.textFor(shade), white >= 3 ? "#ffffff" : "#000000", shade);
	}
});

// --- Its files ---------------------------------------------------------------------

test("theme.json: Tessera, inspired by the Windows 8 Start screen, and not Microsoft's", () => {
	const manifest = json("theme.json");
	assert.equal(manifest.name, "Tessera");
	assert.match(manifest.description, /inspired by the Windows 8 Start screen/);
	assert.match(manifest["complete-description"], /Windows is a trademark of Microsoft/);
	assert.equal(manifest.curtainWaits, true, "OmniCore's curtain lifts onto the wallpaper and the first data");
});

test("settings.json: Rows 4 to 9 and Auto Scroll Speed; no Tile size for the whole face", () => {
	const settings = json("settings.json").settings;
	const byKey = Object.fromEntries(settings.map((field) => [field.key, field]));

	assert.deepEqual(byKey.rows.options, ["4", "5", "6", "7", "8", "9"]);
	assert.equal(byKey.rows.default, "5");

	assert.equal(byKey.autoScrollSpeed.type, "slider");
	assert.equal(byKey.autoScrollSpeed.label, "Auto Scroll Speed");
	assert.deepEqual(byKey.autoScrollSpeed.labels, ["Slower", "Slow", "Fast"], "never Normal: Fast still isn't fast");
	assert.equal(byKey.autoScrollSpeed.default, 50);

	assert.ok(!byKey.tileSize, "replaced by Rows");

	// In four boxes on the face's theme page
	assert.deepEqual([...new Set(settings.map((field) => field.group))], ["Tile colour", "Rows", "Background", "Motion"]);

	// One setting for the tile colour: from the background, either way
	// round, or Custom, picked on OmniCore's colour wheel with Windows 8's
	// accents as quick picks. Windows 8's blue to start with.
	assert.deepEqual(byKey.tileColour.options, ["Dominant", "Dominant inverted", "Vibrant", "Vibrant inverted", "Custom"]);
	assert.equal(byKey.tileColour.default, "Custom");
	assert.equal(byKey.tileCustom.type, "color");
	assert.equal(byKey.tileCustom.default, "#0078d7");
	assert.deepEqual(byKey.tileCustom.showWhen, { key: "tileColour", equals: "Custom" });
	assert.equal(Object.keys(byKey.tileCustom.swatches).length, 8);
	assert.equal(byKey.tileCustom.swatches.Teal, "#00b294");
	assert.ok(!byKey.accent, "Accent is gone: one tile colour setting");

	// The wallpaper's brightness: only with a wallpaper
	assert.equal(byKey.wallpaperBrightness.type, "brightness", "OmniCore's own Picture brightness control");
	assert.equal(byKey.wallpaperBrightness.default, 0, "Original");
	assert.deepEqual(byKey.wallpaperBrightness.showWhen, { key: "background", equals: "Wallpaper" });

	for (const kept of ["gentleMotion", "simplifyAnimation", "background", "backgroundColor", "backgroundColor2", "gradientDirection", "wallpaper", "wallpaperPicture"]) {
		assert.ok(byKey[kept], kept);
	}
});

test("settings.json: the background is None, Solid, Gradient (with its direction) or Wallpaper", () => {
	const settings = json("settings.json").settings;
	const byKey = Object.fromEntries(settings.map((field) => [field.key, field]));

	assert.deepEqual(byKey.background.options, ["None", "Solid", "Gradient", "Wallpaper"], "None is just black");
	assert.equal(byKey.background.default, "Solid");
	assert.deepEqual(byKey.backgroundColor.showWhen, { key: "background", equals: ["Solid", "Gradient"] });
	assert.deepEqual(byKey.backgroundColor2.showWhen, { key: "background", equals: "Gradient" });

	// Which way the gradient runs: OmniCore's dial, showing its two colours
	assert.equal(byKey.gradientDirection.type, "direction");
	assert.equal(byKey.gradientDirection.default, 135, "top left to bottom right");
	assert.deepEqual(byKey.gradientDirection.colours, ["backgroundColor", "backgroundColor2"]);
	assert.deepEqual(byKey.gradientDirection.showWhen, { key: "background", equals: "Gradient" });

	// The wallpaper: a widget that can give a picture, or your own, never
	// None (picking Wallpaper means wanting one)
	assert.equal(byKey.wallpaper.type, "instance");
	assert.equal(byKey.wallpaper.provides, "background");
	assert.equal(byKey.wallpaper.picture, "wallpaperPicture", "Your own picture, and no None");
	assert.ok(!("default" in byKey.wallpaper), "OmniCore picks the first widget that can, or your own picture");
	assert.equal(byKey.wallpaperPicture.type, "picture");
	assert.deepEqual(byKey.wallpaperPicture.showWhen, { key: "wallpaper", equals: "picture" });

	// Wallpaper and the background are one box
	for (const key of ["background", "backgroundColor", "backgroundColor2", "gradientDirection", "wallpaper", "wallpaperPicture", "wallpaperBrightness"]) {
		assert.equal(byKey[key].group, "Background", key);
	}
	assert.ok(settings.indexOf(byKey.wallpaperPicture) === settings.indexOf(byKey.wallpaper) + 1, "your picture right under where it's chosen");
});

test("index.html: draws each background, the gradient its way, and your own picture", () => {
	const page = read("index.html");

	assert.ok(page.includes('const colour = kind === "None" ? "#000000" : config.backgroundColor || "#1d1d1d";'), "None is black");
	assert.ok(page.includes('"linear-gradient(" + directionOf(config) + "deg, " + colour + ", " + colour2 + ")"'), "the gradient runs the way picked");
	assert.ok(page.includes('if (config.wallpaper === "picture") {'), "your own picture");
	assert.ok(page.includes("block = { url: config.wallpaperPicture };"), "from the address OmniCore gives");
	assert.ok(page.includes("before.wallpaperPicture !== config.wallpaperPicture"), "a new picture shows in Settings' preview straight away");

	// The direction's degrees, as the page works them out
	const source = page.slice(page.indexOf("function directionOf(config) {"));
	const directionOf = new Function(source.slice(0, source.indexOf("\n\t\t}") + 4) + "; return directionOf;")();
	assert.equal(directionOf({}), 135);
	assert.equal(directionOf({ gradientDirection: 90 }), 90);
	assert.equal(directionOf({ gradientDirection: -45 }), 315);
	assert.equal(directionOf({ gradientDirection: "up" }), 135);
});

test("editor.json: the four Metro sizes, each a share of a module's pieces, hiding, rearranging, and the editor's answers", () => {
	const editor = json("editor.json");
	assert.deepEqual(editor.sizes.map((size) => [size.name, size.shape, size.percent]), [
		["Small", [1, 1], 10],
		["Medium", [2, 2], 50],
		["Wide", [4, 2], 75],
		["Large", [4, 4], 100]
	], "Small shows the piece that matters most; Large everything; the rest more than one page, so they roll");
	assert.equal(editor.defaultSize, "Wide");
	assert.equal(editor.hide, true, "Hidden is its own setting, not a size");
	assert.equal(editor.order, true);
	assert.deepEqual(editor.answers, ["play", "pause", "show", "try"]);
	for (const retired of ["layout", "tiles"]) assert.ok(!(retired in editor), `no ${retired} (OmniCore 2.1.0 doesn't read it)`);

	// Each tile's own colour: the face's, or any the face could have, with
	// Custom's colour only when it's Custom (and the same quick picks)
	const [colour, custom] = editor.perWidget;
	const face = Object.fromEntries(json("settings.json").settings.map((field) => [field.key, field]));
	assert.equal(colour.key, "tileColour");
	assert.deepEqual(colour.options, ["Same as the face", ...face.tileColour.options]);
	assert.equal(colour.default, "Same as the face", "a new widget takes the face's");
	assert.equal(custom.key, "tileCustom");
	assert.equal(custom.type, "color");
	assert.deepEqual(custom.showWhen, { key: "tileColour", equals: "Custom" });
	assert.deepEqual(custom.swatches, face.tileCustom.swatches);
	assert.equal(custom.default, face.tileCustom.default);
	assert.ok(!fs.existsSync(path.join(THEME, "instance-settings.json")), "instance-settings.json is gone (OmniCore 2.1.0)");
});

test("layout.js takes each size's shape from editor.json, so the editor and the belt agree", () => {
	assert.deepEqual(Layout.SPANS, { small: { w: 1, h: 1 }, medium: { w: 2, h: 2 }, wide: { w: 4, h: 2 }, large: { w: 4, h: 4 } });
	Layout.useEditor({ sizes: [{ name: "Tiny", percent: 20, shape: [1, 1] }] });
	assert.deepEqual(Layout.SPANS, { tiny: { w: 1, h: 1 } });
	Layout.useEditor(json("editor.json"));
	assert.ok(!/var SPANS = \{\s*small/.test(read("layout.js")), "no sizes of its own");
});

test("index.html: draws with layout.js, flies in on OmniCore's signal, fades out on leaving", () => {
	const page = read("index.html");

	assert.ok(page.includes('<script src="layout.js"></script>'));
	assert.ok(page.includes('<script src="colour.js"></script>'));
	assert.ok(page.includes("window.omniReady()"), "tells OmniCore when it's ready to be seen");
	assert.ok(page.includes('hasAttribute("data-omnicore-preview")'), "blank tiles in Settings' small copy of the face");
	assert.ok(page.includes('addEventListener("omnicore:preview-settings"'), "shows Settings' changes live, before Save");
	assert.ok(page.includes("Layout.gridRows("), "centres an odd belt with an empty last half-row");
	assert.ok(page.includes("color: var(--tile-text);"), "the tile's text follows its colour");
	assert.ok(page.includes("filter: brightness(var(--wallpaper-brightness));"));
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

test("index.html: reads editor.json first, never says a count, and hidden is its own setting (OmniCore 2.1.0)", () => {
	const html = read("index.html");
	assert.ok(html.includes('useEditor(await (await fetch("editor.json")).json())'), "the sizes come from editor.json, before anything is laid out");
	const start = html.slice(html.indexOf("async function start()"));
	assert.ok(start.indexOf('fetch("editor.json")') < start.indexOf('fetch("/identity")'), "in start(), before /identity");
	assert.ok(html.includes('fetch("/api/" + instance.id)'), "OmniCore works out the share");
	assert.ok(!/\?count=|\?percent=|richness/i.test(html), "no count, share or richness from the page");
	assert.ok(html.includes("if (config.hidden === true) return \"hidden\";"));
});

test("index.html: in the Advanced Editor it draws itself from the editor, and answers it", () => {
	const html = read("index.html");
	assert.ok(html.includes('hasAttribute("data-omnicore-edit")'), "it knows it's in the editor");
	assert.ok(html.includes('window.omniEdit.on("draw", drawForEditor)'), "the widgets, sizes and placeholders come from the editor");
	for (const answer of ["try", "play", "pause", "show"]) {
		assert.ok(html.includes(`window.omniEdit.on("${answer}"`), `it answers ${answer}`);
	}
	assert.ok(html.includes("Layout.accepts(sizes, rows)"), "try: the same packing as the wall");
	assert.ok(html.includes("window.omniEdit.motion({ canPlay: looping"), "says when there's motion to play");
	assert.ok(html.includes("tile.dataset.omniWidget = state.instance.id"), "a click on a tile picks its widget");
	assert.ok(html.includes("const wanted = preview || editing"), "only the wallpaper is fetched there");
	assert.ok(!html.includes(".picked") && !html.includes("message.picked"), "no selection of its own: OmniCore marks the picked widget on top of the face");
	assert.ok(!/\[data-omnicore-edit\] \.tile[^{]*\{/.test(html), "and no look for the editor at all");
});

test("index.html: a tile in its widget's own colour, or the face's, with text to match", () => {
	const html = read("index.html");

	// The page's own colour functions, run with a background whose
	// colours are known (or not yet)
	const start = html.indexOf("function colourOf(");
	const end = html.indexOf("// The tiles' colour, and the text on them");
	assert.ok(start !== -1 && end > start);

	const page = {
		Colour,
		METRO_BLUE: "#0078d7",
		TILE_CHOICES: ["Dominant", "Dominant inverted", "Vibrant", "Vibrant inverted", "Custom"],
		FACE_COLOUR: "Same as the face",
		customColour: "#5c2d91",
		known: { dominant: "#203040", vibrant: "#e81123" },
		backgroundColours() { return page.known; }
	};
	vm.createContext(page);
	vm.runInContext(html.slice(start, end), page);

	const own = (themeConfig) => page.ownColourOf({ themeConfig });
	assert.equal(own({}), null, "nothing set: the face's");
	assert.equal(own({ tileColour: "Same as the face", tileCustom: "#00b294" }), null);
	assert.equal(own({ tileColour: "Sparkly" }), null, "nothing usable: the face's");
	assert.equal(own({ tileColour: "Custom", tileCustom: "#00b294" }), "#00b294");
	assert.equal(own({ tileColour: "Custom", tileCustom: "teal" }), "#0078d7", "Windows 8's blue for a colour that isn't one");
	assert.equal(own({ tileColour: "Vibrant" }), "#e81123", "from the background");
	assert.equal(own({ tileColour: "Dominant inverted" }), Colour.invert("#203040"));
	page.known = null;
	assert.equal(own({ tileColour: "Vibrant" }), "#5c2d91", "the face's Custom colour until the background's are known");

	// On the tile itself, as the variables every face of it reads; gone
	// again when it takes the face's
	const set = {};
	const tile = { style: { setProperty: (name, value) => { set[name] = value; }, removeProperty: (name) => { delete set[name]; } } };
	page.paintTile(tile, { themeConfig: { tileColour: "Custom", tileCustom: "#f2f2f2" } });
	assert.deepEqual(set, { "--tile": "#f2f2f2", "--tile-text": Colour.textFor("#f2f2f2") }, "black text on a pale tile");
	page.paintTile(tile, { themeConfig: {} });
	assert.deepEqual(set, {});

	// Every tile is painted as it's made, and again with the face's colour
	assert.ok(html.includes("paintTile(tile, state.instance);\n\t\t\ttile.style.gridColumn"), "as it's made");
	assert.ok(html.includes("for (const tile of state.elements) paintTile(tile, state.instance);"), "and whenever the face's colour changes");
	assert.ok(html.includes("own.tileColour || \"\", own.tileCustom || \"\""), "a missed change to one reloads the page");
});

test("editor.json: two clock faces, Digital for a clock or a timer, Analog for a clock", () => {
	assert.deepEqual(json("editor.json").clockFaces, [
		{ name: "Digital", kinds: ["clock", "timer"] },
		{ name: "Analog", kinds: ["clock"] }
	]);
});

// The page's pages and clocks, run with OmniCore's clock engine stood in
// for by readings given by hand
function clockPage(readings) {
	const html = read("index.html");
	const part = (from, to) => {
		const start = html.indexOf(from);
		const end = html.indexOf(to, start);
		assert.ok(start !== -1 && end > start, from);
		return html.slice(start, end);
	};
	const page = {
		window: { omniClock: { read: (block, settings) => (readings ? readings(block, settings) : null) } },
		tiles: new Map(),
		clockFaces: json("editor.json").clockFaces,
		SIZES: { small: { perPage: 1 }, medium: { perPage: 3, lead: 1, rows: 5, cols: 1 }, wide: { perPage: 5, lead: 2, rows: 5, cols: 2 }, large: { perPage: 10, lead: null, rows: 10, cols: 2 } }
	};
	vm.createContext(page);
	vm.runInContext(
		part("function escapeHtml(", "\n\t\t}\n") + "\n\t\t}\n" +
		part("function renderBlock(", "function renderUnavailable("),
		page
	);
	return page;
}

const CLOCK = (at, zone) => ({ type: "time", kind: "clock", timestamp: at || "2027-01-02T02:36:07.000Z", timezone: zone || "America/Regina", text: "20:36" });
const READ = (block, settings) => block.kind === "timer"
	? { kind: "timer", text: "2:59", fraction: 0.3, done: false }
	: settings && settings.clockHours === "12-hour"
		? { kind: "clock", time: "8:36", meridiem: "PM", seconds2: "07", hours: 20, minutes: 36, seconds: 7, weekdayName: "Friday", monthName: "January", day: 1 }
		: { kind: "clock", time: "20:36", meridiem: "", seconds2: "07", hours: 20, minutes: 36, seconds: 7, weekdayName: "Friday", monthName: "January", day: 1 };

test("index.html: each clock drawn by the widget's face, or the first that draws its kind", () => {
	const page = clockPage(READ);

	assert.equal(page.faceFor(CLOCK(), { clockFace: "Analog" }), "Analog");
	assert.equal(page.faceFor(CLOCK(), {}), "Digital", "none picked: the first");
	assert.equal(page.faceFor({ type: "time", kind: "timer" }, { clockFace: "Analog" }), "Digital", "Analog draws no timer");
	assert.equal(page.faceFor({ type: "time", kind: "sundial" }, {}), null, "nothing draws it: its text shows");

	const marked = page.withClocks({ title: "Home", content: [{ type: "text", value: "x" }, CLOCK()] }, { clockFace: "Analog", clockHours: "12-hour" });
	assert.equal(marked.content[0].clockFace, undefined, "only time is marked");
	assert.deepEqual([marked.content[1].clockAt, marked.content[1].clockFace, marked.content[1].clockSettings.clockHours], [1, "Analog", "12-hour"]);

	page.window.omniClock = undefined;
	assert.equal(page.withClocks({ content: [CLOCK()] }, {}).content[0].clockFace, undefined, "without OmniCore's clock engine, no clocks: the text shows");
});

test("index.html: a clock alone is drawn big, with a place's name kept beside its clock", () => {
	const page = clockPage(READ);

	const single = page.contentPages(page.withClocks({ title: "Regina", content: [CLOCK()] }, { clockHours: "12-hour" }), "wide");
	assert.equal(single.length, 1);
	assert.ok(single[0].includes('<div class="clock big digital" data-clock="0">'), "on its own page, big");
	assert.ok(single[0].includes('<span data-part="time">8:36</span><span class="clock-meridiem" data-part="meridiem">PM</span>'), "in the widget's hours, from the engine");
	assert.ok(single[0].includes('<div class="secondary clock-date" data-part="date">Friday, January 1</div>'));

	const analog = page.contentPages(page.withClocks({ title: "Regina", content: [CLOCK()] }, { clockFace: "Analog" }), "large");
	assert.ok(analog[0].includes('<div class="clock big analog" data-clock="0"><svg class="dial"'), "Analog: the dial");
	assert.ok(analog[0].includes("hand-seconds"));

	// A dual clock: a place's name, then its clock, twice
	const dual = { title: "Regina | Dhaka", content: [{ type: "text", emphasis: "secondary", value: "Regina" }, CLOCK(), { type: "text", emphasis: "secondary", value: "Dhaka" }, CLOCK(null, "Asia/Dhaka")] };
	const rows = page.contentPages(page.withClocks(dual, {}), "wide");
	assert.equal(rows.length, 1, "two clocks on one page");
	assert.ok(rows[0].includes('<div class="clock-row digital" data-clock="1"><span class="clock-place">Regina</span>'), "each place with its clock");
	assert.ok(rows[0].includes('<div class="clock-row digital" data-clock="3"><span class="clock-place">Dhaka</span>'));

	const small = page.contentPages(page.withClocks(dual, {}), "small");
	assert.equal(small.length, 2, "one clock a page on a small tile");
	assert.ok(small[0].includes('class="clock big digital" data-clock="1"') && small[0].includes('class="secondary clock-place">Regina<'), "never a name on one page and its clock on the next");

	const timer = page.contentPages(page.withClocks({ title: "Tea", content: [{ type: "time", kind: "timer", position: 180, counting: "down", running: true, duration: 600 }] }, {}), "medium");
	assert.ok(timer[0].includes('<div class="clock big digital timer" data-clock="0">') && timer[0].includes("clock-progress"), "a timer with a length shows how far through");
});

test("index.html: a tick isn't news, and every clock is set to what it reads now", () => {
	const page = clockPage(READ);
	const at = (time) => page.contentPages(page.withClocks({ title: "Regina", content: [CLOCK()] }, {}), "wide").map((one) => one.replace("20:36", time));
	assert.equal(page.signatureOf(at("20:36")), page.signatureOf(at("20:37")), "a new minute doesn't turn the tile");
	assert.notEqual(page.signatureOf(["<div>20</div>"]), page.signatureOf(["<div>21</div>"]), "anything else still does");

	// One clock on a tile, set by the engine's reading
	const parts = {};
	const vars = {};
	const node = {
		dataset: { clock: "0" },
		classList: { toggle: () => {} },
		style: { setProperty: (name, value) => { vars[name] = value; } },
		querySelector: (selector) => {
			const name = selector.match(/data-part="([^"]+)"/)[1];
			parts[name] = parts[name] || { textContent: "" };
			return parts[name];
		}
	};
	page.paintClock(node, CLOCK(), { clockHours: "12-hour" });
	assert.deepEqual([parts.time.textContent, parts.meridiem.textContent, parts.seconds.textContent, parts.date.textContent], ["8:36", "PM", "07", "Friday, January 1"]);
	assert.equal(Number(vars["--minutes"]).toFixed(4), ((36 + 7 / 60) / 60).toFixed(4), "the dial's hands, as turns");
	assert.equal(Number(vars["--hours"]).toFixed(4), ((8 + 36 / 60) / 12).toFixed(4));

	const html = read("index.html");
	assert.ok(html.includes("if (window.omniClock) window.omniClock.tick(updateClocks);"), "once a second, on OmniCore's seconds");
	assert.ok(html.includes("state.content = result.data && Array.isArray(result.data.content) ? result.data.content : [];"), "every poll, the newest blocks to count on from");
	assert.ok(html.includes("const signature = signatureOf(pages);"));
});

test("the old windows8 folder is gone", () => {
	assert.ok(!fs.existsSync(path.join(__dirname, "..", "themes", "windows8")));
});