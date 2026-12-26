import {
	DEFAULT_SUBJECTS,
	DEFAULT_TRICKS,
	DEFAULT_QUESTIONS,
	DEFAULT_SITE_SETTINGS,
} from "./data.js";
import {
	onAuthChange,
	signInWithGoogle,
	signOutUser,
	ensureUserProfile,
	checkIsAdmin,
	loadCatalog,
	recordPracticeAttempt,
	loadUserAttempts,
} from "./firebase-app.js";

// Live catalog hydrated immediately from defaults, then updated from Firestore.
let subjects = {};
let quizQuestions = {};
let allQuestions = [];
let siteSettings = { ...DEFAULT_SITE_SETTINGS };

function hydrateCatalog(subjectsList, tricksList, questionsList, settings = null) {
	const nextSubjects = {};
	for (const sub of subjectsList) {
		nextSubjects[sub.id] = {
			id: sub.id,
			label: sub.label,
			kicker: sub.kicker,
			copy: sub.copy,
			sortOrder: sub.sortOrder || 0,
			tricks: [],
		};
	}
	for (const trick of [...tricksList].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))) {
		if (!nextSubjects[trick.subjectId]) continue;
		nextSubjects[trick.subjectId].tricks.push({
			id: trick.id,
			subjectId: trick.subjectId,
			title: trick.title,
			label: trick.label,
			duration: trick.duration,
			tint: trick.tint || "saffron",
			description: trick.description,
			formula: trick.formula || "",
			steps: Array.isArray(trick.steps) ? trick.steps : [],
			sortOrder: trick.sortOrder || 0,
		});
	}

	const nextQuestions = {};
	for (const q of [...questionsList].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))) {
		if (!nextQuestions[q.trickId]) nextQuestions[q.trickId] = [];
		nextQuestions[q.trickId].push({
			id: q.id,
			trickId: q.trickId,
			prompt: q.prompt,
			equation: q.equation || "",
			choices: Array.isArray(q.choices) ? q.choices : [],
			answer: q.answer,
			explanation: q.explanation || "",
			difficulty: q.difficulty || "warm-up",
			sortOrder: q.sortOrder || 0,
		});
	}

	subjects = nextSubjects;
	quizQuestions = nextQuestions;
	allQuestions = Object.values(quizQuestions).flat();
	if (settings) {
		siteSettings = { ...DEFAULT_SITE_SETTINGS, ...settings };
	}

	// Keep expanded trick valid after a live catalog refresh.
	const currentTricks = subjects[state.subject]?.tricks || [];
	if (state.expanded && !currentTricks.some((t) => t.id === state.expanded)) {
		state.expanded = currentTricks[0]?.id || null;
	}
}

function question(id, trickId, prompt, equation, choices, answer, explanation, difficulty) {
	return { id, trickId, prompt, equation, choices, answer, explanation, difficulty };
}

const pageName = document.body.dataset.page || "home";
const pageSubject = document.body.dataset.subject || "addition";

function getPageTitle() {
	if (pageName === "home") return "Math Trick Ninza | Friendly Mental Math Practice";
	if (pageName === "addition") return "Math Trick Ninza | Addition Mental-Math Tricks";
	if (pageName === "subtraction") return "Math Trick Ninza | Subtraction Mental-Math Tricks";
	if (pageName === "multiplication") return "Math Trick Ninza | Multiplication Mental-Math Tricks";
	return "Math Trick Ninza | Mental Math Practice";
}

function syncPageMetadata() {
	const title = getPageTitle();
	document.title = title;
	const ogTitle = document.querySelector('meta[property="og:title"]');
	if (ogTitle) ogTitle.setAttribute("content", title);
	const twitterTitle = document.querySelector('meta[name="twitter:title"]');
	if (twitterTitle) {
		twitterTitle.setAttribute("content", title);
	} else {
		const meta = document.createElement("meta");
		meta.name = "twitter:title";
		meta.content = title;
		document.head.appendChild(meta);
	}
}

const initialState = {
	home: { screen: "landing", subject: "addition" },
	addition: { screen: "workspace", subject: "addition" },
	subtraction: { screen: "workspace", subject: "subtraction" },
	multiplication: { screen: "workspace", subject: "multiplication" },
};

const defaultExpanded = {
	addition: "add-left-right",
	subtraction: "sub-base",
	multiplication: "mul-by-11",
};

const state = {
	screen: initialState[pageName]?.screen || "landing",
	view: "learn",
	sidebarCollapsed: false,
	subject: initialState[pageName]?.subject || pageSubject || "addition",
	expanded: defaultExpanded[initialState[pageName]?.subject || pageSubject || "addition"] || "add-left-right",
	action: null,
	activeTrick: null,
	infoOpen: false,
	routine: false,
	hintLevel: 0,
	nudgeIndex: Math.floor(Math.random() * 3),
	answers: {},
	trickQuestionIndex: {},
	puzzleQuestion: null,
	round: 1,
	previousSubject: "addition",
	revealTrick: null,
	// Auth & cloud progress
	authReady: false,
	user: null,
	profile: null,
	isAdmin: false,
	authBusy: false,
	attempts: [],
	attemptsLoaded: false,
	attemptsLoading: false,
	toast: null,
	catalogSource: "default",
};

hydrateCatalog(DEFAULT_SUBJECTS, DEFAULT_TRICKS, DEFAULT_QUESTIONS, DEFAULT_SITE_SETTINGS);
syncPageMetadata();

const app = document.getElementById("app");
const appLoadingStartedAt = performance.now();
const minimumLoadingTime = 350;
let toastTimer = null;

const nudgeSets = {
	addition: [
		{
			label: "Stretch question",
			equation: "8 + 7 + 2 = ?",
			hints: ["Look for a pair that makes 10.", "8 + 2 makes a clean ten.", "Now add the remaining 7."],
		},
		{
			label: "Quick estimate",
			equation: "387 + 214 = ?",
			hints: ["Round each number to a friendly hundred.", "The first number is 13 below 400.", "The second number is 14 above 200."],
		},
		{
			label: "Place-value move",
			equation: "456 + 328 = ?",
			hints: ["Start with 400 + 300.", "Add the tens next: 50 + 20.", "Finish with 6 + 8."],
		},
	],
	subtraction: [
		{
			label: "Stretch question",
			equation: "52 - 19 = ?",
			hints: ["19 is close to 20.", "52 - 20 is an easy step.", "Add 1 back because you subtracted one too many."],
		},
		{
			label: "Friendly jump",
			equation: "84 - 47 = ?",
			hints: ["Jump from 47 to 50 first.", "Then jump from 50 to 80.", "Finish with the jump from 80 to 84."],
		},
		{
			label: "Place-value move",
			equation: "735 - 218 = ?",
			hints: ["Start with 735 - 200.", "Now take away 18.", "Break 18 into 10 and 8."],
		},
	],
	multiplication: [
		{
			label: "Digit sandwich",
			equation: "43 × 11 = ?",
			hints: ["Split the digits: 4 _ 3.", "Add the two digits: 4 + 3 = 7.", "Tuck 7 in the middle for 473."],
		},
		{
			label: "Instant square",
			equation: "65 × 65 = ?",
			hints: ["Numbers ending in 5 squared always end in 25.", "Multiply the front digit 6 by 7.", "Put 42 in front of 25."],
		},
		{
			label: "Halve & double",
			equation: "14 × 25 = ?",
			hints: ["Halve 14 and double 25.", "That turns into 7 × 50.", "7 × 5 = 35, then attach the zero."],
		},
	],
};

