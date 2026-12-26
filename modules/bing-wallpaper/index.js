// modules/bing-wallpaper/index.js
// Bing's picture of the day.
//
// Returns an image block. It has no idea whether a theme will show it as a
// wallpaper, a tile background, or not at all — that's the theme's and the
// user's decision, not this module's.

const ENDPOINT = "https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1";

// Bing identifies a region by an internal "market" code, not a name a
// person would recognize -- same reason prayer-times keeps its own
// lookup table for calculation method rather than showing raw API
// values in settings.
const MARKETS = {
	"Canada": "en-CA",
	"United States": "en-US",
	"United Kingdom": "en-GB",
	"India": "en-IN",
	"Japan": "ja-JP",
	"Germany": "de-DE"
};

module.exports = async function bingWallpaper(config, count, omni) {
	const market = MARKETS[config.market] || "en-CA";
	const url = ENDPOINT + "&mkt=" + encodeURIComponent(market);

	const { data } = await omni.fetch(url, {
		// The picture changes once a day
		cacheSeconds: Number(config.refreshMinutes) * 60
	});

	const image = data && data.images && data.images[0];

	if (!image) {
		return {
			title: "Wallpaper",
			content: [
				{ type: "text", emphasis: "primary", value: "—" },
				{ type: "text", emphasis: "secondary", value: "Not reachable" }
			],
			updated: new Date().toISOString()
		};
	}

	// Bing gives a path, not a full address
	const picture = "https://www.bing.com" + image.url;

	// Two blocks for the same picture, saying two different things:
	// a background is for the page behind everything, an image is content
	// for this module's own tile. A theme honours whichever it wants.
	//
	// HOW MUCH IT SENDS
	//
	// Two pieces, and that is the right number rather than a shortcut.
	// The background is page-level, so it costs a tile nothing and is
	// always sent with the picture, which is the content and piece 1.
	// Piece 2 is Bing's copyright line, long enough to swamp a small tile
	// and the first thing worth dropping, so it needs a count of 2 or
	// more (or all).
	const content = [
		{ type: "background", url: picture },
		{ type: "image", url: picture, alt: image.copyright || "", fit: "cover" }
	];

	if (count >= 2 && image.copyright) {
		content.push({
			type: "text",
			emphasis: "secondary",
			value: image.copyright
		});
	}

	return {
		title: "Wallpaper",
		content: content,
		updated: new Date().toISOString()
	};
};