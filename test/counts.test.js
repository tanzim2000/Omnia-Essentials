// test/counts.test.js
// In short: Every module says what its pieces are, and sends those
// Tests: modules/disk-space, modules/system-stats, modules/world-clock, modules/prayer-times, modules/docker-status, modules/ntfy, modules/bing-wallpaper, modules/calendar, modules/weather
//
// Since OmniCore 2.1.0 every module declares its pieces in its Info order
// (a priority setting whose options each have a name and a block type, a
// list with an upTo), and a widget's size is a share of them. OmniCore
// calls the module with the count that share comes to and the names it
// covers (omni.pieces), in the user's order. A module without the
// declaration isn't supported by 2.1. These tests check every module's
// declaration, then pin down what each one sends, with a stand-in for
// OmniCore's `omni` so no network is used. Weather's readings have their
// own file (weather.test.js).

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const diskSpace = require("../modules/disk-space");
const systemStats = require("../modules/system-stats");
const worldClock = require("../modules/world-clock");
const prayerTimes = require("../modules/prayer-times");
const dockerStatus = require("../modules/docker-status");
const ntfy = require("../modules/ntfy");
const bingWallpaper = require("../modules/bing-wallpaper");
const calendar = require("../modules/calendar");

// The block types a piece can be, as OmniCore 2.1 knows them
const BLOCK_TYPES = ["text", "quote", "pair", "image", "background", "progress", "qr", "time", "graphdata", "event"];

// A stand-in for OmniCore's omni (API version 2): fetch answers from the
// function given, and nothing that 2.1.0 took away
function fakeOmni(answer, extra) {
	return Object.assign({
		version: 2,
		fetch: async (url) => ({ data: answer ? answer(url) : null, stale: false }),
		time: () => ({ timestamp: new Date().toISOString(), timezone: "America/Regina" }),
		storage: { read: () => ({}), write: () => {} },
		notify: () => {}
	}, extra || {});
}

const labels = (tile) => tile.content.map((block) => block.label);
const values = (tile) => tile.content.map((block) => block.value);

test("nothing in Essentials still asks for a richness, or for share() or visible()", () => {
	const root = path.join(__dirname, "..", "modules");
	const offenders = [];
	const walk = (dir) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) walk(full);
			else if (/\.(js|json)$/.test(entry.name) && /richness|omni\.(share|visible)\b/i.test(fs.readFileSync(full, "utf-8"))) {
				offenders.push(path.relative(root, full));
			}
		}
	};
	walk(root);
	assert.deepStrictEqual(offenders, []);
});

test("every module says what its pieces are, as OmniCore 2.1 reads them", () => {
	const root = path.join(__dirname, "..", "modules");
	for (const id of fs.readdirSync(root)) {
		const settings = JSON.parse(fs.readFileSync(path.join(root, id, "settings.json"), "utf-8")).settings;
		const orders = settings.filter((field) => field.type === "priority");
		assert.ok(orders.length, `${id} has an Info order`);

		for (const order of orders) {
			const names = new Set();
			for (const piece of order.options) {
				assert.ok(piece && typeof piece.name === "string" && piece.name.trim(), `${id} ${order.key}: every piece has a name`);
				assert.ok(!names.has(piece.name), `${id} ${order.key}: "${piece.name}" only once`);
				names.add(piece.name);
				assert.ok(BLOCK_TYPES.includes(piece.type), `${id} ${order.key}: "${piece.name}" is a block type`);
				if (piece.type === "time") {
					assert.ok(["clock", "timer"].includes(piece.kind), `${id} ${order.key}: "${piece.name}" says which kind of time it is`);
				}
				if (piece.upTo !== undefined) {
					const ok = (Number.isInteger(piece.upTo) && piece.upTo >= 1) ||
						settings.some((field) => field.key === piece.upTo && field.type === "number");
					assert.ok(ok, `${id} ${order.key}: "${piece.name}" is up to a number, or a number setting`);
				}
			}
			assert.deepStrictEqual([...order.default].sort(), [...names].sort(), `${id} ${order.key}: its default is every piece`);
		}
	}
});

