import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

// Serve only public frontend assets (avoid exposing repo configs, scripts, or supabase files).
app.use("/src", express.static(path.join(__dirname, "src")));
app.use("/fonts", express.static(path.join(__dirname, "fonts")));
app.use("/public", express.static(path.join(__dirname, "public")));

const htmlPages = new Map([
	["/", "index.html"],
	["/index.html", "index.html"],
	["/addition", "addition.html"],
	["/addition.html", "addition.html"],
	["/subtraction", "subtraction.html"],
	["/subtraction.html", "subtraction.html"],
	["/google716256c5752fd8c5.html", "google716256c5752fd8c5.html"],
]);

for (const [route, file] of htmlPages.entries()) {
	app.get(route, (_req, res) => {
		res.sendFile(path.join(__dirname, file));
	});
}

// SPA-style fallback for unknown routes.
app.get("/{*splat}", (_req, res) => {
	res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
	console.log(`Trick-Ninza server running at http://${HOST}:${PORT}`);
});
