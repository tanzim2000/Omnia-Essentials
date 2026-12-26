// test/counts.test.js
// In short: Every module sends the first `count` pieces, most important first
// Tests: modules/disk-space, modules/system-stats, modules/world-clock, modules/prayer-times, modules/docker-status, modules/ntfy, modules/bing-wallpaper
//
// Since OmniCore 2.1.0 a module is called with a count (how many pieces
// the tile has room for: a whole number, or Infinity for everything) in
// place of a 1-100 richness, and omni has no share() or visible() any
// more. Each module decides what its pieces are; these tests pin that
// down, module by module, with a stand-in for OmniCore's `omni` so no
// network is used. Weather has its own file (weather.test.js); Calendar
// sends its whole date range whatever the count, by design.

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

test("World Clock: one clock per piece, never none", async () => {
	const config = { widgetType: "multi-clock", zoneSource: "This machine", zoneSource2: "This machine", zoneSource3: "This machine", zoneSource4: "This machine" };
	const clocks = (tile) => tile.content.filter((block) => block.type === "time").length;
	assert.strictEqual(clocks(await worldClock(config, 1, fakeOmni())), 1);
	assert.strictEqual(clocks(await worldClock(config, 3, fakeOmni())), 3);
	assert.strictEqual(clocks(await worldClock(config, Infinity, fakeOmni())), 4);
});

test("Prayer Times: the next time, its name, then the prayers after it", async () => {
	const timings = { Fajr: "05:00", Dhuhr: "12:00", Asr: "15:00", Maghrib: "18:00", Isha: "20:00" };
	const omni = fakeOmni(() => ({ data: { timings, meta: { timezone: "America/Regina" } } }));
	const config = { location: { latitude: 50.45, longitude: -104.6 }, method: "ISNA (North America)", timeFormat: "24-hour", refreshMinutes: 60 };

	const one = await prayerTimes(config, 1, omni);
	assert.strictEqual(one.content.length, 1, "the next time on its own");
	assert.strictEqual(one.content[0].emphasis, "primary");

	const two = await prayerTimes(config, 2, omni);
	assert.strictEqual(two.content.length, 2, "and which prayer it is");

	assert.strictEqual((await prayerTimes(config, 4, omni)).content.length, 4, "two more prayers");
	assert.strictEqual((await prayerTimes(config, Infinity, omni)).content.length, 6, "all five, next-first: the time, its name and the other four");
});

test("Docker: the running count, then of how many, then a row per container", async (t) => {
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
	const config = { socketPath: socket };

	assert.deepStrictEqual(values(await dockerStatus(config, 1, fakeOmni())), ["2"], "only the count: no arbitrary container");
	assert.deepStrictEqual(values(await dockerStatus(config, 2, fakeOmni())), ["2", "of 3 running"]);
	assert.deepStrictEqual(labels(await dockerStatus(config, 3, fakeOmni())).slice(2), ["web"], "running ones first");
	assert.deepStrictEqual(labels(await dockerStatus(config, Infinity, fakeOmni())).slice(2), ["web", "db", "old"]);
});

test("ntfy: how many, then how urgent, then how long ago", async () => {
	const now = Math.floor(Date.now() / 1000);
	const memory = { read: () => ({ status: "connected", messages: [{ time: now - 60, priority: 4 }] }) };
	const config = { server: "https://ntfy.sh", topic: "omnia-test", since: "Last 24 hours" };
	const omni = fakeOmni(null, { memory });

	assert.deepStrictEqual(labels(await ntfy(config, 1, omni)).slice(1), [], "how many on its own");
	assert.deepStrictEqual(labels(await ntfy(config, 2, omni)).slice(1), ["Priority"], "how urgent beats how long ago");
	assert.deepStrictEqual(labels(await ntfy(config, Infinity, omni)).slice(1), ["Last", "Priority"]);
});

test("Bing Wallpaper: the picture always, the copyright line from a count of 2", async () => {
	const omni = fakeOmni(() => ({ images: [{ url: "/th?id=picture.jpg", copyright: "A lake (© Someone)" }] }));
	const config = { market: "Canada (English)", refreshMinutes: 60 };
	const kinds = (tile) => tile.content.map((block) => block.type);

	assert.deepStrictEqual(kinds(await bingWallpaper(config, 1, omni)), ["background", "image"]);
	assert.deepStrictEqual(kinds(await bingWallpaper(config, 2, omni)), ["background", "image", "text"]);
	assert.deepStrictEqual(kinds(await bingWallpaper(config, Infinity, omni)), ["background", "image", "text"]);
});
