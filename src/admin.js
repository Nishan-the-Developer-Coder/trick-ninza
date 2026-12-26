import {
	BOOTSTRAPPED_ADMIN_EMAIL,
	DEFAULT_SITE_SETTINGS,
	VALID_TINTS,
	VALID_DIFFICULTIES,
	VALID_DEFAULT_DIFFICULTIES,
	VALID_ANNOUNCEMENT_TONES,
	VALID_THEMES,
	parseVideoSource,
	slugifySubjectId,
} from "./data.js";
import {
	onAuthChange,
	signInWithGoogle,
	signOutUser,
	checkIsAdmin,
	isBootstrappedAdmin,
	ensureUserProfile,
	loadAdminDashboardData,
	seedDefaultContent,
	saveSubject,
	deleteSubject,
	saveTrick,
	deleteTrick,
	saveQuestion,
	deleteQuestion,
	deleteAttempt,
	saveSiteSettings,
	grantAdmin,
	revokeAdmin,
} from "./firebase-app.js";
import {
	renderMath,
	renderMathPreviewHtml,
	renderMathToolbarMarkup,
	renderMathCheatSheetMarkup,
	insertLatexAtCursor,
	hasMathDelimiters,
} from "./katex-helper.js";

const VIEW_MODE_KEY = "trick_ninza_view_mode";
const TUTORIAL_KEY = "trick_ninza_tutorial_seen_v1";
const UI_STYLE_KEY = "trick_ninza_ui_style";

const root = document.getElementById("admin-app");

const state = {
	authReady: false,
	user: null,
	isAdmin: false,
	loading: false,
	busy: false,
	tab: "overview",
	settingsSection: "all",
	data: {
		subjects: [],
		tricks: [],
		questions: [],
		users: [],
		attempts: [],
		admins: [],
		settings: { ...DEFAULT_SITE_SETTINGS },
	},
	trickFilterSubject: "all",
	trickSearch: "",
	questionFilterSubject: "all",
	questionFilterTrick: "all",
	questionFilterDiff: "all",
	questionSearch: "",
	attemptFilterSubject: "all",
	attemptFilterResult: "all",
	toast: null,
	modal: null, // { type: 'trick'|'question'|'subject'|'confirm'|'preview', ... }
};

let toastTimer = null;

function safeSetStorage(key, value) {
	try {
		window.localStorage.setItem(key, value);
	} catch {
		// Ignore storage errors.
	}
}

function safeRemoveStorage(key) {
	try {
		window.localStorage.removeItem(key);
	} catch {
		// Ignore storage errors.
	}
}

function esc(value) {
	return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[ch]);
}

function icon(name) {
	return `<span class="icon material-symbols-rounded" aria-hidden="true">${name}</span>`;
}

function googleMarkSvg() {
	return `<svg class="google-g" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.95H1.29v3.11A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.3 14.29a7.2 7.2 0 0 1 0-4.58V6.6H1.29a12 12 0 0 0 0 10.8l4.01-3.11Z"/><path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4.01 3.11C6.24 6.87 8.88 4.76 12 4.76Z"/></svg>`;
}

function friendlyErrorMessage(err, fallback = "Action failed.") {
	const raw = err instanceof Error ? err.message : String(err || fallback);
	try {
		const parsed = JSON.parse(raw);
		if (parsed && typeof parsed === "object" && parsed.error) {
			const where = parsed.path ? ` (${parsed.operationType || "write"} ${parsed.path})` : "";
			return `${parsed.error}${where}`;
		}
	} catch {
		// Not structured JSON; return plain message.
	}
	return raw || fallback;
}

function showToast(message, type = "info") {
	state.toast = { message, type };
	if (toastTimer) window.clearTimeout(toastTimer);
	render();
	toastTimer = window.setTimeout(() => {
		state.toast = null;
		const el = document.querySelector(".toast-banner");
		if (el) el.remove();
	}, 4600);
}

