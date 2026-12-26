import {
	BOOTSTRAPPED_ADMIN_EMAIL,
	VALID_SUBJECT_IDS,
	VALID_TINTS,
	VALID_DIFFICULTIES,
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
	saveTrick,
	deleteTrick,
	saveQuestion,
	deleteQuestion,
	deleteAttempt,
	saveSiteSettings,
	grantAdmin,
	revokeAdmin,
} from "./firebase-app.js";

const root = document.getElementById("admin-app");

const state = {
	authReady: false,
	user: null,
	isAdmin: false,
	loading: false,
	busy: false,
	tab: "overview",
	data: {
		subjects: [],
		tricks: [],
		questions: [],
		users: [],
		attempts: [],
		admins: [],
		settings: { announcement: "", heroSubtitle: "", routineText: "", featuredSubject: "addition" },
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
	modal: null, // { type: 'trick'|'question'|'subject'|'confirm', item, ... }
};

let toastTimer = null;

function esc(value) {
	return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[ch]);
}

function icon(name) {
	return `<span class="icon material-symbols-rounded" aria-hidden="true">${name}</span>`;
}

function googleMarkSvg() {
	return `<svg class="google-g" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.95H1.29v3.11A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.3 14.29a7.2 7.2 0 0 1 0-4.58V6.6H1.29a12 12 0 0 0 0 10.8l4.01-3.11Z"/><path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4.01 3.11C6.24 6.87 8.88 4.76 12 4.76Z"/></svg>`;
}

function showToast(message, type = "info") {
	state.toast = { message, type };
	if (toastTimer) window.clearTimeout(toastTimer);
	render();
	toastTimer = window.setTimeout(() => {
		state.toast = null;
		const el = document.querySelector(".toast-banner");
		if (el) el.remove();
	}, 3600);
}

