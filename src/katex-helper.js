// Shared KaTeX rendering helper, visual math toolbar, snippet insertion, and live preview validator.

export const KATEX_DELIMITERS = [
	{ left: "$$", right: "$$", display: true },
	{ left: "$", right: "$", display: false },
	{ left: "\\(", right: "\\)", display: false },
	{ left: "\\[", right: "\\]", display: true },
];

export const MATH_TOOLBAR_GROUPS = [
	{
		id: "fractions",
		label: "Fractions",
		items: [
			{ label: "a/b", title: "Fraction (\\frac{}{})", snippet: "\\frac{}{}", cursorOffset: 6 },
			{ label: "Big a/b", title: "Large Fraction (\\dfrac{}{})", snippet: "\\dfrac{}{}", cursorOffset: 7 },
			{ label: "w a/b", title: "Mixed Fraction ({}\\frac{}{})", snippet: "{}\\frac{}{}", cursorOffset: 1 },
		],
	},
	{
		id: "operators",
		label: "Operators",
		items: [
			{ label: "×", title: "Multiply (\\times)", snippet: "\\times " },
			{ label: "÷", title: "Divide (\\div)", snippet: "\\div " },
			{ label: "±", title: "Plus/Minus (\\pm)", snippet: "\\pm " },
			{ label: "=", title: "Equals (=)", snippet: "= " },
			{ label: "≠", title: "Not Equal (\\neq)", snippet: "\\neq " },
			{ label: "≈", title: "Approx (\\approx)", snippet: "\\approx " },
		],
	},
	{
		id: "powers",
		label: "Powers & Roots",
		items: [
			{ label: "x²", title: "Square (^{2})", snippet: "^{2}" },
			{ label: "xⁿ", title: "Power (^{})", snippet: "^{}", cursorOffset: 2 },
			{ label: "√x", title: "Square Root (\\sqrt{})", snippet: "\\sqrt{}", cursorOffset: 6 },
			{ label: "ⁿ√x", title: "Nth Root (\\sqrt[]{})", snippet: "\\sqrt[]{}", cursorOffset: 6 },
		],
	},
	{
		id: "misc",
		label: "Grouping & Misc",
		items: [
			{ label: "( )", title: "Parentheses (\\left( \\right))", snippet: "\\left(  \\right)", cursorOffset: 7 },
			{ label: "%", title: "Percentage (\\%)", snippet: "\\%" },
			{ label: "∴", title: "Therefore (\\therefore)", snippet: "\\therefore " },
			{ label: "↵", title: "Line Break (\\\\)", snippet: " \\\\\n" },
		],
	},
];

let pendingRetry = null;

/**
 * Safely runs KaTeX auto-render over a DOM container.
 * Retries once briefly if deferred CDN scripts are still initializing.
 */
export function renderMath(rootEl = document.body, attempt = 0) {
	if (!rootEl) return;
	if (typeof window.renderMathInElement === "function") {
		try {
			window.renderMathInElement(rootEl, {
				delimiters: KATEX_DELIMITERS,
				throwOnError: false,
				errorColor: "#b93d3d",
				strict: false,
				ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "option", "select"],
			});
		} catch (err) {
			console.warn("KaTeX render warning:", err?.message || err);
		}
		return;
	}
	if (attempt < 8) {
		if (pendingRetry) window.clearTimeout(pendingRetry);
		pendingRetry = window.setTimeout(() => {
			pendingRetry = null;
			renderMath(rootEl, attempt + 1);
		}, 120);
	}
}

/**
 * Returns true if the cursor position inside `text` is currently inside a
 * `$...$`, `$$...$$`, `\(...\)`, or `\[...\]` math segment.
 */