test("Disk Space and System Stats: the top of the user's Info order, as many as the count", async () => {
	const disk = { path: "/", fieldOrder: ["Free", "Percent used", "Used", "Total", "Path"] };
	assert.deepStrictEqual(labels(await diskSpace(disk, 1, fakeOmni())), ["Free"]);
	assert.deepStrictEqual(labels(await diskSpace(disk, 3, fakeOmni())), ["Free", "Percent used", "Used"]);
	assert.strictEqual((await diskSpace(disk, Infinity, fakeOmni())).content.length, 5);
	assert.strictEqual((await diskSpace(disk, 1, fakeOmni())).content[0].emphasis, "primary", "the first is the one to read from across a room");

	const stats = { fieldOrder: ["Uptime", "CPU", "Memory", "Host", "Cores"] };
	assert.deepStrictEqual(labels(await systemStats(stats, 2, fakeOmni())), ["Uptime", "CPU"]);
	assert.strictEqual((await systemStats(stats, Infinity, fakeOmni())).content.length, 5);
});

test("World Clock: its pieces are clocks, and say so", () => {
	const settings = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "modules", "world-clock", "settings.json"), "utf-8")).settings;
	const orders = settings.filter((field) => field.type === "priority");
	assert.strictEqual(orders.length, 3, "one Info order per widget type");
	for (const order of orders) {
		for (const piece of order.options) assert.deepStrictEqual([piece.type, piece.kind], ["time", "clock"], `${order.key}: ${piece.name}`);
	}
});

test("World Clock: This machine is where OmniCore is, named after it", async () => {
	const where = { latitude: 50.45, longitude: -104.61, label: "Regina, Saskatchewan" };
	const asked = [];
	const omni = fakeOmni((url) => { asked.push(url); return { timezone: "America/Regina" }; }, {
		time: () => ({ timestamp: "2027-01-02T02:36:00.000Z", timezone: "UTC" }),
		location: async () => where
	});

	const single = await worldClock({ widgetType: "single-clock", zoneSource: "This machine" }, 1, omni);
	assert.strictEqual(single.title, "Regina, Saskatchewan", "named after OmniCore's place");
	assert.deepStrictEqual(single.content, [{ type: "time", kind: "clock", timestamp: "2027-01-02T02:36:00.000Z", timezone: "America/Regina" }], "that place's zone, not the server's UTC");
	assert.ok(asked[0].includes("latitude=50.45"), "looked up like a city");
	assert.strictEqual(await worldClock.label({ widgetType: "single-clock", zoneSource: "This machine" }, omni), "Regina, Saskatchewan");

	const dual = await worldClock({ widgetType: "dual-clock", zoneSource: "This machine", zoneSource2: "A location", location2: { latitude: 23.8, longitude: 90.4, label: "Dhaka" } }, 2, omni);
	assert.strictEqual(dual.content[0].value, "Regina, Saskatchewan");
	assert.strictEqual(await worldClock.label({ widgetType: "dual-clock", zoneSource: "This machine", zoneSource2: "A location", location2: { latitude: 23.8, longitude: 90.4, label: "Dhaka" } }, omni), "Regina, Saskatchewan | Dhaka");

	// No location in OmniCore: the server's own zone, called Local time
	const nowhere = fakeOmni(() => null, { time: () => ({ timestamp: "2027-01-02T02:36:00.000Z", timezone: "UTC" }), location: async () => null });
	const local = await worldClock({ widgetType: "single-clock", zoneSource: "This machine" }, 1, nowhere);
	assert.strictEqual(local.title, "Local time");
	assert.strictEqual(local.content[0].timezone, "UTC");

	// Its zone can't be looked up: still the server's, never no time
	const offline = fakeOmni(() => null, { time: () => ({ timestamp: "2027-01-02T02:36:00.000Z", timezone: "UTC" }), location: async () => where });
	assert.strictEqual((await worldClock({ widgetType: "single-clock", zoneSource: "This machine" }, 1, offline)).content[0].timezone, "UTC");

	// An OmniCore that can't say where it is (no location())
	assert.strictEqual(await worldClock.label({ widgetType: "single-clock", zoneSource: "This machine" }), "Local time");
});