function showToast(message, type = "info") {
	state.toast = { message, type };
	if (toastTimer) window.clearTimeout(toastTimer);
	render();
	toastTimer = window.setTimeout(() => {
		state.toast = null;
		const existing = document.querySelector(".toast-banner");
		if (existing) existing.remove();
	}, 3600);
}

function navigateToPage(targetPage) {
	if (!targetPage) return;
	const shell = document.querySelector(".app-shell");
	if (shell) shell.classList.add("page-leaving");
	window.setTimeout(() => {
		window.location.href = targetPage;
	}, 180);
}

function injectStructuredData() {
	if (pageName === "home" || !subjects[pageSubject]) return;
	const data = subjects[pageSubject].tricks.map((trick) => ({
		"@context": "https://schema.org",
		"@type": "HowTo",
		name: trick.title,
		description: trick.description,
		step: trick.steps.map((text, index) => ({
			"@type": "HowToStep",
			position: index + 1,
			text,
		})),
	}));
	const script = document.createElement("script");
	script.type = "application/ld+json";
	script.textContent = JSON.stringify(data);
	document.head.appendChild(script);
}

function esc(value) {
	return String(value ?? "").replace(
		/[&<>"']/g,
		(character) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#039;",
			})[character],
	);
}

const materialIconMap = {
	"✦": "auto_awesome",
	"▤": "routine",
	"◷": "schedule",
	"✣": "bolt",
	"♧": "tips_and_updates",
	"▱": "stacks",
	"⌁": "exercise",
	"♙": "grid_view",
	"+-": "calculate",
	"→": "arrow_forward",
	"›": "chevron_right",
	"◇": "quiz",
	"☷": "checklist",
	"↗": "north_east",
	"▶": "play_arrow",
	"✓": "check",
	"↻": "refresh",
	"⌄": "expand_more",
	ϟ: "auto_awesome",
	"+": "add",
	"×": "close",
	"♠": "lightbulb",
	"-": "conversion_path",
	"=": "menu_book",
};

function icon(symbol, label = "") {
	const iconName = materialIconMap[symbol] || symbol;
	return `<span class="icon material-symbols-rounded" aria-hidden="true">${iconName}</span>${label ? `<span class="sr-only">${label}</span>` : ""}`;
}

function googleMarkSvg() {
	return `<svg class="google-g" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.95H1.29v3.11A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.3 14.29a7.2 7.2 0 0 1 0-4.58V6.6H1.29a12 12 0 0 0 0 10.8l4.01-3.11Z"/><path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4.01 3.11C6.24 6.87 8.88 4.76 12 4.76Z"/></svg>`;
}

function authControl() {
	if (!state.authReady) {
		return `<span class="auth-loading">Account...</span>`;
	}
	if (!state.user) {
		return `<button class="google-signin-btn btn-press" data-action="sign-in" ${state.authBusy ? "disabled" : ""}>${googleMarkSvg()}<span>${state.authBusy ? "Signing in..." : "Sign in"}</span></button>`;
	}
	const display = state.profile?.displayName || state.user.displayName || state.user.email?.split("@")[0] || "Learner";
	const initials = display
		.split(/\s+/)
		.map((part) => part[0] || "")
		.join("")
		.slice(0, 2)
		.toUpperCase();
	const avatar = state.user.photoURL
		? `<img class="user-avatar" src="${esc(state.user.photoURL)}" alt="" referrerpolicy="no-referrer" />`
		: `<span class="user-avatar user-avatar-fallback">${esc(initials || "N")}</span>`;
	return `<div class="auth-pill-group">
		${state.isAdmin ? `<a class="admin-nav-link" href="admin.html">${icon("admin_panel_settings")}<span>Admin</span></a>` : ""}
		<div class="user-chip" title="${esc(state.user.email || display)}">
			${avatar}
			<span class="user-chip-name">${esc(display.split(" ")[0])}</span>
			<button class="signout-icon-btn" data-action="sign-out" aria-label="Sign out" title="Sign out">${icon("logout")}</button>
		</div>
	</div>`;
}

function brand(compact = false) {
	return `<div class="brand">
    <a class="brand-mark" href="index.html" aria-label="Trick-Ninza home"><img class="brand-mark-icon" src="public/favicon.png" alt=""></a>
	<span><span class="brand-name">Trick-Ninza</span>${compact ? "" : '<span class="brand-sub">math, made friendly, faster & easy, a webapp made by Nishan</span>'}</span>
	${compact ? `<button class="sidebar-collapse-button" data-action="toggle-sidebar" aria-label="${state.sidebarCollapsed ? "Expand" : "Collapse"} sidebar" title="${state.sidebarCollapsed ? "Expand" : "Collapse"} sidebar"><span class="sidebar-collapse-icon">${icon(state.sidebarCollapsed ? "chevron_right" : "chevron_left")}</span><span class="sidebar-collapse-hover-icon">${icon("keyboard_double_arrow_right")}</span></button>` : ""}
</div>`;
}

function currentSubject() {
	return subjects[state.subject];
}

function trickById(id) {
	return Object.values(subjects)
		.flatMap((subject) => subject.tricks)
		.find((trick) => trick.id === id);
}

function questionsForTrick(id) {
	return quizQuestions[id] || [];
}