function formatDate(ts) {
	if (!ts) return "—";
	const d = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function subjectLabel(id) {
	const found = state.data.subjects.find((s) => s.id === id);
	return found ? found.label : id;
}

function trickTitle(id) {
	const found = state.data.tricks.find((t) => t.id === id);
	return found ? found.title : id;
}

function adminUidSet() {
	return new Set(state.data.admins.map((a) => a.uid));
}

async function refreshData() {
	if (!state.user || !state.isAdmin) return;
	state.loading = true;
	render();
	try {
		state.data = await loadAdminDashboardData();
	} catch (err) {
		showToast(`Failed to load dashboard: ${err.message || err}`, "error");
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
				<p class="admin-gate-copy">Sign in with your authorized Google account to manage subjects, tricks, quiz questions, learners, and site settings.</p>
				<button class="google-signin-btn google-signin-lg btn-press" data-action="sign-in" ${state.busy ? "disabled" : ""}>${googleMarkSvg()}<span>${state.busy ? "Signing in..." : "Sign in with Google"}</span></button>
				<a class="admin-back-link" href="index.html">${icon("arrow_back")} Back to Trick-Ninza</a>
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
	const isEmpty = subjects.length === 0 || tricks.length === 0;

	const breakdown = VALID_SUBJECT_IDS.map((subId) => {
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
				<button class="outline-button btn-press" data-action="export-backup">${icon("download")} Export JSON</button>
				<button class="primary-button btn-press" data-action="seed-default" ${state.busy ? "disabled" : ""}>${icon("sync")} ${state.busy ? "Syncing..." : "Seed / Sync Default Catalog"}</button>
			</div>
		</div>
		${isEmpty ? `<div class="admin-callout">${icon("info")}<div><strong>Firestore catalog is empty.</strong> Click <em>Seed / Sync Default Catalog</em> to populate all 3 subjects, 30 tricks (Addition, Subtraction, Multiplication), and 60 quiz questions.</div></div>` : ""}
		<div class="stats-grid">
			<div class="surface stat-card"><p class="stat-label">Subjects</p><p class="stat-value">${subjects.length}</p><p class="stat-sub">Add / Sub / Mul</p></div>
			<div class="surface stat-card"><p class="stat-label">Tricks</p><p class="stat-value">${tricks.length}</p><p class="stat-sub">Published lessons</p></div>
			<div class="surface stat-card"><p class="stat-label">Questions</p><p class="stat-value">${questions.length}</p><p class="stat-sub">Quiz bank</p></div>
			<div class="surface stat-card"><p class="stat-label">Learners</p><p class="stat-value">${users.length}</p><p class="stat-sub">${admins.length + 1} admin(s)</p></div>
			<div class="surface stat-card"><p class="stat-label">Attempts</p><p class="stat-value">${attempts.length}</p><p class="stat-sub">Latest 100 loaded</p></div>
			<div class="surface stat-card"><p class="stat-label">Accuracy</p><p class="stat-value">${accuracy}%</p><p class="stat-sub">${totalCorrect} correct</p></div>
		</div>
		<div class="surface admin-panel">
			<h3>Subject breakdown</h3>
			<div class="admin-table-wrap">
				<table class="history-table">
					<thead><tr><th>Subject</th><th>Tricks</th><th>Quiz questions</th><th>Attempts</th><th></th></tr></thead>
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
				<p class="section-kicker">${icon("category")} Subjects</p>
				<h2 class="display">Topics</h2>
			</div>
			<button class="primary-button btn-press" data-action="seed-default" ${state.busy ? "disabled" : ""}>${icon("sync")} Sync defaults</button>
		</div>
		<div class="admin-cards-grid">
			${
				subjects.length === 0
					? `<div class="surface admin-panel"><p class="small-note">No subjects yet. Use <strong>Seed / Sync Default Catalog</strong> on the Dashboard.</p></div>`
					: subjects
							.map(
								(s) => `<div class="surface admin-subject-card">
								<div class="admin-subject-card-head">
									<span class="admin-subject-badge ${esc(s.id)}">${esc(s.label)}</span>
									<span class="mono small-note">order ${esc(s.sortOrder)}</span>
								</div>
								<h3>${esc(s.kicker)}</h3>
								<p>${esc(s.copy)}</p>
								<button class="outline-button btn-press" data-action="edit-subject" data-id="${esc(s.id)}">${icon("edit")} Edit subject</button>
							</div>`,
							)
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
				<option value="all" ${state.trickFilterSubject === "all" ? "selected" : ""}>All subjects</option>
				${VALID_SUBJECT_IDS.map((id) => `<option value="${id}" ${state.trickFilterSubject === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}
			</select>
		</div>
		<div class="surface admin-panel">
			<div class="admin-table-wrap">
				<table class="history-table">
					<thead><tr><th>Trick</th><th>Subject</th><th>Label</th><th>Duration</th><th>Order</th><th>Questions</th><th></th></tr></thead>
					<tbody>
						${
							filtered.length === 0
								? `<tr><td colspan="7" class="small-note">No matching tricks.</td></tr>`
								: filtered
										.map((t) => {
											const qCount = state.data.questions.filter((q) => q.trickId === t.id).length;
											return `<tr>
											<td><strong>${esc(t.title)}</strong><br><span class="mono small-note">${esc(t.formula)}</span></td>
											<td><span class="admin-subject-badge ${esc(t.subjectId)}">${esc(subjectLabel(t.subjectId))}</span></td>
											<td><span class="tag">${esc(t.label)}</span></td>
											<td class="small-note">${esc(t.duration)}</td>
											<td class="mono">${esc(t.sortOrder)}</td>
											<td class="mono">${qCount}</td>
											<td class="admin-row-actions">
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
				<option value="all" ${state.questionFilterSubject === "all" ? "selected" : ""}>All subjects</option>
				${VALID_SUBJECT_IDS.map((id) => `<option value="${id}" ${state.questionFilterSubject === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}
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
											<td><strong>${esc(q.prompt)}</strong><br><span class="mono small-note">${esc(q.equation)}</span></td>
											<td>${esc(trickTitle(q.trickId))}</td>
											<td class="mono"><strong>${esc(q.answer)}</strong></td>
											<td><span class="tag">${esc(q.difficulty)}</span></td>
											<td class="admin-row-actions">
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
						<option value="all" ${state.attemptFilterSubject === "all" ? "selected" : ""}>All subjects</option>
						${VALID_SUBJECT_IDS.map((id) => `<option value="${id}" ${state.attemptFilterSubject === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}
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
					<thead><tr><th>Equation</th><th>Subject</th><th>Picked</th><th>Result</th><th>When</th><th></th></tr></thead>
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

function renderSettingsTab() {
	const s = state.data.settings;
	return `<div class="admin-section">
		<div class="admin-section-head">
			<div>
				<p class="section-kicker">${icon("settings")} Configuration</p>
				<h2 class="display">Settings &amp; Admins</h2>
			</div>
		</div>
		<div class="admin-two-col">
			<form class="surface admin-panel admin-form" id="settings-form">
				<h3>Site copy &amp; announcement</h3>
				<label>Homepage announcement banner <span class="small-note">(leave blank to hide)</span></label>
				<input class="admin-input" name="announcement" maxlength="240" value="${esc(s.announcement || "")}" placeholder="New: 10 multiplication shortcuts are now live!" />
				<label>Hero subtitle</label>
				<textarea class="admin-textarea" name="heroSubtitle" maxlength="400" required>${esc(s.heroSubtitle || "")}</textarea>
				<label>10-minute routine copy</label>
				<textarea class="admin-textarea" name="routineText" maxlength="300" required>${esc(s.routineText || "")}</textarea>
				<label>Default featured subject</label>
				<select class="admin-select" name="featuredSubject">
					${VALID_SUBJECT_IDS.map((id) => `<option value="${id}" ${s.featuredSubject === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}
				</select>
				<div class="admin-form-actions">
					<button class="primary-button btn-press" type="submit" ${state.busy ? "disabled" : ""}>${icon("save")} Save settings</button>
				</div>
			</form>
			<div class="surface admin-panel">
				<h3>Administrators</h3>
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
					<input class="admin-input" name="uid" placeholder="Firebase Auth UID" required />
					<input class="admin-input" name="email" type="email" placeholder="Email address" required />
					<input class="admin-input" name="displayName" placeholder="Display name (optional)" />
					<button class="outline-button btn-press" type="submit" ${state.busy ? "disabled" : ""}>${icon("person_add")} Add admin</button>
				</form>
			</div>
		</div>
	</div>`;
}

function renderModal() {
	if (!state.modal) return "";
	const m = state.modal;

	if (m.type === "subject") {
		const s = m.item;
		return `<div class="info-overlay" data-action="close-modal-overlay">
			<section class="surface admin-modal" role="dialog" aria-modal="true">
				<button class="info-close" data-action="close-modal" aria-label="Close">&times;</button>
				<h3>Edit subject: ${esc(s.id)}</h3>
				<form class="admin-form" id="subject-form">
					<input type="hidden" name="id" value="${esc(s.id)}" />
					<div class="admin-row-2">
						<div><label>Label</label><input class="admin-input" name="label" maxlength="80" value="${esc(s.label)}" required /></div>
						<div><label>Sort order</label><input class="admin-input" name="sortOrder" type="number" min="0" max="1000" value="${esc(s.sortOrder)}" required /></div>
					</div>
					<label>Kicker</label>
					<input class="admin-input" name="kicker" maxlength="120" value="${esc(s.kicker)}" required />
					<label>Description</label>
					<textarea class="admin-textarea" name="copy" maxlength="500" required>${esc(s.copy)}</textarea>
					<div class="admin-form-actions">
						<button type="button" class="outline-button" data-action="close-modal">Cancel</button>
						<button type="submit" class="primary-button" ${state.busy ? "disabled" : ""}>Save subject</button>
					</div>
				</form>
			</section>
		</div>`;
	}

	if (m.type === "trick") {
		const t = m.item || { subjectId: "multiplication", title: "", label: "", duration: "4 min", tint: "saffron", description: "", formula: "", steps: [], sortOrder: state.data.tricks.length + 1 };
		const isEdit = Boolean(m.item?.id);
		return `<div class="info-overlay" data-action="close-modal-overlay">
			<section class="surface admin-modal" role="dialog" aria-modal="true">
				<button class="info-close" data-action="close-modal" aria-label="Close">&times;</button>
				<h3>${isEdit ? "Edit trick" : "Add new trick"}</h3>
				<form class="admin-form" id="trick-form">
					<input type="hidden" name="existingId" value="${esc(isEdit ? t.id : "")}" />
					<div class="admin-row-2">
						<div>
							<label>Subject</label>
							<select class="admin-select" name="subjectId">
								${VALID_SUBJECT_IDS.map((id) => `<option value="${id}" ${t.subjectId === id ? "selected" : ""}>${esc(subjectLabel(id))}</option>`).join("")}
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
					<label>Worked formula / example</label>
					<input class="admin-input mono" name="formula" maxlength="300" value="${esc(t.formula)}" placeholder="35 × 11 = 385" />
					<label>Steps (one per line, max 12)</label>
					<textarea class="admin-textarea" name="steps" rows="4">${esc((t.steps || []).join("\n"))}</textarea>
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
								${state.data.tricks.map((t) => `<option value="${esc(t.id)}" ${q.trickId === t.id ? "selected" : ""}>${esc(t.title)} (${esc(t.subjectId)})</option>`).join("")}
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
					<div class="admin-row-2">
						<div><label>Equation</label><input class="admin-input mono" name="equation" maxlength="200" value="${esc(q.equation)}" placeholder="35 × 11" /></div>
						<div><label>Sort order</label><input class="admin-input" name="sortOrder" type="number" min="0" max="1000" value="${esc(q.sortOrder || 1)}" /></div>
					</div>
					<label>Answer choices (select the correct option)</label>
					<div id="choice-inputs">
						${choices
							.map(
								(c, i) => `<div class="admin-choice-row">
								<input type="radio" name="correctIndex" value="${i}" ${i === answerIndex ? "checked" : ""} aria-label="Mark choice ${i + 1} correct" />
								<input class="admin-input" type="text" name="choice_${i}" value="${esc(c)}" placeholder="Choice ${i + 1}" />
								${choices.length > 2 ? `<button type="button" class="admin-btn-sm danger" data-action="remove-choice" data-index="${i}">${icon("close")}</button>` : ""}
							</div>`,
							)
							.join("")}
					</div>
					${choices.length < 6 ? `<button type="button" class="outline-button" data-action="add-choice">${icon("add")} Add choice</button>` : ""}
					<label>Explanation</label>
					<textarea class="admin-textarea" name="explanation" maxlength="500">${esc(q.explanation)}</textarea>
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

	const tabs = [
		{ id: "overview", icon: "dashboard", label: "Dashboard" },
		{ id: "subjects", icon: "category", label: "Subjects" },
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
					<a class="brand-mark" href="index.html" aria-label="Trick-Ninza home"><img class="brand-mark-icon" src="public/favicon.png" alt=""></a>
					<span><span class="brand-name">Trick-Ninza</span><span class="brand-sub">Admin Console</span></span>
				</div>
				<p class="side-label">Manage</p>
				<nav class="side-nav" aria-label="Admin sections">
					${tabs.map((t) => `<button class="${state.tab === t.id ? "active" : ""}" data-action="tab" data-tab="${t.id}">${icon(t.icon)}<span class="side-nav-label">${t.label}</span></button>`).join("")}
				</nav>
				<a class="sidebar-info-button" href="index.html" style="text-decoration:none;">${icon("arrow_back")}<span>Public Site</span></a>
			</aside>
			<div class="workspace-main">
				<header class="topbar">
					<div class="desktop-heading">
						<p class="top-kicker">${isBootstrappedAdmin(state.user) ? "Owner Admin" : "Admin"}</p>
						<p class="top-title">${esc(tabs.find((t) => t.id === state.tab)?.label || "Dashboard")}</p>
					</div>
					<div class="top-actions">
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
}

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
		await signOutUser();
		return;
	}
	if (action === "tab") {
		state.tab = btn.dataset.tab;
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
			showToast(`Seed failed: ${err.message || err}`, "error");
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
	if (action === "edit-subject") {
		const s = state.data.subjects.find((x) => x.id === btn.dataset.id);
		if (s) {
			state.modal = { type: "subject", item: s };
			render();
		}
		return;
	}
	if (action === "new-trick") {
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
			showToast(`Action failed: ${err.message || err}`, "error");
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
			await saveSubject({
				id: String(fd.get("id")),
				label: String(fd.get("label")),
				kicker: String(fd.get("kicker")),
				copy: String(fd.get("copy")),
				sortOrder: Number(fd.get("sortOrder")),
			});
			state.modal = null;
			showToast("Subject updated.", "ok");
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
			await saveSiteSettings(
				{
					announcement: String(fd.get("announcement") || ""),
					heroSubtitle: String(fd.get("heroSubtitle") || ""),
					routineText: String(fd.get("routineText") || ""),
					featuredSubject: String(fd.get("featuredSubject") || "addition"),
				},
				state.user,
			);
			showToast("Site settings saved.", "ok");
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
		showToast(err.message || "Save failed.", "error");
	} finally {
		state.busy = false;
		render();
	}
});

onAuthChange(async (user) => {
	state.user = user;
	state.authReady = true;
	if (!user) {
		state.isAdmin = false;
		render();
		return;
	}
	try {
		await ensureUserProfile(user);
		state.isAdmin = await checkIsAdmin(user);
	} catch {
		state.isAdmin = false;
	}
	render();
	if (state.isAdmin) {
		await refreshData();
	}
});
