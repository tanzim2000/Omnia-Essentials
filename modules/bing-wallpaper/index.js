// modules/bing-wallpaper/index.js
// Bing's picture of the day.
//
// Returns a background and an image block. It has no idea whether a theme
// will show it as a wallpaper, a tile background, or not at all: that's
// the theme's and the user's decision, not this module's.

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

// The pieces to send: the ones OmniCore names, or, on its own, the top of
// the user's order as far as the count goes
function wanted(config, count, omni) {
	if (Array.isArray(omni.pieces)) return omni.pieces;
	const order = Array.isArray(config.pieceOrder) ? config.pieceOrder : ["Wallpaper", "Picture", "Copyright"];
	return order.slice(0, count);
}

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

	// HOW MUCH IT SENDS
	//
	// Three pieces, said in its Info order (settings.json): the wallpaper,
	// a background for the page behind everything; the picture, an image
	// for the widget's own tile; and Bing's copyright line, long enough to
	// swamp a small tile. The same picture twice, saying two different
	// things, and a theme honours whichever it wants. OmniCore hands over
	// the ones the widget's size covers, in the user's order (omni.pieces).
	const block = {
		Wallpaper: () => ({ type: "background", url: picture }),
		Picture: () => ({ type: "image", url: picture, alt: image.copyright || "", fit: "cover" }),
		Copyright: () => image.copyright ? { type: "text", emphasis: "secondary", value: image.copyright } : null
	};

	const content = wanted(config, count, omni)
		.map((name) => (block[name] ? block[name]() : null))
		.filter(Boolean);

	return {
		title: "Wallpaper",
		content: content,
		updated: new Date().toISOString()
	};
};