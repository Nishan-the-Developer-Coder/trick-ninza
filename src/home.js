import {
	DEFAULT_SUBJECTS,
	DEFAULT_TRICKS,
	DEFAULT_QUESTIONS,
	DEFAULT_SITE_SETTINGS,
	parseVideoSource,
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
import { renderMath, hasMathDelimiters } from "./katex-helper.js";

// Persistent browser storage keys
const LOCAL_PROGRESS_KEY = "trick_ninza_progress_v1";
const VIEW_MODE_KEY = "trick_ninza_view_mode";
const TUTORIAL_KEY = "trick_ninza_tutorial_seen_v1";
const UI_STYLE_KEY = "trick_ninza_ui_style";
const USER_PREFS_KEY = "trick_ninza_user_prefs_v1";

const USER_THEME_OPTIONS = [
	{ id: "ocean", label: "Ocean Blue", swatch: "#2984a5" },
	{ id: "forest", label: "Forest Green", swatch: "#2e7d5b" },
	{ id: "sunset", label: "Warm Sunset", swatch: "#c86238" },
	{ id: "lavender", label: "Soft Lavender", swatch: "#6c56a6" },
	{ id: "midnight", label: "Midnight Slate", swatch: "#1e3a5f" },
];

// Live catalog hydrated immediately from defaults, then updated from Firestore.
let subjects = {};
let quizQuestions = {};
let allQuestions = [];
let siteSettings = { ...DEFAULT_SITE_SETTINGS };
let settingsAppliedOnce = false;
let hintRotateTimer = null;

function safeGetStorage(key) {
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

function safeSetStorage(key, value) {
	try {
		window.localStorage.setItem(key, value);
	} catch {
		// Ignore quota or privacy-mode errors.
	}
}

function safeRemoveStorage(key) {
	try {
		window.localStorage.removeItem(key);
	} catch {
		// Ignore storage access errors.
	}
}

function emptyLocalProgress() {
	return {
		totalAttempts: 0,
		totalCorrect: 0,
		streak: 0,
		bestStreak: 0,
		dailyDate: new Date().toISOString().slice(0, 10),
		dailyCorrect: 0,
		masteredTricks: [],
		recentAttempts: [],
		answers: {},
	};
}

function loadLocalProgress() {
	const raw = safeGetStorage(LOCAL_PROGRESS_KEY);
	if (!raw) return emptyLocalProgress();
	try {
		const parsed = JSON.parse(raw);
		const today = new Date().toISOString().slice(0, 10);
		return {
			totalAttempts: Math.max(0, Number(parsed.totalAttempts) || 0),
			totalCorrect: Math.max(0, Number(parsed.totalCorrect) || 0),
			streak: Math.max(0, Number(parsed.streak) || 0),
			bestStreak: Math.max(0, Number(parsed.bestStreak) || 0),
			dailyDate: today,
			dailyCorrect: parsed.dailyDate === today ? Math.max(0, Number(parsed.dailyCorrect) || 0) : 0,
			masteredTricks: Array.isArray(parsed.masteredTricks) ? parsed.masteredTricks.slice(0, 100) : [],
			recentAttempts: Array.isArray(parsed.recentAttempts) ? parsed.recentAttempts.slice(0, 50) : [],
			answers: parsed.answers && typeof parsed.answers === "object" ? parsed.answers : {},
		};
	} catch {
		return emptyLocalProgress();
	}
}

function saveLocalProgress() {
	if (siteSettings.enableLocalStorage === false) return;
	const p = state.localProgress;
	const payload = {
		totalAttempts: p.totalAttempts,
		totalCorrect: p.totalCorrect,
		streak: p.streak,
		bestStreak: p.bestStreak,
		dailyDate: p.dailyDate,
		dailyCorrect: p.dailyCorrect,
		masteredTricks: (p.masteredTricks || []).slice(0, 100),
		recentAttempts: (p.recentAttempts || []).slice(0, 50),
		answers: Object.fromEntries(Object.entries(p.answers || {}).slice(-120)),
	};
	safeSetStorage(LOCAL_PROGRESS_KEY, JSON.stringify(payload));
}

function clearLocalProgress() {
	state.localProgress = emptyLocalProgress();
	state.answers = {};
	state.confirmClearLocal = false;
	safeRemoveStorage(LOCAL_PROGRESS_KEY);
	showToast("Local progress cleared.", "info");
}

function subjectHref(subjectId) {
	const demoSuffix = isDemoModeActive() ? (subjectId === "addition" || subjectId === "subtraction" || subjectId === "multiplication" ? "?demo=1" : "&demo=1") : "";
	if (subjectId === "addition") return `addition.html${demoSuffix}`;
	if (subjectId === "subtraction") return `subtraction.html${demoSuffix}`;
	if (subjectId === "multiplication") return `multiplication.html${demoSuffix}`;
	return `addition.html?subject=${encodeURIComponent(subjectId)}${demoSuffix}`;
}

function homeHref() {
	return isDemoModeActive() ? "index.html?demo=1" : "index.html";
}

function orderedSubjects() {
	return Object.values(subjects).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

function subjectIconName(subjectId) {
	if (subjectId === "addition") return "add";
	if (subjectId === "subtraction") return "remove";
	if (subjectId === "multiplication") return "close";
	if (subjectId.includes("div")) return "percent";
	if (subjectId.includes("frac")) return "pie_chart";
	if (subjectId.includes("geom")) return "category";
	if (subjectId.includes("alg")) return "functions";
	return "calculate";
}

const urlParams = new URLSearchParams(window.location.search);
const hasDemoParam = urlParams.get("demo") === "1";
const querySubjectParam = (urlParams.get("subject") || "").trim();

const pageName = document.body.dataset.page || "home";
const rawPageSubject = document.body.dataset.subject || "addition";
const initialSubject = querySubjectParam || rawPageSubject || "addition";

if (hasDemoParam) {
	safeSetStorage(VIEW_MODE_KEY, "demo");
}

function isDemoModeActive() {
	return safeGetStorage(VIEW_MODE_KEY) === "demo" || hasDemoParam;
}

function getPageTitle() {
	const brandTitle = siteSettings.siteTitle || "Math Trick Ninza";
	if (pageName === "home") return `${brandTitle} | Friendly Mental Math Practice`;
	const subLabel = subjects[state.subject]?.label || state.subject;
	return `${brandTitle} | ${subLabel} Mental-Math Tricks`;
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

function loadUserPrefs() {
	const raw = safeGetStorage(USER_PREFS_KEY);
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}

function saveUserPrefs(next) {
	safeSetStorage(USER_PREFS_KEY, JSON.stringify(next || {}));
}

function switchUiStyle(style, targetHash = null) {
	const next = style === "material" ? "material" : "iconic";
	safeSetStorage(UI_STYLE_KEY, next);
	if (next === "material") {
		const demo = isDemoModeActive() ? "?demo=1" : "";
		const hash = targetHash || (state.view === "puzzles" ? "#puzzles" : state.view === "history" ? "#history" : state.view === "settings" ? "#settings" : state.screen === "landing" ? "#home" : `#${encodeURIComponent(state.subject)}`);
		navigateToPage(`material.html${demo}${hash}`);
	} else {
		showToast("Switched to Iconic UI.", "ok");
	}
}

function applySiteThemeAndBehavior() {
	const prefs = loadUserPrefs();
	const effTheme = prefs.themePreset || siteSettings.themePreset || "ocean";
	const effCompact = prefs.compactMode !== undefined ? Boolean(prefs.compactMode) : Boolean(siteSettings.compactMode);
	const rootEl = document.documentElement;
	rootEl.dataset.theme = effTheme;
	rootEl.dataset.compact = effCompact ? "1" : "0";
	if (!settingsAppliedOnce) {
		settingsAppliedOnce = true;
		const showRoutine = prefs.showRoutineByDefault !== undefined ? prefs.showRoutineByDefault : siteSettings.showRoutineByDefault;
		const collapseSide = prefs.sidebarCollapsed !== undefined ? prefs.sidebarCollapsed : siteSettings.defaultSidebarCollapsed;
		const autoExp = prefs.autoExpandFirstTrick !== undefined ? prefs.autoExpandFirstTrick : siteSettings.autoExpandFirstTrick;
		if (showRoutine) state.routine = true;
		if (collapseSide) state.sidebarCollapsed = true;
		if (autoExp === false) state.expanded = null;
	}
	syncHintRotationTimer();
	syncPageMetadata();
}

function syncHintRotationTimer() {
	if (hintRotateTimer) {
		window.clearInterval(hintRotateTimer);
		hintRotateTimer = null;
	}
	const secs = Number(siteSettings.hintRotationSeconds ?? 60);
	if (secs > 0) {
		hintRotateTimer = window.setInterval(rotateNudge, secs * 1000);
	}
}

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
			videoUrl: trick.videoUrl || "",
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
		applySiteThemeAndBehavior();
	}

	// Keep active subject valid if a custom subject was deleted or renamed.
	if (!subjects[state.subject]) {
		const fallbackSub = orderedSubjects()[0]?.id || "addition";
		state.subject = fallbackSub;
	}

	// Keep expanded trick valid after a live catalog refresh.
	const currentTricks = subjects[state.subject]?.tricks || [];
	if (state.expanded && !currentTricks.some((t) => t.id === state.expanded)) {
		state.expanded = siteSettings.autoExpandFirstTrick === false ? null : currentTricks[0]?.id || null;
	} else if (!state.expanded && siteSettings.autoExpandFirstTrick !== false && !state.userCollapsedAll) {
		state.expanded = currentTricks[0]?.id || null;
	}
}

function question(id, trickId, prompt, equation, choices, answer, explanation, difficulty) {
	return { id, trickId, prompt, equation, choices, answer, explanation, difficulty };
}

const initialState = {
	home: { screen: "landing", subject: initialSubject },
	addition: { screen: "workspace", subject: initialSubject },
	subtraction: { screen: "workspace", subject: initialSubject },
	multiplication: { screen: "workspace", subject: initialSubject },
};

const defaultExpanded = {
	addition: "add-left-right",
	subtraction: "sub-base",
	multiplication: "mul-by-11",
};

const loadedLocal = loadLocalProgress();

const requestedView = (urlParams.get("view") || window.location.hash.replace(/^#/, "")).toLowerCase();
const initialView = ["settings", "puzzles", "history"].includes(requestedView) ? requestedView : "learn";

const state = {
	screen: initialView !== "learn" ? "workspace" : (initialState[pageName]?.screen || "landing"),
	view: initialView,
	sidebarCollapsed: false,
	subject: initialState[pageName]?.subject || initialSubject,
	expanded: defaultExpanded[initialSubject] || null,
	userCollapsedAll: false,
	action: null,
	activeTrick: null,
	infoOpen: false,
	routine: false,
	hintLevel: 0,
	nudgeIndex: Math.floor(Math.random() * 3),
	answers: { ...(loadedLocal.answers || {}) },
	localProgress: loadedLocal,
	confirmClearLocal: false,
	trickQuestionIndex: {},
	puzzleQuestion: null,
	round: 1,
	previousSubject: "addition",
	revealTrick: null,
	shuffledChoiceCache: {},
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
	redirectingToAdmin: false,
	// Starting guided tour
	tourActive: false,
	tourStep: 0,
};

hydrateCatalog(DEFAULT_SUBJECTS, DEFAULT_TRICKS, DEFAULT_QUESTIONS, DEFAULT_SITE_SETTINGS);
syncPageMetadata();

const app = document.getElementById("app");
const appLoadingStartedAt = performance.now();
const minimumLoadingTime = 300;
let toastTimer = null;

const nudgeSets = {
	addition: [
		{
			label: "Stretch question",
			equation: "$8 + 7 + 2 = ?$",
			hints: ["Look for a pair that makes $10$.", "$8 + 2$ makes a clean ten.", "Now add the remaining $7$."],
		},
		{
			label: "Quick estimate",
			equation: "$387 + 214 = ?$",
			hints: ["Round each number to a friendly hundred.", "The first number is $13$ below $400$.", "The second number is $14$ above $200$."],
		},
		{
			label: "Place-value move",
			equation: "$456 + 328 = ?$",
			hints: ["Start with $400 + 300$.", "Add the tens next: $50 + 20$.", "Finish with $6 + 8$."],
		},
	],
	subtraction: [
		{
			label: "Stretch question",
			equation: "$52 - 19 = ?$",
			hints: ["$19$ is close to $20$.", "$52 - 20$ is an easy step.", "Add $1$ back because you subtracted one too many."],
		},
		{
			label: "Friendly jump",
			equation: "$84 - 47 = ?$",
			hints: ["Jump from $47$ to $50$ first.", "Then jump from $50$ to $80$.", "Finish with the jump from $80$ to $84$."],
		},
		{
			label: "Place-value move",
			equation: "$735 - 218 = ?$",
			hints: ["Start with $735 - 200$.", "Now take away $18$.", "Break $18$ into $10$ and $8$."],
		},
	],
	multiplication: [
		{
			label: "Digit sandwich",
			equation: "$43 \\times 11 = ?$",
			hints: ["Split the digits: $4\\ \\_\\ 3$.", "Add the two digits: $4 + 3 = 7$.", "Tuck $7$ in the middle for $473$."],
		},
		{
			label: "Instant square",
			equation: "$65^{2} = ?$",
			hints: ["Numbers ending in $5$ squared always end in $25$.", "Multiply the front digit $6$ by $7$.", "Put $42$ in front of $25$."],
		},
		{
			label: "Halve & double",
			equation: "$14 \\times 25 = ?$",
			hints: ["Halve $14$ and double $25$.", "That turns into $7 \\times 50$.", "$7 \\times 5 = 35$, then attach the zero."],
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
	}, 160);
}

function injectStructuredData() {
	if (pageName === "home" || !subjects[state.subject]) return;
	const data = subjects[state.subject].tricks.map((trick) => ({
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

function effectiveProgress() {
	if (state.user && state.profile) {
		return {
			totalAttempts: state.profile.totalAttempts || 0,
			totalCorrect: state.profile.totalCorrect || 0,
			streak: state.profile.streak || 0,
			bestStreak: state.profile.bestStreak || 0,
			dailyCorrect: state.localProgress.dailyCorrect || 0,
			masteredTricks: Array.isArray(state.profile.masteredTricks) ? state.profile.masteredTricks : [],
		};
	}
	return {
		totalAttempts: state.localProgress.totalAttempts || 0,
		totalCorrect: state.localProgress.totalCorrect || 0,
		streak: state.localProgress.streak || 0,
		bestStreak: state.localProgress.bestStreak || 0,
		dailyCorrect: state.localProgress.dailyCorrect || 0,
		masteredTricks: Array.isArray(state.localProgress.masteredTricks) ? state.localProgress.masteredTricks : [],
	};
}

function demoModeBar() {
	if (!state.isAdmin || !isDemoModeActive()) return "";
	return `<div class="demo-mode-bar" role="region" aria-label="Admin demo mode">
		<span>${icon("visibility")} <strong>Demo User Mode</strong> · Viewing Trick-Ninza as a learner</span>
		<button class="demo-back-btn btn-press" data-action="back-to-admin">${icon("admin_panel_settings")} Back to Admin</button>
	</div>`;
}

function announcementBar(extraClass = "") {
	if (!siteSettings.announcement) return "";
	const tone = ["info", "success", "warning"].includes(siteSettings.announcementTone) ? siteSettings.announcementTone : "info";
	const linkMarkup =
		siteSettings.announcementLink && /^https?:\/\//i.test(siteSettings.announcementLink)
			? `<a class="announcement-link" href="${esc(siteSettings.announcementLink)}" target="_blank" rel="noopener noreferrer">${esc(siteSettings.announcementLinkLabel || "Learn more")} ${icon("north_east")}</a>`
			: "";
	return `<div class="announcement-bar tone-${tone} ${extraClass}" role="status">${icon("campaign")}<span>${esc(siteSettings.announcement)}</span>${linkMarkup}</div>`;
}

function authControl() {
	if (!state.authReady) {
		return `<span class="auth-loading">Account...</span>`;
	}
	if (!state.user) {
		if (siteSettings.allowGoogleSignIn === false) return "";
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
		${state.isAdmin ? `<button class="admin-nav-link" data-action="back-to-admin">${icon("admin_panel_settings")}<span>Admin</span></button>` : ""}
		<div class="user-chip" title="${esc(state.user.email || display)}">
			${avatar}
			<span class="user-chip-name">${esc(display.split(" ")[0])}</span>
			<button class="signout-icon-btn" data-action="sign-out" aria-label="Sign out" title="Sign out">${icon("logout")}</button>
		</div>
	</div>`;
}

function brand(compact = false) {
	const name = siteSettings.siteTitle || "Trick-Ninza";
	const tagline = siteSettings.brandTagline || "";
	return `<div class="brand">
    <a class="brand-mark" href="${homeHref()}" aria-label="${esc(name)} home"><img class="brand-mark-icon" src="public/favicon.png" alt=""></a>
	<span><span class="brand-name">${esc(name)}</span>${compact || !tagline ? "" : `<span class="brand-sub">${esc(tagline)}</span>`}</span>
	${compact ? `<button class="sidebar-collapse-button" data-action="toggle-sidebar" aria-label="${state.sidebarCollapsed ? "Expand" : "Collapse"} sidebar" title="${state.sidebarCollapsed ? "Expand" : "Collapse"} sidebar"><span class="sidebar-collapse-icon">${icon(state.sidebarCollapsed ? "chevron_right" : "chevron_left")}</span><span class="sidebar-collapse-hover-icon">${icon("keyboard_double_arrow_right")}</span></button>` : ""}
</div>`;
}

function currentSubject() {
	return subjects[state.subject] || orderedSubjects()[0];
}

function trickById(id) {
	return Object.values(subjects)
		.flatMap((subject) => subject.tricks)
		.find((trick) => trick.id === id);
}

function questionsForTrick(id) {
	const list = quizQuestions[id] || [];
	const prefs = loadUserPrefs();
	const diff = prefs.defaultDifficulty || siteSettings.defaultDifficulty || "all";
	if (diff === "all") return list;
	const filtered = list.filter((q) => q.difficulty === diff);
	return filtered.length ? filtered : list;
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

function wrapInlineMath(value) {
	const text = String(value ?? "").trim();
	if (!text) return "";
	return hasMathDelimiters(text) ? text : `$${text}$`;
}

function formatQuizEquation(rawEq) {
	const text = String(rawEq ?? "").trim();
	if (!text) return "";
	if (text.includes("?")) return text;
	const inlineMatch = text.match(/^\$([^$]+)\$$/);
	if (inlineMatch) return `$${inlineMatch[1].trim()} = ?$`;
	return `${text} = ?`;
}

function makeGeneratedQuestion(trickId, prompt, equation, answer, explanation, distractors) {
	const formattedEquation = wrapInlineMath(equation);
	const formattedAnswer = wrapInlineMath(answer);
	const formattedDistractors = distractors.map(wrapInlineMath);
	const options = shuffle([...new Set([formattedAnswer, ...formattedDistractors])]).slice(0, 4);
	return question(`generated-${trickId}-${Date.now()}-${Math.floor(Math.random() * 10000)}`, trickId, prompt, formattedEquation, options, formattedAnswer, explanation, "fresh");
}

function generatedQuestion(trickId) {
	// If a custom trick already has quiz questions, pick one when generating random puzzles.
	const existingQs = questionsForTrick(trickId);
	const isBuiltIn = trickId.startsWith("add-") || trickId.startsWith("sub-") || trickId.startsWith("mul-");
	if (!isBuiltIn && existingQs.length > 0) {
		const picked = existingQs[randomInt(0, existingQs.length - 1)];
		return {
			...picked,
			id: `generated-${trickId}-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
			choices: shuffle(picked.choices),
		};
	}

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
			explanation = `$${Math.floor(left / 100) * 100} + ${Math.floor(right / 100) * 100}$, then finish the tens and ones.`;
			break;
		}
		case "add-making-tens": {
			const pairs = [randomInt(1, 9), randomInt(1, 9)];
			const digits = [pairs[0], 10 - pairs[0], pairs[1], 10 - pairs[1]];
			answer = "20";
			equation = digits.join(" + ");
			prompt = "Group the digits into pairs that make $10$.";
			explanation = `$${digits[0]} + ${digits[1]}$ and $${digits[2]} + ${digits[3]}$ make two tens.`;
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
			explanation = `$${left} + ${rounded} - ${adjustment} = ${answer}$.`;
			break;
		}
		case "add-dot-method": {
			const digits = Array.from({ length: 4 }, () => randomInt(3, 9));
			answer = String(digits.reduce((sum, digit) => sum + digit, 0));
			equation = digits.join(" + ");
			prompt = "Keep the ones and count the tens.";
			explanation = `$${Math.floor(Number(answer) / 10)}$ tens and $${Number(answer) % 10}$ ones make $${answer}$.`;
			break;
		}
		case "add-partial-sums": {
			const left = randomInt(200, 700);
			const right = randomInt(100, 400);
			answer = String(left + right);
			equation = `${left} + ${right}`;
			prompt = "Add the hundreds, tens, and ones separately.";
			explanation = `$${left} + ${right} = ${answer}$ when the partial sums are combined.`;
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
			explanation = `$${leftBlock} + ${rightBlock}$ on the left, then combine the right blocks.`;
			break;
		}
		case "add-double-adjust": {
			const smaller = randomInt(30, 90);
			const difference = randomInt(1, 5);
			answer = String(smaller * 2 + difference);
			equation = `${smaller} + ${smaller + difference}`;
			prompt = "Double the smaller number and adjust.";
			explanation = `$${smaller} \\times 2 + ${difference} = ${answer}$.`;
			break;
		}
		case "add-cast-nines": {
			const left = randomInt(100, 700);
			const right = randomInt(100, 300);
			answer = String(left + right);
			equation = `${left} + ${right}`;
			prompt = "Use digit roots to verify the sum.";
			explanation = `The digit root of $${left} + ${right}$ matches the digit root of $${answer}$.`;
			break;
		}
		case "add-fractions": {
			const whole = randomInt(1, 5);
			const otherWhole = randomInt(1, 4);
			const sumWhole = whole + otherWhole;
			answer = `$${sumWhole}\\dfrac{1}{2}$`;
			equation = `$${whole}\\dfrac{1}{4} + ${otherWhole}\\dfrac{1}{4}$`;
			prompt = "Align the fractions and simplify.";
			explanation = `The quarters make one half, so the total is $${sumWhole}\\dfrac{1}{2}$.`;
			return makeGeneratedQuestion(trickId, prompt, equation, answer, explanation, [
				`$${sumWhole}\\dfrac{1}{4}$`,
				`$${sumWhole}\\dfrac{3}{4}$`,
				`$${sumWhole + 1}\\dfrac{1}{2}$`,
			]);
		}
		case "add-balanced": {
			const left = randomInt(40, 80);
			const adjustment = randomInt(1, 9);
			const right = 30 + adjustment;
			answer = String(left + right);
			equation = `${left} + ${right}`;
			prompt = "Make the second addend a tidy ten.";
			explanation = `Shift $${10 - adjustment}$ from $${left}$ to $${right}$ to get $${answer}$.`;
			break;
		}
		case "sub-base": {
			const subtrahend = randomInt(1000, 8000);
			answer = String(10000 - subtrahend);
			equation = `10000 - ${subtrahend}`;
			prompt = "Use $9$s and then $10$.";
			explanation = "Subtract each leading digit from $9$ and the final non-zero digit from $10$.";
			break;
		}
		case "sub-equal-addition": {
			const bottom = randomInt(21, 79);
			const adjustment = 10 - (bottom % 10);
			const top = bottom + randomInt(20, 60);
			answer = String(top - bottom);
			equation = `${top} - ${bottom}`;
			prompt = "Add the same amount to both numbers.";
			explanation = `Add $${adjustment}$ to both numbers so the bottom becomes $${bottom + adjustment}$.`;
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
			prompt = "Use the $9$s complement and end-around carry.";
			explanation = `The $9$s complement of $${bottom}$ turns the subtraction into addition.`;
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
			explanation = `$${top} - ${bottom}$ and $${topOnes} - ${bottomOnes}$ give the two answer blocks.`;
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
			explanation = `$${top} - ${rounded} + ${adjustment} = ${answer}$.`;
			break;
		}
		case "sub-reversing": {
			const tens = randomInt(4, 9);
			const ones = randomInt(1, tens - 1);
			answer = String((tens - ones) * 9);
			equation = `${tens}${ones} - ${ones}${tens}`;
			prompt = "Find the digit difference and multiply by $9$.";
			explanation = `$\\left|${tens} - ${ones}\\right| \\times 9 = ${answer}$.`;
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
			const diffWhole = whole - otherWhole - 1;
			answer = `$${diffWhole}\\dfrac{1}{2}$`;
			equation = `$${whole}\\dfrac{1}{4} - ${otherWhole}\\dfrac{3}{4}$`;
			prompt = "Borrow one whole before subtracting.";
			explanation = `Borrow one whole to make $${whole - 1}\\dfrac{5}{4}$, then subtract the fractional parts.`;
			return makeGeneratedQuestion(trickId, prompt, equation, answer, explanation, [
				`$${diffWhole + 1}\\dfrac{1}{2}$`,
				`$${diffWhole}\\dfrac{1}{4}$`,
				`$${diffWhole + 1}\\dfrac{1}{4}$`,
			]);
		}
		case "sub-add-up": {
			const bottom = randomInt(40, 300);
			const answerNumber = randomInt(20, 100);
			const top = bottom + answerNumber;
			answer = String(answerNumber);
			equation = `${top} - ${bottom}`;
			prompt = "Count up in friendly jumps.";
			explanation = `Count from $${bottom}$ to $${top}$ in friendly jumps to make $${answer}$.`;
			break;
		}
		case "mul-by-11": {
			const n = randomInt(12, 89);
			answer = String(n * 11);
			equation = `${n} \\times 11`;
			prompt = "Sandwich the sum of the digits between them.";
			explanation = `Split $${n}$ and place $${Math.floor(n / 10)} + ${n % 10}$ in the middle (carry if $\\ge 10$) to get $${answer}$.`;
			offsets = [-11, -10, 10];
			break;
		}
		case "mul-square-5": {
			const tens = randomInt(1, 9);
			const n = tens * 10 + 5;
			answer = String(n * n);
			equation = `${n}^{2}`;
			prompt = "Multiply the front digit by the next number, then attach $25$.";
			explanation = `$${tens} \\times ${tens + 1} = ${tens * (tens + 1)}$, attach $25 \\to ${answer}$.`;
			offsets = [-100, 100, 200];
			break;
		}
		case "mul-by-9": {
			const is99 = Math.random() > 0.55;
			const mult = is99 ? 99 : 9;
			const n = is99 ? randomInt(12, 60) : randomInt(14, 95);
			answer = String(n * mult);
			equation = `${n} \\times ${mult}`;
			prompt = `Multiply by $${mult + 1}$, then subtract $${n}$.`;
			explanation = `$${n * (mult + 1)} - ${n} = ${answer}$.`;
			offsets = [-mult, -1, mult];
			break;
		}
		case "mul-by-5-25": {
			const is25 = Math.random() > 0.45;
			if (is25) {
				const n = randomInt(4, 24) * 4;
				answer = String(n * 25);
				equation = `${n} \\times 25`;
				prompt = "Divide by $4$, then multiply by $100$.";
				explanation = `$${n} \\div 4 = ${n / 4}$, then $\\times 100 = ${answer}$.`;
				offsets = [-100, 100, 200];
			} else {
				const n = randomInt(11, 49) * 2;
				answer = String(n * 5);
				equation = `${n} \\times 5`;
				prompt = "Halve the number, then multiply by $10$.";
				explanation = `$${n} \\div 2 = ${n / 2}$, then $\\times 10 = ${answer}$.`;
				offsets = [-10, 10, 20];
			}
			break;
		}
		case "mul-break-apart": {
			const a = randomInt(12, 29);
			const b = randomInt(11, 19);
			answer = String(a * b);
			equation = `${a} \\times ${b}`;
			prompt = "Split the second number into tens and ones.";
			explanation = `$\\left(${a} \\times 10\\right) + \\left(${a} \\times ${b - 10}\\right) = ${a * 10} + ${a * (b - 10)} = ${answer}$.`;
			offsets = [-10, 10, 12];
			break;
		}
		case "mul-doubling-halving": {
			const even = randomInt(4, 14) * 2;
			const odd5 = randomInt(2, 9) * 5 + 5;
			answer = String(even * odd5);
			equation = `${even} \\times ${odd5}`;
			prompt = "Halve the even number and double the other factor.";
			explanation = `$${even / 2} \\times ${odd5 * 2} = ${answer}$.`;
			offsets = [-20, 10, 20];
			break;
		}
		case "mul-near-100": {
			const d1 = randomInt(2, 9);
			const d2 = randomInt(2, 9);
			const a = 100 - d1;
			const b = 100 - d2;
			answer = String(a * b);
			equation = `${a} \\times ${b}`;
			prompt = "Cross-subtract deficits from $100$ and multiply them.";
			explanation = `$${a} - ${d2} = ${a - d2}$, and $${d1} \\times ${d2} = ${d1 * d2} \\to ${answer}$.`;
			offsets = [-100, 10, 100];
			break;
		}
		case "mul-difference-squares": {
			const mid = randomInt(2, 7) * 10;
			const d = randomInt(1, 4);
			answer = String(mid * mid - d * d);
			equation = `${mid - d} \\times ${mid + d}`;
			prompt = `Use the midpoint $${mid}$: compute $m^{2} - d^{2}$.`;
			explanation = `$${mid}^{2} - ${d}^{2} = ${mid * mid} - ${d * d} = ${answer}$.`;
			offsets = [-2, d * d, 10];
			break;
		}
		case "mul-by-4-8": {
			const mult = Math.random() > 0.5 ? 8 : 4;
			const n = randomInt(12, 48);
			answer = String(n * mult);
			equation = `${n} \\times ${mult}`;
			prompt = mult === 8 ? "Double the number three times." : "Double the number twice.";
			explanation = mult === 8 ? `$${n} \\to ${n * 2} \\to ${n * 4} \\to ${answer}$.` : `$${n} \\to ${n * 2} \\to ${answer}$.`;
			offsets = [-4, 4, 8];
			break;
		}
		case "mul-crosswise": {
			const a = randomInt(12, 34);
			const b = randomInt(11, 29);
			answer = String(a * b);
			equation = `${a} \\times ${b}`;
			prompt = "Use vertical and crosswise products.";
			explanation = `$${a} \\times ${b} = ${answer}$ by combining ones, crosswise tens, and tens.`;
			offsets = [-10, 10, 20];
			break;
		}
		default: {
			const a = randomInt(12, 49);
			const b = randomInt(11, 19);
			answer = String(a * b);
			equation = `${a} \\times ${b}`;
			prompt = "Break apart into friendly place values.";
			explanation = `$${a} \\times ${b} = ${answer}$.`;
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

function renderVideoMarkup(rawUrl, title = "Trick video") {
	const parsed = parseVideoSource(rawUrl);
	if (parsed.type === "none") {
		return `<div class="video-panel"><div class="video-empty-icon">${icon("smart_display")}</div><p>No video linked yet</p><small>Admins can attach a YouTube, Vimeo, Loom, Google Drive, MP4, or embed link from the Admin Console.</small></div>`;
	}
	if (parsed.type === "video") {
		return `<div class="video-embed-wrap">
			<video class="trick-video-el" controls playsinline preload="metadata" src="${esc(parsed.embedUrl)}" aria-label="${esc(title)}"></video>
			<div class="video-meta-row">
				<span class="tag">${esc(parsed.label)}</span>
				<a class="video-source-link" href="${esc(parsed.originalUrl)}" target="_blank" rel="noopener noreferrer">${icon("open_in_new")} Open source</a>
			</div>
		</div>`;
	}
	return `<div class="video-embed-wrap">
		<div class="video-embed-frame">
			<iframe src="${esc(parsed.embedUrl)}" title="${esc(title)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
		</div>
		<div class="video-meta-row">
			<span class="tag">${esc(parsed.label)}</span>
			<a class="video-source-link" href="${esc(parsed.originalUrl)}" target="_blank" rel="noopener noreferrer">${icon("open_in_new")} Open video in new tab</a>
		</div>
	</div>`;
}

function renderHeadlineMarkup(headline) {
	const text = String(headline || "Think in shortcuts.").trim();
	const parts = text.split(/\s+/);
	if (parts.length <= 1) return esc(text);
	const last = parts.pop();
	return `${esc(parts.join(" "))} <span>${esc(last)}</span>`;
}

function maintenanceView() {
	return `<main class="admin-gate">
		<div class="surface admin-gate-card">
			<div class="coming-icon">${icon("construction")}</div>
			<p class="section-kicker">Maintenance</p>
			<h1 class="display">${esc(siteSettings.siteTitle || "Trick-Ninza")} is tuning up</h1>
			<p class="admin-gate-copy">${esc(siteSettings.maintenanceMessage || "We are adding new mental-math tricks. Check back in a few minutes!")}</p>
			<div class="admin-gate-actions">
				${siteSettings.supportEmail ? `<a class="outline-button btn-press" href="mailto:${esc(siteSettings.supportEmail)}">${icon("mail")} Contact support</a>` : ""}
				<a class="primary-button btn-press" href="admin.html">${icon("admin_panel_settings")} Admin sign-in</a>
			</div>
		</div>
	</main>`;
}

function landingView() {
	const subList = orderedSubjects();
	const featuredId = subjects[siteSettings.featuredSubject] ? siteSettings.featuredSubject : subList[0]?.id || "addition";
	const featuredHref = subjectHref(featuredId);
	const prog = effectiveProgress();
	const hasLocal = siteSettings.enableLocalStorage !== false && prog.totalAttempts > 0;
	const statusNote = state.user
		? "Cloud + local progress active."
		: hasLocal
			? `${prog.totalAttempts} saved locally on this device.`
			: siteSettings.enableLocalStorage === false
				? "Sign in with Google to save streaks."
				: "Progress saves locally. Sign in for cloud sync.";

	return `<main class="landing">
	${announcementBar()}
	<nav class="landing-nav">
		${brand()}
		<div class="landing-nav-actions">
			<button class="outline-button btn-press" data-action="settings">${icon("settings")} Settings</button>
			<button class="outline-button btn-press" data-action="start-tour">${icon("help")} Tour</button>
			<button class="outline-button btn-press" data-action="routine">${state.routine ? "Hide routine" : `${icon("▤")} 10-min routine`}</button>
			${authControl()}
		</div>
	</nav>
	${state.routine ? `<div class="routine"><strong>${icon("◷")} ${esc(siteSettings.routineTitle || "A tiny routine that sticks")}</strong><br><span class="small-note">${esc(siteSettings.routineText)}</span></div>` : ""}
	<section class="hero">
	<div>
		<div class="eyebrow">${icon("✦")} ${esc(siteSettings.heroEyebrow || "Your friendly pocket practice space")}</div>
		<h1 class="display">${renderHeadlineMarkup(siteSettings.heroHeadline)}</h1>
		<p class="hero-copy">${esc(siteSettings.heroSubtitle)}</p>
		<div class="hero-actions">
			<a class="primary-button btn-press" href="${featuredHref}" data-action="start">${esc(siteSettings.ctaLabel || "Get started")} ${icon("→")}</a>
			<span class="small-note">${esc(statusNote)}</span>
		</div>
		<div class="subject-pills" aria-label="Choose a math topic">
			${subList.map((sub) => `<a class="subject-pill" href="${subjectHref(sub.id)}">${icon(subjectIconName(sub.id))} ${esc(sub.label)}</a>`).join("")}
		</div>
	</div>
	${
		siteSettings.showWarmupCard !== false
			? `<div class="hero-card-shell">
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
		<a class="warmup btn-press" href="${subjectHref(subjects.multiplication ? "multiplication" : featuredId)}">Try ${esc(subjects.multiplication ? "multiplication" : subjects[featuredId]?.label?.toLowerCase() || "math")} tricks ${icon("›")}</a>
		</div>
	</div>`
			: ""
	}
	</section>
	${
		siteSettings.showFeatureRow !== false
			? `<section class="feature-row">
	<div class="feature"><span class="feature-icon">${icon("♧")}</span><div><p class="feature-title">Understand first</p><p class="feature-copy">Every trick starts with the why.</p></div></div>
	<div class="feature"><span class="feature-icon">${icon("▱")}</span><div><p class="feature-title">Build in layers</p><p class="feature-copy">${subList.length} interactive math topics ready to practice.</p></div></div>
	<div class="feature"><span class="feature-icon">${icon("⌁")}</span><div><p class="feature-title">Save your streaks</p><p class="feature-copy">Saved locally, plus Google cloud sync anytime.</p></div></div>
	</section>`
			: ""
	}
</main>`;
}

function equationStack(onDark = false, subject = "addition") {
	if (subject === "multiplication") {
		return `<div class="equation-stack">
		<div><p class="equation-label">horizontal</p><div class="equation-box">$35 \\times 11 = 385$</div></div>
		<strong aria-hidden="true">→</strong>
		<div><p class="equation-label">sandwich it</p><div class="equation-box stacked">$3\\ \\_\\ 5$<br>$3 + 5 = 8$<br>──<br>$385$</div></div>
	</div>`;
	}
	if (subject === "subtraction") {
		return `<div class="equation-stack">
		<div><p class="equation-label">horizontal</p><div class="equation-box">$18 - 7 = 11$</div></div>
		<strong aria-hidden="true">→</strong>
		<div><p class="equation-label">stack it</p><div class="equation-box stacked">$18$<br>$-7$<br>──<br>$11$</div></div>
	</div>`;
	}
	if (subject !== "addition") {
		const sample = subjects[subject]?.tricks[0]?.formula || "Step 1 → Step 2 → Solved";
		return `<div class="equation-stack">
		<div><p class="equation-label">pattern</p><div class="equation-box">${esc(sample)}</div></div>
	</div>`;
	}
	return `<div class="equation-stack">
	<div><p class="equation-label">horizontal</p><div class="equation-box">$18 + 7 = 25$</div></div>
	<strong aria-hidden="true">→</strong>
	<div><p class="equation-label">stack it</p><div class="equation-box stacked">$18$<br>$+7$<br>──<br>$25$</div></div>
</div>`;
}

function getOrderedChoices(item) {
	const prefs = loadUserPrefs();
	const shouldShuffle = prefs.shuffleChoices !== undefined ? prefs.shuffleChoices : siteSettings.shuffleChoices;
	if (!shouldShuffle) return item.choices;
	if (!state.shuffledChoiceCache[item.id]) {
		state.shuffledChoiceCache[item.id] = shuffle(item.choices);
	}
	return state.shuffledChoiceCache[item.id];
}

function quizCard(item, anotherLabel = "Another question", puzzle = false) {
	const picked = state.answers[item.id];
	const hasPicked = picked !== undefined;
	const guestBlocked = siteSettings.allowGuestPractice === false && !state.user;
	const displayChoices = getOrderedChoices(item);
	return `<div class="quiz-card" data-quiz="${esc(item.id)}">
	<div class="quiz-meta"><span class="difficulty">${esc(item.difficulty)}</span><span>${guestBlocked ? "Sign in required to answer" : "Try it without writing first"}</span></div>
	<p class="quiz-prompt">${esc(item.prompt)}<span class="quiz-equation">${esc(formatQuizEquation(item.equation))}</span></p>
	<div class="choices">${displayChoices
		.map((choice) => {
			const className = hasPicked
				? `${choice === item.answer ? "correct" : choice === picked ? "wrong" : ""} ${choice === picked ? "selected" : ""}`.trim()
				: "";
			return `<button class="choice ${className}" data-action="answer" data-question="${esc(item.id)}" data-choice="${esc(choice)}" aria-pressed="${choice === picked}" ${hasPicked ? "disabled" : ""}>${esc(choice)}</button>`;
		})
		.join("")}</div>
	${guestBlocked && siteSettings.allowGoogleSignIn !== false ? `<p class="feedback">${icon("lock")} Sign in with Google above to submit answers and track your progress.</p>` : ""}
	${picked ? `<p class="feedback">${picked === item.answer ? icon("✓") + ` Nice. ${esc(item.explanation)}` : icon("↻") + " Almost. Look at the trick label and try the move again."}</p>` : ""}
	<button class="another" data-action="${puzzle ? "another-puzzle" : "another-trick"}" data-question="${esc(item.id)}">${icon("↻")} ${esc(anotherLabel)}</button>
</div>`;
}

function actionPanel(trick) {
	if (!state.action || state.activeTrick !== trick.id) return "";
	const action = state.action;
	let body = "";
	if (action === "learn") {
		body = trick.steps.length
			? `<div class="steps">${trick.steps.map((step, index) => `<div class="step"><span class="step-number">${index + 1}</span><p>${esc(step)}</p></div>`).join("")}</div>`
			: `<p class="small-note">No step-by-step instructions added yet.</p>`;
	} else if (action === "video") {
		body = renderVideoMarkup(trick.videoUrl, trick.title);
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
	const prog = effectiveProgress();
	const showBadges = siteSettings.enableMasteryBadges !== false;
	const mastered = showBadges && Array.isArray(prog.masteredTricks) && prog.masteredTricks.includes(trick.id);
	const hasVideo = Boolean(trick.videoUrl && siteSettings.enableVideoSection !== false);
	const iconClass = trick.tint === "coral" ? "coral" : trick.tint === "blue" ? "blue" : "";
	const symbol = trick.tint === "coral" ? "ϟ" : trick.tint === "blue" ? "↗" : "+";
	return `<article class="trick-row ${isExpanded ? "expanded" : ""} ${mastered ? "is-mastered" : ""}">
	<button class="trick-toggle" data-action="expand" data-trick="${esc(trick.id)}" aria-expanded="${isExpanded}">
	<span class="trick-icon ${iconClass}">${mastered ? icon("check") : symbol}</span>
	<span class="trick-main"><span class="trick-title-line"><span class="trick-title">${esc(trick.title)}</span><span class="tag">${esc(trick.label)}</span>${hasVideo ? `<span class="tag video-tag">${icon("play_circle")} Video</span>` : ""}${mastered ? `<span class="tag mastered-tag">Mastered</span>` : ""}</span><span class="trick-duration">${icon("◷")} ${esc(trick.duration)}</span></span>
	<span class="chevron">⌄</span>
	</button>
	${
		isExpanded
			? `<div class="trick-detail ${state.revealTrick === trick.id ? "revealing" : ""}">
	<p class="trick-description">${esc(trick.description)}</p>
	<div class="formula${hasMathDelimiters(trick.formula) ? " katex-formula" : ""}">${esc(trick.formula)}</div>
	<div class="action-buttons">
		<button class="action-button primary btn-press" data-action="open-action" data-trick="${esc(trick.id)}" data-panel-action="learn">${icon("-")} Learn step-by-step</button>
		${siteSettings.enableVideoSection !== false ? `<button class="action-button btn-press" data-action="open-action" data-trick="${esc(trick.id)}" data-panel-action="video">${icon("▶")} Video overview</button>` : ""}
		<button class="action-button btn-press" data-action="open-action" data-trick="${esc(trick.id)}" data-panel-action="quiz">${icon("◇")} Quiz / puzzle</button>
	</div>
	${actionPanel(trick)}
	</div>`
			: ""
	}
</article>`;
}

function hintHelper() {
	if (siteSettings.enableHintHelper === false) return "";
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
	const lbl = hint.querySelector('[data-nudge="label"]');
	const eq = hint.querySelector(".hint-equation");
	const btn = hint.querySelector('[data-action="hint"]');
	if (lbl) lbl.textContent = nudge.label;
	if (eq) eq.innerHTML = esc(nudge.equation);
	if (btn) btn.textContent = "Show a hint";
	hint.querySelector(".hint-copy")?.remove();
	renderMath(hint);
}

function puzzleRoom() {
	if (!state.puzzleQuestion) state.puzzleQuestion = randomQuestion();
	const item = state.puzzleQuestion;
	const trick = trickById(item.trickId);
	return `<section class="puzzle-room">
	<div class="puzzle-top"><div><p class="section-kicker">${icon("◇")} Random puzzle room</p><h1 class="display">Keep your<br><span class="accent">thinking nimble.</span></h1><p class="puzzle-copy">Every round pulls from all active math topics with fresh numbers and shuffled answers.</p></div><div class="round-pills"><span class="round-pill">Round ${state.round}</span><span class="round-pill secondary">${esc(item.difficulty)}</span></div></div>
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
	const prog = effectiveProgress();
	const total = prog.totalAttempts || 0;
	const correct = prog.totalCorrect || 0;
	const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
	const masteredCount = Array.isArray(prog.masteredTricks) ? prog.masteredTricks.length : 0;
	const totalTricks = Object.values(subjects).reduce((sum, s) => sum + s.tricks.length, 0) || 1;
	const dailyGoal = Number(siteSettings.dailyGoal || 5);
	const dailyDone = state.localProgress.dailyCorrect || 0;
	const storageBadge = state.user
		? siteSettings.enableLocalStorage !== false
			? `<span class="storage-badge cloud">${icon("cloud_done")} Cloud + local</span>`
			: `<span class="storage-badge cloud">${icon("cloud_done")} Cloud synced</span>`
		: siteSettings.enableLocalStorage !== false
			? `<span class="storage-badge local">${icon("save")} Saved locally</span>`
			: `<span class="storage-badge">${icon("info")} Session only</span>`;

	const rows = state.user && state.attempts.length > 0 ? state.attempts : state.localProgress.recentAttempts || [];

	return `<section class="history-view">
		<div class="section-head">
			<div>
				<p class="section-kicker">${icon("history")} Practice history</p>
				<h1 class="display">Your learning<br><span class="accent">logbook.</span></h1>
				<p class="section-copy">Every answer you solve is tracked right here. ${storageBadge}</p>
			</div>
			<div class="history-head-actions">
				${state.user ? `<button class="outline-button btn-press" data-action="refresh-history">${icon("refresh")} Refresh</button>` : siteSettings.allowGoogleSignIn !== false ? `<button class="google-signin-btn btn-press" data-action="sign-in">${googleMarkSvg()}<span>Sync with Google</span></button>` : ""}
				${
					siteSettings.enableLocalStorage !== false && (state.localProgress.totalAttempts > 0 || state.localProgress.recentAttempts.length > 0)
						? state.confirmClearLocal
							? `<button class="outline-button btn-press admin-btn-sm danger" data-action="confirm-clear-local">Confirm clear</button><button class="outline-button btn-press admin-btn-sm" data-action="cancel-clear-local">Cancel</button>`
							: `<button class="outline-button btn-press" data-action="ask-clear-local">${icon("delete_sweep")} Clear local history</button>`
						: ""
				}
			</div>
		</div>
		<div class="stats-grid">
			<div class="surface stat-card"><p class="stat-label">Current streak</p><p class="stat-value">${prog.streak || 0}</p><p class="stat-sub">Best: ${prog.bestStreak || 0}</p></div>
			<div class="surface stat-card"><p class="stat-label">Accuracy</p><p class="stat-value">${accuracy}%</p><p class="stat-sub">${correct} of ${total} right</p></div>
			<div class="surface stat-card"><p class="stat-label">Today's goal</p><p class="stat-value">${dailyDone}/${dailyGoal}</p><p class="stat-sub">${dailyDone >= dailyGoal ? "Goal reached!" : "Correct answers today"}</p></div>
			<div class="surface stat-card"><p class="stat-label">Tricks mastered</p><p class="stat-value">${masteredCount}/${totalTricks}</p><p class="stat-sub">Across ${orderedSubjects().length} topic(s)</p></div>
		</div>
		<div class="surface history-list-card">
			${
				state.attemptsLoading
					? `<p class="small-note">Loading your practice history...</p>`
					: rows.length === 0
						? `<p class="small-note">No saved attempts yet. Answer any trick quiz or puzzle to start your streak!</p>`
						: `<div class="history-table-wrap"><table class="history-table"><thead><tr><th>Equation</th><th>Subject</th><th>Your answer</th><th>Result</th><th>When</th></tr></thead><tbody>
							${rows
								.map(
									(a) => `<tr>
									<td class="mono"><strong>${esc(a.equation || a.trickId)}</strong></td>
									<td><span class="tag">${esc(subjects[a.subjectId]?.label || a.subjectId)}</span></td>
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

function userSettingsView() {
	const prefs = loadUserPrefs();
	const curTheme = prefs.themePreset || siteSettings.themePreset || "ocean";
	const curGrain = prefs.showGrainTexture !== undefined ? Boolean(prefs.showGrainTexture) : siteSettings.showGrainTexture !== false;
	const curCompact = prefs.compactMode !== undefined ? Boolean(prefs.compactMode) : Boolean(siteSettings.compactMode);
	const curShuffle = prefs.shuffleChoices !== undefined ? Boolean(prefs.shuffleChoices) : Boolean(siteSettings.shuffleChoices);
	const curAutoExpand = prefs.autoExpandFirstTrick !== undefined ? Boolean(prefs.autoExpandFirstTrick) : siteSettings.autoExpandFirstTrick !== false;
	const curRoutine = prefs.showRoutineByDefault !== undefined ? Boolean(prefs.showRoutineByDefault) : Boolean(siteSettings.showRoutineByDefault);
	const curDiff = prefs.defaultDifficulty || siteSettings.defaultDifficulty || "all";
	const curStyle = safeGetStorage(UI_STYLE_KEY) === "material" ? "material" : "iconic";

	return `<section class="settings-view">
		<div class="section-head">
			<div>
				<p class="section-kicker">${icon("settings")} User preferences</p>
				<h1 class="display">Make it<br><span class="accent">feel like yours.</span></h1>
				<p class="section-copy">Switch between Trick-Ninza's Iconic UI and Material 3 Expressive UI, customize appearance, and tune your practice flow.</p>
			</div>
			<div class="history-head-actions">
				<button class="outline-button btn-press" data-action="reset-user-prefs">${icon("restart_alt")} Reset preferences</button>
			</div>
		</div>

		<div class="admin-settings-grid" style="margin-top:20px;">
			<section class="surface admin-panel admin-form">
				<h3>${icon("view_quilt")} Interface Style</h3>
				<p class="small-note">Choose the visual design for Trick-Ninza on this device. Your lessons, streaks, and progress stay synced either way.</p>
				<div class="ui-style-grid">
					<button type="button" class="ui-style-card ${curStyle === "iconic" ? "selected" : ""}" data-action="set-ui-style" data-style="iconic">
						<span class="ui-style-icon">${icon("auto_awesome")}</span>
						<strong>Iconic UI (Classic)</strong>
						<span class="small-note">Your signature Trick-Ninza look with soft paper warmth and playful cards.</span>
					</button>
					<button type="button" class="ui-style-card ${curStyle === "material" ? "selected" : ""}" data-action="set-ui-style" data-style="material">
						<span class="ui-style-icon">${icon("palette")}</span>
						<strong>Material UI (Expressive)</strong>
						<span class="small-note">Beer CSS Material Design 3 Expressive with dynamic colors and dark mode.</span>
					</button>
				</div>
			</section>

			<section class="surface admin-panel admin-form">
				<h3>${icon("palette")} Appearance</h3>
				<label>Color theme preset</label>
				<div class="admin-theme-picker">
					${USER_THEME_OPTIONS.map(
						(t) => `<button type="button" class="admin-theme-option ${curTheme === t.id ? "selected" : ""}" data-action="set-user-theme" data-theme="${t.id}">
						<span class="admin-theme-swatch" style="background:${t.swatch};"></span>
						<span>${esc(t.label)}</span>
					</button>`,
					).join("")}
				</div>
				<div class="admin-toggle-list" style="margin-top:12px;">
					<label class="admin-toggle-row">
						<span class="admin-toggle-meta"><strong>Subtle paper grain</strong><span class="small-note">Adds a calm, tactile surface texture.</span></span>
						<span class="admin-switch"><input type="checkbox" data-action="user-pref-toggle" data-pref="showGrainTexture" ${curGrain ? "checked" : ""} /><span class="admin-switch-track"></span></span>
					</label>
					<label class="admin-toggle-row">
						<span class="admin-toggle-meta"><strong>Compact spacing</strong><span class="small-note">Tighter cards and rows for smaller screens.</span></span>
						<span class="admin-switch"><input type="checkbox" data-action="user-pref-toggle" data-pref="compactMode" ${curCompact ? "checked" : ""} /><span class="admin-switch-track"></span></span>
					</label>
					<label class="admin-toggle-row">
						<span class="admin-toggle-meta"><strong>Collapse sidebar</strong><span class="small-note">Keep the left rail compact by default.</span></span>
						<span class="admin-switch"><input type="checkbox" data-action="user-pref-toggle" data-pref="sidebarCollapsed" ${state.sidebarCollapsed ? "checked" : ""} /><span class="admin-switch-track"></span></span>
					</label>
				</div>
			</section>

			<section class="surface admin-panel admin-form">
				<h3>${icon("tune")} Practice Preferences</h3>
				<label>Default quiz difficulty</label>
				<select class="admin-select" data-action="user-pref-select" data-pref="defaultDifficulty">
					${["all", "warm-up", "stretch", "challenge"].map((d) => `<option value="${d}" ${curDiff === d ? "selected" : ""}>${d === "all" ? "All levels" : d.charAt(0).toUpperCase() + d.slice(1)}</option>`).join("")}
				</select>
				<div class="admin-toggle-list" style="margin-top:12px;">
					<label class="admin-toggle-row">
						<span class="admin-toggle-meta"><strong>Shuffle answer choices</strong><span class="small-note">Randomize quiz button order each time.</span></span>
						<span class="admin-switch"><input type="checkbox" data-action="user-pref-toggle" data-pref="shuffleChoices" ${curShuffle ? "checked" : ""} /><span class="admin-switch-track"></span></span>
					</label>
					<label class="admin-toggle-row">
						<span class="admin-toggle-meta"><strong>Auto-expand first trick</strong><span class="small-note">Open the first lesson automatically.</span></span>
						<span class="admin-switch"><input type="checkbox" data-action="user-pref-toggle" data-pref="autoExpandFirstTrick" ${curAutoExpand ? "checked" : ""} /><span class="admin-switch-track"></span></span>
					</label>
					<label class="admin-toggle-row">
						<span class="admin-toggle-meta"><strong>Show 10-min routine by default</strong><span class="small-note">Keep the study rhythm expanded on Home.</span></span>
						<span class="admin-switch"><input type="checkbox" data-action="user-pref-toggle" data-pref="showRoutineByDefault" ${curRoutine ? "checked" : ""} /><span class="admin-switch-track"></span></span>
					</label>
				</div>
			</section>

			<section class="surface admin-panel admin-form">
				<h3>${icon("save")} Local Data &amp; Tour</h3>
				<p class="small-note">Your settings and guest streaks are saved right in this browser.</p>
				<div class="admin-head-actions" style="flex-wrap:wrap;margin-top:10px;">
					<button type="button" class="outline-button btn-press" data-action="start-tour">${icon("help")} Replay guided tour</button>
					${
						state.confirmClearLocal
							? `<button type="button" class="outline-button btn-press admin-btn-sm danger" data-action="confirm-clear-local">Confirm clear</button><button type="button" class="outline-button btn-press admin-btn-sm" data-action="cancel-clear-local">Cancel</button>`
							: `<button type="button" class="outline-button btn-press" data-action="ask-clear-local">${icon("delete_sweep")} Clear local history</button>`
					}
				</div>
			</section>
		</div>
	</section>`;
}

function learnView() {
	const subject = currentSubject();
	if (!subject) return `<div class="error">Subject not found.</div>`;

	const subList = orderedSubjects();
	const tricks = subject.tricks;
	const prog = effectiveProgress();
	const masteredIds = new Set(Array.isArray(prog.masteredTricks) ? prog.masteredTricks : []);
	const masteredHere = tricks.filter((t) => masteredIds.has(t.id)).length;
	const progressPct = tricks.length > 0 ? Math.round((masteredHere / tricks.length) * 100) : 0;
	const firstTrick = tricks[0];

	return `<div class="learn-grid">
	<section>
	<div class="section-head">
		<div><p class="section-kicker">${icon("♙")} ${esc(subject.kicker)}</p><h1 class="display">Pick a move.<br><span class="accent">Make it yours.</span></h1><p class="section-copy">${esc(subject.copy)}</p></div>
		<label class="select-wrap">${icon("+-")}<select data-action="subject" aria-label="Choose learning section">
			${subList.map((s) => `<option value="${esc(s.id)}" ${subject.id === s.id ? "selected" : ""}>${esc(s.label)}</option>`).join("")}
		</select></label>
	</div>
	<div class="tricks-list"><div class="list-meta"><span>Choose your trick</span><span class="mono">${tricks.length} trick${tricks.length === 1 ? "" : "s"}</span></div>${tricks.length ? tricks.map(trickRow).join("") : `<div class="surface admin-panel"><p class="small-note">No tricks in this topic yet. Admins can add tricks from the Admin Console.</p></div>`}</div>
	<div class="surface visual-card"><p class="section-kicker">See the shape of it</p><h2 class="display">${subject.id === "subtraction" ? "A difference can change outfits." : subject.id === "multiplication" ? "Products hide clean patterns." : subject.id === "addition" ? "A sum can change outfits." : `${esc(subject.label)} made friendly.`}</h2><p>${subject.id === "multiplication" ? "Breaking digits apart lets your brain skip long vertical tables." : subject.id === "addition" || subject.id === "subtraction" ? "Horizontal is familiar. Stacking lines up place values so your eyes do less work." : "Break complex problems into calm, visual steps you can hold in your head."}</p>${equationStack(false, subject.id)}</div>
	</section>
	<div class="side-stack">${hintHelper()}${
		siteSettings.enableMasteryBadges !== false
			? `<div class="surface next-win"><div class="next-top"><span class="next-icon">${icon("☷")}</span><div><p class="next-title">Your next tiny win</p><p class="next-sub">${masteredHere} of ${tricks.length} mastered ${state.user ? "(cloud + local)" : siteSettings.enableLocalStorage !== false ? "(saved locally)" : ""}</p></div></div><div class="next-progress"><div class="progress"><span style="width:${progressPct}%"></span></div><span>${progressPct}%</span></div><button class="continue" data-action="continue">Continue ${esc(firstTrick ? firstTrick.title.toLowerCase() : "practice")} ${icon("↗")}</button></div>`
			: ""
	}</div>
</div>`;
}

function streakWidget() {
	if (siteSettings.showStreakWidget === false) return "";
	const prog = effectiveProgress();
	const total = prog.totalAttempts || 0;
	const correct = prog.totalCorrect || 0;
	const streak = prog.streak || 0;
	const dailyGoal = Number(siteSettings.dailyGoal || 5);
	const dailyDone = state.localProgress.dailyCorrect || 0;
	const pct = dailyGoal > 0 ? Math.min(100, Math.round((dailyDone / dailyGoal) * 100)) : 0;
	const sourceLabel = state.user ? "Cloud + local" : siteSettings.enableLocalStorage !== false ? "Saved locally" : "This session";
	return `<div class="streak">
		<span class="accent">${icon("emoji_events")}</span>
		<p class="streak-title">${streak > 0 ? `${streak} in a row` : "Tiny streak"}</p>
		<p class="streak-copy">${total > 0 ? `${correct}/${total} right · Today ${dailyDone}/${dailyGoal}` : `Daily goal: ${dailyGoal} right · ${sourceLabel}`}</p>
		<div class="progress" style="margin-top:12px"><span style="width:${Math.max(total > 0 ? 10 : 6, pct)}%"></span></div>
	</div>`;
}

function tourSteps() {
	if (state.screen === "landing") {
		const steps = [
			{
				selector: ".subject-pills",
				title: "Pick your math topic",
				text: "Choose Addition, Subtraction, Multiplication, or any new topic added by your admin to jump straight into lessons.",
			},
			{
				selector: '[data-action="routine"]',
				title: "Follow the 10-min routine",
				text: "Toggle a gentle study rhythm so short daily practice sessions stay calm and effective.",
			},
			{
				selector: ".landing-nav-actions",
				title: "Local saving & Google Sync",
				text: "Your streaks save locally on this device automatically. Sign in with Google anytime to back them up to the cloud.",
			},
		];
		return steps;
	}
	const steps = [
		{
			selector: ".select-wrap",
			title: "Switch topics anytime",
			text: "Jump between Addition, Subtraction, Multiplication, and custom admin topics from this dropdown.",
		},
		{
			selector: ".tricks-list",
			title: "Expand any trick",
			text: "Open a trick to read the formula, step-by-step guide, watch an embedded video walkthrough, and answer quick quizzes.",
		},
		{
			selector: ".side-nav",
			title: "Learn, Puzzles & History",
			text: "Practice tricks one by one, spin up fresh random puzzles, or review your local & cloud learning history.",
		},
		{
			selector: ".side-stack",
			title: "Hints & mastery progress",
			text: "Grab gentle nudges without spoiling the answer and track your progress toward mastering every shortcut.",
		},
	];
	return steps.filter((step) => app.querySelector(step.selector));
}

function renderTourOverlay() {
	if (!state.tourActive) return "";
	const steps = tourSteps();
	if (!steps.length) return "";
	const idx = Math.max(0, Math.min(steps.length - 1, state.tourStep));
	const step = steps[idx];
	const isLast = idx === steps.length - 1;
	return `<div class="tour-backdrop" data-action="close-tour-backdrop">
		<div class="surface tour-card" role="dialog" aria-modal="true" aria-label="Quick tour">
			<div class="tour-head">
				<span class="tag">Step ${idx + 1} of ${steps.length}</span>
				<button class="tour-skip" data-action="end-tour" aria-label="Skip tour">Skip</button>
			</div>
			<h3>${esc(step.title)}</h3>
			<p>${esc(step.text)}</p>
			<div class="tour-footer">
				<div class="tour-dots">${steps.map((_, i) => `<span class="tour-dot ${i === idx ? "active" : ""}"></span>`).join("")}</div>
				<div class="tour-actions">
					${idx > 0 ? `<button class="outline-button admin-btn-sm" data-action="tour-prev">Back</button>` : ""}
					<button class="primary-button admin-btn-sm" data-action="${isLast ? "end-tour" : "tour-next"}">${isLast ? "Got it" : "Next"}</button>
				</div>
			</div>
		</div>
	</div>`;
}

function applyTourHighlight() {
	app.querySelectorAll(".tour-highlight").forEach((el) => el.classList.remove("tour-highlight"));
	if (!state.tourActive) return;
	const steps = tourSteps();
	const step = steps[Math.max(0, Math.min(steps.length - 1, state.tourStep))];
	if (!step) return;
	const target = app.querySelector(step.selector);
	if (!target) return;
	target.classList.add("tour-highlight");
	try {
		target.scrollIntoView({ behavior: "smooth", block: "center" });
	} catch {
		// Ignore scroll errors.
	}
}

function workspaceView() {
	const showPuzzle = siteSettings.enablePuzzleRoom !== false;
	const showHistory = siteSettings.enableHistoryTab !== false;
	const currentView = state.view === "puzzles" && !showPuzzle ? "learn" : state.view === "history" && !showHistory ? "learn" : state.view;
	const githubHref = siteSettings.githubUrl && /^https?:\/\//i.test(siteSettings.githubUrl) ? siteSettings.githubUrl : "";

	return `<div class="workspace">
	<aside class="sidebar ${state.sidebarCollapsed ? "is-collapsed" : ""}">${brand(true)}<p class="side-label">Your practice</p><nav class="side-nav" aria-label="Practice views">
	<button class="${currentView === "learn" ? "active" : ""}" data-action="learn">${icon("=")}<span class="side-nav-label">Learn tricks</span>${currentView === "learn" ? '<span class="count"></span>' : ""}</button>
	${showPuzzle ? `<button class="${currentView === "puzzles" ? "active" : ""}" data-action="puzzles">${icon("◇")}<span class="side-nav-label">Puzzles</span></button>` : ""}
	${showHistory ? `<button class="${currentView === "history" ? "active" : ""}" data-action="history">${icon("history")}<span class="side-nav-label">History</span></button>` : ""}
	<button class="${currentView === "settings" ? "active" : ""}" data-action="settings">${icon("settings")}<span class="side-nav-label">Settings</span></button>
	</nav>${streakWidget()}<button class="sidebar-info-button" data-action="start-tour">${icon("help")}<span>Tour</span></button><button class="sidebar-info-button" data-action="open-info">${icon("info")}<span>About</span></button></aside>
	<div class="workspace-main">
	<header class="topbar">
		<div class="desktop-heading"><p class="top-kicker">A good day to try</p><p class="top-title">${currentView === "puzzles" ? "Your puzzle room" : currentView === "history" ? "Your practice history" : currentView === "settings" ? "Your settings" : "Your learning nook"}</p></div>
		<div class="top-actions">${authControl()}<a class="home-button" href="${homeHref()}" data-action="exit">Home</a></div>
	</header>
	<main class="workspace-content">
	${siteSettings.maintenanceMode && state.isAdmin ? `<div class="announcement-bar tone-warning workspace-announcement" role="status">${icon("construction")}<span>Maintenance mode is ON — only admins can browse right now.</span></div>` : ""}
	${announcementBar("workspace-announcement")}
	${currentView === "puzzles" ? puzzleRoom() : currentView === "history" ? historyView() : currentView === "settings" ? userSettingsView() : learnView()}
	<footer class="workspace-footer"><span>${icon("✦")} ${esc(siteSettings.footerText || "Made for curious minds")}</span><span class="mono">practice / pause / repeat</span></footer>
	</main>
	</div>
</div>${
		state.infoOpen
			? `<div class="info-overlay" data-info-overlay><section class="info-card" role="dialog" aria-modal="true" aria-labelledby="info-title" aria-describedby="info-description"><button class="info-close" data-action="close-info" aria-label="Close information">&times;</button><div class="info-card-mark" aria-hidden="true">${icon("info")}</div><h2 id="info-title">${esc(siteSettings.siteTitle || "Math Trick Ninza")}</h2><p id="info-description">${esc(siteSettings.heroSubtitle || "Discover fast mental calculation tricks. Save locally or sign in with Google to sync streaks across devices.")}</p>${siteSettings.supportEmail ? `<p class="small-note" style="margin-bottom:12px;">Support: <a href="mailto:${esc(siteSettings.supportEmail)}">${esc(siteSettings.supportEmail)}</a></p>` : ""}${githubHref ? `<a class="info-github-link" href="${esc(githubHref)}" target="_blank" rel="noopener noreferrer" aria-label="Visit on GitHub"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.1c-3.1.67-3.75-1.32-3.75-1.32-.5-1.28-1.24-1.62-1.24-1.62-1.01-.69.08-.68.08-.68 1.12.08 1.71 1.15 1.71 1.15 1 .1.77 2.17 3.18 1.66.1-.72.39-1.21.7-1.49-2.48-.28-5.09-1.24-5.09-5.52 0-1.22.44-2.22 1.15-3-.11-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.12-1.45 3.05-1.15 3.05-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.29-2.61 5.24-5.1 5.51.4.35.75 1.02.75 2.06v3.05c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z"/></svg><span>View on GitHub</span></a>` : ""}</section></div>`
			: ""
	}`;
}

function render() {
	const previousContent = app.querySelector(".workspace-content");
	const previousScrollTop = previousContent?.scrollTop;
	const revealTrick = state.revealTrick;
	const toastMarkup = state.toast ? `<div class="toast-banner toast-${esc(state.toast.type)}" role="status">${esc(state.toast.message)}</div>` : "";
	const prefs = loadUserPrefs();
	const showGrain = prefs.showGrainTexture !== undefined ? Boolean(prefs.showGrainTexture) : siteSettings.showGrainTexture !== false;
	const grainClass = showGrain ? "grain" : "";
	const inMaintenanceForUser = siteSettings.maintenanceMode && !state.isAdmin;

	app.innerHTML = `<div class="${grainClass} app-shell ${demoModeBar() ? "has-demo-bar" : ""}">${demoModeBar()}${inMaintenanceForUser ? maintenanceView() : state.screen === "landing" ? landingView() : workspaceView()}${renderTourOverlay()}${toastMarkup}</div>`;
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
	applyTourHighlight();
	renderMath(app);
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
	renderMath(detail);
}

async function fetchAttemptsIfNeeded(force = false) {
	if (!state.user || (state.attemptsLoaded && !force)) return;
	state.attemptsLoading = true;
	render();
	try {
		state.attempts = await loadUserAttempts(state.user.uid, 30);
		state.attemptsLoaded = true;
	} catch {
		showToast("Could not load cloud history right now — showing local history.", "error");
	} finally {
		state.attemptsLoading = false;
		render();
	}
}

function endTour() {
	state.tourActive = false;
	state.tourStep = 0;
	safeSetStorage(TUTORIAL_KEY, "1");
	render();
}

app.addEventListener("click", async (event) => {
	if (event.target.matches("[data-info-overlay]")) {
		state.infoOpen = false;
		render();
		app.querySelector('[data-action="open-info"]')?.focus();
		return;
	}
	if (event.target.matches('[data-action="close-tour-backdrop"]')) {
		endTour();
		return;
	}
	const target = event.target.closest("[data-action]");
	if (!target) return;
	const action = target.dataset.action;

	if (action === "back-to-admin") {
		safeSetStorage(VIEW_MODE_KEY, "admin");
		navigateToPage("admin.html");
		return;
	}
	if (action === "start-tour") {
		state.tourActive = true;
		state.tourStep = 0;
		render();
		return;
	}
	if (action === "tour-next") {
		state.tourStep += 1;
		render();
		return;
	}
	if (action === "tour-prev") {
		state.tourStep = Math.max(0, state.tourStep - 1);
		render();
		return;
	}
	if (action === "end-tour") {
		endTour();
		return;
	}
	if (action === "ask-clear-local") {
		state.confirmClearLocal = true;
		render();
		return;
	}
	if (action === "cancel-clear-local") {
		state.confirmClearLocal = false;
		render();
		return;
	}
	if (action === "confirm-clear-local") {
		clearLocalProgress();
		return;
	}
	if (action === "sign-in") {
		state.authBusy = true;
		render();
		try {
			await signInWithGoogle();
			showToast("Signed in with Google! Your streaks are now synced.", "ok");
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
			safeRemoveStorage(VIEW_MODE_KEY);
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
		const targetHref = target.getAttribute("href") || subjectHref("addition");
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
			navigateToPage(homeHref());
			return;
		}
		state.screen = "landing";
		render();
		window.scrollTo(0, 0);
	} else if (action === "expand") {
		const isClosing = state.expanded === target.dataset.trick;
		state.expanded = isClosing ? null : target.dataset.trick;
		state.userCollapsedAll = isClosing;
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
		if (siteSettings.allowGuestPractice === false && !state.user) {
			showToast("Please sign in with Google to answer quiz questions.", "error");
			return;
		}
		const questionId = target.dataset.question;
		if (state.answers[questionId] !== undefined) return;
		const choice = target.dataset.choice;
		state.answers[questionId] = choice;
		const item =
			state.view === "puzzles"
				? state.puzzleQuestion
				: questionsForTrick(state.activeTrick).find((questionItem) => questionItem.id === questionId);

		// Always save locally immediately (when enabled).
		if (item) {
			const trick = trickById(item.trickId);
			const isCorrect = choice === item.answer;
			const today = new Date().toISOString().slice(0, 10);
			const lp = state.localProgress;
			lp.totalAttempts = (lp.totalAttempts || 0) + 1;
			if (isCorrect) lp.totalCorrect = (lp.totalCorrect || 0) + 1;
			lp.streak = isCorrect ? (lp.streak || 0) + 1 : 0;
			lp.bestStreak = Math.max(lp.bestStreak || 0, lp.streak);
			if (lp.dailyDate !== today) {
				lp.dailyDate = today;
				lp.dailyCorrect = 0;
			}
			if (isCorrect) lp.dailyCorrect = (lp.dailyCorrect || 0) + 1;
			if (isCorrect && item.trickId && !lp.masteredTricks.includes(item.trickId)) {
				lp.masteredTricks.push(item.trickId);
			}
			lp.answers[questionId] = choice;
			lp.recentAttempts = [
				{
					questionId: item.id,
					trickId: item.trickId,
					subjectId: trick?.subjectId || state.subject || "addition",
					equation: item.equation,
					selectedChoice: choice,
					isCorrect,
					isGenerated: state.view === "puzzles",
					createdAt: new Date().toISOString(),
				},
				...(lp.recentAttempts || []),
			].slice(0, 50);
			saveLocalProgress();
		}

		const quiz = target.closest(".quiz-card");
		if (quiz && item) {
			const parent = quiz.parentElement;
			quiz.outerHTML = quizCard(item, state.view === "puzzles" ? "Another random puzzle" : "Another question", state.view === "puzzles");
			if (parent) renderMath(parent);
		} else {
			render();
		}

		const streakEl = app.querySelector(".streak");
		if (streakEl) streakEl.outerHTML = streakWidget();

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
					const nextStreak = app.querySelector(".streak");
					if (nextStreak) nextStreak.outerHTML = streakWidget();
				}
			} catch (err) {
				console.warn("Could not sync practice attempt to cloud:", err?.message || err);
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
		if (nextQuestion) {
			delete state.answers[nextQuestion.id];
			delete state.shuffledChoiceCache[nextQuestion.id];
		}
		if (quiz && nextQuestion) {
			const parent = quiz.parentElement;
			quiz.outerHTML = quizCard(nextQuestion);
			if (parent) renderMath(parent);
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
	} else if (action === "settings") {
		state.screen = "workspace";
		state.view = "settings";
		render();
		window.scrollTo({ top: 0, behavior: "smooth" });
	} else if (action === "set-ui-style") {
		switchUiStyle(target.dataset.style);
	} else if (action === "set-user-theme") {
		const prefs = loadUserPrefs();
		prefs.themePreset = target.dataset.theme;
		saveUserPrefs(prefs);
		applySiteThemeAndBehavior();
		showToast("Theme updated.", "ok");
		render();
	} else if (action === "reset-user-prefs") {
		safeRemoveStorage(USER_PREFS_KEY);
		state.shuffledChoiceCache = {};
		applySiteThemeAndBehavior();
		showToast("Preferences reset to defaults.", "ok");
		render();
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
				renderMath(hintBody);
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
	}
});

app.addEventListener("keydown", (event) => {
	if (event.key === "Escape") {
		if (state.tourActive) {
			endTour();
			return;
		}
		if (state.infoOpen) {
			state.infoOpen = false;
			render();
			app.querySelector('[data-action="open-info"]')?.focus();
		}
	}
});

app.addEventListener("change", (event) => {
	if (event.target.matches('[data-action="subject"]')) {
		const nextSubject = event.target.value;
		navigateToPage(subjectHref(nextSubject));
		return;
	}
	if (event.target.matches('[data-action="user-pref-toggle"]')) {
		const key = event.target.dataset.pref;
		const prefs = loadUserPrefs();
		prefs[key] = Boolean(event.target.checked);
		if (key === "sidebarCollapsed") state.sidebarCollapsed = prefs[key];
		if (key === "showRoutineByDefault") state.routine = prefs[key];
		if (key === "shuffleChoices") state.shuffledChoiceCache = {};
		saveUserPrefs(prefs);
		applySiteThemeAndBehavior();
		render();
		return;
	}
	if (event.target.matches('[data-action="user-pref-select"]')) {
		const key = event.target.dataset.pref;
		const prefs = loadUserPrefs();
		prefs[key] = event.target.value;
		saveUserPrefs(prefs);
		render();
	}
});

// Boot: show initial UI promptly, sync Firestore catalog, and listen to Google Auth.
injectStructuredData();
const remainingLoadingTime = Math.max(0, minimumLoadingTime - (performance.now() - appLoadingStartedAt));
window.setTimeout(() => {
	if (state.redirectingToAdmin) return;
	// Auto-launch starting tutorial once for first-time learners.
	if (
		siteSettings.enableTutorial !== false &&
		!safeGetStorage(TUTORIAL_KEY) &&
		!(safeGetStorage(VIEW_MODE_KEY) === "admin" && pageName === "home" && !hasDemoParam)
	) {
		state.tourActive = true;
		state.tourStep = 0;
	}
	render();
	syncHintRotationTimer();
}, remainingLoadingTime);

loadCatalog()
	.then(({ subjectsList, tricksList, questionsList, siteSettings: nextSettings, source }) => {
		if (state.redirectingToAdmin) return;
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
		safeRemoveStorage(VIEW_MODE_KEY);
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
		// Keep admin session sticky when navigating back home unless explicitly in Demo User Mode.
		if (isAdmin && pageName === "home" && !hasDemoParam && safeGetStorage(VIEW_MODE_KEY) === "admin") {
			state.redirectingToAdmin = true;
			state.tourActive = false;
			window.location.replace("admin.html");
			return;
		}
	} catch (err) {
		console.warn("Profile/admin check failed:", err?.message || err);
	}
	render();
	if (state.view === "history") {
		fetchAttemptsIfNeeded(true);
	}
});
