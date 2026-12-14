// themes/mindoms8/colour.js
// Tessera's colour sums, as plain functions: the colours in a wallpaper,
// and whether text on a tile reads better black or white. No drawing here;
// the page (index.html) reads the wallpaper's pixels and hands them over.
// Kept apart so the sums can be tested without a browser
// (test/tessera.test.js).
//
// THE WALLPAPER'S COLOURS
//
// Picked the way OmniCore picks Dominant and Vibrant for its own backdrop
// on the Appearance tab, from a 48 x 48 copy of the picture:
//
//   overall  its four most common colours, averaged by how common each is
//            (OmniCore's Dominant). Colours are counted in buckets, each
//            of red, green and blue cut into eight steps, so near-identical
//            shades count as one.
//   vivid    its most saturated, eye-catching colour: of the buckets that
//            cover at least half a percent of the picture, the one most
//            saturated and bright at once (OmniCore's Vibrant). The overall
//            colour when nothing in it has any real colour.
//
// THE TEXT ON A TILE
//
// White, as Metro drew it, unless white can't stand out enough from the
// tile's colour: then black. "Enough" is a contrast of 3 to 1, the least
// the web's accessibility guidelines (WCAG) allow for large text, which a
// tile's headline is. Picking whichever contrasts more would put black on
// Windows blue, where the two are nearly even; this keeps white on every
// colour it reads on, and turns black on pale ones (a light yellow or sky
// from a wallpaper, and the Teal accent, which is just too light for it).
//
// Works in the browser (window.TesseraColour) and in Node (require).

