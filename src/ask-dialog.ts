// The question a rail asks its owner, drawn as one dialog: what is asked, the choices with what each one does,
// an optional comment, and the full text on demand. Layout is a pure function so tests check it without a terminal.
import { Editor, type EditorTheme, Key, matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";

export type Choice = { label: string; description?: string };
export type AskView = { rail: string; title: string; text: string; choices: Choice[]; comment: boolean };
export type AskReply = { choice: string; comment: string };
type Paint = (color: string, text: string) => string;
export type AskState = { index: number; mode: "pick" | "details" | "comment"; scroll: number; comment: string[] };

/** Rails give choices as plain labels or as { label, description }. */
export function choicesOf(raw: readonly (string | Choice)[]): Choice[] {
	return raw.map((choice) => (typeof choice === "string" ? { label: choice } : { label: String(choice.label), description: choice.description }));
}

const LABEL_COLUMN = 14;

function wrapIndented(first: string, rest: string, text: string, width: number): string[] {
	const room = Math.max(8, width - visibleWidth(first));
	return wrapTextWithAnsi(text, room).map((line, i) => (i === 0 ? first : rest) + line);
}

/** The dialog's lines for a width and a height budget. */
export function layout(view: AskView, state: AskState, width: number, height: number, paint: Paint = (_c, t) => t): string[] {
	const w = Math.max(20, width);
	const rule = paint("accent", "─".repeat(w));
	const head = ` ${paint("accent", "◆")} ${paint("accent", view.rail)} ${paint("dim", "·")} ${view.title}`;
	const n = view.choices.length;
	const hint =
		state.mode === "comment"
			? "Enter sends · Esc back"
			: state.mode === "details"
				? "↑↓ scroll · d or Esc back"
				: `↑↓ · Enter · 1-${n} pick${view.comment ? " · n note" : ""} · Esc later`;
	const body = view.text ? view.text.split("\n").flatMap((line) => (line.trim() ? wrapTextWithAnsi(line, w - 2).map((l) => ` ${l}`) : [""])) : [];

	if (state.mode === "details") {
		const room = Math.max(3, height - 5);
		const top = Math.min(state.scroll, Math.max(0, body.length - room));
		const shown = body.slice(top, top + room);
		const where = body.length > room ? paint("dim", ` lines ${top + 1}-${top + shown.length} of ${body.length}`) : "";
		return [rule, head + where, ...shown, paint("dim", ` ${hint}`), rule];
	}

	const pad = Math.min(LABEL_COLUMN, Math.max(...view.choices.map((c) => visibleWidth(c.label)), 0));
	const options: string[] = [];
	for (const [i, choice] of view.choices.entries()) {
		const on = i === state.index;
		const mark = on ? paint("accent", "›") : " ";
		const label = `${i + 1}. ${choice.label}`;
		const shown = on ? paint("accent", label) : label;
		if (!choice.description) options.push(` ${mark} ${shown}`);
		else if (visibleWidth(choice.label) <= LABEL_COLUMN) {
			const first = ` ${mark} ${shown}${" ".repeat(pad - visibleWidth(choice.label) + 2)}`;
			const indent = " ".repeat(visibleWidth(first));
			options.push(...wrapIndented(first, indent, paint("muted", choice.description), w));
		} else {
			options.push(` ${mark} ${shown}`, ...wrapIndented("      ", "      ", paint("muted", choice.description), w));
		}
	}
	const note: string[] = [];
	if (state.mode === "comment") {
		const chosen = view.choices[state.index]?.label ?? "";
		note.push("", paint("muted", ` Note for "${chosen}" (optional):`), ...state.comment);
	}
	const chrome = 2 + 1 + 1 + 1 + 1; // rules, head, blank, blank before hint, hint
	const room = Math.max(2, height - chrome - options.length - note.length);
	let text = body;
	if (body.length > room) {
		const hidden = body.length - (room - 1);
		text = [...body.slice(0, room - 1), paint("dim", ` … ${hidden} more lines · d shows all`)];
	}
	return [rule, head, ...(text.length ? [...text, ""] : []), ...options, ...note, "", paint("dim", ` ${hint}`), rule].map((line) =>
		truncateToWidth(line, w),
	);
}

type Tui = { requestRender(): void; terminal: { rows: number } };
type Theme = { fg(color: string, text: string): string; bold(text: string): string };
type CustomUi = {
	custom<T>(
		factory: (tui: Tui, theme: Theme, keybindings: unknown, done: (result: T) => void) => { render(width: number): string[]; invalidate(): void; handleInput(data: string): void },
		options?: { blocked?: { kind: "question"; message: string } },
	): Promise<T>;
};

/** Shows the dialog; resolves undefined when the owner leaves it for later (Esc). */
export function askDialog(ui: CustomUi, view: AskView): Promise<AskReply | undefined> {
	return ui.custom<AskReply | undefined>(
		(tui, theme, _keys, done) => {
			const state: AskState = { index: 0, mode: "pick", scroll: 0, comment: [] };
			const editorTheme: EditorTheme = {
				borderColor: (s) => theme.fg("accent", s),
				selectList: {
					selectedPrefix: (t) => theme.fg("accent", t),
					selectedText: (t) => theme.fg("accent", t),
					description: (t) => theme.fg("muted", t),
					scrollInfo: (t) => theme.fg("dim", t),
					noMatch: (t) => theme.fg("warning", t),
				},
			};
			const editor = new Editor(tui as never, editorTheme);
			const height = () => Math.max(12, Math.floor(tui.terminal.rows * 0.85) - 4);
			const refresh = () => tui.requestRender();
			const finish = (comment: string) => done({ choice: view.choices[state.index].label, comment });
			const choose = (i: number) => {
				state.index = i;
				if (view.comment && i > 0) {
					state.mode = "comment";
					refresh();
				} else finish("");
			};
			editor.onSubmit = (value) => finish(value.trim());
			return {
				render(w: number) {
					if (state.mode === "comment") state.comment = editor.render(Math.max(10, w - 2)).map((l) => ` ${l}`);
					return layout(view, state, w, height(), (c, t) => theme.fg(c, t));
				},
				invalidate() {},
				handleInput(data: string) {
					if (state.mode === "comment") {
						if (matchesKey(data, Key.escape)) {
							state.mode = "pick";
							editor.setText("");
						} else editor.handleInput(data);
						return refresh();
					}
					if (state.mode === "details") {
						if (matchesKey(data, Key.escape) || data === "d") state.mode = "pick";
						else if (matchesKey(data, Key.up)) state.scroll = Math.max(0, state.scroll - 1);
						else if (matchesKey(data, Key.down)) state.scroll += 1;
						else if (matchesKey(data, Key.pageUp)) state.scroll = Math.max(0, state.scroll - 10);
						else if (matchesKey(data, Key.pageDown)) state.scroll += 10;
						return refresh();
					}
					const n = view.choices.length;
					if (matchesKey(data, Key.up)) state.index = (state.index + n - 1) % n;
					else if (matchesKey(data, Key.down)) state.index = (state.index + 1) % n;
					else if (matchesKey(data, Key.enter)) return choose(state.index);
					else if (/^[1-9]$/.test(data) && Number(data) <= n) return choose(Number(data) - 1);
					else if (data === "d" && view.text) {
						state.mode = "details";
						state.scroll = 0;
					} else if (data === "n" && view.comment) state.mode = "comment";
					else if (matchesKey(data, Key.escape)) return done(undefined);
					refresh();
				},
			};
		},
		{ blocked: { kind: "question", message: `${view.rail}: ${view.title}` } },
	);
}
