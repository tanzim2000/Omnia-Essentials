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
// Its pieces, most important first, as many as OmniCore's `count` says
// there's room for:
//
//   1        how many containers are running
//   2        "of N running"
//   3 on     one row per container, running ones first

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

		// Every row is the same kind of thing — one container — so there is
		// nothing for a user to reorder. The count says how many pieces
		// fit (a number, or Infinity for all); the running count leads at
		// every size.
		const content = [
			{ type: "text", emphasis: "primary", value: String(running.length) }
		];

		if (count >= 2) {
			content.push({
				type: "text",
				emphasis: "secondary",
				value: "of " + containers.length + " running"
			});
		}

		// What's left after those two goes to the containers. A tile with
		// room only for the count shows only the count, rather than one
		// arbitrary container.
		const room = Math.max(0, count - 2);

		for (const container of sorted.slice(0, room)) {
			content.push({
				type: "pair",
				label: containerName(container),
				value: container.Status || container.State
			});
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