test("World Clock: one clock per piece, never none", async () => {
	const config = { widgetType: "multi-clock", zoneSource: "This machine", zoneSource2: "This machine", zoneSource3: "This machine", zoneSource4: "This machine" };
	const clocks = (tile) => tile.content.filter((block) => block.type === "time").length;
	assert.strictEqual(clocks(await worldClock(config, 1, fakeOmni())), 1);
	assert.strictEqual(clocks(await worldClock(config, 3, fakeOmni())), 3);
	assert.strictEqual(clocks(await worldClock(config, 4, fakeOmni())), 4);
});

test("Prayer Times: the pieces it's handed, in the user's order", async () => {
	const timings = { Fajr: "05:00", Dhuhr: "12:00", Asr: "15:00", Maghrib: "18:00", Isha: "20:00" };
	const omni = (pieces) => fakeOmni(() => ({ data: { timings, meta: { timezone: "America/Regina" } } }), pieces ? { pieces } : {});
	const config = { location: { latitude: 50.45, longitude: -104.6 }, method: "ISNA (North America)", timeFormat: "24-hour", refreshMinutes: 60 };

	const one = await prayerTimes(config, 1, omni(["Next time"]));
	assert.strictEqual(one.content.length, 1, "the next time on its own");
	assert.strictEqual(one.content[0].emphasis, "primary");

	const named = await prayerTimes(config, 2, omni(["Next prayer", "Next time"]));
	assert.deepStrictEqual(named.content.map((block) => block.type), ["text", "text"]);
	assert.strictEqual(named.content[0].emphasis, "primary", "whichever comes first is the big one");
	assert.ok(/^\d\d:\d\d$/.test(named.content[1].value), "then the time");

	const later = await prayerTimes(config, 4, omni(["Next time", "Later prayers", "Later prayers", "Next prayer"]));
	assert.deepStrictEqual(later.content.map((block) => block.type), ["text", "pair", "pair", "text"]);

	assert.strictEqual((await prayerTimes(config, 6, omni())).content.length, 6, "on its own: the time, its name and the other four");
});

test("Docker: the running count, of how many, and a row per container, in the user's order", async (t) => {
	// A stand-in for Docker's socket: two running, one stopped
	const socket = path.join(os.tmpdir(), `omnia-docker-${process.pid}.sock`);
	try { fs.unlinkSync(socket); } catch (error) { /* none there */ }
	const server = http.createServer((req, res) => {
		res.setHeader("Content-Type", "application/json");
		res.end(JSON.stringify([
			{ Names: ["/web"], State: "running", Status: "Up 2 hours" },
			{ Names: ["/old"], State: "exited", Status: "Exited (0)" },
			{ Names: ["/db"], State: "running", Status: "Up 3 hours" }
		]));
	});
	await new Promise((resolve) => server.listen(socket, resolve));
	t.after(() => new Promise((resolve) => server.close(resolve)));
	const config = { socketPath: socket, maxContainers: 12 };
	const ask = (count, pieces) => dockerStatus(config, count, fakeOmni(null, pieces ? { pieces } : {}));

	assert.deepStrictEqual(values(await ask(1, ["Running"])), ["2"], "only the count: no arbitrary container");
	assert.deepStrictEqual(values(await ask(2, ["Running", "Out of"])), ["2", "of 3 running"]);
	assert.deepStrictEqual(labels(await ask(3, ["Containers", "Containers", "Running"])), ["web", "db", undefined], "the containers first, if that's the order");
	assert.deepStrictEqual(labels(await ask(14)).slice(2), ["web", "db", "old"], "running ones first, and only the ones there are");
	assert.deepStrictEqual(labels(await ask(3)).slice(2), ["web"], "on its own: the user's order, as far as the count goes");
});

