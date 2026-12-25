/*
 * Hidden admin console for Trick-Ninza.
 * Serves the admin page, handles sign-in, and provides a CRUD API for
 * tricks, quiz questions, and admin credentials.
 *
 * Routes (matched on the trailing path segment):
 *   GET  /admin                      -> admin page (HTML)
 *   POST /admin/auth                 -> sign in { email, password }
 *   GET  /admin/content              -> all tricks + questions + subjects
 *   POST /admin/tricks               -> create trick
 *   PUT  /admin/tricks/:id           -> update trick
 *   DELETE /admin/tricks/:id         -> delete trick (cascades its questions)
 *   POST /admin/questions            -> create question
 *   PUT  /admin/questions/:id        -> update question
 *   DELETE /admin/questions/:id      -> delete question
 *   PUT  /admin/credentials          -> change admin email/password
 */
import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2.47.10";

const corsHeaders = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
	"Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const DEMO_EMAIL = "admin@trickninza.local";
const DEMO_PASSWORD = "ninza-demo-2026";

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const fail = (status: number, message: string) => json({ error: message }, status);

function serviceClient() {
	return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
		auth: { persistSession: false },
	});
}

async function findSettingsRow(admin: SupabaseClient) {
	const { data, error } = await admin.from("admin_settings").select("user_id, email").limit(1).maybeSingle();
	if (error) throw new Error(error.message);
	return data;
}

async function userByEmail(admin: SupabaseClient, email: string): Promise<User | null> {
	const { data, error } = await admin.auth.admin.listUsers({ perPage: 200 });
	if (error) throw new Error(error.message);
	return data?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null;
}

// The demo admin account is created on first sign-in, never in a migration.
async function ensureDemoAdmin(admin: SupabaseClient) {
	const existing = await findSettingsRow(admin);
	if (existing) return existing;

	let user = await userByEmail(admin, DEMO_EMAIL);
	if (!user) {
		const { data: created, error } = await admin.auth.admin.createUser({
			email: DEMO_EMAIL,
			password: DEMO_PASSWORD,
			email_confirm: true,
		});
		if (error) throw new Error(error.message);
		user = created?.user ?? null;
	}
	if (!user) throw new Error("Could not resolve the demo admin account.");

	const { error: upsertError } = await admin
		.from("admin_settings")
		.upsert({ user_id: user.id, email: user.email!, updated_at: new Date().toISOString() });
	if (upsertError) throw new Error(upsertError.message);

	return { user_id: user.id, email: user.email! };
}

async function requireAdmin(req: Request): Promise<{ admin: SupabaseClient; user: User } | Response> {
	const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
	if (!token) return fail(401, "Sign in required.");
	const admin = serviceClient();
	const { data, error } = await admin.auth.getUser(token);
	if (error || !data?.user) return fail(401, "Your session has expired. Please sign in again.");
	const row = await findSettingsRow(admin);
	if (!row || row.user_id !== data.user.id) return fail(403, "This account is not the administrator.");
	return { admin, user: data.user };
}