export function isInsideMathDelimiter(text, pos) {
	const before = String(text || "").slice(0, pos);
	// Check $$...$$ parity
	const ddMatches = before.match(/(?<!\\)\$\$/g) || [];
	if (ddMatches.length % 2 === 1) return true;
	// Remove $$ pairs before checking single $
	const stripped = before.replace(/(?<!\\)\$\$/g, "");
	const dMatches = stripped.match(/(?<!\\)\$/g) || [];
	if (dMatches.length % 2 === 1) return true;
	// Check \( ... \)
	const lastOpenParen = before.lastIndexOf("\\(");
	const lastCloseParen = before.lastIndexOf("\\)");
	if (lastOpenParen > lastCloseParen) return true;
	// Check \[ ... \]
	const lastOpenBrack = before.lastIndexOf("\\[");
	const lastCloseBrack = before.lastIndexOf("\\]");
	if (lastOpenBrack > lastCloseBrack) return true;
	return false;
}

/**
 * Inserts a LaTeX snippet at the active selection/cursor of an input or textarea.
 * Automatically wraps in `$...$` if not already inside math delimiters and places
 * the cursor inside the first `{}` or `[]` placeholder for rapid typing.
 */
export function insertLatexAtCursor(inputEl, snippet, customCursorOffset = null) {
	if (!inputEl) return "";
	const val = inputEl.value || "";
	const start = typeof inputEl.selectionStart === "number" ? inputEl.selectionStart : val.length;
	const end = typeof inputEl.selectionEnd === "number" ? inputEl.selectionEnd : val.length;

	const insideMath = isInsideMathDelimiter(val, start);
	const wrapInDollars = !insideMath && snippet !== " \\\\\n";
	const inserted = wrapInDollars ? `$${snippet}$` : snippet;

	const nextVal = val.slice(0, start) + inserted + val.slice(end);
	inputEl.value = nextVal;

	let cursorPos = start + inserted.length;
	if (typeof customCursorOffset === "number") {
		cursorPos = start + (wrapInDollars ? 1 : 0) + customCursorOffset;
	} else {
		const braceIdx = snippet.indexOf("{}");
		if (braceIdx !== -1) {
			cursorPos = start + (wrapInDollars ? 1 : 0) + braceIdx + 1;
		}
	}

	inputEl.focus();
	try {
		inputEl.setSelectionRange(cursorPos, cursorPos);
	} catch {
		// Ignore selection errors on unsupported input types.
	}
	inputEl.dispatchEvent(new Event("input", { bubbles: true }));
	return nextVal;
}

function escapeHtml(value) {
	return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[ch]);
}

/**
 * Builds live KaTeX preview HTML for an input string (single line or multi-line steps),
 * validating every math segment via `katex.renderToString` and returning syntax errors.
 */