function formatDate(ts) {
	if (!ts) return "—";
	const d = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function dynamicSubjectIds() {
	const ids = state.data.subjects.map((s) => s.id);
	return ids.length ? ids : ["addition", "subtraction", "multiplication"];
}

function subjectLabel(id) {
	const found = state.data.subjects.find((s) => s.id === id);
	if (found) return found.label;
	if (!id) return "—";
	return id.charAt(0).toUpperCase() + id.slice(1).replace(/[-_]+/g, " ");
}

function trickTitle(id) {
	const found = state.data.tricks.find((t) => t.id === id);
	return found ? found.title : id;
}

function adminUidSet() {
	return new Set(state.data.admins.map((a) => a.uid));
}

function enterDemoUserMode() {
	safeSetStorage(VIEW_MODE_KEY, "demo");
	window.location.href = "index.html?demo=1";
}

function renderVideoPreview(rawUrl, title = "Video preview") {
	const parsed = parseVideoSource(rawUrl);
	if (parsed.type === "none") {
		return `<p class="small-note video-preview-hint">Paste any YouTube, Vimeo, Loom, Google Drive, direct MP4/WebM link, or HTTPS embed URL to preview it here.</p>`;
	}
	if (parsed.type === "video") {
		return `<div class="video-embed-wrap compact-preview">
			<video class="trick-video-el" controls playsinline preload="metadata" src="${esc(parsed.embedUrl)}" aria-label="${esc(title)}"></video>
			<div class="video-meta-row">
				<span class="tag">${esc(parsed.label)}</span>
				<a class="video-source-link" href="${esc(parsed.originalUrl)}" target="_blank" rel="noopener noreferrer">${icon("open_in_new")} Open source</a>
			</div>
		</div>`;
	}
	return `<div class="video-embed-wrap compact-preview">
		<div class="video-embed-frame">
			<iframe src="${esc(parsed.embedUrl)}" title="${esc(title)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
		</div>
		<div class="video-meta-row">
			<span class="tag">${esc(parsed.label)}</span>
			<a class="video-source-link" href="${esc(parsed.originalUrl)}" target="_blank" rel="noopener noreferrer">${icon("open_in_new")} Open video</a>
		</div>
	</div>`;
}

function formatQuizEquation(rawEq) {
	const text = String(rawEq ?? "").trim();
	if (!text) return "";
	if (text.includes("?")) return text;
	const inlineMatch = text.match(/^\$([^$]+)\$$/);
	if (inlineMatch) return `$${inlineMatch[1].trim()} = ?$`;
	return `${text} = ?`;
}

function buildMathPreviewMarkup(rawText, { isMultiline = false, label = "Live preview" } = {}) {
	const { html, errors } = renderMathPreviewHtml(rawText, { isMultiline });
	const errorBanner = errors.length
		? `<div class="katex-error-list" role="alert">
			<strong>${icon("error")} ${errors.length} LaTeX syntax issue${errors.length === 1 ? "" : "s"} found:</strong>
			<ul>${errors.map((e) => `<li><code>${esc(e.expr)}</code> — ${esc(e.message)}</li>`).join("")}</ul>
		</div>`
		: "";
	return `<div class="katex-preview-head"><span>${icon("visibility")} ${esc(label)}</span>${errors.length ? `<span class="katex-status-bad">${errors.length} error${errors.length === 1 ? "" : "s"}</span>` : String(rawText || "").trim() ? `<span class="katex-status-ok">Valid</span>` : ""}</div>
	<div class="katex-preview-content">${html}</div>
	${errorBanner}`;
}

function updateLiveMathPreview(inputId, previewId, isMultiline = false, label = "Live preview") {
	const inputEl = document.getElementById(inputId);
	const previewEl = document.getElementById(previewId);
	if (!inputEl || !previewEl) return;
	previewEl.innerHTML = buildMathPreviewMarkup(inputEl.value, { isMultiline, label });
}

function scheduleMathPreviewsRefresh(attempt = 0) {
	if (!state.modal || (state.modal.type !== "trick" && state.modal.type !== "question")) return;
	if (typeof window.katex?.renderToString === "function") {
		if (state.modal.type === "trick") {
			updateLiveMathPreview("trick-formula-input", "trick-formula-preview", false, "Formula preview");
			updateLiveMathPreview("trick-steps-input", "trick-steps-preview", true, "Steps preview");
		} else if (state.modal.type === "question") {
			updateLiveMathPreview("question-equation-input", "question-equation-preview", false, "Equation preview");
		}
		return;
	}
	if (attempt < 8) {
		window.setTimeout(() => scheduleMathPreviewsRefresh(attempt + 1), 150);
	}
}

async function refreshData() {
	if (!state.user || !state.isAdmin) return;
	state.loading = true;
	render();
	try {
		state.data = await loadAdminDashboardData();
		state.data.settings = { ...DEFAULT_SITE_SETTINGS, ...(state.data.settings || {}) };
	} catch (err) {
		showToast(`Failed to load dashboard: ${friendlyErrorMessage(err)}`, "error");
	} finally {
		state.loading = false;
		render();
	}
}

function exportBackup() {
	const payload = {
		exportedAt: new Date().toISOString(),
		subjects: state.data.subjects.map(({ updatedAt, ...rest }) => rest),
		tricks: state.data.tricks.map(({ updatedAt, ...rest }) => rest),
		questions: state.data.questions.map(({ updatedAt, ...rest }) => rest),
		settings: (({ updatedAt, updatedBy, ...rest }) => rest)(state.data.settings),
	};
	const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `trick-ninza-backup-${new Date().toISOString().slice(0, 10)}.json`;
	document.body.appendChild(a);
	a.click();
	a.remove();
	URL.revokeObjectURL(url);
	showToast("Backup JSON exported.", "ok");
}

function renderGate() {
	if (!state.authReady) {
		return `<div class="app-loading-screen"><p>Checking session...</p></div>`;
	}
	if (!state.user) {
		return `<main class="admin-gate">
			<div class="surface admin-gate-card">
				<div class="brand-mark admin-gate-mark"><img class="brand-mark-icon" src="public/favicon.png" alt="" /></div>
				<p class="section-kicker">${icon("admin_panel_settings")} Admin Console</p>
				<h1 class="display">Trick-Ninza Admin</h1>
				<p class="admin-gate-copy">Sign in with your authorized Google account to manage topics, tricks, videos, quiz questions, learners, and site settings.</p>
				<button class="google-signin-btn google-signin-lg btn-press" data-action="sign-in" ${state.busy ? "disabled" : ""}>${googleMarkSvg()}<span>${state.busy ? "Signing in..." : "Sign in with Google"}</span></button>
				<a class="admin-back-link" href="index.html?demo=1">${icon("arrow_back")} Back to Trick-Ninza</a>
			</div>
		</main>`;
	}
	return `<main class="admin-gate">
		<div class="surface admin-gate-card">
			<div class="coming-icon">${icon("lock")}</div>
			<p class="section-kicker">Access restricted</p>
			<h1 class="display">Not an admin account</h1>
			<p class="admin-gate-copy">Signed in as <strong>${esc(state.user.email)}</strong>, which does not have administrator access to Trick-Ninza.</p>
			<div class="admin-gate-actions">
				<button class="outline-button btn-press" data-action="sign-out">${icon("logout")} Sign out</button>
				<a class="primary-button btn-press" href="index.html">${icon("arrow_back")} Return home</a>
			</div>
		</div>
	</main>`;
}

function renderOverview() {
	const { subjects, tricks, questions, users, attempts, admins } = state.data;
	const totalCorrect = attempts.filter((a) => a.isCorrect).length;
	const accuracy = attempts.length ? Math.round((totalCorrect / attempts.length) * 100) : 0;
	const videoCount = tricks.filter((t) => t.videoUrl).length;
	const isEmpty = subjects.length === 0 || tricks.length === 0;

	const breakdown = dynamicSubjectIds().map((subId) => {
		const tList = tricks.filter((t) => t.subjectId === subId);
		const tIds = new Set(tList.map((t) => t.id));
		const qCount = questions.filter((q) => tIds.has(q.trickId)).length;
		const aCount = attempts.filter((a) => a.subjectId === subId).length;
		return { id: subId, label: subjectLabel(subId), tricks: tList.length, questions: qCount, attempts: aCount };
	});

	return `<div class="admin-section">
		<div class="admin-section-head">
			<div>
				<p class="section-kicker">${icon("dashboard")} Overview</p>
				<h2 class="display">Dashboard</h2>
			</div>
			<div class="admin-head-actions">
				<button class="outline-button btn-press" data-action="demo-mode">${icon("visibility")} Demo User Mode</button>
				<button class="outline-button btn-press" data-action="export-backup">${icon("download")} Export JSON</button>
				<button class="primary-button btn-press" data-action="seed-default" ${state.busy ? "disabled" : ""}>${icon("sync")} ${state.busy ? "Syncing..." : "Seed / Sync Defaults"}</button>
			</div>
		</div>
		${isEmpty ? `<div class="admin-callout">${icon("info")}<div><strong>Firestore catalog is empty.</strong> Click <em>Seed / Sync Defaults</em> to populate all 3 starter subjects, 30 tricks, and 60 quiz questions.</div></div>` : ""}
		<div class="stats-grid">
			<div class="surface stat-card"><p class="stat-label">Topics</p><p class="stat-value">${subjects.length}</p><p class="stat-sub">Customizable subjects</p></div>
			<div class="surface stat-card"><p class="stat-label">Tricks</p><p class="stat-value">${tricks.length}</p><p class="stat-sub">${videoCount} with video</p></div>
			<div class="surface stat-card"><p class="stat-label">Questions</p><p class="stat-value">${questions.length}</p><p class="stat-sub">Quiz bank</p></div>
			<div class="surface stat-card"><p class="stat-label">Learners</p><p class="stat-value">${users.length}</p><p class="stat-sub">${admins.length + 1} admin(s)</p></div>
			<div class="surface stat-card"><p class="stat-label">Attempts</p><p class="stat-value">${attempts.length}</p><p class="stat-sub">Latest 100 loaded</p></div>
			<div class="surface stat-card"><p class="stat-label">Accuracy</p><p class="stat-value">${accuracy}%</p><p class="stat-sub">${totalCorrect} correct</p></div>
		</div>
		<div class="surface admin-panel">
			<h3>Topic breakdown</h3>
			<div class="admin-table-wrap">
				<table class="history-table">
					<thead><tr><th>Topic</th><th>Tricks</th><th>Quiz questions</th><th>Attempts</th><th></th></tr></thead>
					<tbody>
						${breakdown
							.map(
								(b) => `<tr>
								<td><span class="admin-subject-badge ${esc(b.id)}">${esc(b.label)}</span></td>
								<td class="mono"><strong>${b.tricks}</strong></td>
								<td class="mono">${b.questions}</td>
								<td class="mono">${b.attempts}</td>
								<td class="admin-row-actions"><button class="admin-btn-sm" data-action="filter-tricks-subject" data-subject="${esc(b.id)}">Manage tricks</button></td>
							</tr>`,
							)
							.join("")}
					</tbody>
				</table>
			</div>
		</div>
	</div>`;
}

function renderSubjectsTab() {
	const subjects = state.data.subjects;
	return `<div class="admin-section">
		<div class="admin-section-head">
			<div>
				<p class="section-kicker">${icon("category")} Topics &amp; Subjects</p>
				<h2 class="display">Topics (${subjects.length})</h2>
			</div>
			<div class="admin-head-actions">
				<button class="outline-button btn-press" data-action="seed-default" ${state.busy ? "disabled" : ""}>${icon("sync")} Sync defaults</button>
				<button class="primary-button btn-press" data-action="new-subject">${icon("add")} Add topic</button>
			</div>
		</div>
		<div class="admin-cards-grid">
			${
				subjects.length === 0
					? `<div class="surface admin-panel"><p class="small-note">No topics yet. Click <strong>Add topic</strong> or <strong>Sync defaults</strong>.</p></div>`
					: subjects
							.map((s) => {
								const tCount = state.data.tricks.filter((t) => t.subjectId === s.id).length;
								return `<div class="surface admin-subject-card">
								<div class="admin-subject-card-head">
									<span class="admin-subject-badge ${esc(s.id)}">${esc(s.label)}</span>
									<span class="mono small-note">#${esc(s.sortOrder)} · ${tCount} trick${tCount === 1 ? "" : "s"}</span>
								</div>
								<h3>${esc(s.kicker)}</h3>
								<p>${esc(s.copy)}</p>
								<div class="admin-card-actions">
									<button class="outline-button admin-btn-sm" data-action="edit-subject" data-id="${esc(s.id)}">${icon("edit")} Edit</button>
									<button class="admin-btn-sm danger" data-action="confirm-delete-subject" data-id="${esc(s.id)}">${icon("delete")} Delete</button>
								</div>
							</div>`;
							})
							.join("")
			}
		</div>
	</div>`;
}

function renderTricksTab() {
	const search = state.trickSearch.toLowerCase().trim();
	const filtered = state.data.tricks.filter((t) => {
		if (state.trickFilterSubject !== "all" && t.subjectId !== state.trickFilterSubject) return false;
		if (search && !`${t.title} ${t.label} ${t.formula} ${t.id}`.toLowerCase().includes(search)) return false;
		return true;
	});

	return `<div class="admin-section">
		<div class="admin-section-head">
			<div>
				<p class="section-kicker">${icon("menu_book")} Lessons</p>
				<h2 class="display">Tricks (${filtered.length})</h2>
			</div>
			<button class="primary-button btn-press" data-action="new-trick">${icon("add")} Add trick</button>
		</div>
		<div class="surface admin-toolbar">
			<input class="admin-input" type="search" placeholder="Search tricks by title, label, or formula..." value="${esc(state.trickSearch)}" data-filter="trick-search" />
			<select class="admin-select" data-filter="trick-subject">
				<option value="all" ${state.trickFilterSubject === "all" ? "selected" : ""}>All topics</option>
				${dynamicSubjectIds().map((id) => `<option value="${esc(id)}" ${state.trickFilterSubject === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}
			</select>
		</div>
		<div class="surface admin-panel">
			<div class="admin-table-wrap">
				<table class="history-table">
					<thead><tr><th>Trick</th><th>Topic</th><th>Label</th><th>Media</th><th>Order</th><th>Questions</th><th></th></tr></thead>
					<tbody>
						${
							filtered.length === 0
								? `<tr><td colspan="7" class="small-note">No matching tricks.</td></tr>`
								: filtered
										.map((t) => {
											const qCount = state.data.questions.filter((q) => q.trickId === t.id).length;
											return `<tr>
											<td><strong>${esc(t.title)}</strong><br><span class="small-note admin-math-cell">${esc(t.formula)}</span></td>
											<td><span class="admin-subject-badge ${esc(t.subjectId)}">${esc(subjectLabel(t.subjectId))}</span></td>
											<td><span class="tag">${esc(t.label)}</span></td>
											<td>${t.videoUrl ? `<span class="tag video-tag">${icon("play_circle")} Video</span>` : `<span class="small-note">—</span>`}</td>
											<td class="mono">${esc(t.sortOrder)}</td>
											<td class="mono">${qCount}</td>
											<td class="admin-row-actions">
												<button class="admin-btn-sm" data-action="preview-trick" data-id="${esc(t.id)}">${icon("visibility")} Preview</button>
												<button class="admin-btn-sm" data-action="edit-trick" data-id="${esc(t.id)}">${icon("edit")} Edit</button>
												<button class="admin-btn-sm danger" data-action="confirm-delete-trick" data-id="${esc(t.id)}">${icon("delete")}</button>
											</td>
										</tr>`;
										})
										.join("")
						}
					</tbody>
				</table>
			</div>
		</div>
	</div>`;
}

function renderQuestionsTab() {
	const search = state.questionSearch.toLowerCase().trim();
	const trickMap = new Map(state.data.tricks.map((t) => [t.id, t]));
	const filtered = state.data.questions.filter((q) => {
		const trk = trickMap.get(q.trickId);
		if (state.questionFilterSubject !== "all" && trk?.subjectId !== state.questionFilterSubject) return false;
		if (state.questionFilterTrick !== "all" && q.trickId !== state.questionFilterTrick) return false;
		if (state.questionFilterDiff !== "all" && q.difficulty !== state.questionFilterDiff) return false;
		if (search && !`${q.prompt} ${q.equation} ${q.answer} ${q.trickId}`.toLowerCase().includes(search)) return false;
		return true;
	});

	return `<div class="admin-section">
		<div class="admin-section-head">
			<div>
				<p class="section-kicker">${icon("quiz")} Quiz Bank</p>
				<h2 class="display">Questions (${filtered.length})</h2>
			</div>
			<button class="primary-button btn-press" data-action="new-question">${icon("add")} Add question</button>
		</div>
		<div class="surface admin-toolbar">
			<input class="admin-input" type="search" placeholder="Search prompt, equation, or answer..." value="${esc(state.questionSearch)}" data-filter="question-search" />
			<select class="admin-select" data-filter="question-subject">
				<option value="all" ${state.questionFilterSubject === "all" ? "selected" : ""}>All topics</option>
				${dynamicSubjectIds().map((id) => `<option value="${esc(id)}" ${state.questionFilterSubject === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}
			</select>
			<select class="admin-select" data-filter="question-trick">
				<option value="all" ${state.questionFilterTrick === "all" ? "selected" : ""}>All tricks</option>
				${state.data.tricks.map((t) => `<option value="${esc(t.id)}" ${state.questionFilterTrick === t.id ? "selected" : ""}>${esc(t.title)}</option>`).join("")}
			</select>
			<select class="admin-select" data-filter="question-diff">
				<option value="all" ${state.questionFilterDiff === "all" ? "selected" : ""}>All levels</option>
				${VALID_DIFFICULTIES.map((d) => `<option value="${d}" ${state.questionFilterDiff === d ? "selected" : ""}>${d}</option>`).join("")}
			</select>
		</div>
		<div class="surface admin-panel">
			<div class="admin-table-wrap">
				<table class="history-table">
					<thead><tr><th>Question</th><th>Trick</th><th>Answer</th><th>Level</th><th></th></tr></thead>
					<tbody>
						${
							filtered.length === 0
								? `<tr><td colspan="5" class="small-note">No matching questions.</td></tr>`
								: filtered
										.map(
											(q) => `<tr>
											<td><strong>${esc(q.prompt)}</strong><br><span class="small-note admin-math-cell">${esc(q.equation)}</span></td>
											<td>${esc(trickTitle(q.trickId))}</td>
											<td class="admin-math-cell"><strong>${esc(q.answer)}</strong></td>
											<td><span class="tag">${esc(q.difficulty)}</span></td>
											<td class="admin-row-actions">
												<button class="admin-btn-sm" data-action="preview-question" data-id="${esc(q.id)}">${icon("visibility")} Preview</button>
												<button class="admin-btn-sm" data-action="edit-question" data-id="${esc(q.id)}">${icon("edit")} Edit</button>
												<button class="admin-btn-sm danger" data-action="confirm-delete-question" data-id="${esc(q.id)}">${icon("delete")}</button>
											</td>
										</tr>`,
										)
										.join("")
						}
					</tbody>
				</table>
			</div>
		</div>
	</div>`;
}

function renderLearnersTab() {
	const adminsSet = adminUidSet();
	const filteredAttempts = state.data.attempts.filter((a) => {
		if (state.attemptFilterSubject !== "all" && a.subjectId !== state.attemptFilterSubject) return false;
		if (state.attemptFilterResult === "ok" && !a.isCorrect) return false;
		if (state.attemptFilterResult === "miss" && a.isCorrect) return false;
		return true;
	});

	return `<div class="admin-section">
		<div class="admin-section-head">
			<div>
				<p class="section-kicker">${icon("group")} Community</p>
				<h2 class="display">Learners &amp; Attempts</h2>
			</div>
			<button class="outline-button btn-press" data-action="refresh">${icon("refresh")} Refresh</button>
		</div>
		<div class="surface admin-panel">
			<h3>Signed-in Learners (${state.data.users.length})</h3>
			<div class="admin-table-wrap">
				<table class="history-table">
					<thead><tr><th>Learner</th><th>Attempts</th><th>Accuracy</th><th>Streak</th><th>Mastered</th><th>Role</th><th></th></tr></thead>
					<tbody>
						${
							state.data.users.length === 0
								? `<tr><td colspan="7" class="small-note">No learners have signed in yet.</td></tr>`
								: state.data.users
										.map((u) => {
											const acc = u.totalAttempts > 0 ? Math.round((u.totalCorrect / u.totalAttempts) * 100) : 0;
											const isOwnerAdmin = u.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
											const isListedAdmin = adminsSet.has(u.id);
											return `<tr>
											<td><strong>${esc(u.displayName || "Learner")}</strong><br><span class="small-note">${esc(u.email || u.id)}</span></td>
											<td class="mono">${u.totalAttempts || 0}</td>
											<td class="mono">${acc}%</td>
											<td class="mono">${u.streak || 0} <span class="small-note">(best ${u.bestStreak || 0})</span></td>
											<td class="mono">${Array.isArray(u.masteredTricks) ? u.masteredTricks.length : 0}</td>
											<td><span class="result-badge ${isOwnerAdmin || isListedAdmin ? "ok" : ""}">${isOwnerAdmin ? "Owner" : isListedAdmin ? "Admin" : "Learner"}</span></td>
											<td class="admin-row-actions">
												${
													isOwnerAdmin
														? `<span class="small-note">Protected</span>`
														: isListedAdmin
															? `<button class="admin-btn-sm danger" data-action="revoke-admin" data-id="${esc(u.id)}">Revoke admin</button>`
															: u.email
																? `<button class="admin-btn-sm" data-action="promote-admin" data-id="${esc(u.id)}">Make admin</button>`
																: ""
												}
											</td>
										</tr>`;
										})
										.join("")
						}
					</tbody>
				</table>
			</div>
		</div>
		<div class="surface admin-panel" style="margin-top:20px;">
			<div class="admin-inline-head">
				<h3>Recent Practice Attempts (${filteredAttempts.length})</h3>
				<div class="admin-head-actions">
					<select class="admin-select" data-filter="attempt-subject">
						<option value="all" ${state.attemptFilterSubject === "all" ? "selected" : ""}>All topics</option>
						${dynamicSubjectIds().map((id) => `<option value="${esc(id)}" ${state.attemptFilterSubject === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}
					</select>
					<select class="admin-select" data-filter="attempt-result">
						<option value="all" ${state.attemptFilterResult === "all" ? "selected" : ""}>All results</option>
						<option value="ok" ${state.attemptFilterResult === "ok" ? "selected" : ""}>Correct</option>
						<option value="miss" ${state.attemptFilterResult === "miss" ? "selected" : ""}>Retry</option>
					</select>
				</div>
			</div>
			<div class="admin-table-wrap">
				<table class="history-table">
					<thead><tr><th>Equation</th><th>Topic</th><th>Picked</th><th>Result</th><th>When</th><th></th></tr></thead>
					<tbody>
						${
							filteredAttempts.length === 0
								? `<tr><td colspan="6" class="small-note">No practice attempts match the current filter.</td></tr>`
								: filteredAttempts
										.map(
											(a) => `<tr>
											<td class="mono"><strong>${esc(a.equation || a.trickId)}</strong></td>
											<td><span class="admin-subject-badge ${esc(a.subjectId)}">${esc(subjectLabel(a.subjectId))}</span></td>
											<td class="mono">${esc(a.selectedChoice)}</td>
											<td><span class="result-badge ${a.isCorrect ? "ok" : "miss"}">${a.isCorrect ? "Correct" : "Retry"}</span></td>
											<td class="small-note">${esc(formatDate(a.createdAt))}</td>
											<td class="admin-row-actions"><button class="admin-btn-sm danger" data-action="delete-attempt" data-id="${esc(a.id)}">${icon("delete")}</button></td>
										</tr>`,
										)
										.join("")
						}
					</tbody>
				</table>
			</div>
		</div>
	</div>`;
}

function toggleField(name, checked, label, description = "") {
	return `<label class="admin-toggle-row">
		<span class="admin-toggle-meta">
			<strong>${esc(label)}</strong>
			${description ? `<span class="small-note">${esc(description)}</span>` : ""}
		</span>
		<span class="admin-switch">
			<input type="checkbox" name="${esc(name)}" ${checked ? "checked" : ""} />
			<span class="admin-switch-track"></span>
		</span>
	</label>`;
}

const themeMeta = {
	ocean: { label: "Ocean Blue", swatch: "#2984a5" },
	forest: { label: "Forest Mint", swatch: "#2b7a5b" },
	sunset: { label: "Warm Sunset", swatch: "#c86238" },
	lavender: { label: "Soft Lavender", swatch: "#6c56a6" },
	midnight: { label: "Midnight Slate", swatch: "#1e3a5f" },
};

function renderSettingsTab() {
	const s = { ...DEFAULT_SITE_SETTINGS, ...(state.data.settings || {}) };
	const sec = state.settingsSection || "all";
	const show = (id) => sec === "all" || sec === id;
	const sectionPills = [
		{ id: "all", label: "All settings" },
		{ id: "brand", label: "Brand & Copy" },
		{ id: "announcement", label: "Announcement" },
		{ id: "appearance", label: "Appearance" },
		{ id: "features", label: "Features" },
		{ id: "quiz", label: "Quiz & Goals" },
		{ id: "access", label: "Access & Links" },
	];

	return `<div class="admin-section">
		<div class="admin-section-head">
			<div>
				<p class="section-kicker">${icon("settings")} Configuration</p>
				<h2 class="display">Settings &amp; Admins</h2>
			</div>
			<div class="admin-head-actions">
				<button class="outline-button btn-press" type="button" data-action="reset-tour-flag">${icon("help")} Replay my tour</button>
				<button class="outline-button btn-press" type="button" data-action="confirm-reset-settings">${icon("restart_alt")} Reset defaults</button>
			</div>
		</div>

		<div class="admin-subtabs" role="tablist" aria-label="Settings categories">
			${sectionPills
				.map(
					(p) => `<button type="button" class="admin-subtab ${sec === p.id ? "active" : ""}" data-action="settings-section" data-section="${p.id}">${esc(p.label)}</button>`,
				)
				.join("")}
		</div>

		<form id="settings-form" class="admin-settings-stack">
			<div class="admin-settings-grid">
				${
					show("brand")
						? `<section class="surface admin-panel admin-form">
					<h3>${icon("badge")} Brand &amp; Homepage Copy</h3>
					<div class="admin-row-2">
						<div><label>Site title</label><input class="admin-input" name="siteTitle" maxlength="80" value="${esc(s.siteTitle)}" required /></div>
						<div><label>Featured topic</label><select class="admin-select" name="featuredSubject">${dynamicSubjectIds().map((id) => `<option value="${esc(id)}" ${s.featuredSubject === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}</select></div>
					</div>
					<label>Brand tagline</label>
					<input class="admin-input" name="brandTagline" maxlength="140" value="${esc(s.brandTagline)}" />
					<div class="admin-row-2">
						<div><label>Hero eyebrow badge</label><input class="admin-input" name="heroEyebrow" maxlength="120" value="${esc(s.heroEyebrow)}" /></div>
						<div><label>Primary CTA button label</label><input class="admin-input" name="ctaLabel" maxlength="40" value="${esc(s.ctaLabel)}" required /></div>
					</div>
					<label>Hero headline</label>
					<input class="admin-input" name="heroHeadline" maxlength="80" value="${esc(s.heroHeadline)}" required />
					<label>Hero subtitle</label>
					<textarea class="admin-textarea" name="heroSubtitle" maxlength="400" required>${esc(s.heroSubtitle)}</textarea>
					<label>Routine title</label>
					<input class="admin-input" name="routineTitle" maxlength="100" value="${esc(s.routineTitle)}" />
					<label>10-minute routine copy</label>
					<textarea class="admin-textarea" name="routineText" maxlength="300" required>${esc(s.routineText)}</textarea>
					<label>Workspace footer text</label>
					<input class="admin-input" name="footerText" maxlength="120" value="${esc(s.footerText)}" />
				</section>`
						: ""
				}

				${
					show("announcement")
						? `<section class="surface admin-panel admin-form">
					<h3>${icon("campaign")} Announcement Banner</h3>
					<p class="small-note">Leave the banner message blank to hide it from learners.</p>
					<label>Banner message</label>
					<input class="admin-input" name="announcement" maxlength="240" value="${esc(s.announcement)}" placeholder="New: 10 multiplication shortcuts are now live!" />
					<label>Banner tone</label>
					<select class="admin-select" name="announcementTone">
						${VALID_ANNOUNCEMENT_TONES.map((t) => `<option value="${t}" ${s.announcementTone === t ? "selected" : ""}>${t.charAt(0).toUpperCase() + t.slice(1)}</option>`).join("")}
					</select>
					<div class="admin-row-2">
						<div><label>Optional link URL</label><input class="admin-input" type="url" name="announcementLink" maxlength="500" value="${esc(s.announcementLink)}" placeholder="https://..." /></div>
						<div><label>Link label</label><input class="admin-input" name="announcementLinkLabel" maxlength="50" value="${esc(s.announcementLinkLabel)}" placeholder="Learn more" /></div>
					</div>
				</section>`
						: ""
				}

				${
					show("appearance")
						? `<section class="surface admin-panel admin-form">
					<h3>${icon("palette")} Appearance &amp; Layout</h3>
					<label>Interface style (this device)</label>
					<div class="ui-style-grid">
						<button type="button" class="ui-style-card selected" data-action="set-ui-style" data-style="iconic">
							<span class="ui-style-icon">${icon("auto_awesome")}</span>
							<strong>Iconic UI (Classic)</strong>
							<span class="small-note">Signature Trick-Ninza look with warm tactile cards.</span>
						</button>
						<button type="button" class="ui-style-card" data-action="set-ui-style" data-style="material">
							<span class="ui-style-icon">${icon("palette")}</span>
							<strong>Material UI (Expressive)</strong>
							<span class="small-note">Beer CSS Material Design 3 Expressive with dynamic colors &amp; dark mode.</span>
						</button>
					</div>
					<label style="margin-top:12px;">Color theme preset</label>
					<div class="admin-theme-picker">
						${VALID_THEMES.map(
							(id) => `<label class="admin-theme-option ${s.themePreset === id ? "selected" : ""}">
							<input type="radio" name="themePreset" value="${id}" ${s.themePreset === id ? "checked" : ""} />
							<span class="admin-theme-swatch" style="background:${themeMeta[id]?.swatch || "#2984a5"};"></span>
							<span>${esc(themeMeta[id]?.label || id)}</span>
						</label>`,
						).join("")}
					</div>
					<div class="admin-toggle-list">
						${toggleField("showGrainTexture", s.showGrainTexture, "Subtle paper grain texture", "Adds soft texture over backgrounds.")}
						${toggleField("compactMode", s.compactMode, "Compact spacing mode", "Tighter cards and rows for smaller screens.")}
						${toggleField("defaultSidebarCollapsed", s.defaultSidebarCollapsed, "Collapse sidebar by default", "Start learners with a compact icon sidebar.")}
						${toggleField("showWarmupCard", s.showWarmupCard, "Show hero warm-up card", "Display the worked example card on homepage.")}
						${toggleField("showFeatureRow", s.showFeatureRow, "Show homepage feature row", "Display the 3 benefit highlights below the hero.")}
						${toggleField("showRoutineByDefault", s.showRoutineByDefault, "Expand 10-min routine by default", "Show the routine banner automatically on landing.")}
					</div>
				</section>`
						: ""
				}

				${
					show("features")
						? `<section class="surface admin-panel admin-form">
					<h3>${icon("tune")} Learning Features</h3>
					<div class="admin-toggle-list">
						${toggleField("enableTutorial", s.enableTutorial, "Starting guided tour", "Automatically show the spotlight walkthrough to first-time visitors.")}
						${toggleField("enableVideoSection", s.enableVideoSection, "Video section in tricks", "Allow learners to open video embeds inside trick cards.")}
						${toggleField("enablePuzzleRoom", s.enablePuzzleRoom, "Random Puzzle Room", "Show the Puzzles tab in the learner sidebar.")}
						${toggleField("enableHintHelper", s.enableHintHelper, "Need a nudge? hint helper", "Show the hint card beside the tricks list.")}
						${toggleField("enableHistoryTab", s.enableHistoryTab, "Practice History tab", "Let learners review past attempts and accuracy.")}
						${toggleField("enableLocalStorage", s.enableLocalStorage, "Local device storage", "Save streaks and history locally for offline/guest practice.")}
						${toggleField("enableMasteryBadges", s.enableMasteryBadges, "Mastery badges & progress bar", "Show Mastered tags and next-tiny-win percentage.")}
						${toggleField("showStreakWidget", s.showStreakWidget, "Sidebar streak widget", "Display current streak and daily goal in the sidebar.")}
						${toggleField("autoExpandFirstTrick", s.autoExpandFirstTrick, "Auto-expand first trick", "Open the first lesson automatically when a topic loads.")}
					</div>
				</section>`
						: ""
				}

				${
					show("quiz")
						? `<section class="surface admin-panel admin-form">
					<h3>${icon("sports_score")} Quiz &amp; Practice Goals</h3>
					<div class="admin-row-2">
						<div>
							<label>Daily goal (correct answers)</label>
							<input class="admin-input mono" type="number" name="dailyGoal" min="1" max="200" value="${esc(s.dailyGoal)}" />
						</div>
						<div>
							<label>Hint auto-rotation (seconds, 0 = off)</label>
							<input class="admin-input mono" type="number" name="hintRotationSeconds" min="0" max="300" value="${esc(s.hintRotationSeconds)}" />
						</div>
					</div>
					<label>Default quiz difficulty filter</label>
					<select class="admin-select" name="defaultDifficulty">
						${VALID_DEFAULT_DIFFICULTIES.map((d) => `<option value="${d}" ${s.defaultDifficulty === d ? "selected" : ""}>${d === "all" ? "All difficulties" : d}</option>`).join("")}
					</select>
					<div class="admin-toggle-list">
						${toggleField("shuffleChoices", s.shuffleChoices, "Shuffle answer choices", "Randomize multiple-choice button order for every question.")}
					</div>
				</section>`
						: ""
				}

				${
					show("access")
						? `<section class="surface admin-panel admin-form">
					<h3>${icon("shield")} Access, Maintenance &amp; Links</h3>
					<div class="admin-toggle-list">
						${toggleField("allowGuestPractice", s.allowGuestPractice, "Allow guest practice", "When off, learners must sign in with Google before answering quizzes.")}
						${toggleField("allowGoogleSignIn", s.allowGoogleSignIn, "Show Google Sign-In button", "Controls public sign-in buttons (Admin login stays available).")}
						${toggleField("maintenanceMode", s.maintenanceMode, "Maintenance mode", "Show a maintenance notice to non-admin learners.")}
					</div>
					<label>Maintenance message</label>
					<textarea class="admin-textarea" name="maintenanceMessage" maxlength="300">${esc(s.maintenanceMessage)}</textarea>
					<label>GitHub repository URL</label>
					<input class="admin-input" type="url" name="githubUrl" maxlength="500" value="${esc(s.githubUrl)}" placeholder="https://github.com/..." />
					<label>Support email (optional)</label>
					<input class="admin-input" type="email" name="supportEmail" maxlength="254" value="${esc(s.supportEmail)}" placeholder="you@example.com" />
				</section>`
						: ""
				}
			</div>

			<div class="surface admin-save-bar">
				<span class="small-note">${icon("cloud_sync")} Settings sync live to Firestore for all learners.</span>
				<button class="primary-button btn-press" type="submit" ${state.busy ? "disabled" : ""}>${icon("save")} ${state.busy ? "Saving..." : "Save all settings"}</button>
			</div>
		</form>

		<div class="surface admin-panel" style="margin-top:20px;">
			<h3>${icon("admin_panel_settings")} Administrators</h3>
			<p class="small-note">The owner account is bootstrapped in Firestore security rules. Additional admins can be added here by Firebase Auth UID (or promoted from the Learners tab).</p>
			<div class="admin-list">
				<div class="admin-list-item">
					<div><strong>${esc(BOOTSTRAPPED_ADMIN_EMAIL)}</strong><br><span class="small-note">Bootstrapped Owner (immutable)</span></div>
					<span class="result-badge ok">Owner</span>
				</div>
				${state.data.admins
					.map(
						(a) => `<div class="admin-list-item">
						<div><strong>${esc(a.displayName || a.email)}</strong><br><span class="small-note">${esc(a.email)} · ${esc(a.uid)}</span></div>
						<button class="admin-btn-sm danger" data-action="revoke-admin" data-id="${esc(a.uid)}">Remove</button>
					</div>`,
					)
					.join("")}
			</div>
			<form class="admin-form" id="add-admin-form" style="margin-top:18px;">
				<h4>Add admin by UID</h4>
				<div class="admin-row-3">
					<input class="admin-input" name="uid" placeholder="Firebase Auth UID" required />
					<input class="admin-input" name="email" type="email" placeholder="Email address" required />
					<input class="admin-input" name="displayName" placeholder="Display name (optional)" />
				</div>
				<div class="admin-form-actions">
					<button class="outline-button btn-press" type="submit" ${state.busy ? "disabled" : ""}>${icon("person_add")} Add admin</button>
				</div>
			</form>
		</div>
	</div>`;
}

function renderPreviewModal(m) {
	if (m.previewKind === "trick") {
		const trick = m.item;
		const qs = state.data.questions.filter((q) => q.trickId === trick.id);
		const qIdx = m.qIndex || 0;
		const q = qs[qIdx];
		const picked = m.picked;
		const hasPicked = picked !== undefined;
		return `<div class="info-overlay" data-action="close-modal-overlay">
			<section class="surface admin-modal preview-modal" role="dialog" aria-modal="true">
				<button class="info-close" data-action="close-modal" aria-label="Close preview">&times;</button>
				<div class="preview-badge-row">
					<span class="tag">${icon("visibility")} Learner Preview</span>
					<span class="admin-subject-badge ${esc(trick.subjectId)}">${esc(subjectLabel(trick.subjectId))}</span>
					<span class="tag">${esc(trick.duration)}</span>
				</div>
				<h3>${esc(trick.title)}</h3>
				<p class="trick-description">${esc(trick.description)}</p>
				${trick.formula ? `<div class="formula${hasMathDelimiters(trick.formula) ? " katex-formula" : ""}">${esc(trick.formula)}</div>` : ""}
				${
					Array.isArray(trick.steps) && trick.steps.length
						? `<div class="preview-section"><h4>Step-by-step</h4><div class="steps">${trick.steps.map((step, i) => `<div class="step"><span class="step-number">${i + 1}</span><p>${esc(step)}</p></div>`).join("")}</div></div>`
						: ""
				}
				${trick.videoUrl ? `<div class="preview-section"><h4>Video overview</h4>${renderVideoPreview(trick.videoUrl, trick.title)}</div>` : ""}
				<div class="preview-section">
					<h4>Quiz / Puzzle (${qs.length})</h4>
					${
						q
							? `<div class="quiz-card">
							<div class="quiz-meta"><span class="difficulty">${esc(q.difficulty)}</span><span>Question ${qIdx + 1} of ${qs.length}</span></div>
							<p class="quiz-prompt">${esc(q.prompt)}<span class="quiz-equation">${esc(formatQuizEquation(q.equation))}</span></p>
							<div class="choices">${(q.choices || [])
								.map((c) => {
									const cls = hasPicked ? `${c === q.answer ? "correct" : c === picked ? "wrong" : ""} ${c === picked ? "selected" : ""}`.trim() : "";
									return `<button type="button" class="choice ${cls}" data-action="preview-answer" data-choice="${esc(c)}" ${hasPicked ? "disabled" : ""}>${esc(c)}</button>`;
								})
								.join("")}</div>
							${hasPicked ? `<p class="feedback">${picked === q.answer ? icon("check") + ` Nice. ${esc(q.explanation || "")}` : icon("refresh") + ` Almost. Correct answer is ${esc(q.answer)}. ${esc(q.explanation || "")}`}</p>` : ""}
							<div class="preview-quiz-controls">
								${hasPicked ? `<button type="button" class="another" data-action="preview-reset">${icon("refresh")} Try again</button>` : ""}
								${qs.length > 1 ? `<button type="button" class="another" data-action="preview-next-q">${icon("arrow_forward")} Next question</button>` : ""}
							</div>
						</div>`
							: `<p class="small-note">No quiz questions attached to this trick yet.</p>`
					}
				</div>
				<div class="admin-form-actions">
					<button type="button" class="outline-button" data-action="demo-mode">${icon("visibility")} Open full Demo Mode</button>
					<button type="button" class="primary-button" data-action="close-modal">Done</button>
				</div>
			</section>
		</div>`;
	}

	const q = m.item;
	const picked = m.picked;
	const hasPicked = picked !== undefined;
	return `<div class="info-overlay" data-action="close-modal-overlay">
		<section class="surface admin-modal preview-modal" role="dialog" aria-modal="true">
			<button class="info-close" data-action="close-modal" aria-label="Close preview">&times;</button>
			<div class="preview-badge-row">
				<span class="tag">${icon("visibility")} Quiz Preview</span>
				<span class="tag">${esc(trickTitle(q.trickId))}</span>
			</div>
			<h3>How learners see this question</h3>
			<div class="quiz-card">
				<div class="quiz-meta"><span class="difficulty">${esc(q.difficulty)}</span><span>Try it without writing first</span></div>
				<p class="quiz-prompt">${esc(q.prompt)}<span class="quiz-equation">${esc(formatQuizEquation(q.equation))}</span></p>
				<div class="choices">${(q.choices || [])
					.map((c) => {
						const cls = hasPicked ? `${c === q.answer ? "correct" : c === picked ? "wrong" : ""} ${c === picked ? "selected" : ""}`.trim() : "";
						return `<button type="button" class="choice ${cls}" data-action="preview-answer" data-choice="${esc(c)}" ${hasPicked ? "disabled" : ""}>${esc(c)}</button>`;
					})
					.join("")}</div>
				${hasPicked ? `<p class="feedback">${picked === q.answer ? icon("check") + ` Nice. ${esc(q.explanation || "")}` : icon("refresh") + ` Almost. Correct answer is ${esc(q.answer)}. ${esc(q.explanation || "")}`}</p>` : ""}
				${hasPicked ? `<button type="button" class="another" data-action="preview-reset">${icon("refresh")} Reset preview</button>` : ""}
			</div>
			<div class="admin-form-actions">
				<button type="button" class="primary-button" data-action="close-modal">Done</button>
			</div>
		</section>
	</div>`;
}

function renderModal() {
	if (!state.modal) return "";
	const m = state.modal;

	if (m.type === "preview") {
		return renderPreviewModal(m);
	}

	if (m.type === "subject") {
		const isEdit = Boolean(m.isEdit);
		const s = m.item || { id: "", label: "", kicker: "", copy: "", sortOrder: state.data.subjects.length + 1 };
		return `<div class="info-overlay" data-action="close-modal-overlay">
			<section class="surface admin-modal" role="dialog" aria-modal="true">
				<button class="info-close" data-action="close-modal" aria-label="Close">&times;</button>
				<h3>${isEdit ? `Edit topic: ${esc(s.label)}` : "Add new topic / subject"}</h3>
				<form class="admin-form" id="subject-form">
					<input type="hidden" name="isEdit" value="${isEdit ? "1" : "0"}" />
					${
						isEdit
							? `<input type="hidden" name="id" value="${esc(s.id)}" />`
							: `<label>Topic ID <span class="small-note">(letters, numbers, hyphens — auto-filled from label)</span></label>
							<input class="admin-input mono" name="id" id="subject-id-input" maxlength="128" pattern="[a-zA-Z0-9_\\-]+" value="${esc(s.id)}" placeholder="division" required />`
					}
					<div class="admin-row-2">
						<div><label>Display label</label><input class="admin-input" name="label" id="subject-label-input" maxlength="80" value="${esc(s.label)}" placeholder="Division" required /></div>
						<div><label>Sort order</label><input class="admin-input" name="sortOrder" type="number" min="0" max="1000" value="${esc(s.sortOrder)}" required /></div>
					</div>
					<label>Kicker heading</label>
					<input class="admin-input" name="kicker" maxlength="120" value="${esc(s.kicker)}" placeholder="Division foundations" required />
					<label>Description</label>
					<textarea class="admin-textarea" name="copy" maxlength="500" placeholder="Short friendly description shown to learners." required>${esc(s.copy)}</textarea>
					<div class="admin-form-actions">
						<button type="button" class="outline-button" data-action="close-modal">Cancel</button>
						<button type="submit" class="primary-button" ${state.busy ? "disabled" : ""}>${isEdit ? "Save topic" : "Create topic"}</button>
					</div>
				</form>
			</section>
		</div>`;
	}

	if (m.type === "trick") {
		const subjectsList = dynamicSubjectIds();
		const defaultSub = subjectsList.includes("multiplication") ? "multiplication" : subjectsList[0] || "addition";
		const t = m.item || {
			subjectId: defaultSub,
			title: "",
			label: "",
			duration: "4 min",
			tint: "saffron",
			description: "",
			formula: "",
			videoUrl: "",
			steps: [],
			sortOrder: state.data.tricks.length + 1,
		};
		const isEdit = Boolean(m.item?.id);
		return `<div class="info-overlay" data-action="close-modal-overlay">
			<section class="surface admin-modal" role="dialog" aria-modal="true">
				<button class="info-close" data-action="close-modal" aria-label="Close">&times;</button>
				<h3>${isEdit ? "Edit trick" : "Add new trick"}</h3>
				<form class="admin-form" id="trick-form">
					<input type="hidden" name="existingId" value="${esc(isEdit ? t.id : "")}" />
					<div class="admin-row-2">
						<div>
							<label>Topic / Subject</label>
							<select class="admin-select" name="subjectId">
								${subjectsList.map((id) => `<option value="${esc(id)}" ${t.subjectId === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}
							</select>
						</div>
						<div><label>Sort order</label><input class="admin-input" name="sortOrder" type="number" min="0" max="1000" value="${esc(t.sortOrder)}" required /></div>
					</div>
					<label>Title</label>
					<input class="admin-input" name="title" maxlength="120" value="${esc(t.title)}" required />
					<div class="admin-row-3">
						<div><label>Badge label</label><input class="admin-input" name="label" maxlength="60" value="${esc(t.label)}" placeholder="Friendly pairs" /></div>
						<div><label>Duration</label><input class="admin-input" name="duration" maxlength="40" value="${esc(t.duration)}" placeholder="4 min" /></div>
						<div>
							<label>Tint</label>
							<select class="admin-select" name="tint">
								${VALID_TINTS.map((tint) => `<option value="${tint}" ${t.tint === tint ? "selected" : ""}>${tint}</option>`).join("")}
							</select>
						</div>
					</div>
					<label>Description</label>
					<textarea class="admin-textarea" name="description" maxlength="1000" required>${esc(t.description)}</textarea>
					<label>Worked formula / example <span class="small-note">(supports LaTeX: <code>$$...$$</code> display or <code>$...$</code> inline)</span></label>
					${renderMathToolbarMarkup("trick-formula-input")}
					<input class="admin-input mono" id="trick-formula-input" name="formula" maxlength="300" value="${esc(t.formula)}" placeholder="$$35 \\times 11 = 385$$" />
					<div class="katex-live-preview" id="trick-formula-preview">${buildMathPreviewMarkup(t.formula, { isMultiline: false, label: "Formula preview" })}</div>
					<label>Video URL <span class="small-note">(any source, optional — YouTube, Vimeo, Loom, Drive, MP4/WebM, or embed link)</span></label>
					<input class="admin-input" type="url" name="videoUrl" id="trick-video-url-input" maxlength="1000" value="${esc(t.videoUrl || "")}" placeholder="https://www.youtube.com/watch?v=..." />
					<div id="trick-video-live-preview">${renderVideoPreview(t.videoUrl || "", t.title || "Trick video")}</div>
					<label>Steps (one per line, max 12 · wrap math in <code>$...$</code>)</label>
					${renderMathToolbarMarkup("trick-steps-input")}
					<textarea class="admin-textarea mono-soft" id="trick-steps-input" name="steps" rows="4" placeholder="Split the digits: $3\\ \\_\\ 5$">${esc((t.steps || []).join("\n"))}</textarea>
					<div class="katex-live-preview" id="trick-steps-preview">${buildMathPreviewMarkup((t.steps || []).join("\n"), { isMultiline: true, label: "Steps preview" })}</div>
					${renderMathCheatSheetMarkup()}
					<div class="admin-form-actions">
						<button type="button" class="outline-button" data-action="close-modal">Cancel</button>
						<button type="submit" class="primary-button" ${state.busy ? "disabled" : ""}>Save trick</button>
					</div>
				</form>
			</section>
		</div>`;
	}

	if (m.type === "question") {
		const q = m.item || { trickId: state.data.tricks[0]?.id || "", prompt: "", equation: "", choices: ["", "", ""], answer: "", explanation: "", difficulty: "warm-up", sortOrder: 1 };
		const isEdit = Boolean(m.item?.id);
		const choices = m.choices || q.choices;
		const answerIndex = m.answerIndex ?? Math.max(0, choices.indexOf(q.answer));
		return `<div class="info-overlay" data-action="close-modal-overlay">
			<section class="surface admin-modal" role="dialog" aria-modal="true">
				<button class="info-close" data-action="close-modal" aria-label="Close">&times;</button>
				<h3>${isEdit ? "Edit quiz question" : "Add quiz question"}</h3>
				<form class="admin-form" id="question-form">
					<input type="hidden" name="existingId" value="${esc(isEdit ? q.id : "")}" />
					<div class="admin-row-2">
						<div>
							<label>Trick</label>
							<select class="admin-select" name="trickId" required>
								${state.data.tricks.map((t) => `<option value="${esc(t.id)}" ${q.trickId === t.id ? "selected" : ""}>${esc(t.title)} (${esc(subjectLabel(t.subjectId))})</option>`).join("")}
							</select>
						</div>
						<div>
							<label>Difficulty</label>
							<select class="admin-select" name="difficulty">
								${VALID_DIFFICULTIES.map((d) => `<option value="${d}" ${q.difficulty === d ? "selected" : ""}>${d}</option>`).join("")}
							</select>
						</div>
					</div>
					<label>Prompt</label>
					<input class="admin-input" name="prompt" maxlength="300" value="${esc(q.prompt)}" required />
					<label>Equation <span class="small-note">(wrap math in <code>$...$</code>)</span></label>
					${renderMathToolbarMarkup("question-equation-input")}
					<input class="admin-input mono" id="question-equation-input" name="equation" maxlength="200" value="${esc(q.equation)}" placeholder="$35 \\times 11$" />
					<div class="katex-live-preview" id="question-equation-preview">${buildMathPreviewMarkup(q.equation, { isMultiline: false, label: "Equation preview" })}</div>
					<label>Sort order</label>
					<input class="admin-input" name="sortOrder" type="number" min="0" max="1000" value="${esc(q.sortOrder || 1)}" />
					<label>Answer choices (select the correct option)</label>
					<div id="choice-inputs">
						${choices
							.map(
								(c, i) => `<div class="admin-choice-row">
								<input type="radio" name="correctIndex" value="${i}" ${i === answerIndex ? "checked" : ""} aria-label="Mark choice ${i + 1} correct" />
								<input class="admin-input" type="text" name="choice_${i}" value="${esc(c)}" placeholder="Choice ${i + 1} (e.g. $385$ or $\\frac{3}{4}$)" />
								${choices.length > 2 ? `<button type="button" class="admin-btn-sm danger" data-action="remove-choice" data-index="${i}">${icon("close")}</button>` : ""}
							</div>`,
							)
							.join("")}
					</div>
					${choices.length < 6 ? `<button type="button" class="outline-button" data-action="add-choice">${icon("add")} Add choice</button>` : ""}
					<label>Explanation</label>
					<textarea class="admin-textarea" name="explanation" maxlength="500">${esc(q.explanation)}</textarea>
					${renderMathCheatSheetMarkup()}
					<div class="admin-form-actions">
						<button type="button" class="outline-button" data-action="close-modal">Cancel</button>
						<button type="submit" class="primary-button" ${state.busy ? "disabled" : ""}>Save question</button>
					</div>
				</form>
			</section>
		</div>`;
	}

	if (m.type === "confirm") {
		return `<div class="info-overlay" data-action="close-modal-overlay">
			<section class="surface admin-modal admin-confirm-modal" role="dialog" aria-modal="true">
				<h3>${esc(m.title)}</h3>
				<p>${esc(m.message)}</p>
				<div class="admin-form-actions">
					<button type="button" class="outline-button" data-action="close-modal">Cancel</button>
					<button type="button" class="primary-button admin-danger-solid" data-action="confirm-execute">${esc(m.confirmLabel || "Delete")}</button>
				</div>
			</section>
		</div>`;
	}

	return "";
}

function render() {
	if (!state.authReady || !state.user || !state.isAdmin) {
		const toast = state.toast ? `<div class="toast-banner toast-${esc(state.toast.type)}">${esc(state.toast.message)}</div>` : "";
		root.innerHTML = `<div class="grain app-shell">${renderGate()}${toast}</div>`;
		return;
	}

	// Reflect selected theme on admin console gently.
	document.documentElement.dataset.theme = state.data.settings?.themePreset || "ocean";

	const tabs = [
		{ id: "overview", icon: "dashboard", label: "Dashboard" },
		{ id: "subjects", icon: "category", label: "Topics" },
		{ id: "tricks", icon: "menu_book", label: "Tricks" },
		{ id: "questions", icon: "quiz", label: "Questions" },
		{ id: "learners", icon: "group", label: "Learners" },
		{ id: "settings", icon: "settings", label: "Settings" },
	];

	let content = "";
	if (state.loading) {
		content = `<div class="surface admin-panel"><p class="small-note">Loading live Firestore data...</p></div>`;
	} else if (state.tab === "overview") content = renderOverview();
	else if (state.tab === "subjects") content = renderSubjectsTab();
	else if (state.tab === "tricks") content = renderTricksTab();
	else if (state.tab === "questions") content = renderQuestionsTab();
	else if (state.tab === "learners") content = renderLearnersTab();
	else if (state.tab === "settings") content = renderSettingsTab();

	const toast = state.toast ? `<div class="toast-banner toast-${esc(state.toast.type)}">${esc(state.toast.message)}</div>` : "";

	root.innerHTML = `<div class="grain app-shell">
		<div class="workspace">
			<aside class="sidebar">
				<div class="brand">
					<button class="brand-mark" data-action="demo-mode" aria-label="Open Demo User Mode" title="Open Demo User Mode"><img class="brand-mark-icon" src="public/favicon.png" alt=""></button>
					<span><span class="brand-name">Trick-Ninza</span><span class="brand-sub">Admin Console</span></span>
				</div>
				<p class="side-label">Manage</p>
				<nav class="side-nav" aria-label="Admin sections">
					${tabs.map((t) => `<button class="${state.tab === t.id ? "active" : ""}" data-action="tab" data-tab="${t.id}">${icon(t.icon)}<span class="side-nav-label">${t.label}</span></button>`).join("")}
				</nav>
				<button class="sidebar-info-button demo-nav-btn" data-action="demo-mode">${icon("visibility")}<span>Demo User Mode</span></button>
			</aside>
			<div class="workspace-main">
				<header class="topbar">
					<div class="desktop-heading">
						<p class="top-kicker">${isBootstrappedAdmin(state.user) ? "Owner Admin" : "Admin"} · Sticky Mode</p>
						<p class="top-title">${esc(tabs.find((t) => t.id === state.tab)?.label || "Dashboard")}</p>
					</div>
					<div class="top-actions">
						<button class="outline-button btn-press demo-top-btn" data-action="demo-mode">${icon("visibility")}<span>Demo User Mode</span></button>
						<div class="user-chip">
							<span class="user-avatar user-avatar-fallback">${esc((state.user.displayName || state.user.email || "A")[0].toUpperCase())}</span>
							<span class="user-chip-name">${esc(state.user.displayName || state.user.email)}</span>
							<button class="signout-icon-btn" data-action="sign-out" aria-label="Sign out" title="Sign out">${icon("logout")}</button>
						</div>
					</div>
				</header>
				<main class="workspace-content admin-content">
					${content}
				</main>
			</div>
		</div>
		${renderModal()}
		${toast}
	</div>`;
	renderMath(root);
	scheduleMathPreviewsRefresh();
}

// Keep cursor focus inside the target math input when clicking toolbar symbol buttons.
root.addEventListener("mousedown", (event) => {
	if (event.target.closest('[data-action="insert-math"]')) {
		event.preventDefault();
	}
});

root.addEventListener("click", async (event) => {
	const overlay = event.target.matches('[data-action="close-modal-overlay"]');
	if (overlay) {
		state.modal = null;
		render();
		return;
	}
	const btn = event.target.closest("[data-action]");
	if (!btn) return;
	const action = btn.dataset.action;

	if (action === "insert-math") {
		const targetEl = document.getElementById(btn.dataset.target || "");
		const snippet = btn.dataset.snippet || "";
		const offset = btn.dataset.offset !== undefined && btn.dataset.offset !== "" ? Number(btn.dataset.offset) : null;
		if (targetEl && snippet) {
			insertLatexAtCursor(targetEl, snippet, Number.isFinite(offset) ? offset : null);
		}
		return;
	}

	if (action === "demo-mode") {
		enterDemoUserMode();
		return;
	}
	if (action === "sign-in") {
		state.busy = true;
		render();
		try {
			await signInWithGoogle();
		} catch (err) {
			if (!String(err?.code || err?.message || "").includes("popup-closed")) {
				showToast("Google sign-in failed. Please try again.", "error");
			}
		} finally {
			state.busy = false;
			render();
		}
		return;
	}
	if (action === "sign-out") {
		safeRemoveStorage(VIEW_MODE_KEY);
		await signOutUser();
		return;
	}
	if (action === "tab") {
		state.tab = btn.dataset.tab;
		render();
		return;
	}
	if (action === "settings-section") {
		state.settingsSection = btn.dataset.section || "all";
		render();
		return;
	}
	if (action === "reset-tour-flag") {
		safeRemoveStorage(TUTORIAL_KEY);
		showToast("Tour reset! Open Demo User Mode to experience it again.", "ok");
		return;
	}
	if (action === "set-ui-style") {
		const style = btn.dataset.style === "material" ? "material" : "iconic";
		safeSetStorage(UI_STYLE_KEY, style);
		if (style === "material") {
			window.location.href = "material.html#admin";
		} else {
			showToast("Already using Iconic UI.", "ok");
		}
		return;
	}
	if (action === "confirm-reset-settings") {
		state.modal = {
			type: "confirm",
			title: "Reset all settings to defaults?",
			message: "This will overwrite brand copy, theme, feature toggles, and quiz goals with Trick-Ninza defaults.",
			confirmLabel: "Reset settings",
			onConfirm: async () => {
				await saveSiteSettings(DEFAULT_SITE_SETTINGS, state.user);
				showToast("Settings reset to defaults.", "ok");
				await refreshData();
			},
		};
		render();
		return;
	}
	if (action === "refresh") {
		refreshData();
		return;
	}
	if (action === "export-backup") {
		exportBackup();
		return;
	}
	if (action === "seed-default") {
		state.busy = true;
		render();
		try {
			const counts = await seedDefaultContent(state.user);
			showToast(`Synced ${counts.subjects} subjects, ${counts.tricks} tricks, and ${counts.questions} questions to Firestore.`, "ok");
			await refreshData();
		} catch (err) {
			showToast(`Seed failed: ${friendlyErrorMessage(err)}`, "error");
		} finally {
			state.busy = false;
			render();
		}
		return;
	}
	if (action === "filter-tricks-subject") {
		state.trickFilterSubject = btn.dataset.subject;
		state.tab = "tricks";
		render();
		return;
	}
	if (action === "close-modal") {
		state.modal = null;
		render();
		return;
	}
	if (action === "new-subject") {
		state.modal = { type: "subject", isEdit: false, item: null };
		render();
		return;
	}
	if (action === "edit-subject") {
		const s = state.data.subjects.find((x) => x.id === btn.dataset.id);
		if (s) {
			state.modal = { type: "subject", isEdit: true, item: s };
			render();
		}
		return;
	}
	if (action === "confirm-delete-subject") {
		const s = state.data.subjects.find((x) => x.id === btn.dataset.id);
		if (!s) return;
		const tCount = state.data.tricks.filter((t) => t.subjectId === s.id).length;
		state.modal = {
			type: "confirm",
			title: `Delete topic "${s.label}"?`,
			message: `This will permanently remove "${s.label}", its ${tCount} trick(s), and all attached quiz questions.`,
			confirmLabel: "Delete topic",
			onConfirm: async () => {
				await deleteSubject(s.id);
				showToast(`Deleted "${s.label}".`, "ok");
				await refreshData();
			},
		};
		render();
		return;
	}
	if (action === "new-trick") {
		if (!state.data.subjects.length) {
			showToast("Add a topic or sync defaults first before adding tricks.", "error");
			return;
		}
		state.modal = { type: "trick", item: null };
		render();
		return;
	}
	if (action === "edit-trick") {
		const t = state.data.tricks.find((x) => x.id === btn.dataset.id);
		if (t) {
			state.modal = { type: "trick", item: t };
			render();
		}
		return;
	}
	if (action === "preview-trick") {
		const t = state.data.tricks.find((x) => x.id === btn.dataset.id);
		if (t) {
			state.modal = { type: "preview", previewKind: "trick", item: t, qIndex: 0, picked: undefined };
			render();
		}
		return;
	}
	if (action === "preview-question") {
		const q = state.data.questions.find((x) => x.id === btn.dataset.id);
		if (q) {
			state.modal = { type: "preview", previewKind: "question", item: q, picked: undefined };
			render();
		}
		return;
	}
	if (action === "preview-answer" && state.modal?.type === "preview") {
		state.modal.picked = btn.dataset.choice;
		render();
		return;
	}
	if (action === "preview-reset" && state.modal?.type === "preview") {
		state.modal.picked = undefined;
		render();
		return;
	}
	if (action === "preview-next-q" && state.modal?.type === "preview" && state.modal.previewKind === "trick") {
		const qs = state.data.questions.filter((q) => q.trickId === state.modal.item.id);
		if (qs.length > 0) {
			state.modal.qIndex = ((state.modal.qIndex || 0) + 1) % qs.length;
			state.modal.picked = undefined;
			render();
		}
		return;
	}
	if (action === "confirm-delete-trick") {
		const t = state.data.tricks.find((x) => x.id === btn.dataset.id);
		if (!t) return;
		state.modal = {
			type: "confirm",
			title: `Delete "${t.title}"?`,
			message: "This will also remove all quiz questions attached to this trick.",
			confirmLabel: "Delete trick",
			onConfirm: async () => {
				await deleteTrick(t.id);
				showToast("Trick deleted.", "ok");
				await refreshData();
			},
		};
		render();
		return;
	}
	if (action === "new-question") {
		if (!state.data.tricks.length) {
			showToast("Seed or add a trick first before creating questions.", "error");
			return;
		}
		state.modal = { type: "question", item: null, choices: ["", "", ""], answerIndex: 0 };
		render();
		return;
	}
	if (action === "edit-question") {
		const q = state.data.questions.find((x) => x.id === btn.dataset.id);
		if (q) {
			state.modal = {
				type: "question",
				item: q,
				choices: [...(q.choices || ["", ""])],
				answerIndex: Math.max(0, (q.choices || []).indexOf(q.answer)),
			};
			render();
		}
		return;
	}
	if (action === "add-choice" && state.modal?.type === "question") {
		const form = document.getElementById("question-form");
		if (form) syncQuestionModalDraft(form);
		if (state.modal.choices.length < 6) state.modal.choices.push("");
		render();
		return;
	}
	if (action === "remove-choice" && state.modal?.type === "question") {
		const form = document.getElementById("question-form");
		if (form) syncQuestionModalDraft(form);
		const idx = Number(btn.dataset.index);
		state.modal.choices.splice(idx, 1);
		if (state.modal.answerIndex >= state.modal.choices.length) state.modal.answerIndex = 0;
		render();
		return;
	}
	if (action === "confirm-delete-question") {
		const q = state.data.questions.find((x) => x.id === btn.dataset.id);
		if (!q) return;
		state.modal = {
			type: "confirm",
			title: "Delete question?",
			message: `Remove "${q.equation || q.prompt}" from the quiz bank?`,
			confirmLabel: "Delete question",
			onConfirm: async () => {
				await deleteQuestion(q.id);
				showToast("Question deleted.", "ok");
				await refreshData();
			},
		};
		render();
		return;
	}
	if (action === "delete-attempt") {
		try {
			await deleteAttempt(btn.dataset.id);
			showToast("Attempt deleted.", "ok");
			await refreshData();
		} catch (err) {
			showToast(`Could not delete attempt: ${err.message}`, "error");
		}
		return;
	}
	if (action === "promote-admin") {
		const u = state.data.users.find((x) => x.id === btn.dataset.id);
		if (!u) return;
		try {
			await grantAdmin({ uid: u.id, email: u.email, displayName: u.displayName }, state.user);
			showToast(`${u.displayName || u.email} is now an admin.`, "ok");
			await refreshData();
		} catch (err) {
			showToast(`Could not grant admin: ${err.message}`, "error");
		}
		return;
	}
	if (action === "revoke-admin") {
		const targetUid = btn.dataset.id;
		state.modal = {
			type: "confirm",
			title: "Revoke admin access?",
			message: "This user will lose access to the Trick-Ninza Admin Console immediately.",
			confirmLabel: "Revoke access",
			onConfirm: async () => {
				await revokeAdmin(targetUid);
				showToast("Admin access revoked.", "ok");
				await refreshData();
			},
		};
		render();
		return;
	}
	if (action === "confirm-execute" && state.modal?.onConfirm) {
		const fn = state.modal.onConfirm;
		state.modal = null;
		state.busy = true;
		render();
		try {
			await fn();
		} catch (err) {
			showToast(`Action failed: ${friendlyErrorMessage(err)}`, "error");
		} finally {
			state.busy = false;
			render();
		}
	}
});

function syncQuestionModalDraft(form) {
	if (!state.modal || state.modal.type !== "question") return;
	const fd = new FormData(form);
	state.modal.item = {
		...(state.modal.item || {}),
		trickId: String(fd.get("trickId") || ""),
		difficulty: String(fd.get("difficulty") || "warm-up"),
		prompt: String(fd.get("prompt") || ""),
		equation: String(fd.get("equation") || ""),
		explanation: String(fd.get("explanation") || ""),
		sortOrder: Number(fd.get("sortOrder") || 1),
	};
	const inputs = form.querySelectorAll('#choice-inputs input[type="text"]');
	state.modal.choices = Array.from(inputs).map((el) => el.value);
	state.modal.answerIndex = Number(fd.get("correctIndex") || 0);
}

root.addEventListener("input", (event) => {
	// Live KaTeX previews inside trick and question modals
	if (event.target.id === "trick-formula-input") {
		updateLiveMathPreview("trick-formula-input", "trick-formula-preview", false, "Formula preview");
		return;
	}
	if (event.target.id === "trick-steps-input") {
		updateLiveMathPreview("trick-steps-input", "trick-steps-preview", true, "Steps preview");
		return;
	}
	if (event.target.id === "question-equation-input") {
		updateLiveMathPreview("question-equation-input", "question-equation-preview", false, "Equation preview");
		return;
	}
	// Live video URL preview inside trick modal
	if (event.target.id === "trick-video-url-input") {
		const box = document.getElementById("trick-video-live-preview");
		if (box) box.innerHTML = renderVideoPreview(event.target.value, "Trick video preview");
		return;
	}
	// Auto-slugify topic ID from display label when creating a new topic
	if (event.target.id === "subject-label-input" && state.modal?.type === "subject" && !state.modal.isEdit) {
		const idInput = document.getElementById("subject-id-input");
		if (idInput && !idInput.dataset.touched) {
			idInput.value = slugifySubjectId(event.target.value);
		}
		return;
	}
	if (event.target.id === "subject-id-input") {
		event.target.dataset.touched = "1";
		return;
	}

	const f = event.target.dataset.filter;
	if (f === "trick-search") {
		state.trickSearch = event.target.value;
		const pos = event.target.selectionStart;
		render();
		const el = root.querySelector('[data-filter="trick-search"]');
		if (el) {
			el.focus();
			el.setSelectionRange(pos, pos);
		}
	} else if (f === "question-search") {
		state.questionSearch = event.target.value;
		const pos = event.target.selectionStart;
		render();
		const el = root.querySelector('[data-filter="question-search"]');
		if (el) {
			el.focus();
			el.setSelectionRange(pos, pos);
		}
	}
});

root.addEventListener("change", (event) => {
	if (event.target.name === "themePreset") {
		document.documentElement.dataset.theme = event.target.value;
		root.querySelectorAll(".admin-theme-option").forEach((el) => {
			el.classList.toggle("selected", el.querySelector("input")?.checked);
		});
		return;
	}
	const f = event.target.dataset.filter;
	if (f === "trick-subject") {
		state.trickFilterSubject = event.target.value;
		render();
	} else if (f === "question-subject") {
		state.questionFilterSubject = event.target.value;
		state.questionFilterTrick = "all";
		render();
	} else if (f === "question-trick") {
		state.questionFilterTrick = event.target.value;
		render();
	} else if (f === "question-diff") {
		state.questionFilterDiff = event.target.value;
		render();
	} else if (f === "attempt-subject") {
		state.attemptFilterSubject = event.target.value;
		render();
	} else if (f === "attempt-result") {
		state.attemptFilterResult = event.target.value;
		render();
	}
});

root.addEventListener("submit", async (event) => {
	event.preventDefault();
	const form = event.target;
	const fd = new FormData(form);
	state.busy = true;
	render();

	try {
		if (form.id === "subject-form") {
			const isEdit = fd.get("isEdit") === "1";
			const rawId = String(fd.get("id") || "").trim();
			if (!isEdit && state.data.subjects.some((s) => s.id === rawId)) {
				throw new Error(`Topic ID "${rawId}" already exists.`);
			}
			await saveSubject({
				id: rawId,
				label: String(fd.get("label")),
				kicker: String(fd.get("kicker")),
				copy: String(fd.get("copy")),
				sortOrder: Number(fd.get("sortOrder")),
			});
			state.modal = null;
			showToast(isEdit ? "Topic updated." : "Topic created.", "ok");
			await refreshData();
		} else if (form.id === "trick-form") {
			const existingId = String(fd.get("existingId") || "") || null;
			await saveTrick(
				{
					subjectId: String(fd.get("subjectId")),
					title: String(fd.get("title")),
					label: String(fd.get("label")),
					duration: String(fd.get("duration")),
					tint: String(fd.get("tint")),
					description: String(fd.get("description")),
					formula: String(fd.get("formula")),
					videoUrl: String(fd.get("videoUrl") || ""),
					steps: String(fd.get("steps")),
					sortOrder: Number(fd.get("sortOrder")),
				},
				existingId,
			);
			state.modal = null;
			showToast(existingId ? "Trick updated." : "Trick added.", "ok");
			await refreshData();
		} else if (form.id === "question-form") {
			const existingId = String(fd.get("existingId") || "") || null;
			const choiceInputs = Array.from(form.querySelectorAll('#choice-inputs input[type="text"]'));
			const rawChoices = choiceInputs.map((el) => el.value.trim());
			const correctIndex = Number(fd.get("correctIndex") || 0);
			const chosenAnswer = rawChoices[correctIndex] || "";
			const choices = rawChoices.filter(Boolean);
			await saveQuestion(
				{
					trickId: String(fd.get("trickId")),
					prompt: String(fd.get("prompt")),
					equation: String(fd.get("equation")),
					choices,
					answer: chosenAnswer,
					explanation: String(fd.get("explanation")),
					difficulty: String(fd.get("difficulty")),
					sortOrder: Number(fd.get("sortOrder") || 1),
				},
				existingId,
			);
			state.modal = null;
			showToast(existingId ? "Question updated." : "Question added.", "ok");
			await refreshData();
		} else if (form.id === "settings-form") {
			// Merge current settings so saving a filtered sub-tab never resets hidden fields.
			const current = { ...DEFAULT_SITE_SETTINGS, ...(state.data.settings || {}) };
			const has = (name) => form.querySelector(`[name="${name}"]`) !== null;
			const merged = {
				...current,
				...(has("announcement") ? { announcement: String(fd.get("announcement") || "") } : {}),
				...(has("announcementTone") ? { announcementTone: String(fd.get("announcementTone") || "info") } : {}),
				...(has("announcementLink") ? { announcementLink: String(fd.get("announcementLink") || "") } : {}),
				...(has("announcementLinkLabel") ? { announcementLinkLabel: String(fd.get("announcementLinkLabel") || "") } : {}),
				...(has("siteTitle") ? { siteTitle: String(fd.get("siteTitle") || "") } : {}),
				...(has("brandTagline") ? { brandTagline: String(fd.get("brandTagline") || "") } : {}),
				...(has("heroEyebrow") ? { heroEyebrow: String(fd.get("heroEyebrow") || "") } : {}),
				...(has("heroHeadline") ? { heroHeadline: String(fd.get("heroHeadline") || "") } : {}),
				...(has("heroSubtitle") ? { heroSubtitle: String(fd.get("heroSubtitle") || "") } : {}),
				...(has("ctaLabel") ? { ctaLabel: String(fd.get("ctaLabel") || "") } : {}),
				...(has("routineTitle") ? { routineTitle: String(fd.get("routineTitle") || "") } : {}),
				...(has("routineText") ? { routineText: String(fd.get("routineText") || "") } : {}),
				...(has("footerText") ? { footerText: String(fd.get("footerText") || "") } : {}),
				...(has("featuredSubject") ? { featuredSubject: String(fd.get("featuredSubject") || "addition") } : {}),
				...(has("themePreset") ? { themePreset: String(fd.get("themePreset") || "ocean") } : {}),
				...(has("showGrainTexture") ? { showGrainTexture: fd.get("showGrainTexture") === "on" } : {}),
				...(has("compactMode") ? { compactMode: fd.get("compactMode") === "on" } : {}),
				...(has("defaultSidebarCollapsed") ? { defaultSidebarCollapsed: fd.get("defaultSidebarCollapsed") === "on" } : {}),
				...(has("enableTutorial") ? { enableTutorial: fd.get("enableTutorial") === "on" } : {}),
				...(has("enableVideoSection") ? { enableVideoSection: fd.get("enableVideoSection") === "on" } : {}),
				...(has("enablePuzzleRoom") ? { enablePuzzleRoom: fd.get("enablePuzzleRoom") === "on" } : {}),
				...(has("enableHintHelper") ? { enableHintHelper: fd.get("enableHintHelper") === "on" } : {}),
				...(has("enableLocalStorage") ? { enableLocalStorage: fd.get("enableLocalStorage") === "on" } : {}),
				...(has("enableHistoryTab") ? { enableHistoryTab: fd.get("enableHistoryTab") === "on" } : {}),
				...(has("enableMasteryBadges") ? { enableMasteryBadges: fd.get("enableMasteryBadges") === "on" } : {}),
				...(has("showStreakWidget") ? { showStreakWidget: fd.get("showStreakWidget") === "on" } : {}),
				...(has("showWarmupCard") ? { showWarmupCard: fd.get("showWarmupCard") === "on" } : {}),
				...(has("showFeatureRow") ? { showFeatureRow: fd.get("showFeatureRow") === "on" } : {}),
				...(has("autoExpandFirstTrick") ? { autoExpandFirstTrick: fd.get("autoExpandFirstTrick") === "on" } : {}),
				...(has("showRoutineByDefault") ? { showRoutineByDefault: fd.get("showRoutineByDefault") === "on" } : {}),
				...(has("shuffleChoices") ? { shuffleChoices: fd.get("shuffleChoices") === "on" } : {}),
				...(has("dailyGoal") ? { dailyGoal: Number(fd.get("dailyGoal") || 5) } : {}),
				...(has("defaultDifficulty") ? { defaultDifficulty: String(fd.get("defaultDifficulty") || "all") } : {}),
				...(has("hintRotationSeconds") ? { hintRotationSeconds: Number(fd.get("hintRotationSeconds") ?? 60) } : {}),
				...(has("maintenanceMode") ? { maintenanceMode: fd.get("maintenanceMode") === "on" } : {}),
				...(has("maintenanceMessage") ? { maintenanceMessage: String(fd.get("maintenanceMessage") || "") } : {}),
				...(has("allowGuestPractice") ? { allowGuestPractice: fd.get("allowGuestPractice") === "on" } : {}),
				...(has("allowGoogleSignIn") ? { allowGoogleSignIn: fd.get("allowGoogleSignIn") === "on" } : {}),
				...(has("githubUrl") ? { githubUrl: String(fd.get("githubUrl") || "") } : {}),
				...(has("supportEmail") ? { supportEmail: String(fd.get("supportEmail") || "") } : {}),
			};
			await saveSiteSettings(merged, state.user);
			showToast("All site settings saved to Firestore.", "ok");
			await refreshData();
		} else if (form.id === "add-admin-form") {
			await grantAdmin(
				{
					uid: String(fd.get("uid") || ""),
					email: String(fd.get("email") || ""),
					displayName: String(fd.get("displayName") || ""),
				},
				state.user,
			);
			showToast("Administrator added.", "ok");
			await refreshData();
		}
	} catch (err) {
		showToast(friendlyErrorMessage(err, "Save failed."), "error");
	} finally {
		state.busy = false;
		render();
	}
});

onAuthChange(async (user) => {
	state.user = user;
	state.authReady = true;
	if (!user) {
		safeRemoveStorage(VIEW_MODE_KEY);
		state.isAdmin = false;
		render();
		return;
	}
	try {
		await ensureUserProfile(user);
		state.isAdmin = await checkIsAdmin(user);
		if (state.isAdmin) {
			safeSetStorage(VIEW_MODE_KEY, "admin");
		}
	} catch {
		state.isAdmin = false;
	}
	render();
	if (state.isAdmin) {
		await refreshData();
	}
});
