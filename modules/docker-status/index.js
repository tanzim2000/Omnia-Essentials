// modules/docker-status/index.js
// Reports what Docker is running on this machine.
// Read-only — it never starts or stops anything.
//
// Docker exposes a REST API over a unix socket rather than a network port,
// so we talk to it with Node's built-in http module pointed at that socket.
// No library needed.
//
// HOW MUCH IT SENDS
//
// Its pieces, said in its Info order (settings.json), in the order the
// user puts them:
//
//   Running      how many containers are running
//   Out of       "of N running"
//   Containers   one row per container, running ones first: a list, up
//                to the "Most containers" setting
//
// OmniCore hands over the ones the widget's size covers (omni.pieces), a
// row of Containers for each time it's named.

const http = require("http");

// Docker is local so it should answer instantly. If it doesn't, something
// is wrong and we'd rather say so than leave the tile hanging.
const TIMEOUT_MS = 3000;

function dockerRequest(socketPath, path) {
	return new Promise((resolve, reject) => {
		const request = http.request(
			{ socketPath: socketPath, path: path, method: "GET" },
			(response) => {
				let body = "";

				response.on("data", (chunk) => {
					body += chunk;
				});

				response.on("end", () => {
					try {
						resolve(JSON.parse(body));
					} catch (error) {
						reject(new Error("Docker returned something unreadable"));
					}
				});
			}
		);

		request.setTimeout(TIMEOUT_MS, () => {
			request.destroy(new Error("Docker didn't answer in time"));
		});

		request.on("error", reject);
		request.end();
	});
}

// Docker reports names as ["/whoogle"] — strip the leading slash
function containerName(container) {
	const raw = (container.Names && container.Names[0]) || container.Id;
	return raw.replace(/^\//, "");
}

// Without OmniCore naming them: the user's order, Containers as many
// times as the setting allows, as far as the count goes
function ownPieces(config, count) {
	const most = Math.max(1, Math.floor(Number(config.maxContainers)) || 12);
	const order = Array.isArray(config.pieceOrder) ? config.pieceOrder : ["Running", "Out of", "Containers"];
	const names = [];
	for (const piece of order) {
		for (let time = 0; time < (piece === "Containers" ? most : 1); time++) names.push(piece);
	}
	return names.slice(0, count);
}

module.exports = async function dockerStatus(config, count, omni) {
	try {
		// all=true so we see stopped containers too, not just running ones
		const containers = await dockerRequest(
			config.socketPath,
			"/containers/json?all=true"
		);

		const running = containers.filter((c) => c.State === "running");

		// Running containers first, then everything else
		const sorted = [
			...running,
			...containers.filter((c) => c.State !== "running")
		];

		// The pieces to send: the ones OmniCore names, or, on its own, the
		// top of the user's order as far as the count goes
		const wanted = Array.isArray(omni.pieces) ? omni.pieces : ownPieces(config, count);

		const content = [];
		let rows = 0;

		for (const piece of wanted) {
			// The first one sent is the one shown biggest
			const emphasis = content.length === 0 ? "primary" : "secondary";

			if (piece === "Running") {
				content.push({ type: "text", emphasis, value: String(running.length) });
			} else if (piece === "Out of") {
				content.push({ type: "text", emphasis, value: "of " + containers.length + " running" });
			} else if (piece === "Containers" && sorted[rows]) {
				const container = sorted[rows++];
				content.push({ type: "pair", label: containerName(container), value: container.Status || container.State });
			}
		}

		return {
			title: "Docker",
			content: content,
			updated: new Date().toISOString()
		};
	} catch (error) {
		// Most likely there's no Docker here, or OmniCore can't read the socket
		return {
			title: "Docker",
			content: [
				{ type: "text", emphasis: "primary", value: "—" },
				{ type: "text", emphasis: "secondary", value: "Not reachable" },
				{ type: "pair", label: "Socket", value: config.socketPath }
			],
			updated: new Date().toISOString()
		};
	}
};