export function renderMathPreviewHtml(rawText, { isMultiline = false } = {}) {
	const text = String(rawText ?? "").trim();
	if (!text) {
		return { html: `<span class="small-note">Live KaTeX preview will appear here as you type.</span>`, errors: [] };
	}

	const errors = [];
	const hasKatex = typeof window.katex?.renderToString === "function";

	function renderSegment(expr, displayMode) {
		if (!hasKatex) {
			return `<span class="mono">${escapeHtml(expr)}</span>`;
		}
		try {
			return window.katex.renderToString(expr.trim(), {
				displayMode,
				throwOnError: true,
				strict: false,
				trust: false,
			});
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			errors.push({ expr: expr.trim(), message: msg.replace(/^KaTeX parse error:\s*/i, "") });
			return `<span class="katex-inline-error" title="${escapeHtml(msg)}">${escapeHtml(expr)}</span>`;
		}
	}

	function transformLine(line) {
		// Match $$...$$, $...$, \[...\], or \(...\)
		const tokenRe = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\s)(?:\\.|[^$\\])+?(?<!\s|\\)\$)/g;
		let out = "";
		let lastIndex = 0;
		let match;
		let foundDelimiter = false;

		while ((match = tokenRe.exec(line)) !== null) {
			foundDelimiter = true;
			if (match.index > lastIndex) {
				out += escapeHtml(line.slice(lastIndex, match.index));
			}
			const tok = match[0];
			if (tok.startsWith("$$") && tok.endsWith("$$")) {
				out += renderSegment(tok.slice(2, -2), true);
			} else if (tok.startsWith("\\[") && tok.endsWith("\\]")) {
				out += renderSegment(tok.slice(2, -2), true);
			} else if (tok.startsWith("\\(") && tok.endsWith("\\)")) {
				out += renderSegment(tok.slice(2, -2), false);
			} else if (tok.startsWith("$") && tok.endsWith("$")) {
				out += renderSegment(tok.slice(1, -1), false);
			}
			lastIndex = match.index + tok.length;
		}
		if (lastIndex < line.length) {
			out += escapeHtml(line.slice(lastIndex));
		}

		// Backward-compatible hint: detect obvious un-delimited LaTeX commands.
		if (!foundDelimiter && /\\(frac|dfrac|times|div|sqrt|pm|neq|approx|therefore|left|right)\b/.test(line)) {
			return `${escapeHtml(line)} <span class="katex-hint-pill">Wrap in $...$ to render</span>`;
		}
		return out;
	}

	if (isMultiline) {
		const lines = text
			.split("\n")
			.map((l) => l.trim())
			.filter(Boolean);
		const html = lines
			.map((line, i) => `<div class="katex-preview-step"><span class="katex-preview-num">${i + 1}</span><div class="katex-preview-body">${transformLine(line)}</div></div>`)
			.join("");
		return { html, errors };
	}

	return { html: `<div class="katex-preview-line">${transformLine(text)}</div>`, errors };
}

export function renderMathToolbarMarkup(targetId) {
	return `<div class="math-toolbar" role="toolbar" aria-label="Math symbol toolbar" data-math-target="${escapeHtml(targetId)}">
		${MATH_TOOLBAR_GROUPS.map(
			(group) => `<div class="math-toolbar-group" aria-label="${escapeHtml(group.label)}">
			<span class="math-toolbar-label">${escapeHtml(group.label)}</span>
			<div class="math-toolbar-buttons">
				${group.items
					.map(
						(item) => `<button type="button" class="math-tool-btn" data-action="insert-math" data-target="${escapeHtml(targetId)}" data-snippet="${escapeHtml(item.snippet)}" ${typeof item.cursorOffset === "number" ? `data-offset="${item.cursorOffset}"` : ""} title="${escapeHtml(item.title)}" aria-label="${escapeHtml(item.title)}">${escapeHtml(item.label)}</button>`,
					)
					.join("")}
			</div>
		</div>`,
		).join("")}
	</div>`;
}

export function renderMathCheatSheetMarkup() {
	return `<details class="math-cheat-sheet">
		<summary><span class="icon material-symbols-rounded" aria-hidden="true">functions</span> Math Formatting Cheat Sheet</summary>
		<div class="math-cheat-grid">
			<div><code>$\\frac{3}{4} + \\frac{1}{2}$</code><span>Fractions</span></div>
			<div><code>$\\dfrac{7}{6} = 1\\frac{1}{6}$</code><span>Large &amp; mixed numbers</span></div>
			<div><code>$35 \\times 11 = 385$</code><span>Multiply &amp; divide (<code>\\div</code>)</span></div>
			<div><code>$30^{2} - 2^{2} = 896$</code><span>Exponents &amp; squares</span></div>
			<div><code>$\\sqrt{144} = 12$</code><span>Square roots (<code>\\sqrt[3]{27}</code>)</span></div>
			<div><code>$$\\begin{aligned} ... \\end{aligned}$$</code><span>Display math / aligned steps</span></div>
		</div>
	</details>`;
}

/**
 * Normalizes a plain-text or partially-LaTeX math string into clean KaTeX-safe display markup
 * while keeping backward compatibility for older plain-text user entries.
 */
export function hasMathDelimiters(text) {
	return /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$[^$]+\$)/.test(String(text || ""));
}