function randomInt(min, max) {
	return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle(items) {
	const shuffled = [...items];
	for (let index = shuffled.length - 1; index > 0; index -= 1) {
		const swapIndex = randomInt(0, index);
		[shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
	}
	return shuffled;
}

function makeGeneratedQuestion(trickId, prompt, equation, answer, explanation, distractors) {
	const options = shuffle([...new Set([String(answer), ...distractors.map(String)])]).slice(0, 4);
	return question(`generated-${trickId}-${Date.now()}-${Math.floor(Math.random() * 10000)}`, trickId, prompt, equation, options, String(answer), explanation, "fresh");
}

function generatedQuestion(trickId) {
	let prompt = "Use the trick rule to solve this fresh question.";
	let equation = "";
	let answer = "";
	let explanation = "Check the place values and apply the highlighted shortcut.";
	let offsets = [-1, 1, 2];

	switch (trickId) {
		case "add-left-right": {
			const left = randomInt(200, 800);
			const right = randomInt(100, 400);
			answer = String(left + right);
			equation = `${left} + ${right}`;
			prompt = "Add from the highest place value first.";
			explanation = `${Math.floor(left / 100) * 100} + ${Math.floor(right / 100) * 100}, then finish the tens and ones.`;
			break;
		}
		case "add-making-tens": {
			const pairs = [randomInt(1, 9), randomInt(1, 9)];
			const digits = [pairs[0], 10 - pairs[0], pairs[1], 10 - pairs[1]];
			answer = "20";
			equation = digits.join(" + ");
			prompt = "Group the digits into pairs that make 10.";
			explanation = `${digits[0]} + ${digits[1]} and ${digits[2]} + ${digits[3]} make two tens.`;
			offsets = [-2, 2, 4];
			break;
		}
		case "add-compensation": {
			const left = randomInt(200, 700);
			const rounded = randomInt(2, 9) * 100;
			const adjustment = randomInt(1, 9);
			const right = rounded - adjustment;
			answer = String(left + right);
			equation = `${left} + ${right}`;
			prompt = "Round, add, then adjust.";
			explanation = `${left} + ${rounded} - ${adjustment} = ${answer}.`;
			break;
		}
		case "add-dot-method": {
			const digits = Array.from({ length: 4 }, () => randomInt(3, 9));
			answer = String(digits.reduce((sum, digit) => sum + digit, 0));
			equation = digits.join(" + ");
			prompt = "Keep the ones and count the tens.";
			explanation = `${Math.floor(Number(answer) / 10)} tens and ${Number(answer) % 10} ones make ${answer}.`;
			break;
		}
		case "add-partial-sums": {
			const left = randomInt(200, 700);
			const right = randomInt(100, 400);
			answer = String(left + right);
			equation = `${left} + ${right}`;
			prompt = "Add the hundreds, tens, and ones separately.";
			explanation = `${left} + ${right} = ${answer} when the partial sums are combined.`;
			break;
		}
		case "add-column-splitting": {
			const leftBlock = randomInt(20, 80);
			const rightBlock = randomInt(10, 80);
			const left = leftBlock * 100 + randomInt(10, 40);
			const right = rightBlock * 100 + randomInt(10, 40);
			answer = String(left + right);
			equation = `${left} + ${right}`;
			prompt = "Add the two-digit blocks.";
			explanation = `${leftBlock} + ${rightBlock} on the left, then combine the right blocks.`;
			break;
		}
		case "add-double-adjust": {
			const smaller = randomInt(30, 90);
			const difference = randomInt(1, 5);
			answer = String(smaller * 2 + difference);
			equation = `${smaller} + ${smaller + difference}`;
			prompt = "Double the smaller number and adjust.";
			explanation = `${smaller} × 2 + ${difference} = ${answer}.`;
			break;
		}
		case "add-cast-nines": {
			const left = randomInt(100, 700);
			const right = randomInt(100, 300);
			answer = String(left + right);
			equation = `${left} + ${right}`;
			prompt = "Use digit roots to verify the sum.";
			explanation = `The digit root of ${left} + ${right} matches the digit root of ${answer}.`;
			break;
		}
		case "add-fractions": {
			const whole = randomInt(1, 5);
			const otherWhole = randomInt(1, 4);
			answer = `${whole + otherWhole} 1/2`;
			equation = `${whole} 1/4 + ${otherWhole} 1/4`;
			prompt = "Align the fractions and simplify.";
			explanation = `The quarters make one half, so the total is ${answer}.`;
			return makeGeneratedQuestion(trickId, prompt, equation, answer, explanation, [
				`${whole + otherWhole} 1/4`,
				`${whole + otherWhole} 3/4`,
				`${whole + otherWhole + 1} 1/2`,
			]);
		}
		case "add-balanced": {
			const left = randomInt(40, 80);
			const adjustment = randomInt(1, 9);
			const right = 30 + adjustment;
			answer = String(left + right);
			equation = `${left} + ${right}`;
			prompt = "Make the second addend a tidy ten.";
			explanation = `Shift ${10 - adjustment} from ${left} to ${right} to get ${answer}.`;
			break;
		}
		case "sub-base": {
			const subtrahend = randomInt(1000, 8000);
			answer = String(10000 - subtrahend);
			equation = `10000 - ${subtrahend}`;
			prompt = "Use 9s and then 10.";
			explanation = "Subtract each leading digit from 9 and the final non-zero digit from 10.";
			break;
		}
		case "sub-equal-addition": {
			const bottom = randomInt(21, 79);
			const adjustment = 10 - (bottom % 10);
			const top = bottom + randomInt(20, 60);
			answer = String(top - bottom);
			equation = `${top} - ${bottom}`;
			prompt = "Add the same amount to both numbers.";
			explanation = `Add ${adjustment} to both numbers so the bottom becomes ${bottom + adjustment}.`;
			break;
		}
		case "sub-left-right": {
			const top = randomInt(500, 900);
			const bottom = randomInt(100, 400);
			answer = String(top - bottom);
			equation = `${top} - ${bottom}`;
			prompt = "Work from the left and use complements.";
			explanation = "Look ahead when the next top digit is smaller, then use the complement.";
			break;
		}
		case "sub-nines-complement": {
			const bottom = randomInt(12, 68);
			const top = randomInt(bottom + 10, 90);
			answer = String(top - bottom);
			equation = `${top} - ${bottom}`;
			prompt = "Use the 9s complement and end-around carry.";
			explanation = `The 9s complement of ${bottom} turns the subtraction into addition.`;
			break;
		}
		case "sub-column-split": {
			const top = randomInt(40, 90);
			const bottom = randomInt(10, top - 10);
			const topOnes = randomInt(20, 80);
			const bottomOnes = randomInt(10, topOnes - 1);
			const topNumber = top * 100 + topOnes;
			const bottomNumber = bottom * 100 + bottomOnes;
			answer = String(topNumber - bottomNumber);
			equation = `${topNumber} - ${bottomNumber}`;
			prompt = "Subtract the blocks independently.";
			explanation = `${top} - ${bottom} and ${topOnes} - ${bottomOnes} give the two answer blocks.`;
			break;
		}
		case "sub-near-benchmark": {
			const top = randomInt(400, 900);
			const rounded = randomInt(2, 8) * 100;
			const adjustment = randomInt(1, 9);
			const bottom = rounded - adjustment;
			answer = String(top - bottom);
			equation = `${top} - ${bottom}`;
			prompt = "Round the subtrahend and return the difference.";
			explanation = `${top} - ${rounded} + ${adjustment} = ${answer}.`;
			break;
		}
		case "sub-reversing": {
			const tens = randomInt(4, 9);
			const ones = randomInt(1, tens - 1);
			answer = String((tens - ones) * 9);
			equation = `${tens}${ones} - ${ones}${tens}`;
			prompt = "Find the digit difference and multiply by 9.";
			explanation = `|${tens} - ${ones}| × 9 = ${answer}.`;
			break;
		}
		case "sub-dot-chain": {
			const top = randomInt(500, 900);
			const bottom = randomInt(100, top - 100);
			answer = String(top - bottom);
			equation = `${top} - ${bottom}`;
			prompt = "Use dots to track each borrow.";
			explanation = "Mark each digit that lends a ten before finishing the columns.";
			break;
		}
		case "sub-fractions": {
			const whole = randomInt(4, 8);
			const otherWhole = randomInt(1, whole - 2);
			answer = `${whole - otherWhole - 1} 1/2`;
			equation = `${whole} 1/4 - ${otherWhole} 3/4`;
			prompt = "Borrow one whole before subtracting.";
			explanation = `Borrow one whole to make ${whole - 1} 5/4, then subtract the fractional parts.`;
			return makeGeneratedQuestion(trickId, prompt, equation, answer, explanation, [
				`${whole - otherWhole} 1/2`,
				`${whole - otherWhole - 1} 1/4`,
				`${whole - otherWhole} 1/4`,
			]);
		}
		case "sub-add-up": {
			const bottom = randomInt(40, 300);
			const answerNumber = randomInt(20, 100);
			const top = bottom + answerNumber;
			answer = String(answerNumber);
			equation = `${top} - ${bottom}`;
			prompt = "Count up in friendly jumps.";
			explanation = `Count from ${bottom} to ${top} in friendly jumps to make ${answer}.`;
			break;
		}
		// ---- Multiplication generators (10) ----
		case "mul-by-11": {
			const n = randomInt(12, 89);
			answer = String(n * 11);
			equation = `${n} × 11`;
			prompt = "Sandwich the sum of the digits between them.";
			explanation = `Split ${n} and place ${Math.floor(n / 10)} + ${n % 10} in the middle (carry if ≥ 10) to get ${answer}.`;
			offsets = [-11, -10, 10];
			break;
		}
		case "mul-square-5": {
			const tens = randomInt(1, 9);
			const n = tens * 10 + 5;
			answer = String(n * n);
			equation = `${n} × ${n}`;
			prompt = "Multiply the front digit by the next number, then attach 25.";
			explanation = `${tens} × ${tens + 1} = ${tens * (tens + 1)}, attach 25 → ${answer}.`;
			offsets = [-100, 100, 200];
			break;
		}
		case "mul-by-9": {
			const is99 = Math.random() > 0.55;
			const mult = is99 ? 99 : 9;
			const n = is99 ? randomInt(12, 60) : randomInt(14, 95);
			answer = String(n * mult);
			equation = `${n} × ${mult}`;
			prompt = `Multiply by ${mult + 1}, then subtract ${n}.`;
			explanation = `${n * (mult + 1)} - ${n} = ${answer}.`;
			offsets = [-mult, -1, mult];
			break;
		}
		case "mul-by-5-25": {
			const is25 = Math.random() > 0.45;
			if (is25) {
				const n = randomInt(4, 24) * 4;
				answer = String(n * 25);
				equation = `${n} × 25`;
				prompt = "Divide by 4, then multiply by 100.";
				explanation = `${n} ÷ 4 = ${n / 4}, then × 100 = ${answer}.`;
				offsets = [-100, 100, 200];
			} else {
				const n = randomInt(11, 49) * 2;
				answer = String(n * 5);
				equation = `${n} × 5`;
				prompt = "Halve the number, then multiply by 10.";
				explanation = `${n} ÷ 2 = ${n / 2}, then × 10 = ${answer}.`;
				offsets = [-10, 10, 20];
			}
			break;
		}
		case "mul-break-apart": {
			const a = randomInt(12, 29);
			const b = randomInt(11, 19);
			answer = String(a * b);
			equation = `${a} × ${b}`;
			prompt = "Split the second number into tens and ones.";
			explanation = `(${a} × 10) + (${a} × ${b - 10}) = ${a * 10} + ${a * (b - 10)} = ${answer}.`;
			offsets = [-10, 10, 12];
			break;
		}
		case "mul-doubling-halving": {
			const even = randomInt(4, 14) * 2;
			const odd5 = randomInt(2, 9) * 5 + 5;
			answer = String(even * odd5);
			equation = `${even} × ${odd5}`;
			prompt = "Halve the even number and double the other factor.";
			explanation = `${even / 2} × ${odd5 * 2} = ${answer}.`;
			offsets = [-20, 10, 20];
			break;
		}
		case "mul-near-100": {
			const d1 = randomInt(2, 9);
			const d2 = randomInt(2, 9);
			const a = 100 - d1;
			const b = 100 - d2;
			answer = String(a * b);
			equation = `${a} × ${b}`;
			prompt = "Cross-subtract deficits from 100 and multiply them.";
			explanation = `${a} - ${d2} = ${a - d2}, and ${d1} × ${d2} = ${d1 * d2} → ${answer}.`;
			offsets = [-100, 10, 100];
			break;
		}
		case "mul-difference-squares": {
			const mid = randomInt(2, 7) * 10;
			const d = randomInt(1, 4);
			answer = String(mid * mid - d * d);
			equation = `${mid - d} × ${mid + d}`;
			prompt = `Use the midpoint ${mid}: compute m² - d².`;
			explanation = `${mid}² - ${d}² = ${mid * mid} - ${d * d} = ${answer}.`;
			offsets = [-2, d * d, 10];
			break;
		}
		case "mul-by-4-8": {
			const mult = Math.random() > 0.5 ? 8 : 4;
			const n = randomInt(12, 48);
			answer = String(n * mult);
			equation = `${n} × ${mult}`;
			prompt = mult === 8 ? "Double the number three times." : "Double the number twice.";
			explanation = mult === 8 ? `${n} → ${n * 2} → ${n * 4} → ${answer}.` : `${n} → ${n * 2} → ${answer}.`;
			offsets = [-4, 4, 8];
			break;
		}
		case "mul-crosswise": {
			const a = randomInt(12, 34);
			const b = randomInt(11, 29);
			answer = String(a * b);
			equation = `${a} × ${b}`;
			prompt = "Use vertical and crosswise products.";
			explanation = `${a} × ${b} = ${answer} by combining ones, crosswise tens, and tens.`;
			offsets = [-10, 10, 20];
			break;
		}
		default: {
			const a = randomInt(12, 49);
			const b = randomInt(11, 19);
			answer = String(a * b);
			equation = `${a} × ${b}`;
			prompt = "Break apart into friendly place values.";
			explanation = `${a} × ${b} = ${answer}.`;
			offsets = [-10, 10, 15];
		}
	}

	return makeGeneratedQuestion(
		trickId,
		prompt,
		equation,
		answer,
		explanation,
		offsets.map((offset) => String(Number(answer) + offset)),
	);
}

function randomQuestion(excludeTrickId = "") {
	const pool = Object.values(subjects).flatMap((subject) => subject.tricks);
	const preferred = pool.filter((trick) => trick.id !== excludeTrickId);
	const choice = preferred[randomInt(0, preferred.length - 1)] || pool[0];
	return generatedQuestion(choice ? choice.id : "add-left-right");
}

function landingView() {
	const featuredHref = `${siteSettings.featuredSubject || "addition"}.html`;
	return `<main class="landing">
	${siteSettings.announcement ? `<div class="announcement-bar" role="status">${icon("campaign")}<span>${esc(siteSettings.announcement)}</span></div>` : ""}
	<nav class="landing-nav">
		${brand()}
		<div class="landing-nav-actions">
			<button class="outline-button btn-press" data-action="routine">${state.routine ? "Hide routine" : `${icon("▤")} 10-min routine`}</button>
			${authControl()}
		</div>
	</nav>
	${state.routine ? `<div class="routine"><strong>${icon("◷")} A tiny routine that sticks</strong><br><span class="small-note">${esc(siteSettings.routineText)}</span></div>` : ""}
	<section class="hero">
	<div>
		<div class="eyebrow">${icon("✦")} Your friendly pocket practice space</div>
		<h1 class="display">Think in <span>shortcuts.</span></h1>
		<p class="hero-copy">${esc(siteSettings.heroSubtitle)}</p>
		<div class="hero-actions">
			<a class="primary-button btn-press" href="${featuredHref}" data-action="start">Get started ${icon("→")}</a>
			<span class="small-note">${state.user ? "Cloud streaks & history active." : "Try free, or sign in with Google to save streaks."}</span>
		</div>
		<div class="subject-pills" aria-label="Choose a math topic">
			<a class="subject-pill" href="addition.html">${icon("add")} Addition</a>
			<a class="subject-pill" href="subtraction.html">${icon("remove")} Subtraction</a>
			<a class="subject-pill" href="multiplication.html">${icon("close")} Multiplication</a>
		</div>
	</div>
	<div class="hero-card-shell">
		<span class="sticker">less memorizing</span>
		<div class="hero-card">
		<div class="hero-card-top">
			<div><p class="hero-card-label">Today's warm-up</p><h2 class="display">One small shift</h2></div>
			<span class="wand">${icon("✣")}</span>
		</div>
		<div class="hero-example">
			<p>Instead of adding every digit in a line, place the numbers where your eyes have to do less work.</p>
			${equationStack(true)}
		</div>
		<a class="warmup btn-press" href="multiplication.html">Try multiplication tricks ${icon("›")}</a>
		</div>
	</div>
	</section>
	<section class="feature-row">
	<div class="feature"><span class="feature-icon">${icon("♧")}</span><div><p class="feature-title">Understand first</p><p class="feature-copy">Every trick starts with the why.</p></div></div>
	<div class="feature"><span class="feature-icon">${icon("▱")}</span><div><p class="feature-title">Build in layers</p><p class="feature-copy">Addition, subtraction &amp; multiplication.</p></div></div>
	<div class="feature"><span class="feature-icon">${icon("⌁")}</span><div><p class="feature-title">Save your streaks</p><p class="feature-copy">Sign in with Google to track every win.</p></div></div>
	</section>
</main>`;
}

function equationStack(onDark = false, subject = "addition") {
	if (subject === "multiplication") {
		return `<div class="equation-stack">
		<div><p class="equation-label">horizontal</p><div class="equation-box">35 × 11 = 385</div></div>
		<strong aria-hidden="true">→</strong>
		<div><p class="equation-label">sandwich it</p><div class="equation-box stacked">3 _ 5<br>3+5 = 8<br>──<br>385</div></div>
	</div>`;
	}
	const operation = subject === "subtraction" ? "-" : "+";
	const answer = subject === "subtraction" ? "11" : "25";
	return `<div class="equation-stack">
	<div><p class="equation-label">horizontal</p><div class="equation-box">18 ${operation} 7 = ${answer}</div></div>
	<strong aria-hidden="true">→</strong>
	<div><p class="equation-label">stack it</p><div class="equation-box stacked">18<br>${operation} 7<br>──<br>${answer}</div></div>
</div>`;
}

function quizCard(item, anotherLabel = "Another question", puzzle = false) {
	const picked = state.answers[item.id];
	const hasPicked = picked !== undefined;
	return `<div class="quiz-card" data-quiz="${esc(item.id)}">
	<div class="quiz-meta"><span class="difficulty">${esc(item.difficulty)}</span><span>Try it without writing first</span></div>
	<p class="quiz-prompt">${esc(item.prompt)}<span class="quiz-equation">${esc(item.equation)} = ?</span></p>
	<div class="choices">${item.choices
		.map((choice) => {
			const className = hasPicked
				? `${choice === item.answer ? "correct" : choice === picked ? "wrong" : ""} ${choice === picked ? "selected" : ""}`.trim()
				: "";
			return `<button class="choice ${className}" data-action="answer" data-question="${esc(item.id)}" data-choice="${esc(choice)}" aria-pressed="${choice === picked}" ${hasPicked ? "disabled" : ""}>${esc(choice)}</button>`;
		})
		.join("")}</div>
	${picked ? `<p class="feedback">${picked === item.answer ? icon("✓") + ` Nice. ${esc(item.explanation)}` : icon("↻") + " Almost. Look at the trick label and try the move again."}</p>` : ""}
	<button class="another" data-action="${puzzle ? "another-puzzle" : "another-trick"}" data-question="${esc(item.id)}">${icon("↻")} ${esc(anotherLabel)}</button>
</div>`;
}

function actionPanel(trick) {
	if (!state.action || state.activeTrick !== trick.id) return "";
	const action = state.action;
	let body = "";
	if (action === "learn") {
		body = `<div class="steps">${trick.steps.map((step, index) => `<div class="step"><span class="step-number">${index + 1}</span><p>${esc(step)}</p></div>`).join("")}</div>`;
	} else if (action === "video") {
		body = `<div class="video-panel"><button class="play btn-press" data-action="play-video" aria-label="Play video overview">▶</button><p>Watch the 45-second overview</p><small>A calm walkthrough is ready when you are.</small></div>`;
	} else {
		const questions = questionsForTrick(trick.id);
		const index = state.trickQuestionIndex[trick.id] || 0;
		body = questions[index] ? quizCard(questions[index]) : `<p class="small-note">This trick is waiting for its first puzzle.</p>`;
	}
	return `<div class="action-panel" data-panel="${esc(action)}">
	<div class="panel-head"><div><p class="panel-kicker">${action === "learn" ? "Step-by-step" : action === "video" ? "Video overview" : "Quick puzzle"}</p><h3 class="panel-title">${esc(trick.title)}</h3></div><button class="close" data-action="close-action" aria-label="Close panel">×</button></div>
	${body}
</div>`;
}

function trickRow(trick) {
	const isExpanded = state.expanded === trick.id;
	const mastered = Array.isArray(state.profile?.masteredTricks) && state.profile.masteredTricks.includes(trick.id);
	const iconClass = trick.tint === "coral" ? "coral" : trick.tint === "blue" ? "blue" : "";
	const symbol = trick.tint === "coral" ? "ϟ" : trick.tint === "blue" ? "↗" : "+";
	return `<article class="trick-row ${isExpanded ? "expanded" : ""} ${mastered ? "is-mastered" : ""}">
	<button class="trick-toggle" data-action="expand" data-trick="${esc(trick.id)}" aria-expanded="${isExpanded}">
	<span class="trick-icon ${iconClass}">${mastered ? icon("check") : symbol}</span>
	<span class="trick-main"><span class="trick-title-line"><span class="trick-title">${esc(trick.title)}</span><span class="tag">${esc(trick.label)}</span>${mastered ? `<span class="tag mastered-tag">Mastered</span>` : ""}</span><span class="trick-duration">${icon("◷")} ${esc(trick.duration)}</span></span>
	<span class="chevron">⌄</span>
	</button>
	${
		isExpanded
			? `<div class="trick-detail ${state.revealTrick === trick.id ? "revealing" : ""}">
	<p class="trick-description">${esc(trick.description)}</p>
	<div class="formula">${esc(trick.formula)}</div>
	<div class="action-buttons">
		<button class="action-button primary btn-press" data-action="open-action" data-trick="${esc(trick.id)}" data-panel-action="learn">${icon("-")} Learn step-by-step</button>
		<button class="action-button btn-press" data-action="open-action" data-trick="${esc(trick.id)}" data-panel-action="video">${icon("▶")} Video overview</button>
		<button class="action-button btn-press" data-action="open-action" data-trick="${esc(trick.id)}" data-panel-action="quiz">${icon("◇")} Quiz / puzzle</button>
	</div>
	${actionPanel(trick)}
	</div>`
			: ""
	}
</article>`;
}

function hintHelper() {
	const nudges = nudgeSets[state.subject] || nudgeSets.addition;
	const nudge = nudges[state.nudgeIndex % nudges.length];
	return `<aside class="surface hint">
	<div class="hint-head"><span class="hint-bulb">${icon("♧")}</span><div><p class="hint-title">Need a nudge?</p><p class="hint-sub">Hints, not answers.</p></div></div>
	<div class="hint-body">
	<div class="hint-label"><span data-nudge="label">${esc(nudge.label)}</span><span>Try, then refine</span></div>
	<div class="hint-equation">${esc(nudge.equation)}</div>
	${state.hintLevel ? `<p class="hint-copy page-in">${esc(nudge.hints[state.hintLevel - 1])}</p>` : ""}
	<button class="hint-button" data-action="hint">${state.hintLevel === nudge.hints.length ? "↻ Start hint again" : state.hintLevel === 0 ? "Show a hint" : "One more hint"}</button>
	</div>
</aside>`;
}

function rotateNudge() {
	const nudges = nudgeSets[state.subject] || nudgeSets.addition;
	state.nudgeIndex = (state.nudgeIndex + 1) % nudges.length;
	state.hintLevel = 0;
	const hint = app.querySelector(".hint");
	if (!hint) return;
	const nudge = nudges[state.nudgeIndex];
	hint.querySelector('[data-nudge="label"]').textContent = nudge.label;
	hint.querySelector(".hint-equation").textContent = nudge.equation;
	hint.querySelector('[data-action="hint"]').textContent = "Show a hint";
}

function puzzleRoom() {
	if (!state.puzzleQuestion) state.puzzleQuestion = randomQuestion();
	const item = state.puzzleQuestion;
	const trick = trickById(item.trickId);
	return `<section class="puzzle-room">
	<div class="puzzle-top"><div><p class="section-kicker">${icon("◇")} Random puzzle room</p><h1 class="display">Keep your<br><span class="accent">thinking nimble.</span></h1><p class="puzzle-copy">Every round pulls from addition, subtraction, and multiplication shortcuts with fresh numbers and shuffled answers.</p></div><div class="round-pills"><span class="round-pill">Round ${state.round}</span><span class="round-pill secondary">${esc(item.difficulty)}</span></div></div>
	<div class="puzzle-card"><div class="puzzle-card-top"><div><p class="puzzle-label">From the trick shelf</p><p class="puzzle-trick">${esc(trick ? trick.title : "")}</p></div><span class="puzzle-icon">${icon("⌁")}</span></div>${quizCard(item, "Another random puzzle", true)}</div>
</section>`;
}

function formatAttemptTime(ts) {
	if (!ts) return "Just now";
	const date = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
	if (Number.isNaN(date.getTime())) return "Just now";
	return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function historyView() {
	if (!state.user) {
		return `<section class="history-view">
			<div class="section-head">
				<div><p class="section-kicker">${icon("history")} Practice history</p><h1 class="display">Track every<br><span class="accent">tiny win.</span></h1><p class="section-copy">Sign in with Google to save your quiz attempts, streaks, and mastered tricks across sessions and devices.</p></div>
			</div>
			<div class="surface history-empty">
				<div class="coming-icon">${icon("cloud_sync")}</div>
				<h2 class="display">Save your progress to the cloud</h2>
				<p>Your accuracy, current streak, and mastered shortcuts are stored privately in your account.</p>
				<button class="google-signin-btn google-signin-lg btn-press" data-action="sign-in">${googleMarkSvg()}<span>Sign in with Google</span></button>
			</div>
		</section>`;
	}

	const total = state.profile?.totalAttempts || 0;
	const correct = state.profile?.totalCorrect || 0;
	const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
	const masteredCount = Array.isArray(state.profile?.masteredTricks) ? state.profile.masteredTricks.length : 0;
	const totalTricks = Object.values(subjects).reduce((sum, s) => sum + s.tricks.length, 0) || 30;

	return `<section class="history-view">
		<div class="section-head">
			<div><p class="section-kicker">${icon("history")} Practice history</p><h1 class="display">Your learning<br><span class="accent">logbook.</span></h1><p class="section-copy">Every answer you solve while signed in is logged here so you can celebrate growth.</p></div>
			<button class="outline-button btn-press" data-action="refresh-history">${icon("refresh")} Refresh</button>
		</div>
		<div class="stats-grid">
			<div class="surface stat-card"><p class="stat-label">Current streak</p><p class="stat-value">${state.profile?.streak || 0}</p><p class="stat-sub">Best: ${state.profile?.bestStreak || 0}</p></div>
			<div class="surface stat-card"><p class="stat-label">Accuracy</p><p class="stat-value">${accuracy}%</p><p class="stat-sub">${correct} of ${total} right</p></div>
			<div class="surface stat-card"><p class="stat-label">Tricks mastered</p><p class="stat-value">${masteredCount}/${totalTricks}</p><p class="stat-sub">Across all topics</p></div>
		</div>
		<div class="surface history-list-card">
			${
				state.attemptsLoading
					? `<p class="small-note">Loading your practice history...</p>`
					: state.attempts.length === 0
						? `<p class="small-note">No saved attempts yet. Answer any trick quiz or puzzle to start your streak!</p>`
						: `<div class="history-table-wrap"><table class="history-table"><thead><tr><th>Equation</th><th>Subject</th><th>Your answer</th><th>Result</th><th>When</th></tr></thead><tbody>
							${state.attempts
								.map(
									(a) => `<tr>
									<td class="mono"><strong>${esc(a.equation || a.trickId)}</strong></td>
									<td><span class="tag">${esc(a.subjectId)}</span></td>
									<td class="mono">${esc(a.selectedChoice)}</td>
									<td><span class="result-badge ${a.isCorrect ? "ok" : "miss"}">${a.isCorrect ? "Correct" : "Retry"}</span></td>
									<td class="small-note">${esc(formatAttemptTime(a.createdAt))}</td>
								</tr>`,
								)
								.join("")}
						</tbody></table></div>`
			}
		</div>
	</section>`;
}

function learnView() {
	const subject = currentSubject();
	if (!subject) return `<div class="error">Subject not found.</div>`;

	const tricks = subject.tricks;
	const masteredIds = new Set(Array.isArray(state.profile?.masteredTricks) ? state.profile.masteredTricks : []);
	const masteredHere = tricks.filter((t) => masteredIds.has(t.id)).length;
	const progressPct = tricks.length > 0 ? Math.round((masteredHere / tricks.length) * 100) : 0;
	const firstTrick = tricks[0];

	return `<div class="learn-grid">
	<section>
	<div class="section-head">
		<div><p class="section-kicker">${icon("♙")} ${esc(subject.kicker)}</p><h1 class="display">Pick a move.<br><span class="accent">Make it yours.</span></h1><p class="section-copy">${esc(subject.copy)}</p></div>
		<label class="select-wrap">${icon("+-")}<select data-action="subject" aria-label="Choose learning section">
			<option value="addition" ${state.subject === "addition" ? "selected" : ""}>Addition</option>
			<option value="subtraction" ${state.subject === "subtraction" ? "selected" : ""}>Subtraction</option>
			<option value="multiplication" ${state.subject === "multiplication" ? "selected" : ""}>Multiplication</option>
		</select></label>
	</div>
	<div class="tricks-list"><div class="list-meta"><span>Choose your trick</span><span class="mono">${tricks.length} tricks</span></div>${tricks.map(trickRow).join("")}</div>
	<div class="surface visual-card"><p class="section-kicker">See the shape of it</p><h2 class="display">${state.subject === "subtraction" ? "A difference can change outfits." : state.subject === "multiplication" ? "Products hide clean patterns." : "A sum can change outfits."}</h2><p>${state.subject === "multiplication" ? "Breaking digits apart lets your brain skip long vertical tables." : "Horizontal is familiar. Stacking lines up place values so your eyes do less work."}</p>${equationStack(false, state.subject)}</div>
	</section>
	<div class="side-stack">${hintHelper()}<div class="surface next-win"><div class="next-top"><span class="next-icon">${icon("☷")}</span><div><p class="next-title">Your next tiny win</p><p class="next-sub">${state.user ? `${masteredHere} of ${tricks.length} mastered` : "Sign in to save progress"}</p></div></div><div class="next-progress"><div class="progress"><span style="width:${progressPct}%"></span></div><span>${progressPct}%</span></div><button class="continue" data-action="continue">Continue ${esc(firstTrick ? firstTrick.title.toLowerCase() : "practice")} ${icon("↗")}</button></div></div>
</div>`;
}

function streakWidget() {
	const total = state.profile?.totalAttempts || 0;
	const correct = state.profile?.totalCorrect || 0;
	const streak = state.profile?.streak || 0;
	const pct = total > 0 ? Math.min(100, Math.round((correct / total) * 100)) : 0;
	return `<div class="streak">
		<span class="accent">${icon("emoji_events")}</span>
		<p class="streak-title">${state.user ? `${streak} in a row` : "Tiny streak"}</p>
		<p class="streak-copy">${state.user ? `${correct}/${total} solved correctly. Keep going.` : "Sign in with Google to save your streaks."}</p>
		<div class="progress" style="margin-top:12px"><span style="width:${state.user ? Math.max(8, pct) : 42}%"></span></div>
	</div>`;
}

function workspaceView() {
	return `<div class="workspace">
	<aside class="sidebar ${state.sidebarCollapsed ? "is-collapsed" : ""}">${brand(true)}<p class="side-label">Your practice</p><nav class="side-nav" aria-label="Practice views">
	<button class="${state.view === "learn" ? "active" : ""}" data-action="learn">${icon("=")}<span class="side-nav-label">Learn tricks</span>${state.view === "learn" ? '<span class="count"></span>' : ""}</button>
	<button class="${state.view === "puzzles" ? "active" : ""}" data-action="puzzles">${icon("◇")}<span class="side-nav-label">Puzzles</span></button>
	<button class="${state.view === "history" ? "active" : ""}" data-action="history">${icon("history")}<span class="side-nav-label">History</span></button>
	</nav>${streakWidget()}<button class="sidebar-info-button" data-action="open-info">${icon("info")}<span>About</span></button></aside>
	<div class="workspace-main">
	<header class="topbar">
		<div class="desktop-heading"><p class="top-kicker">A good day to try</p><p class="top-title">${state.view === "puzzles" ? "Your puzzle room" : state.view === "history" ? "Your practice history" : "Your learning nook"}</p></div>
		<div class="top-actions">${authControl()}<a class="home-button" href="index.html" data-action="exit">Home</a></div>
	</header>
	<main class="workspace-content">
	${siteSettings.announcement ? `<div class="announcement-bar workspace-announcement" role="status">${icon("campaign")}<span>${esc(siteSettings.announcement)}</span></div>` : ""}
	${state.view === "puzzles" ? puzzleRoom() : state.view === "history" ? historyView() : learnView()}
	<footer class="workspace-footer"><span>${icon("✦")} Made for curious minds</span><span class="mono">practice / pause / repeat</span></footer>
	</main>
	</div>
</div>${state.infoOpen ? `<div class="info-overlay" data-info-overlay><section class="info-card" role="dialog" aria-modal="true" aria-labelledby="info-title" aria-describedby="info-description"><button class="info-close" data-action="close-info" aria-label="Close information">&times;</button><div class="info-card-mark" aria-hidden="true">${icon("info")}</div><h2 id="info-title">Math Trick Ninza</h2><p id="info-description">Discover fast mental calculation tricks for addition, subtraction, and multiplication. Sign in with Google to sync streaks and practice history.</p><a class="info-github-link" href="https://github.com/Nishan-the-Developer-Coder/trick-ninza" target="_blank" rel="noopener noreferrer" aria-label="Visit Math Trick Ninza on GitHub"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.1c-3.1.67-3.75-1.32-3.75-1.32-.5-1.28-1.24-1.62-1.24-1.62-1.01-.69.08-.68.08-.68 1.12.08 1.71 1.15 1.71 1.15 1 .1.77 2.17 3.18 1.66.1-.72.39-1.21.7-1.49-2.48-.28-5.09-1.24-5.09-5.52 0-1.22.44-2.22 1.15-3-.11-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.12-1.45 3.05-1.15 3.05-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.29-2.61 5.24-5.1 5.51.4.35.75 1.02.75 2.06v3.05c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z"/></svg><span>View on GitHub</span></a></section></div>` : ""}`;
}

function render() {
	const previousContent = app.querySelector(".workspace-content");
	const previousScrollTop = previousContent?.scrollTop;
	const revealTrick = state.revealTrick;
	const toastMarkup = state.toast ? `<div class="toast-banner toast-${esc(state.toast.type)}" role="status">${esc(state.toast.message)}</div>` : "";
	app.innerHTML = `<div class="grain app-shell">${state.screen === "landing" ? landingView() : workspaceView()}${toastMarkup}</div>`;
	state.revealTrick = null;
	const shell = app.querySelector(".app-shell");
	if (shell) shell.classList.remove("page-leaving");
	const nextContent = app.querySelector(".workspace-content");
	if (nextContent && previousScrollTop !== undefined) nextContent.scrollTop = previousScrollTop;
	if (revealTrick) {
		const toggle = app.querySelector(`[data-trick="${revealTrick}"]`);
		const detail = toggle?.nextElementSibling;
		if (detail) window.requestAnimationFrame(() => detail.classList.remove("revealing"));
	}
}

function openAction(trickId, action) {
	state.expanded = trickId;
	state.activeTrick = trickId;
	state.action = action;
	const trick = trickById(trickId);
	const detail = app.querySelector(`[data-trick="${trickId}"]`)?.nextElementSibling;
	if (!trick || !detail) {
		render();
		return;
	}
	const currentPanel = detail.querySelector(".action-panel");
	if (currentPanel) {
		currentPanel.outerHTML = actionPanel(trick);
	} else {
		detail.insertAdjacentHTML("beforeend", actionPanel(trick));
	}
}

async function fetchAttemptsIfNeeded(force = false) {
	if (!state.user || (state.attemptsLoaded && !force)) return;
	state.attemptsLoading = true;
	render();
	try {
		state.attempts = await loadUserAttempts(state.user.uid, 30);
		state.attemptsLoaded = true;
	} catch (err) {
		showToast("Could not load practice history right now.", "error");
	} finally {
		state.attemptsLoading = false;
		render();
	}
}

app.addEventListener("click", async (event) => {
	if (event.target.matches("[data-info-overlay]")) {
		state.infoOpen = false;
		render();
		app.querySelector('[data-action="open-info"]')?.focus();
		return;
	}
	const target = event.target.closest("[data-action]");
	if (!target) return;
	const action = target.dataset.action;

	if (action === "sign-in") {
		state.authBusy = true;
		render();
		try {
			await signInWithGoogle();
			showToast("Signed in with Google! Your streaks are now saved.", "ok");
		} catch (err) {
			if (!String(err?.code || err?.message || "").includes("popup-closed")) {
				showToast("Google sign-in failed. Please try again.", "error");
			}
		} finally {
			state.authBusy = false;
			render();
		}
		return;
	}
	if (action === "sign-out") {
		try {
			await signOutUser();
			showToast("Signed out.", "info");
		} catch {
			showToast("Could not sign out right now.", "error");
		}
		return;
	}
	if (action === "refresh-history") {
		fetchAttemptsIfNeeded(true);
		return;
	}
	if (action === "open-info") {
		state.infoOpen = true;
		render();
		app.querySelector('[data-action="close-info"]')?.focus();
	} else if (action === "close-info") {
		state.infoOpen = false;
		render();
		app.querySelector('[data-action="open-info"]')?.focus();
	} else if (action === "start") {
		event.preventDefault();
		const targetHref = target.getAttribute("href") || "addition.html";
		if (pageName === "home") {
			navigateToPage(targetHref);
			return;
		}
		state.screen = "workspace";
		render();
	} else if (action === "routine") {
		state.routine = !state.routine;
		render();
	} else if (action === "exit") {
		event.preventDefault();
		if (pageName !== "home") {
			navigateToPage("index.html");
			return;
		}
		state.screen = "landing";
		render();
		window.scrollTo(0, 0);
	} else if (action === "expand") {
		const isClosing = state.expanded === target.dataset.trick;
		state.expanded = isClosing ? null : target.dataset.trick;
		state.revealTrick = isClosing ? null : target.dataset.trick;
		state.activeTrick = null;
		state.action = null;
		render();
	} else if (action === "open-action") {
		openAction(target.dataset.trick, target.dataset.panelAction);
	} else if (action === "close-action") {
		state.action = null;
		state.activeTrick = null;
		const panel = target.closest(".action-panel");
		if (panel) {
			panel.classList.add("closing");
			window.setTimeout(() => panel.remove(), 220);
		} else {
			render();
		}
	} else if (action === "answer") {
		const questionId = target.dataset.question;
		if (state.answers[questionId] !== undefined) return;
		const choice = target.dataset.choice;
		state.answers[questionId] = choice;
		const item =
			state.view === "puzzles"
				? state.puzzleQuestion
				: questionsForTrick(state.activeTrick).find((questionItem) => questionItem.id === questionId);
		const quiz = target.closest(".quiz-card");
		if (quiz && item) {
			quiz.outerHTML = quizCard(item, state.view === "puzzles" ? "Another random puzzle" : "Another question", state.view === "puzzles");
		} else {
			render();
		}

		// Sync attempt & streak to Firestore for signed-in users.
		if (state.user && item) {
			const trick = trickById(item.trickId);
			const isCorrect = choice === item.answer;
			try {
				const updated = await recordPracticeAttempt(state.user, state.profile, {
					questionId: item.id,
					trickId: item.trickId,
					subjectId: trick?.subjectId || state.subject || "addition",
					equation: item.equation,
					selectedChoice: choice,
					isCorrect,
					isGenerated: state.view === "puzzles",
				});
				if (updated) {
					state.profile = updated;
					state.attemptsLoaded = false;
					const streakEl = app.querySelector(".streak");
					if (streakEl) streakEl.outerHTML = streakWidget();
				}
			} catch (err) {
				console.warn("Could not save practice attempt:", err?.message || err);
			}
		}
	} else if (action === "another-trick") {
		const trick = trickById(state.activeTrick);
		const questions = trick ? questionsForTrick(trick.id) : [];
		if (questions.length > 1) {
			const current = state.trickQuestionIndex[trick.id] || 0;
			state.trickQuestionIndex[trick.id] = (current + 1) % questions.length;
		}
		const quiz = target.closest(".quiz-card");
		const nextQuestion = questions[state.trickQuestionIndex[trick.id] || 0];
		if (nextQuestion) delete state.answers[nextQuestion.id];
		if (quiz && nextQuestion) {
			quiz.outerHTML = quizCard(nextQuestion);
		} else {
			render();
		}
	} else if (action === "another-puzzle") {
		state.puzzleQuestion = randomQuestion(state.puzzleQuestion?.trickId);
		state.round += 1;
		render();
	} else if (action === "puzzles") {
		state.view = "puzzles";
		render();
	} else if (action === "learn") {
		state.view = "learn";
		render();
	} else if (action === "history") {
		state.view = "history";
		render();
		if (state.user) fetchAttemptsIfNeeded();
	} else if (action === "toggle-sidebar") {
		state.sidebarCollapsed = !state.sidebarCollapsed;
		render();
		app.querySelector('[data-action="toggle-sidebar"]')?.focus();
	} else if (action === "hint") {
		const nudges = nudgeSets[state.subject] || nudgeSets.addition;
		const hints = nudges[state.nudgeIndex % nudges.length].hints;
		state.hintLevel = state.hintLevel >= hints.length ? 0 : state.hintLevel + 1;
		const hintBody = target.closest(".hint-body");
		if (hintBody) {
			hintBody.querySelector(".hint-copy")?.remove();
			if (state.hintLevel) {
				hintBody
					.querySelector(".hint-equation")
					.insertAdjacentHTML("afterend", `<p class="hint-copy page-in">${esc(hints[state.hintLevel - 1])}</p>`);
			}
			target.textContent =
				state.hintLevel === hints.length ? "↻ Start hint again" : state.hintLevel === 0 ? "Show a hint" : "One more hint";
		} else {
			render();
		}
	} else if (action === "continue") {
		state.view = "learn";
		const firstId = subjects[state.subject]?.tricks[0]?.id || defaultExpanded[state.subject];
		state.expanded = firstId;
		state.activeTrick = firstId;
		state.action = "learn";
		render();
		window.scrollTo({ top: 260, behavior: "smooth" });
	} else if (action === "play-video") {
		target.textContent = "✓";
		target.setAttribute("aria-label", "Video overview ready");
	}
});

app.addEventListener("keydown", (event) => {
	if (event.key === "Escape" && state.infoOpen) {
		state.infoOpen = false;
		render();
		app.querySelector('[data-action="open-info"]')?.focus();
	}
});

app.addEventListener("change", (event) => {
	if (event.target.matches('[data-action="subject"]')) {
		const nextSubject = event.target.value;
		if (nextSubject === "subtraction") {
			navigateToPage("subtraction.html");
			return;
		}
		if (nextSubject === "multiplication") {
			navigateToPage("multiplication.html");
			return;
		}
		navigateToPage("addition.html");
	}
});

// Boot: show initial UI promptly, sync Firestore catalog, and listen to Google Auth.
injectStructuredData();
const remainingLoadingTime = Math.max(0, minimumLoadingTime - (performance.now() - appLoadingStartedAt));
window.setTimeout(() => {
	render();
	window.setInterval(rotateNudge, 60_000);
}, remainingLoadingTime);

loadCatalog()
	.then(({ subjectsList, tricksList, questionsList, siteSettings: nextSettings, source }) => {
		state.catalogSource = source;
		hydrateCatalog(subjectsList, tricksList, questionsList, nextSettings);
		render();
	})
	.catch((err) => {
		console.warn("Catalog sync skipped:", err?.message || err);
	});

onAuthChange(async (user) => {
	state.user = user;
	state.authReady = true;
	if (!user) {
		state.profile = null;
		state.isAdmin = false;
		state.attempts = [];
		state.attemptsLoaded = false;
		render();
		return;
	}
	try {
		const [profile, isAdmin] = await Promise.all([ensureUserProfile(user), checkIsAdmin(user)]);
		state.profile = profile;
		state.isAdmin = isAdmin;
	} catch (err) {
		console.warn("Profile/admin check failed:", err?.message || err);
	}
	render();
	if (state.view === "history") {
		fetchAttemptsIfNeeded(true);
	}
});
