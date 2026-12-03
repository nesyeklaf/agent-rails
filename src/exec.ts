import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

export type SandboxMode = "bwrap" | "off";

export function onPath(binary: string): boolean {
	return (process.env.PATH ?? "").split(delimiter).some((dir) => dir && existsSync(join(dir, binary)));
}

export function sandboxMode(setting = process.env.RAILS_SANDBOX ?? "auto"): SandboxMode {
	if (setting === "off") return "off";
	if (setting === "bwrap") {
		if (!onPath("bwrap")) throw new Error("RAILS_SANDBOX=bwrap, but bwrap is not on the PATH");
		return "bwrap";
	}
	return onPath("bwrap") ? "bwrap" : "off";
}

export function sandboxed(argv: string[], options: { cwd: string; net: boolean; mode: SandboxMode }): string[] {
	if (options.mode === "off") return argv;
	return [
		"bwrap",
		"--ro-bind",
		"/",
		"/",
		"--dev",
		"/dev",
		"--proc",
		"/proc",
		"--tmpfs",
		"/tmp",
		"--bind",
		options.cwd,
		options.cwd,
		"--unshare-all",
		...(options.net ? ["--share-net"] : []),
		"--die-with-parent",
		"--chdir",
		options.cwd,
		"--",
		...argv,
	];
}

export function expandArgv(argv: string[], railDir: string): string[] {
	return argv.map((arg) => arg.replaceAll("$rail", railDir));
}