(function (root) {
	"use strict";

	// How big a copy of the wallpaper the colours are read from
	var SAMPLE = 48;

	// The least a vivid colour must score (saturation times brightness), or
	// the picture is called colourless and its overall colour is used
	var VIVID_LEAST = 0.15;

	// A bucket must cover this share of the picture to be its vivid colour,
	// so a few bright pixels can't win
	var VIVID_SHARE = 0.005;

	function hexOf(r, g, b) {
		function two(value) {
			var clamped = Math.max(0, Math.min(255, Math.round(value)));
			return (clamped < 16 ? "0" : "") + clamped.toString(16);
		}

		return "#" + two(r) + two(g) + two(b);
	}

	// "#1e2a44" as [30, 42, 68], or null when it isn't a colour like that
	function rgbOf(hex) {
		var value = String(hex || "").replace("#", "");

		if (!/^[0-9a-fA-F]{6}$/.test(value)) {
			return null;
		}

		return [
			parseInt(value.slice(0, 2), 16),
			parseInt(value.slice(2, 4), 16),
			parseInt(value.slice(4, 6), 16)
		];
	}

	// Hue (0 to 360), saturation and brightness (0 to 1) of a colour
	function hsvFromRgb(r, g, b) {
		r /= 255;
		g /= 255;
		b /= 255;

		var most = Math.max(r, g, b);
		var least = Math.min(r, g, b);
		var range = most - least;
		var h = 0;

		if (range) {
			if (most === r) h = ((g - b) / range) % 6;
			else if (most === g) h = (b - r) / range + 2;
			else h = (r - g) / range + 4;
			h *= 60;
			if (h < 0) h += 360;
		}

		return { h: h, s: most ? range / most : 0, v: most };
	}

	// The wallpaper's colours, from its pixels: red, green, blue and alpha
	// in a row, as a canvas's getImageData gives them. Returns
	// { overall, vivid } as "#rrggbb", or null when there are no pixels.
	function pickColours(pixels) {
		if (!pixels || pixels.length < 4) {
			return null;
		}

		var buckets = {};
		var count = 0;

		for (var i = 0; i + 3 < pixels.length; i += 4) {
			var r = pixels[i];
			var g = pixels[i + 1];
			var b = pixels[i + 2];
			var key = (r >> 5) + "," + (g >> 5) + "," + (b >> 5);
			var bucket = buckets[key] || (buckets[key] = { n: 0, r: 0, g: 0, b: 0 });

			bucket.n++;
			bucket.r += r;
			bucket.g += g;
			bucket.b += b;
			count++;
		}

		var all = [];
		for (var name in buckets) all.push(buckets[name]);

		// Overall: the four most common, averaged by how common each is
		var main = all.slice().sort(function (a, b) { return b.n - a.n; }).slice(0, 4);
		var total = 0, sumR = 0, sumG = 0, sumB = 0;

		for (var m = 0; m < main.length; m++) {
			total += main[m].n;
			sumR += main[m].r;
			sumG += main[m].g;
			sumB += main[m].b;
		}

		var overall = hexOf(sumR / total, sumG / total, sumB / total);

		// Vivid: the most saturated and bright at once, of the ones big
		// enough to count
		var vivid = overall;
		var best = VIVID_LEAST;
		var enough = count * VIVID_SHARE;

		for (var v = 0; v < all.length; v++) {
			var each = all[v];
			if (each.n < enough) continue;

			var hsv = hsvFromRgb(each.r / each.n, each.g / each.n, each.b / each.n);
			var score = hsv.s * hsv.v;

			if (score > best) {
				best = score;
				vivid = hexOf(each.r / each.n, each.g / each.n, each.b / each.n);
			}
		}

		return { overall: overall, vivid: vivid };
	}

	// A colour from hue (0 to 360), saturation and brightness (0 to 1)
	function rgbFromHsv(h, s, v) {
		var c = v * s;
		var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
		var m = v - c;
		var rgb = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
		return [(rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255];
	}

	// The INVERTED colour: the other side of the colour wheel, just as
	// strong and as bright (a dark blue becomes a dark orange), not a
	// photo negative, which turns dark colours into washed-out pastels. A
	// colour with next to no hue (a grey, black, white) has no other side,
	// so its light and dark swap instead: a near-black background gets
	// near-white tiles rather than the same near-black ones.
	function invert(hex) {
		var rgb = rgbOf(hex);
		if (!rgb) return hex;

		var hsv = hsvFromRgb(rgb[0], rgb[1], rgb[2]);

		if (hsv.s < 0.12) {
			var flipped = rgbFromHsv(hsv.h, hsv.s, 1 - hsv.v);
			return hexOf(flipped[0], flipped[1], flipped[2]);
		}

		var turned = rgbFromHsv((hsv.h + 180) % 360, hsv.s, hsv.v);
		return hexOf(turned[0], turned[1], turned[2]);
	}

	// A background made of plain colours (one, or a gradient's two) as a
	// wallpaper's colours are given: { dominant, vibrant }. Dominant is
	// them mixed evenly, Vibrant the most saturated and bright of them.
	// Null when there are none.
	function fromColours(colours) {
		var usable = (colours || []).map(rgbOf).filter(Boolean);
		if (!usable.length) return null;

		var mixed = [0, 1, 2].map(function (part) {
			return usable.reduce(function (sum, rgb) { return sum + rgb[part]; }, 0) / usable.length;
		});

		var vibrant = usable.slice().sort(function (a, b) {
			var first = hsvFromRgb(a[0], a[1], a[2]);
			var second = hsvFromRgb(b[0], b[1], b[2]);
			return second.s * second.v - first.s * first.v;
		})[0];

		return { dominant: hexOf(mixed[0], mixed[1], mixed[2]), vibrant: hexOf(vibrant[0], vibrant[1], vibrant[2]) };
	}

	// How bright a colour looks, 0 (black) to 1 (white), as WCAG counts it
	function luminance(hex) {
		var rgb = rgbOf(hex);
		if (!rgb) return 0;

		var linear = rgb.map(function (value) {
			var share = value / 255;
			return share <= 0.03928 ? share / 12.92 : Math.pow((share + 0.055) / 1.055, 2.4);
		});

		return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
	}

	// The least contrast white text must have on a tile, or it's black
	var WHITE_LEAST = 3;

	// The text colour for a tile of this colour: "#ffffff" when white has
	// a contrast of at least 3 to 1 with it, "#000000" otherwise
	function textFor(hex) {
		var withWhite = 1.05 / (luminance(hex) + 0.05);
		return withWhite >= WHITE_LEAST ? "#ffffff" : "#000000";
	}

	var api = {
		SAMPLE: SAMPLE,
		WHITE_LEAST: WHITE_LEAST,
		hexOf: hexOf,
		rgbOf: rgbOf,
		pickColours: pickColours,
		invert: invert,
		fromColours: fromColours,
		luminance: luminance,
		textFor: textFor
	};

	if (typeof module === "object" && module.exports) {
		module.exports = api;
	} else {
		root.TesseraColour = api;
	}
})(typeof window !== "undefined" ? window : this);