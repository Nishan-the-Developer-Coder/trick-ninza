// Firebase client module for Trick-Ninza (Zero-build CDN Modular SDK v11.4.0).
// Provides Google Auth, catalog loading, cloud progress tracking, and admin CRUD.

import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js";
import {
	getAuth,
	GoogleAuthProvider,
	onAuthStateChanged,
	signInWithPopup,
	signOut,
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js";
import {
	getFirestore,
	collection,
	doc,
	getDoc,
	getDocFromServer,
	getDocs,
	setDoc,
	updateDoc,
	deleteDoc,
	addDoc,
	query,
	where,
	limit,
	writeBatch,
	serverTimestamp,
	increment,
	arrayUnion,
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";

import {
	BOOTSTRAPPED_ADMIN_EMAIL,
	DEFAULT_SUBJECTS,
	DEFAULT_TRICKS,
	DEFAULT_QUESTIONS,
	DEFAULT_SITE_SETTINGS,
	sanitizeSubjectPayload,
	sanitizeTrickPayload,
	sanitizeQuestionPayload,
	sanitizeSettingsPayload,
	slugId,
	isValidId,
} from "./data.js";

export const OperationType = Object.freeze({
	CREATE: "create",
	UPDATE: "update",
	DELETE: "delete",
	LIST: "list",
	GET: "get",
	WRITE: "write",
});

let initPromise = null;
let appInstance = null;
let authInstance = null;
let dbInstance = null;
let googleProvider = null;

export async function initFirebase() {
	if (initPromise) return initPromise;
	initPromise = (async () => {
		const configUrl = new URL("../firebase-applet-config.json", import.meta.url);
		const res = await fetch(configUrl);
		if (!res.ok) throw new Error("Failed to load Firebase configuration.");
		const cfg = await res.json();
		appInstance = getApps().length ? getApp() : initializeApp(cfg);
		authInstance = getAuth(appInstance);
		// Explicitly pass firestoreDatabaseId from firebase-applet-config.json.
		dbInstance = getFirestore(appInstance, cfg.firestoreDatabaseId);
		googleProvider = new GoogleAuthProvider();
		googleProvider.setCustomParameters({ prompt: "select_account" });

		// Startup connectivity validation.
		try {
			await getDocFromServer(doc(dbInstance, "test", "connection"));
		} catch (error) {
			if (error instanceof Error && error.message.includes("the client is offline")) {
				console.error("Please check your Firebase configuration.");
			}
		}

		return { app: appInstance, auth: authInstance, db: dbInstance, config: cfg };
	})();
	return initPromise;
}

export function handleFirestoreError(error, operationType, path) {
	const currentUser = authInstance?.currentUser;
	const errInfo = {
		error: error instanceof Error ? error.message : String(error),
		authInfo: {
			userId: currentUser?.uid ?? null,
			email: currentUser?.email ?? null,
			emailVerified: currentUser?.emailVerified ?? null,
			isAnonymous: currentUser?.isAnonymous ?? null,
			tenantId: currentUser?.tenantId ?? null,
			providerInfo:
				currentUser?.providerData?.map((p) => ({
					providerId: p.providerId,
					email: p.email,
				})) || [],
		},
		operationType,
		path,
	};
	console.error("Firestore Error:", JSON.stringify(errInfo));
	throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGoogle() {
	const { auth } = await initFirebase();
	return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
	const { auth } = await initFirebase();
	return signOut(auth);
}

export async function onAuthChange(callback) {
	const { auth } = await initFirebase();
	return onAuthStateChanged(auth, callback);
}

export function isBootstrappedAdmin(user) {
	return Boolean(user && user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL);
}

export async function checkIsAdmin(user) {
	if (!user || !user.emailVerified) return false;
	if (isBootstrappedAdmin(user)) return true;
	const { db } = await initFirebase();
	const path = `admins/${user.uid}`;
	try {
		const snap = await getDoc(doc(db, "admins", user.uid));
		return snap.exists();
	} catch (error) {
		handleFirestoreError(error, OperationType.GET, path);
	}
}

export async function ensureUserProfile(user) {
	if (!user || !user.emailVerified) return null;
	const { db } = await initFirebase();
	const userRef = doc(db, "users", user.uid);
	const privateRef = doc(db, "users", user.uid, "private", "info");
	const displayName = String(user.displayName || user.email?.split("@")[0] || "Learner").slice(0, 100);
	const photoURL = String(user.photoURL || "").slice(0, 500);
	const email = String(user.email || "").slice(0, 254);

	try {
		const snap = await getDoc(userRef);
		const batch = writeBatch(db);
		if (!snap.exists()) {
			const freshProfile = {
				uid: user.uid,
				displayName,
				photoURL,
				totalAttempts: 0,
				totalCorrect: 0,
				streak: 0,
				bestStreak: 0,
				masteredTricks: [],
				lastActiveAt: serverTimestamp(),
				createdAt: serverTimestamp(),
				updatedAt: serverTimestamp(),
			};
			batch.set(userRef, freshProfile);
			batch.set(privateRef, {
				uid: user.uid,
				email,
				updatedAt: serverTimestamp(),
			});
			await batch.commit();
			return {
				uid: user.uid,
				displayName,
				photoURL,
				totalAttempts: 0,
				totalCorrect: 0,
				streak: 0,
				bestStreak: 0,
				masteredTricks: [],
			};
		} else {
			const existing = snap.data();
			if (existing.displayName !== displayName || existing.photoURL !== photoURL) {
				batch.update(userRef, {
					displayName,
					photoURL,
					lastActiveAt: serverTimestamp(),
					updatedAt: serverTimestamp(),
				});
			}
			batch.set(
				privateRef,
				{
					uid: user.uid,
					email,
					updatedAt: serverTimestamp(),
				},
				{ merge: true },
			);
			await batch.commit();
			return { ...existing, displayName, photoURL };
		}
	} catch (error) {
		handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
	}
}

export async function loadCatalog() {
	const { db } = await initFirebase();
	let subjectsList = [...DEFAULT_SUBJECTS];
	let tricksList = [...DEFAULT_TRICKS];
	let questionsList = [...DEFAULT_QUESTIONS];
	let siteSettings = { ...DEFAULT_SITE_SETTINGS };
	let source = "default";

	try {
		const [subSnap, trkSnap, qSnap, setSnap] = await Promise.all([
			getDocs(query(collection(db, "subjects"), limit(100))),
			getDocs(query(collection(db, "tricks"), limit(200))),
			getDocs(query(collection(db, "quiz_questions"), limit(500))),
			getDoc(doc(db, "settings", "site")),
		]);

		if (!subSnap.empty) {
			subjectsList = subSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
			source = "firestore";
		}
		if (!trkSnap.empty) {
			tricksList = trkSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
			source = "firestore";
		}
		if (!qSnap.empty) {
			questionsList = qSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
			source = "firestore";
		}
		if (setSnap.exists()) {
			siteSettings = { ...DEFAULT_SITE_SETTINGS, ...setSnap.data() };
		}
	} catch (error) {
		console.warn("Using built-in catalog fallback:", error?.message || error);
	}

	return { subjectsList, tricksList, questionsList, siteSettings, source };
}

export async function recordPracticeAttempt(user, currentProfile, attempt) {
	if (!user || !user.emailVerified) return null;
	const { db } = await initFirebase();
	const attemptRef = doc(collection(db, "practice_attempts"));
	const userRef = doc(db, "users", user.uid);

	const nextAttempts = (currentProfile?.totalAttempts || 0) + 1;
	const nextCorrect = (currentProfile?.totalCorrect || 0) + (attempt.isCorrect ? 1 : 0);
	const nextStreak = attempt.isCorrect ? (currentProfile?.streak || 0) + 1 : 0;
	const nextBestStreak = Math.max(currentProfile?.bestStreak || 0, nextStreak);
	const masteredSet = new Set(Array.isArray(currentProfile?.masteredTricks) ? currentProfile.masteredTricks : []);
	if (attempt.isCorrect && attempt.trickId && isValidId(attempt.trickId)) {
		masteredSet.add(attempt.trickId);
	}
	const masteredTricks = Array.from(masteredSet).slice(0, 100);

	try {
		const batch = writeBatch(db);
		batch.set(attemptRef, {
			userId: user.uid,
			questionId: String(attempt.questionId || "unknown").slice(0, 160),
			trickId: isValidId(attempt.trickId) ? attempt.trickId : "add-left-right",
			subjectId: isValidId(attempt.subjectId) ? attempt.subjectId : "addition",
			equation: String(attempt.equation || "").slice(0, 200),
			selectedChoice: String(attempt.selectedChoice || "").slice(0, 200),
			isCorrect: Boolean(attempt.isCorrect),
			isGenerated: Boolean(attempt.isGenerated),
			createdAt: serverTimestamp(),
		});
		batch.update(userRef, {
			totalAttempts: increment(1),
			...(attempt.isCorrect ? { totalCorrect: increment(1) } : {}),
			streak: nextStreak,
			bestStreak: nextBestStreak,
			...(attempt.isCorrect && attempt.trickId && isValidId(attempt.trickId) && masteredSet.size <= 100
				? { masteredTricks: arrayUnion(attempt.trickId) }
				: {}),
			lastActiveAt: serverTimestamp(),
			updatedAt: serverTimestamp(),
		});
		await batch.commit();
		return {
			...(currentProfile || {}),
			totalAttempts: nextAttempts,
			totalCorrect: nextCorrect,
			streak: nextStreak,
			bestStreak: nextBestStreak,
			masteredTricks,
		};
	} catch (error) {
		handleFirestoreError(error, OperationType.WRITE, "practice_attempts");
	}
}

export async function loadUserAttempts(uid, maxCount = 30) {
	if (!uid) return [];
	const { db } = await initFirebase();
	try {
		const snap = await getDocs(query(collection(db, "practice_attempts"), where("userId", "==", uid), limit(maxCount)));
		return snap.docs
			.map((d) => ({ id: d.id, ...d.data() }))
			.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
	} catch (error) {
		handleFirestoreError(error, OperationType.LIST, "practice_attempts");
	}
}

// ---------------- ADMIN OPERATIONS ----------------

export async function seedDefaultContent(adminUser) {
	if (!adminUser) throw new Error("Sign in required.");
	const { db } = await initFirebase();
	const chunkSize = 5; // Keeps rule lookups well under Firestore's 20-call batch limit even for non-owner admins.
	let stage = "seed_default_content/subjects";
	try {
		// 1. Seed subjects first (0 cross-doc lookups).
		const subjectBatch = writeBatch(db);
		for (const subject of DEFAULT_SUBJECTS) {
			const clean = sanitizeSubjectPayload(subject, subject.id);
			subjectBatch.set(doc(db, "subjects", clean.id), { ...clean, updatedAt: serverTimestamp() });
		}
		await subjectBatch.commit();

		// 2. Seed default site settings (0 cross-doc lookups).
		stage = "seed_default_content/settings/site";
		const cleanSettings = sanitizeSettingsPayload(DEFAULT_SITE_SETTINGS);
		await setDoc(doc(db, "settings", "site"), {
			...cleanSettings,
			updatedAt: serverTimestamp(),
			updatedBy: adminUser.uid,
		});

		// 3. Seed tricks in small batches (<= 5 existsAfter() checks per batch).
		for (let i = 0; i < DEFAULT_TRICKS.length; i += chunkSize) {
			const slice = DEFAULT_TRICKS.slice(i, i + chunkSize);
			stage = `seed_default_content/tricks/${slice[0].id}`;
			const trickBatch = writeBatch(db);
			for (const trick of slice) {
				const clean = sanitizeTrickPayload(trick, trick.id);
				trickBatch.set(doc(db, "tricks", clean.id), { ...clean, updatedAt: serverTimestamp() });
			}
			await trickBatch.commit();
		}

		// 4. Seed quiz questions in small batches (<= 5 existsAfter() checks per batch).
		for (let i = 0; i < DEFAULT_QUESTIONS.length; i += chunkSize) {
			const slice = DEFAULT_QUESTIONS.slice(i, i + chunkSize);
			stage = `seed_default_content/quiz_questions/${slice[0].id}`;
			const qBatch = writeBatch(db);
			for (const q of slice) {
				const clean = sanitizeQuestionPayload(q, q.id);
				qBatch.set(doc(db, "quiz_questions", clean.id), { ...clean, updatedAt: serverTimestamp() });
			}
			await qBatch.commit();
		}

		return {
			subjects: DEFAULT_SUBJECTS.length,
			tricks: DEFAULT_TRICKS.length,
			questions: DEFAULT_QUESTIONS.length,
		};
	} catch (error) {
		handleFirestoreError(error, OperationType.WRITE, stage);
	}
}

export async function loadAdminDashboardData() {
	const { db } = await initFirebase();
	try {
		const [subSnap, trkSnap, qSnap, userSnap, attSnap, adminSnap, setSnap] = await Promise.all([
			getDocs(query(collection(db, "subjects"), limit(100))),
			getDocs(query(collection(db, "tricks"), limit(200))),
			getDocs(query(collection(db, "quiz_questions"), limit(500))),
			getDocs(query(collection(db, "users"), limit(100))),
			getDocs(query(collection(db, "practice_attempts"), limit(100))),
			getDocs(query(collection(db, "admins"), limit(50))),
			getDoc(doc(db, "settings", "site")),
		]);

		const subjects = subSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
		const tricks = trkSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
		const questions = qSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
		const admins = adminSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
		const attempts = attSnap.docs
			.map((d) => ({ id: d.id, ...d.data() }))
			.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

		const users = await Promise.all(
			userSnap.docs.map(async (d) => {
				const data = { id: d.id, ...d.data(), email: "" };
				try {
					const priv = await getDoc(doc(db, "users", d.id, "private", "info"));
					if (priv.exists()) data.email = priv.data().email || "";
				} catch {
					// Ignore missing private doc.
				}
				return data;
			}),
		);

		const settings = setSnap.exists() ? { ...DEFAULT_SITE_SETTINGS, ...setSnap.data() } : { ...DEFAULT_SITE_SETTINGS };

		return { subjects, tricks, questions, users, attempts, admins, settings };
	} catch (error) {
		handleFirestoreError(error, OperationType.LIST, "admin_dashboard");
	}
}

export async function saveSubject(input) {
	const { db } = await initFirebase();
	const clean = sanitizeSubjectPayload(input, input.id);
	try {
		await setDoc(doc(db, "subjects", clean.id), { ...clean, updatedAt: serverTimestamp() });
		return clean;
	} catch (error) {
		handleFirestoreError(error, OperationType.WRITE, `subjects/${clean.id}`);
	}
}

export async function deleteSubject(subjectId) {
	if (!isValidId(subjectId)) throw new Error("Invalid subject ID.");
	const { db } = await initFirebase();
	try {
		const trkSnap = await getDocs(query(collection(db, "tricks"), where("subjectId", "==", subjectId), limit(200)));
		const refsToDelete = [];
		for (const trkDoc of trkSnap.docs) {
			const qSnap = await getDocs(query(collection(db, "quiz_questions"), where("trickId", "==", trkDoc.id), limit(100)));
			for (const qDoc of qSnap.docs) {
				refsToDelete.push(qDoc.ref);
			}
			refsToDelete.push(trkDoc.ref);
		}
		refsToDelete.push(doc(db, "subjects", subjectId));

		for (let i = 0; i < refsToDelete.length; i += 400) {
			const batch = writeBatch(db);
			for (const ref of refsToDelete.slice(i, i + 400)) {
				batch.delete(ref);
			}
			await batch.commit();
		}
	} catch (error) {
		handleFirestoreError(error, OperationType.DELETE, `subjects/${subjectId}`);
	}
}

export async function saveTrick(input, existingId = null) {
	const { db } = await initFirebase();
	const id = existingId || slugId("trk", input.title);
	const clean = sanitizeTrickPayload(input, id);
	try {
		await setDoc(doc(db, "tricks", clean.id), { ...clean, updatedAt: serverTimestamp() });
		return clean;
	} catch (error) {
		handleFirestoreError(error, OperationType.WRITE, `tricks/${clean.id}`);
	}
}

export async function deleteTrick(trickId) {
	if (!isValidId(trickId)) throw new Error("Invalid trick ID.");
	const { db } = await initFirebase();
	try {
		const qSnap = await getDocs(query(collection(db, "quiz_questions"), where("trickId", "==", trickId), limit(100)));
		const batch = writeBatch(db);
		for (const qDoc of qSnap.docs) {
			batch.delete(qDoc.ref);
		}
		batch.delete(doc(db, "tricks", trickId));
		await batch.commit();
	} catch (error) {
		handleFirestoreError(error, OperationType.DELETE, `tricks/${trickId}`);
	}
}

export async function saveQuestion(input, existingId = null) {
	const { db } = await initFirebase();
	const id = existingId || slugId("q", input.equation || input.prompt);
	const clean = sanitizeQuestionPayload(input, id);
	try {
		await setDoc(doc(db, "quiz_questions", clean.id), { ...clean, updatedAt: serverTimestamp() });
		return clean;
	} catch (error) {
		handleFirestoreError(error, OperationType.WRITE, `quiz_questions/${clean.id}`);
	}
}

export async function deleteQuestion(questionId) {
	if (!isValidId(questionId)) throw new Error("Invalid question ID.");
	const { db } = await initFirebase();
	try {
		await deleteDoc(doc(db, "quiz_questions", questionId));
	} catch (error) {
		handleFirestoreError(error, OperationType.DELETE, `quiz_questions/${questionId}`);
	}
}

export async function deleteAttempt(attemptId) {
	if (!isValidId(attemptId)) throw new Error("Invalid attempt ID.");
	const { db } = await initFirebase();
	try {
		await deleteDoc(doc(db, "practice_attempts", attemptId));
	} catch (error) {
		handleFirestoreError(error, OperationType.DELETE, `practice_attempts/${attemptId}`);
	}
}

export async function saveSiteSettings(input, adminUser) {
	if (!adminUser) throw new Error("Sign in required.");
	const { db } = await initFirebase();
	const clean = sanitizeSettingsPayload(input);
	try {
		await setDoc(doc(db, "settings", "site"), {
			...clean,
			updatedAt: serverTimestamp(),
			updatedBy: adminUser.uid,
		});
		return clean;
	} catch (error) {
		handleFirestoreError(error, OperationType.WRITE, "settings/site");
	}
}

export async function grantAdmin(targetUser, adminUser) {
	if (!adminUser) throw new Error("Sign in required.");
	const uid = String(targetUser.uid || "").trim();
	const email = String(targetUser.email || "").trim().slice(0, 254);
	const displayName = String(targetUser.displayName || "").trim().slice(0, 100);
	if (!isValidId(uid)) throw new Error("Valid Firebase Auth UID is required.");
	if (!email || !email.includes("@")) throw new Error("Valid email address is required.");
	const { db } = await initFirebase();
	try {
		await setDoc(doc(db, "admins", uid), {
			uid,
			email,
			displayName,
			addedBy: adminUser.uid,
			createdAt: serverTimestamp(),
		});
	} catch (error) {
		handleFirestoreError(error, OperationType.CREATE, `admins/${uid}`);
	}
}

export async function revokeAdmin(uid) {
	if (!isValidId(uid)) throw new Error("Invalid UID.");
	const { db } = await initFirebase();
	try {
		await deleteDoc(doc(db, "admins", uid));
	} catch (error) {
		handleFirestoreError(error, OperationType.DELETE, `admins/${uid}`);
	}
}