test("ntfy: how many, how urgent and how long ago, in the user's order", async () => {
	const now = Math.floor(Date.now() / 1000);
	const memory = { read: () => ({ status: "connected", messages: [{ time: now - 60, priority: 4 }] }) };
	const config = { server: "https://ntfy.sh", topic: "omnia-test", since: "Last 24 hours" };
	const ask = (count, pieces) => ntfy(config, count, fakeOmni(null, pieces ? { memory, pieces } : { memory }));

	assert.deepStrictEqual(labels(await ask(1, ["Announcements"])).slice(1), [], "how many on its own");
	assert.deepStrictEqual(labels(await ask(2)).slice(1), ["Priority"], "by default, how urgent beats how long ago");
	assert.deepStrictEqual(labels(await ask(3)).slice(1), ["Priority", "Last"]);
	const led = await ask(2, ["Last", "Announcements"]);
	assert.deepStrictEqual(labels(led)[0], "Last", "how long ago first, if that's the order");
	assert.strictEqual(led.content[0].emphasis, "primary");
	assert.strictEqual(led.content[1].emphasis, undefined);
});

test("Bing Wallpaper: the wallpaper, the picture and the copyright line, as handed", async () => {
	const omni = (pieces) => fakeOmni(() => ({ images: [{ url: "/th?id=picture.jpg", copyright: "A lake (© Someone)" }] }), pieces ? { pieces } : {});
	const config = { market: "Canada (English)", refreshMinutes: 60 };
	const kinds = (tile) => tile.content.map((block) => block.type);

	assert.deepStrictEqual(kinds(await bingWallpaper(config, 1, omni(["Wallpaper"]))), ["background"]);
	assert.deepStrictEqual(kinds(await bingWallpaper(config, 2, omni(["Picture", "Copyright"]))), ["image", "text"]);
	assert.deepStrictEqual(kinds(await bingWallpaper(config, 3, omni())), ["background", "image", "text"], "on its own: the standard order");
});

test("Calendar: as many events as it's handed, the soonest first, in date order", async () => {
	const pad = (n) => String(n).padStart(2, "0");
	const day = (offset) => {
		const date = new Date();
		date.setDate(date.getDate() + offset);
		return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
	};
	const event = (offset, name) => `BEGIN:VEVENT\r\nUID:${name}\r\nDTSTART;VALUE=DATE:${day(offset)}\r\nDTEND;VALUE=DATE:${day(offset + 1)}\r\nSUMMARY:${name}\r\nEND:VEVENT\r\n`;
	const feed = "BEGIN:VCALENDAR\r\n" + event(-5, "Gone") + event(-1, "Yesterday") + event(2, "Soon") + event(9, "Later") + event(20, "Far") + "END:VCALENDAR\r\n";
	const config = { url: "https://example.com/feed.ics", daysBehind: 29, daysAhead: 30, maxEvents: 60, refreshMinutes: 15 };
	const ask = (count) => calendar(config, count, fakeOmni(() => feed, { pieces: Array(count).fill("Events") }));
	const summaries = (tile) => tile.content.map((block) => block.summary);

	assert.deepStrictEqual(summaries(await ask(2)), ["Soon", "Later"], "the ones coming up first");
	assert.deepStrictEqual(summaries(await ask(4)), ["Yesterday", "Soon", "Later", "Far"], "then the ones just gone, all in date order");
	assert.deepStrictEqual(summaries(await ask(9)), ["Gone", "Yesterday", "Soon", "Later", "Far"], "only the ones there are");
});
