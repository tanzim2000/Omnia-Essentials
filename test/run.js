// test/run.js
// Runs the tests: all of them, or only those for the resources you name.
//
//   npm test                       every test file
//   npm test -- tessera            only Tessera's
//   npm test -- weather tessera    Weather's and Tessera's
//   npm test -- themes             every theme's (or: modules)
//   npm test -- tessera --full     Node's own long report, every test listed
//
// (Without npm: node test/run.js tessera)
//
// A resource can be named however is easiest: its name ("Tessera",
// "Weather"), its folder ("mindoms8"), its path ("themes/mindoms8"), or
// the test file's own name ("tessera"). Capitals don't matter. A name that
// matches nothing lists what there is to test, and runs nothing.
//
// HOW IT KNOWS
//
// Every test file says what it tests, in two lines near its top:
//
//   // In short: Tessera: its layout sums, its settings and its page
//   // Tests: themes/mindoms8
//
// "In short" is what the report prints beside the file. "Tests" is the
// resource (or several, separated by commas). A file without both isn't
// run: the runner says so, so it can't quietly be left out.
//
// The report itself (one line per file, the failures in full) is
// test/reporter.js.

"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");

// The two lines a test file opens with, and what it can be called
function describe(fileName) {
	const top = fs.readFileSync(path.join(__dirname, fileName), "utf8").split("\n").slice(0, 15);
	const line = (prefix) => {
		const found = top.find((candidate) => candidate.startsWith(prefix));
		return found ? found.slice(prefix.length).trim() : "";
	};

	const short = fileName.replace(/\.test\.js$/, "");
	const tests = line("// Tests:")
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean);

	// Every way of naming it, in lowercase
	const names = new Set([short.toLowerCase()]);

	for (const resource of tests) {
		const [kind, folder] = resource.split("/");
		names.add(resource.toLowerCase());
		if (kind) names.add(kind.toLowerCase());
		if (folder) names.add(folder.toLowerCase());

		const shown = displayName(resource);
		if (shown) names.add(shown.toLowerCase());
	}

	return { fileName, short, inShort: line("// In short:"), tests, names };
}

// A resource's own name, from its module.json or theme.json
function displayName(resource) {
	for (const manifest of ["module.json", "theme.json"]) {
		try {
			return JSON.parse(fs.readFileSync(path.join(ROOT, resource, manifest), "utf8")).name || "";
		} catch {
			// Not this kind, or not there
		}
	}

	return "";
}

const args = process.argv.slice(2);
const full = args.includes("--full");
const asked = args.filter((arg) => arg !== "--full").map((arg) => arg.toLowerCase());

const files = fs
	.readdirSync(__dirname)
	.filter((name) => name.endsWith(".test.js"))
	.sort()
	.map(describe);

// A file that doesn't say what it tests isn't run
const unsaid = files.filter((file) => !file.inShort || !file.tests.length);

if (unsaid.length) {
	for (const file of unsaid) {
		console.error(`  test/${file.fileName} needs "// In short:" and "// Tests:" lines near its top (see test/run.js).`);
	}
	process.exit(1);
}

// Names that match nothing: say what there is, and run nothing
const unknown = asked.filter((name) => !files.some((file) => file.names.has(name)));

if (unknown.length) {
	console.error(`  Nothing to test called ${unknown.map((name) => `"${name}"`).join(", ")}. There's:`);
	for (const file of files) {
		const named = file.tests.map((resource) => `${displayName(resource) || resource} (${resource})`).join(", ");
		console.error(`    ${file.short.padEnd(12)} ${named}`);
	}
	console.error("  Or: modules, themes, or nothing at all for everything.");
	process.exit(1);
}

const chosen = asked.length ? files.filter((file) => asked.some((name) => file.names.has(name))) : files;

const result = spawnSync(
	process.execPath,
	[
		"--test",
		`--test-reporter=${full ? "spec" : path.join(__dirname, "reporter.js")}`,
		...chosen.map((file) => path.join("test", file.fileName))
	],
	{ cwd: ROOT, stdio: "inherit" }
);

process.exit(result.status === null ? 1 : result.status);