function slugId(prefix: string, text: string): string {
	const base = text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 40);
	return `${prefix}-${base || "item"}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
	return req.json().catch(() => null);
}

const TRICK_FIELDS = ["subject_id", "title", "label", "duration", "tint", "description", "formula", "steps", "sort_order"];
const QUESTION_FIELDS = ["trick_id", "prompt", "equation", "choices", "answer", "explanation", "difficulty"];

function pickFields(body: Record<string, unknown>, fields: string[]) {
	const patch: Record<string, unknown> = {};
	for (const field of fields) if (field in body) patch[field] = body[field];
	return patch;
}

async function api(req: Request, path: string): Promise<Response> {
	const method = req.method;
	const parts = path.split("/").filter(Boolean); // ["admin", resource, id?]
	const resource = parts[1] || "";
	const id = parts[2] || null;

	if (resource === "auth") {
		if (method !== "POST") return fail(405, "Use POST to sign in.");
		const body = await readBody(req);
		const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
		const password = typeof body?.password === "string" ? body.password : "";
		if (!email || !password) return fail(400, "Email and password are required.");

		const admin = serviceClient();
		await ensureDemoAdmin(admin);

		const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
			auth: { persistSession: false },
		});
		const { data, error } = await anon.auth.signInWithPassword({ email, password });
		if (error || !data?.session) return fail(401, "Incorrect email or password.");

		const row = await findSettingsRow(admin);
		if (!row || row.user_id !== data.session.user.id) return fail(403, "This account is not the administrator.");

		return json({
			session: {
				access_token: data.session.access_token,
				expires_at: data.session.expires_at,
				user: { id: data.session.user.id, email: data.session.user.email },
			},
		});
	}

	const ctx = await requireAdmin(req);
	if (ctx instanceof Response) return ctx;
	const { admin, user } = ctx;

	if (resource === "content" && method === "GET") {
		const [subjects, tricks, questions] = await Promise.all([
			admin.from("subjects").select("*").order("sort_order"),
			admin.from("tricks").select("*").order("subject_id").order("sort_order"),
			admin.from("quiz_questions").select("*").order("trick_id"),
		]);
		for (const result of [subjects, tricks, questions]) if (result.error) return fail(500, result.error.message);
		return json({ subjects: subjects.data, tricks: tricks.data, questions: questions.data });
	}

	if (resource === "credentials" && (method === "PUT" || method === "POST")) {
		const body = await readBody(req);
		const newEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
		const newPassword = typeof body?.password === "string" ? body.password : "";
		const currentPassword = typeof body?.current_password === "string" ? body.current_password : "";
		if (!newEmail) return fail(400, "New email is required.");
		if (newPassword && newPassword.length < 8) return fail(400, "New password must be at least 8 characters.");
		if (!currentPassword) return fail(400, "Your current password is required.");

		// Re-verify the current password before allowing any credential change.
		const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
			auth: { persistSession: false },
		});
		const { error: verifyError } = await anon.auth.signInWithPassword({ email: user.email!, password: currentPassword });
		if (verifyError) return fail(403, "Your current password is not correct.");

		let emailChanged = false;
		let passwordChanged = false;
		if (newEmail !== user.email?.toLowerCase()) {
			const { error } = await admin.auth.admin.updateUserById(user.id, { email: newEmail });
			if (error) return fail(400, error.message);
			emailChanged = true;
		}
		if (newPassword) {
			const { error } = await admin.auth.admin.updateUserById(user.id, { password: newPassword });
			if (error) return fail(400, error.message);
			passwordChanged = true;
		}
		const { error: settingsError } = await admin
			.from("admin_settings")
			.update({ email: newEmail, updated_at: new Date().toISOString() })
			.eq("user_id", user.id);
		if (settingsError) return fail(500, settingsError.message);

		return json({ ok: true, emailChanged, passwordChanged });
	}

	if (resource === "tricks") {
		if (method === "GET") {
			const { data, error } = await admin.from("tricks").select("*").order("subject_id").order("sort_order");
			if (error) return fail(500, error.message);
			return json({ tricks: data });
		}
		const body = await readBody(req);
		if (!body) return fail(400, "Invalid request body.");
		if (method === "POST") {
			if (typeof body.title !== "string" || !body.title.trim()) return fail(400, "Title is required.");
			if (typeof body.subject_id !== "string" || !body.subject_id) return fail(400, "Subject is required.");
			const { data, error } = await admin
				.from("tricks")
				.insert({ ...pickFields(body, TRICK_FIELDS), id: slugId("trk", body.title) })
				.select()
				.maybeSingle();
			if (error) return fail(400, error.message);
			return json({ trick: data }, 201);
		}
		if (method === "PUT") {
			if (!id) return fail(400, "Trick id is required.");
			const { data, error } = await admin.from("tricks").update(pickFields(body, TRICK_FIELDS)).eq("id", id).select().maybeSingle();
			if (error) return fail(400, error.message);
			if (!data) return fail(404, "Trick not found.");
			return json({ trick: data });
		}
		if (method === "DELETE") {
			if (!id) return fail(400, "Trick id is required.");
			const { error } = await admin.from("tricks").delete().eq("id", id);
			if (error) return fail(400, error.message);
			return json({ ok: true });
		}
		return fail(405, "Method not allowed.");
	}

	if (resource === "questions") {
		if (method === "GET") {
			const { data, error } = await admin.from("quiz_questions").select("*").order("trick_id");
			if (error) return fail(500, error.message);
			return json({ questions: data });
		}
		const body = await readBody(req);
		if (!body) return fail(400, "Invalid request body.");
		if (method === "POST") {
			if (typeof body.prompt !== "string" || !body.prompt.trim()) return fail(400, "Prompt is required.");
			if (typeof body.trick_id !== "string" || !body.trick_id) return fail(400, "Trick is required.");
			if (!Array.isArray(body.choices) || body.choices.length < 2) return fail(400, "At least two choices are required.");
			const { data, error } = await admin
				.from("quiz_questions")
				.insert({ ...pickFields(body, QUESTION_FIELDS), id: slugId("q", body.prompt) })
				.select()
				.maybeSingle();
			if (error) return fail(400, error.message);
			return json({ question: data }, 201);
		}
		if (method === "PUT") {
			if (!id) return fail(400, "Question id is required.");
			const { data, error } = await admin.from("quiz_questions").update(pickFields(body, QUESTION_FIELDS)).eq("id", id).select().maybeSingle();
			if (error) return fail(400, error.message);
			if (!data) return fail(404, "Question not found.");
			return json({ question: data });
		}
		if (method === "DELETE") {
			if (!id) return fail(400, "Question id is required.");
			const { error } = await admin.from("quiz_questions").delete().eq("id", id);
			if (error) return fail(400, error.message);
			return json({ ok: true });
		}
		return fail(405, "Method not allowed.");
	}

	return fail(404, "Not found.");
}

Deno.serve(async (req: Request) => {
	if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

	try {
		const url = new URL(req.url);
		// The platform invokes this function under /functions/v1/admin; keep only the part after /admin.
		const rawPath = url.pathname.replace(/\/+$/, "");
		const adminIndex = rawPath.indexOf("/admin");
		const path = adminIndex === -1 ? rawPath : rawPath.slice(adminIndex);

		if (path === "/admin" || path === "") {
			if (req.method !== "GET") return fail(405, "Method not allowed.");
			return new Response(adminPage(), { headers: { ...corsHeaders, "Content-Type": "text/html; charset=utf-8" } });
		}

		if (!path.startsWith("/admin/")) return fail(404, "Not found.");
		return await api(req, path);
	} catch (err) {
		return fail(500, err instanceof Error ? err.message : "Unexpected server error.");
	}
});

function adminPage(): string {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>Trick-Ninza Admin</title>
<style>
	:root {
		--bg: #12100d; --panel: #1c1915; --line: #2e2a24; --ink: #f4efe7; --muted: #a89f92;
		--accent: #f0a23c; --accent-ink: #241a09; --danger: #e0553f; --ok: #5cb87a;
	}
	* { box-sizing: border-box; }
	body { margin: 0; background: var(--bg); color: var(--ink); font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.5; }
	header { display: flex; align-items: center; justify-content: space-between; padding: 16px 24px; border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--bg); z-index: 5; }
	header h1 { font-size: 18px; margin: 0; font-weight: 650; }
	header .who { color: var(--muted); font-size: 13px; margin-right: 12px; }
	main { max-width: 1080px; margin: 0 auto; padding: 24px; }
	.card { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 20px; margin-bottom: 20px; }
	h2 { margin: 0 0 4px; font-size: 17px; }
	.sub { color: var(--muted); font-size: 13px; margin: 0 0 16px; }
	label { display: block; font-size: 13px; color: var(--muted); margin: 12px 0 4px; }
	input, select, textarea { width: 100%; background: #241f19; color: var(--ink); border: 1px solid var(--line); border-radius: 9px; padding: 9px 12px; font: inherit; }
	input:focus, select:focus, textarea:focus { outline: 2px solid var(--accent); outline-offset: 1px; border-color: var(--accent); }
	textarea { min-height: 70px; resize: vertical; }
	.row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
	.row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
	button { cursor: pointer; border: 1px solid var(--line); background: #2a251f; color: var(--ink); border-radius: 9px; padding: 9px 16px; font: inherit; font-weight: 550; transition: filter .15s, transform .1s; }
	button:hover { filter: brightness(1.15); }
	button:active { transform: scale(.98); }
	button.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
	button.ghost { background: transparent; }
	button.danger { color: var(--danger); border-color: var(--danger); background: transparent; }
	button:disabled { opacity: .5; cursor: wait; }
	.error { color: var(--danger); font-size: 13px; margin-top: 10px; min-height: 18px; }
	.ok { color: var(--ok); font-size: 13px; margin-top: 10px; }
	table { width: 100%; border-collapse: collapse; font-size: 14px; }
	th { text-align: left; color: var(--muted); font-size: 12px; text-transform: uppercase; letter-spacing: .06em; padding: 8px 10px; border-bottom: 1px solid var(--line); }
	td { padding: 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
	tr.item:hover td { background: #241f19; }
	.pill { display: inline-block; padding: 2px 9px; border-radius: 99px; background: #2a251f; border: 1px solid var(--line); font-size: 12px; color: var(--muted); }
	.pill.add { color: #7fc4ff; } .pill.sub { color: #f7a58a; } .pill.mul { color: #9fd89b; }
	.actions { display: flex; gap: 8px; justify-content: flex-end; }
	.actions button { padding: 5px 12px; font-size: 13px; }
	#login-view, #credentials-view { max-width: 440px; margin: 48px auto; }
	.hidden { display: none !important; }
	.list-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
	.tabs { display: flex; gap: 8px; margin-bottom: 18px; }
	.tabs button { border-radius: 99px; }
	.tabs button.active { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
	.demo-note { background: #241f19; border: 1px dashed var(--line); border-radius: 10px; padding: 10px 14px; font-size: 13px; color: var(--muted); margin-top: 14px; }
	code { color: var(--accent); }
	dialog { background: var(--panel); color: var(--ink); border: 1px solid var(--line); border-radius: 14px; padding: 22px; width: min(640px, 92vw); }
	dialog::backdrop { background: rgba(0,0,0,.6); }
	dialog h3 { margin: 0 0 12px; }
	.modal-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 18px; }
	.choice-row { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
	.choice-row input { flex: 1; }
	.choice-row .correct-mark { font-size: 18px; width: 28px; text-align: center; cursor: pointer; user-select: none; }
</style>
</head>
<body>
<div id="login-view">
	<div class="card">
		<h2>Trick-Ninza admin</h2>
		<p class="sub">Sign in to manage tricks and quiz questions.</p>
		<form id="login-form">
			<label for="login-email">Email</label>
			<input id="login-email" type="email" autocomplete="username" required />
			<label for="login-password">Password</label>
			<input id="login-password" type="password" autocomplete="current-password" required />
			<div style="margin-top:16px"><button class="primary" type="submit" id="login-button">Sign in</button></div>
			<p class="error" id="login-error" role="alert"></p>
			<div class="demo-note">Demo access — email: <code>admin@trickninza.local</code> · password: <code>ninza-demo-2026</code></div>
		</form>
	</div>
</div>

<div id="app-view" class="hidden">
	<header>
		<h1>Trick-Ninza admin</h1>
		<div><span class="who" id="who"></span><button class="ghost" id="logout">Sign out</button></div>
	</header>
	<main>
		<div class="tabs">
			<button id="tab-content" class="active">Tricks &amp; questions</button>
			<button id="tab-credentials">Change credentials</button>
		</div>

		<section id="content-view">
			<div class="card">
				<div class="list-head">
					<div><h2>Tricks</h2><p class="sub">The mental-math tricks shown on the public pages.</p></div>
					<button class="primary" id="new-trick">Add trick</button>
				</div>
				<table><thead><tr><th>Trick</th><th>Subject</th><th>Label</th><th>Duration</th><th>Order</th><th></th></tr></thead><tbody id="tricks-body"></tbody></table>
			</div>
			<div class="card">
				<div class="list-head">
					<div><h2>Quiz questions</h2><p class="sub">Fixed questions attached to each trick.</p></div>
					<button class="primary" id="new-question">Add question</button>
				</div>
				<table><thead><tr><th>Question</th><th>Trick</th><th>Difficulty</th><th></th></tr></thead><tbody id="questions-body"></tbody></table>
			</div>
		</section>

		<section id="credentials-view" class="hidden">
			<div class="card" id="credentials-card">
				<h2>Change credentials</h2>
				<p class="sub">Update the admin email, the password, or both. You must confirm the current password.</p>
				<form id="credentials-form">
					<label for="cred-current">Current password</label>
					<input id="cred-current" type="password" autocomplete="current-password" required />
					<label for="cred-email">New email</label>
					<input id="cred-email" type="email" required />
					<label for="cred-password">New password <span style="font-weight:400">(leave blank to keep the current one)</span></label>
					<input id="cred-password" type="password" autocomplete="new-password" minlength="8" placeholder="At least 8 characters" />
					<div style="margin-top:16px"><button class="primary" type="submit">Save changes</button></div>
					<p class="error" id="cred-error" role="alert"></p>
					<p class="ok hidden" id="cred-ok"></p>
				</form>
			</div>
		</section>
	</main>
</div>

<dialog id="trick-dialog">
	<h3 id="trick-dialog-title">Add trick</h3>
	<form id="trick-form">
		<div class="row">
			<div><label>Subject</label><select id="tf-subject"></select></div>
			<div><label>Order</label><input id="tf-sort" type="number" value="0" /></div>
		</div>
		<label>Title</label><input id="tf-title" required />
		<div class="row-3">
			<div><label>Label</label><input id="tf-label" /></div>
			<div><label>Duration</label><input id="tf-duration" placeholder="5 min" /></div>
			<div><label>Tint</label><select id="tf-tint"><option value="saffron">saffron</option><option value="coral">coral</option><option value="blue">blue</option></select></div>
		</div>
		<label>Description</label><textarea id="tf-description" required></textarea>
		<label>Formula / example</label><input id="tf-formula" />
		<label>Steps (one per line)</label><textarea id="tf-steps"></textarea>
		<div class="modal-actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit" class="primary">Save trick</button></div>
		<p class="error" id="trick-error"></p>
	</form>
</dialog>

<dialog id="question-dialog">
	<h3 id="question-dialog-title">Add question</h3>
	<form id="question-form">
		<label>Trick</label><select id="qf-trick"></select>
		<label>Prompt</label><input id="qf-prompt" required />
		<label>Equation</label><input id="qf-equation" placeholder="456 + 328" />
		<label>Choices (tap the circle to mark the correct one)</label>
		<div id="qf-choices"></div>
		<button type="button" class="ghost" id="qf-add-choice">+ Add choice</button>
		<label>Explanation</label><textarea id="qf-explanation"></textarea>
		<div class="row">
			<div><label>Difficulty</label><select id="qf-difficulty"><option value="warm-up">warm-up</option><option value="stretch">stretch</option></select></div>
		</div>
		<div class="modal-actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit" class="primary">Save question</button></div>
		<p class="error" id="question-error"></p>
	</form>
</dialog>

<script>
(function () {
	"use strict";
	var fnBase = location.pathname.replace(/\\/+$/, "");
	var token = null;
	var content = { subjects: [], tricks: [], questions: [] };
	var editingTrickId = null;
	var editingQuestionId = null;

	function $(id) { return document.getElementById(id); }

	function esc(value) {
		return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
			return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c];
		});
	}

	async function call(path, options) {
		options = options || {};
		var headers = { "Content-Type": "application/json" };
		if (token) headers["Authorization"] = "Bearer " + token;
		var res = await fetch(fnBase + path, { method: options.method || "GET", headers: headers, body: options.body ? JSON.stringify(options.body) : undefined });
		var data = null;
		try { data = await res.json(); } catch (e) { /* non-JSON */ }
		if (!res.ok) throw new Error((data && data.error) || "Request failed (" + res.status + ")");
		return data;
	}

	function showApp() {
		$("login-view").classList.add("hidden");
		$("app-view").classList.remove("hidden");
	}

	async function loadContent() {
		content = await call("/admin/content");
		renderTricks();
		renderQuestions();
		fillSubjectSelect();
		fillTrickSelect();
	}

	function subjectPill(id) {
		var s = content.subjects.find(function (x) { return x.id === id; });
		var cls = id === "addition" ? "add" : id === "subtraction" ? "sub" : "mul";
		return '<span class="pill ' + cls + '">' + esc(s ? s.label : id) + "</span>";
	}

	function renderTricks() {
		var rows = content.tricks.map(function (t) {
			return '<tr class="item" data-id="' + esc(t.id) + '"><td><strong>' + esc(t.title) + "</strong><br><small style='color:var(--muted)'>" + esc(t.id) + "</small></td>" +
				"<td>" + subjectPill(t.subject_id) + "</td><td>" + esc(t.label) + "</td><td>" + esc(t.duration) + "</td><td>" + esc(t.sort_order) + "</td>" +
				'<td class="actions"><button data-edit="' + esc(t.id) + '">Edit</button><button class="danger" data-del="' + esc(t.id) + '">Delete</button></td></tr>';
		});
		$("tricks-body").innerHTML = rows.join("") || '<tr><td colspan="6" style="color:var(--muted)">No tricks yet.</td></tr>';
	}

	function renderQuestions() {
		var rows = content.questions.map(function (q) {
			var trick = content.tricks.find(function (t) { return t.id === q.trick_id; });
			return '<tr class="item" data-id="' + esc(q.id) + '"><td><strong>' + esc(q.prompt) + '</strong><br><small style="color:var(--muted)">' + esc(q.equation) + " = " + esc(q.answer) + "</small></td>" +
				"<td>" + esc(trick ? trick.title : q.trick_id) + "</td><td><span class='pill'>" + esc(q.difficulty) + "</span></td>" +
				'<td class="actions"><button data-edit="' + esc(q.id) + '">Edit</button><button class="danger" data-del="' + esc(q.id) + '">Delete</button></td></tr>';
		});
		$("questions-body").innerHTML = rows.join("") || '<tr><td colspan="4" style="color:var(--muted)">No questions yet.</td></tr>';
	}

	function fillSubjectSelect() {
		$("tf-subject").innerHTML = content.subjects.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.label) + "</option>"; }).join("");
	}

	function fillTrickSelect() {
		$("qf-trick").innerHTML = content.tricks.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.title) + "</option>"; }).join("");
	}

	// ---- login ----
	$("login-form").addEventListener("submit", async function (e) {
		e.preventDefault();
		var btn = $("login-button");
		btn.disabled = true;
		$("login-error").textContent = "";
		try {
			var data = await call("/admin/auth", { method: "POST", body: { email: $("login-email").value, password: $("login-password").value } });
			token = data.session.access_token;
			$("who").textContent = data.session.user.email || "";
			$("cred-email").value = data.session.user.email || "";
			showApp();
			await loadContent();
		} catch (err) {
			$("login-error").textContent = err.message;
		} finally {
			btn.disabled = false;
		}
	});

	$("logout").addEventListener("click", function () {
		token = null;
		$("app-view").classList.add("hidden");
		$("login-view").classList.remove("hidden");
		$("login-password").value = "";
	});

	// ---- tabs ----
	$("tab-content").addEventListener("click", function () {
		$("tab-content").classList.add("active");
		$("tab-credentials").classList.remove("active");
		$("content-view").classList.remove("hidden");
		$("credentials-view").classList.add("hidden");
	});
	$("tab-credentials").addEventListener("click", function () {
		$("tab-credentials").classList.add("active");
		$("tab-content").classList.remove("active");
		$("credentials-view").classList.remove("hidden");
		$("content-view").classList.add("hidden");
	});

	// ---- trick dialog ----
	function openTrickDialog(trick) {
		editingTrickId = trick ? trick.id : null;
		$("trick-dialog-title").textContent = trick ? "Edit trick" : "Add trick";
		$("trick-error").textContent = "";
		$("tf-subject").value = trick ? trick.subject_id : content.subjects[0] ? content.subjects[0].id : "addition";
		$("tf-title").value = trick ? trick.title : "";
		$("tf-label").value = trick ? trick.label : "";
		$("tf-duration").value = trick ? trick.duration : "5 min";
		$("tf-tint").value = trick ? trick.tint : "saffron";
		$("tf-description").value = trick ? trick.description : "";
		$("tf-formula").value = trick ? trick.formula : "";
		$("tf-steps").value = trick ? trick.steps.join("\\n") : "";
		$("tf-sort").value = trick ? trick.sort_order : content.tricks.length + 1;
		$("trick-dialog").showModal();
	}

	$("new-trick").addEventListener("click", function () { openTrickDialog(null); });

	$("trick-form").addEventListener("submit", async function (e) {
		e.preventDefault();
		var body = {
			subject_id: $("tf-subject").value,
			title: $("tf-title").value.trim(),
			label: $("tf-label").value.trim() || "Trick",
			duration: $("tf-duration").value.trim() || "5 min",
			tint: $("tf-tint").value,
			description: $("tf-description").value.trim(),
			formula: $("tf-formula").value.trim(),
			steps: $("tf-steps").value.split("\\n").map(function (s) { return s.trim(); }).filter(Boolean),
			sort_order: Number($("tf-sort").value) || 0,
		};
		try {
			if (editingTrickId) await call("/admin/tricks/" + encodeURIComponent(editingTrickId), { method: "PUT", body: body });
			else await call("/admin/tricks", { method: "POST", body: body });
			$("trick-dialog").close();
			await loadContent();
		} catch (err) {
			$("trick-error").textContent = err.message;
		}
	});

	// ---- question dialog ----
	function choiceRow(text, isCorrect) {
		var div = document.createElement("div");
		div.className = "choice-row";
		var mark = document.createElement("span");
		mark.className = "correct-mark";
		mark.title = "Mark as the correct answer";
		mark.textContent = isCorrect ? "\\u25C9" : "\\u25CB";
		if (isCorrect) mark.style.color = "var(--ok)";
		var input = document.createElement("input");
		input.type = "text";
		input.value = text || "";
		input.placeholder = "Answer choice";
		var remove = document.createElement("button");
		remove.type = "button";
		remove.className = "ghost";
		remove.textContent = "\\u00D7";
		remove.setAttribute("aria-label", "Remove choice");
		div.appendChild(mark);
		div.appendChild(input);
		div.appendChild(remove);
		mark.addEventListener("click", function () {
			document.querySelectorAll("#qf-choices .correct-mark").forEach(function (m) { m.textContent = "\\u25CB"; m.style.color = ""; });
			mark.textContent = "\\u25C9";
			mark.style.color = "var(--ok)";
		});
		remove.addEventListener("click", function () { div.remove(); });
		return div;
	}

	function openQuestionDialog(question) {
		editingQuestionId = question ? question.id : null;
		$("question-dialog-title").textContent = question ? "Edit question" : "Add question";
		$("question-error").textContent = "";
		fillTrickSelect();
		$("qf-trick").value = question ? question.trick_id : content.tricks[0] ? content.tricks[0].id : "";
		$("qf-prompt").value = question ? question.prompt : "";
		$("qf-equation").value = question ? question.equation : "";
		$("qf-explanation").value = question ? question.explanation : "";
		$("qf-difficulty").value = question ? question.difficulty : "warm-up";
		var choices = $("qf-choices");
		choices.innerHTML = "";
		if (question) {
			question.choices.forEach(function (c) { choices.appendChild(choiceRow(c, c === question.answer)); });
		} else {
			choices.appendChild(choiceRow("", false));
			choices.appendChild(choiceRow("", true));
		}
		$("question-dialog").showModal();
	}

	$("new-question").addEventListener("click", function () {
		if (!content.tricks.length) { alert("Add a trick first — questions attach to tricks."); return; }
		openQuestionDialog(null);
	});

	$("qf-add-choice").addEventListener("click", function () { $("qf-choices").appendChild(choiceRow("", false)); });

	$("question-form").addEventListener("submit", async function (e) {
		e.preventDefault();
		var rows = Array.from(document.querySelectorAll("#qf-choices .choice-row"));
		var choices = rows.map(function (r) { return r.querySelector("input").value.trim(); }).filter(Boolean);
		var marks = rows.map(function (r) { return r.querySelector(".correct-mark").textContent === "\\u25C9"; });
		var correctIndex = marks.indexOf(true);
		if (correctIndex === -1 || choices.length < 2) {
			$("question-error").textContent = "Add at least two choices and mark one as correct.";
			return;
		}
		var body = {
			trick_id: $("qf-trick").value,
			prompt: $("qf-prompt").value.trim(),
			equation: $("qf-equation").value.trim(),
			choices: choices,
			answer: choices[correctIndex],
			explanation: $("qf-explanation").value.trim(),
			difficulty: $("qf-difficulty").value,
		};
		try {
			if (editingQuestionId) await call("/admin/questions/" + encodeURIComponent(editingQuestionId), { method: "PUT", body: body });
			else await call("/admin/questions", { method: "POST", body: body });
			$("question-dialog").close();
			await loadContent();
		} catch (err) {
			$("question-error").textContent = err.message;
		}
	});

	// ---- table actions ----
	function findTrick(id) { return content.tricks.find(function (t) { return t.id === id; }); }
	function findQuestion(id) { return content.questions.find(function (q) { return q.id === id; }); }

	$("tricks-body").addEventListener("click", async function (e) {
		var edit = e.target.closest("[data-edit]");
		var del = e.target.closest("[data-del]");
		if (edit) { openTrickDialog(findTrick(edit.dataset.edit)); return; }
		if (del) {
			var id = del.dataset.del;
			if (!confirm("Delete this trick? Its quiz questions are deleted too.")) return;
			try { await call("/admin/tricks/" + encodeURIComponent(id), { method: "DELETE" }); await loadContent(); }
			catch (err) { alert(err.message); }
		}
	});

	$("questions-body").addEventListener("click", async function (e) {
		var edit = e.target.closest("[data-edit]");
		var del = e.target.closest("[data-del]");
		if (edit) { openQuestionDialog(findQuestion(edit.dataset.edit)); return; }
		if (del) {
			var id = del.dataset.del;
			if (!confirm("Delete this question?")) return;
			try { await call("/admin/questions/" + encodeURIComponent(id), { method: "DELETE" }); await loadContent(); }
			catch (err) { alert(err.message); }
		}
	});

	// ---- credentials ----
	$("credentials-form").addEventListener("submit", async function (e) {
		e.preventDefault();
		$("cred-error").textContent = "";
		$("cred-ok").classList.add("hidden");
		var body = {
			email: $("cred-email").value.trim(),
			password: $("cred-password").value,
			current_password: $("cred-current").value,
		};
		if (body.password && body.password.length < 8) { $("cred-error").textContent = "New password must be at least 8 characters."; return; }
		try {
			var data = await call("/admin/credentials", { method: "PUT", body: body });
			$("cred-password").value = "";
			$("cred-current").value = "";
			var ok = $("cred-ok");
			ok.textContent = "Credentials updated" + (data.emailChanged ? " — email changed" : "") + (data.passwordChanged ? " — password changed" : "") + (data.emailChanged && data.passwordChanged ? "" : "").replace(/$/, ".");
			ok.classList.remove("hidden");
			var who = await call("/admin/content"); // refresh name display lazily
			$("who").textContent = who && who.subjects ? $("who").textContent : $("who").textContent;
		} catch (err) {
			$("cred-error").textContent = err.message;
		}
	});

	document.querySelectorAll("dialog [data-close]").forEach(function (btn) {
		btn.addEventListener("click", function () { btn.closest("dialog").close(); });
	});
})();
</script>
</body>
</html>`;
}
