// Shared default catalog for Trick-Ninza (Addition, Subtraction, Multiplication).
// Mirrors the Firestore blueprint schema so pages work immediately and admins can seed/sync Firestore.

export const BOOTSTRAPPED_ADMIN_EMAIL = "nishansinghagomunda@gmail.com";

export const VALID_SUBJECT_IDS = ["addition", "subtraction", "multiplication"];
export const VALID_TINTS = ["saffron", "coral", "blue"];
export const VALID_DIFFICULTIES = ["warm-up", "stretch", "challenge"];
export const VALID_DEFAULT_DIFFICULTIES = ["all", "warm-up", "stretch", "challenge"];
export const VALID_ANNOUNCEMENT_TONES = ["info", "success", "warning"];
export const VALID_THEMES = ["ocean", "forest", "sunset", "lavender", "midnight"];

export const DEFAULT_SUBJECTS = [
	{
		id: "addition",
		label: "Addition",
		kicker: "Addition foundations",
		copy: "Fast addition is knowing which place-value move to look for first.",
		sortOrder: 1,
	},
	{
		id: "subtraction",
		label: "Subtraction",
		kicker: "Subtraction foundations",
		copy: "Subtract with less borrowing by rounding, complementing, and working in friendly chunks.",
		sortOrder: 2,
	},
	{
		id: "multiplication",
		label: "Multiplication",
		kicker: "Multiplication foundations",
		copy: "Multiply larger numbers in your head with digit patterns, halving, squares, and friendly bases.",
		sortOrder: 3,
	},
];

export const DEFAULT_TRICKS = [
	// ---- Addition (10) ----
	{
		id: "add-left-right",
		subjectId: "addition",
		title: "Left-to-right addition",
		label: "Start here",
		duration: "4 min",
		tint: "saffron",
		description:
			"Process numbers from left to right to match how your mind reads digits. Add the highest place values first, then finish with the ones.",
		formula: "$$456 + 328 = 700 + 70 + 14 = 784$$",
		steps: [
			"Add the hundreds: $400 + 300 = 700$.",
			"Add the tens: $50 + 20 = 70$.",
			"Add the ones and combine: $6 + 8 = 14$, so $700 + 70 + 14 = 784$.",
		],
		sortOrder: 1,
	},
	{
		id: "add-making-tens",
		subjectId: "addition",
		title: "Making tens",
		label: "Friendly pairs",
		duration: "4 min",
		tint: "coral",
		description: "Scan a vertical column for pairs that make $10$. Count each pair as one clean ten, then add any digits left over.",
		formula: "$$7 + 4 + 3 + 6 = (7 + 3) + (4 + 6) = 20$$",
		steps: [
			"Look for friendly pairs: $7 + 3$ and $4 + 6$.",
			"Treat each pair as $10$.",
			"Combine the tens: $10 + 10 = 20$.",
		],
		sortOrder: 2,
	},
	{
		id: "add-compensation",
		subjectId: "addition",
		title: "Compensation method",
		label: "Round and adjust",
		duration: "5 min",
		tint: "blue",
		description: "Round a number to a nearby multiple of $10$ or $100$, add the easy number, then subtract the extra amount you added.",
		formula: "$$464 + 298 = 464 + 300 - 2 = 762$$",
		steps: [
			"Round $298$ up to $300$.",
			"Add $464 + 300 = 764$.",
			"Subtract the extra $2$: $764 - 2 = 762$.",
		],
		sortOrder: 3,
	},
	{
		id: "add-dot-method",
		subjectId: "addition",
		title: "Dot method for multi-row addition",
		label: "Tall columns",
		duration: "5 min",
		tint: "saffron",
		description:
			"When a vertical column has many single digits, keep only the ones digit in the column and mark a dot whenever a new ten is formed.",
		formula: "$$7 + 6 + 5 + 8 = 26$$",
		steps: [
			"Add down the column and mark a dot after each group of $10$.",
			"Keep the remaining ones digit visible as you continue.",
			"Two dots mean $20$; the remaining $6$ makes $20 + 6 = 26$.",
		],
		sortOrder: 4,
	},
	{
		id: "add-partial-sums",
		subjectId: "addition",
		title: "Partial sums method",
		label: "No instant carrying",
		duration: "5 min",
		tint: "coral",
		description: "Add each place-value column independently, write the partial sums below the line, and combine them in one final step.",
		formula: "$$687 + 549 = 16 + 120 + 1100 = 1236$$",
		steps: [
			"Add ones: $7 + 9 = 16$.",
			"Add tens: $80 + 40 = 120$; add hundreds: $600 + 500 = 1100$.",
			"Combine the partial sums: $16 + 120 + 1100 = 1236$.",
		],
		sortOrder: 5,
	},
	{
		id: "add-column-splitting",
		subjectId: "addition",
		title: "Column splitting",
		label: "Two-digit blocks",
		duration: "5 min",
		tint: "blue",
		description: "Treat four- or six-digit numbers as two-digit blocks. Add the right block first, then the left block and any block carry.",
		formula: "$$42\\mid35 + 18\\mid24 = 60\\mid59 = 6059$$",
		steps: [
			"Split each number into two-digit blocks: $42\\mid35$ and $18\\mid24$.",
			"Add the right blocks: $35 + 24 = 59$.",
			"Add the left blocks: $42 + 18 = 60$, giving $60\\mid59 = 6059$.",
		],
		sortOrder: 6,
	},
	{
		id: "add-double-adjust",
		subjectId: "addition",
		title: "Double and adjust",
		label: "Near doubles",
		duration: "4 min",
		tint: "saffron",
		description: "For adjacent or nearly equal numbers, double the smaller number and add the small difference.",
		formula: "$$68 + 71 = (68 \\times 2) + 3 = 139$$",
		steps: [
			"Notice that $71$ is $3$ more than $68$.",
			"Double the smaller number: $68 \\times 2 = 136$.",
			"Add the difference: $136 + 3 = 139$.",
		],
		sortOrder: 7,
	},
	{
		id: "add-cast-nines",
		subjectId: "addition",
		title: "Cast out nines",
		label: "Check your work",
		duration: "4 min",
		tint: "coral",
		description: "Verify an addition without repeating it. Reduce each number to its digit root, add those roots, and compare the result's root.",
		formula: "$$432 \\to 9 \\to 0 \\quad|\\quad 516 \\to 12 \\to 3 \\quad|\\quad 948 \\to 21 \\to 3$$",
		steps: [
			"Reduce each addend to a single digit by adding its digits: $4+3+2=9\\to0$ and $5+1+6=12\\to3$.",
			"Add the reduced digits: $0 + 3 = 3$.",
			"Reduce the answer too: $9 + 4 + 8 = 21 \\to 3$. The roots match.",
		],
		sortOrder: 8,
	},
	{
		id: "add-fractions",
		subjectId: "addition",
		title: "Vertical fractional addition",
		label: "Mixed numbers",
		duration: "6 min",
		tint: "blue",
		description:
			"Align whole numbers on the left and fractions on the right. Find a common denominator, then carry a whole if the fraction becomes improper.",
		formula: "$$4\\dfrac{2}{3} + 2\\dfrac{1}{2} = 6\\dfrac{7}{6} = 7\\dfrac{1}{6}$$",
		steps: [
			"Add the whole numbers: $4 + 2 = 6$.",
			"Use sixths: $\\dfrac{2}{3} + \\dfrac{1}{2} = \\dfrac{4}{6} + \\dfrac{3}{6} = \\dfrac{7}{6}$.",
			"Carry one whole from $\\dfrac{7}{6}$: $6 + 1\\dfrac{1}{6} = 7\\dfrac{1}{6}$.",
		],
		sortOrder: 9,
	},
	{
		id: "add-balanced",
		subjectId: "addition",
		title: "Base-10 complement",
		label: "Balanced add",
		duration: "5 min",
		tint: "saffron",
		description: "Shift a small value between addends so the second number becomes a tidy multiple of $10$, without changing the total.",
		formula: "$$57 + 38 = 55 + 40 = 95$$",
		steps: [
			"Take $2$ from $57$, making $55$.",
			"Give that $2$ to $38$, making $40$.",
			"Add the tidy numbers: $55 + 40 = 95$.",
		],
		sortOrder: 10,
	},

	// ---- Subtraction (10) ----
	{
		id: "sub-base",
		subjectId: "subtraction",
		title: "All from $9$ and the last from $10$",
		label: "Base subtraction",
		duration: "5 min",
		tint: "blue",
		description: "For subtraction from a power of $10$, subtract every digit from $9$ except the rightmost non-zero digit, which comes from $10$.",
		formula: "$$10000 - 4637 = 5363$$",
		steps: [
			"Subtract the first digits from $9$: $9 - 4 = 5$, $9 - 6 = 3$, $9 - 3 = 6$.",
			"Use $10$ for the last non-zero digit: $10 - 7 = 3$.",
			"Read the result directly: $5363$, with no chain borrowing.",
		],
		sortOrder: 1,
	},
	{
		id: "sub-equal-addition",
		subjectId: "subtraction",
		title: "Equal addition method",
		label: "Constant difference",
		duration: "5 min",
		tint: "saffron",
		description: "Add the same small amount to the top and bottom numbers so the bottom becomes a clean multiple of $10$.",
		formula: "$$83 - 38 = 85 - 40 = 45$$",
		steps: [
			"$38$ needs $2$ to become $40$.",
			"Add $2$ to both numbers: $83 + 2 = 85$ and $38 + 2 = 40$.",
			"Subtract the friendly numbers: $85 - 40 = 45$.",
		],
		sortOrder: 2,
	},
	{
		id: "sub-left-right",
		subjectId: "subtraction",
		title: "Left-to-right subtraction",
		label: "Vedic method",
		duration: "5 min",
		tint: "coral",
		description:
			"Work through the columns from left to right. Look ahead when a top digit is smaller and use the complement to finish the next column.",
		formula: "$$734 - 482 = 252$$",
		steps: [
			"Start with hundreds: $7 - 4 = 3$, then look ahead to the tens.",
			"Because $3 < 8$, adjust the running result to $2$.",
			"Use complements in the remaining columns: $13 - 8 = 5$ and $4 - 2 = 2$.",
		],
		sortOrder: 3,
	},
	{
		id: "sub-nines-complement",
		subjectId: "subtraction",
		title: "Nines complement method",
		label: "Turn it into add",
		duration: "5 min",
		tint: "blue",
		description: "Convert subtraction into addition with the $9$s complement, then apply the end-around carry.",
		formula: "$$62 - 37 \\to 62 + 62 = 124 \\to 24 + 1 = 25$$",
		steps: [
			"Find the $9$s complement of $37$: $99 - 37 = 62$.",
			"Add it to the top number: $62 + 62 = 124$.",
			"Drop the leading $1$ and add it back to the ones: $24 + 1 = 25$.",
		],
		sortOrder: 4,
	},
	{
		id: "sub-column-split",
		subjectId: "subtraction",
		title: "Subtraction by parts",
		label: "Column split",
		duration: "5 min",
		tint: "saffron",
		description: "Split a multi-digit subtraction into two-digit blocks and subtract each block independently.",
		formula: "$$85\\mid42 - 21\\mid18 = 64\\mid24 = 6424$$",
		steps: [
			"Partition the numbers into $85\\mid42$ and $21\\mid18$.",
			"Subtract each block: $85 - 21 = 64$ and $42 - 18 = 24$.",
			"Join the blocks to get $64\\mid24 = 6424$.",
		],
		sortOrder: 5,
	},
	{
		id: "sub-near-benchmark",
		subjectId: "subtraction",
		title: "Near benchmark adjustment",
		label: "Round and return",
		duration: "4 min",
		tint: "coral",
		description: "Round a number ending in $8$ or $9$ up to the nearest multiple of $10$, subtract the clean number, then return the difference.",
		formula: "$$546 - 298 = 546 - 300 + 2 = 248$$",
		steps: [
			"Round $298$ up to $300$.",
			"Subtract $300$ from $546$: $546 - 300 = 246$.",
			"Add back the $2$ you rounded away: $246 + 2 = 248$.",
		],
		sortOrder: 6,
	},
	{
		id: "sub-reversing",
		subjectId: "subtraction",
		title: "Reversing digits",
		label: "Two-digit difference",
		duration: "4 min",
		tint: "blue",
		description: "When subtracting a two-digit number from its reverse, find the difference between the digits and multiply it by $9$.",
		formula: "$$92 - 29 = \\left|9 - 2\\right| \\times 9 = 63$$",
		steps: [
			"Find the positive digit difference: $\\left|9 - 2\\right| = 7$.",
			"Multiply that difference by $9$.",
			"$7 \\times 9 = 63$, so $92 - 29 = 63$.",
		],
		sortOrder: 7,
	},
	{
		id: "sub-dot-chain",
		subjectId: "subtraction",
		title: "Dot method for chain subtraction",
		label: "Borrowing guide",
		duration: "6 min",
		tint: "saffron",
		description:
			"For several stacked numbers, place a dot on the adjacent left digit whenever borrowing is needed. Each dot increases that digit's effective value by $1$.",
		formula: "$$824 - 368 = 456$$",
		steps: [
			"Work column by column and mark a dot beside a digit that lends a ten.",
			"Ones: $14 - 8 = 6$; tens: $11 - 6 = 5$.",
			"Hundreds finish the result: $8 - 4 = 4$, giving $456$.",
		],
		sortOrder: 8,
	},
	{
		id: "sub-fractions",
		subjectId: "subtraction",
		title: "Vertical fractional subtraction",
		label: "Mixed numbers",
		duration: "6 min",
		tint: "coral",
		description: "Align the whole numbers and fractions. If the top fraction is smaller, borrow one whole and convert it into fractional parts.",
		formula: "$$7\\dfrac{1}{4} - 3\\dfrac{3}{4} = 6\\dfrac{5}{4} - 3\\dfrac{3}{4} = 3\\dfrac{1}{2}$$",
		steps: [
			"Borrow one whole from $7\\dfrac{1}{4}$, making $6\\dfrac{5}{4}$.",
			"Subtract the fractions: $\\dfrac{5}{4} - \\dfrac{3}{4} = \\dfrac{2}{4} = \\dfrac{1}{2}$.",
			"Subtract the wholes: $6 - 3 = 3$, so the answer is $3\\dfrac{1}{2}$.",
		],
		sortOrder: 9,
	},
	{
		id: "sub-add-up",
		subjectId: "subtraction",
		title: "Add-up method",
		label: "Shopkeeper's algorithm",
		duration: "5 min",
		tint: "blue",
		description: "Count up from the bottom number to the top number in friendly jumps, then add those jumps to find the difference.",
		formula: "$$100 - 64 = 6 + 30 = 36$$",
		steps: [
			"Start at $64$ and add $6$ to reach $70$.",
			"Add $30$ more to reach $100$.",
			"Combine the jumps: $6 + 30 = 36$.",
		],
		sortOrder: 10,
	},

	// ---- Multiplication (10) ----
	{
		id: "mul-by-11",
		subjectId: "multiplication",
		title: "Multiply by $11$",
		label: "Digit sandwich",
		duration: "4 min",
		tint: "saffron",
		description: "To multiply any two-digit number by $11$, split its digits apart and tuck their sum right in the middle. Carry $1$ to the left if the sum is $10$ or more.",
		formula: "$$35 \\times 11 = 3\\mid(3+5)\\mid5 = 385$$",
		steps: [
			"Separate the two digits: $3\\;\\_\\;5$.",
			"Add the digits together: $3 + 5 = 8$.",
			"Place $8$ in the middle to get $385$. (For $57 \\times 11$: $5 + 7 = 12$, carry $1 \\to 627$.)",
		],
		sortOrder: 1,
	},
	{
		id: "mul-square-5",
		subjectId: "multiplication",
		title: "Squaring numbers ending in $5$",
		label: "Instant square",
		duration: "4 min",
		tint: "coral",
		description: "Any number ending in $5$ squared always ends in $25$. Just multiply the front part by the very next whole number and append $25$.",
		formula: "$$35^{2} = (3 \\times 4)\\mid25 = 1225$$",
		steps: [
			"Take the digit(s) before $5$: here it is $3$.",
			"Multiply it by one more than itself: $3 \\times 4 = 12$.",
			"Attach $25$ to the end: $1225$.",
		],
		sortOrder: 2,
	},
	{
		id: "mul-by-9",
		subjectId: "multiplication",
		title: "Multiply by $9$ or $99$",
		label: "Shift and subtract",
		duration: "4 min",
		tint: "blue",
		description: "Replace $9$ with $(10 - 1)$ and $99$ with $(100 - 1)$. Multiply by the easy power of $10$, then subtract the original number once.",
		formula: "$$46 \\times 9 = 46 \\times (10 - 1) = 460 - 46 = 414$$",
		steps: [
			"Multiply $46$ by $10$ to get $460$.",
			"Subtract the tens: $460 - 40 = 420$.",
			"Subtract the remaining $6$: $420 - 6 = 414$.",
		],
		sortOrder: 3,
	},
	{
		id: "mul-by-5-25",
		subjectId: "multiplication",
		title: "Multiply by $5$, $25$, or $50$",
		label: "Halve and shift",
		duration: "4 min",
		tint: "saffron",
		description: "Write $5 = \\frac{10}{2}$ and $25 = \\frac{100}{4}$. Divide by $2$ (or $4$) first, then multiply by $10$ (or $100$) by appending zeros.",
		formula: "$$48 \\times 25 = \\dfrac{48}{4} \\times 100 = 1200$$",
		steps: [
			"Notice that $25 = \\dfrac{100}{4}$.",
			"Divide $48$ by $4$: $48 \\div 4 = 12$.",
			"Multiply by $100$: $12 \\times 100 = 1200$.",
		],
		sortOrder: 4,
	},
	{
		id: "mul-break-apart",
		subjectId: "multiplication",
		title: "Break apart (Distributive split)",
		label: "Friendly chunks",
		duration: "5 min",
		tint: "coral",
		description: "Split one factor into tens and ones, multiply both parts separately, and add them together from left to right.",
		formula: "$$14 \\times 16 = (14 \\times 10) + (14 \\times 6) = 140 + 84 = 224$$",
		steps: [
			"Break $16$ into $10 + 6$.",
			"Compute each part: $14 \\times 10 = 140$ and $14 \\times 6 = 84$.",
			"Add the parts together: $140 + 84 = 224$.",
		],
		sortOrder: 5,
	},
	{
		id: "mul-doubling-halving",
		subjectId: "multiplication",
		title: "Doubling and halving",
		label: "Keep the product",
		duration: "5 min",
		tint: "blue",
		description: "Halve one even factor and double the other factor. The product stays identical, turning awkward pairs into instant mental math.",
		formula: "$$16 \\times 35 = (16 \\div 2) \\times (35 \\times 2) = 8 \\times 70 = 560$$",
		steps: [
			"Halve the even factor: $16 \\div 2 = 8$.",
			"Double the partner factor: $35 \\times 2 = 70$.",
			"Multiply the tidy pair: $8 \\times 70 = 560$.",
		],
		sortOrder: 6,
	},
	{
		id: "mul-near-100",
		subjectId: "multiplication",
		title: "Near-$100$ base method",
		label: "Vedic Nikhilam",
		duration: "6 min",
		tint: "saffron",
		description: "When both numbers are just below $100$, find how far each is below $100$. Cross-subtract for the left block and multiply the deficits for the right two digits.",
		formula: "$$97 \\times 96 = (97 - 4)\\mid(3 \\times 4) = 9312$$",
		steps: [
			"Find deficits from $100$: $97$ is $-3$ and $96$ is $-4$.",
			"Cross-subtract for the hundreds: $97 - 4 = 93$ (same as $96 - 3$).",
			"Multiply deficits for the last two digits: $(-3) \\times (-4) = 12 \\therefore 9312$.",
		],
		sortOrder: 7,
	},
	{
		id: "mul-difference-squares",
		subjectId: "multiplication",
		title: "Difference of squares",
		label: "Meet in the middle",
		duration: "5 min",
		tint: "coral",
		description: "When two numbers sit evenly on either side of a friendly midpoint $m$ with distance $d$, their product is simply $m^{2} - d^{2}$.",
		formula: "$$28 \\times 32 = 30^{2} - 2^{2} = 900 - 4 = 896$$",
		steps: [
			"Spot the midpoint between $28$ and $32$: $m = 30$, distance $d = 2$.",
			"Square the midpoint: $30^{2} = 900$.",
			"Subtract $d^{2}$: $900 - 4 = 896$.",
		],
		sortOrder: 8,
	},
	{
		id: "mul-by-4-8",
		subjectId: "multiplication",
		title: "Double-double for $\\times 4$ and $\\times 8$",
		label: "Rapid doubles",
		duration: "4 min",
		tint: "blue",
		description: "Multiplying by $4$ is doubling twice; multiplying by $8$ is doubling three times. Keep a calm running double instead of recalling tables.",
		formula: "$$23 \\times 8: \\quad 23 \\to 46 \\to 92 \\to 184$$",
		steps: [
			"First double ($\\times 2$): $23 \\times 2 = 46$.",
			"Second double ($\\times 4$): $46 \\times 2 = 92$.",
			"Third double ($\\times 8$): $92 \\times 2 = 184$.",
		],
		sortOrder: 9,
	},
	{
		id: "mul-crosswise",
		subjectId: "multiplication",
		title: "Vertical & crosswise (2-digit)",
		label: "Crisscross",
		duration: "6 min",
		tint: "saffron",
		description: "Multiply any two 2-digit numbers in one line: ones $\\times$ ones, cross-multiply and add for the tens, then tens $\\times$ tens for the hundreds.",
		formula: "$$23 \\times 14 = (2 \\times 1)\\mid(2 \\times 4 + 3 \\times 1)\\mid(3 \\times 4) = 322$$",
		steps: [
			"Ones: $3 \\times 4 = 12$ (write $2$, carry $1$).",
			"Crosswise tens: $(2 \\times 4) + (3 \\times 1) = 11$, plus carry $1 = 12$ (write $2$, carry $1$).",
			"Hundreds: $(2 \\times 1) + 1 = 3 \\therefore 322$.",
		],
		sortOrder: 10,
	},
];

export const DEFAULT_QUESTIONS = [
	// Addition
	{ id: "add-left-right-1", trickId: "add-left-right", prompt: "Add from the highest place value first.", equation: "$456 + 328$", choices: ["$774$", "$784$", "$794$"], answer: "$784$", explanation: "$400 + 300$, $50 + 20$, and $6 + 8$ make $784$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-left-right-2", trickId: "add-left-right", prompt: "Use the left-to-right move.", equation: "$623 + 248$", choices: ["$861$", "$871$", "$881$"], answer: "$871$", explanation: "$600 + 200$, $20 + 40$, and $3 + 8$ make $871$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "add-making-tens-1", trickId: "add-making-tens", prompt: "Find the friendly pairs.", equation: "$7 + 4 + 3 + 6$", choices: ["$18$", "$20$", "$22$"], answer: "$20$", explanation: "$7 + 3 = 10$ and $4 + 6 = 10$, giving two tens.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-making-tens-2", trickId: "add-making-tens", prompt: "Group the digits into pairs that make $10$.", equation: "$8 + 5 + 2 + 5$", choices: ["$18$", "$20$", "$22$"], answer: "$20$", explanation: "$8 + 2 = 10$ and $5 + 5 = 10$, giving $20$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "add-compensation-1", trickId: "add-compensation", prompt: "Round, add, then adjust.", equation: "$464 + 298$", choices: ["$752$", "$762$", "$772$"], answer: "$762$", explanation: "$464 + 300 - 2 = 762$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-compensation-2", trickId: "add-compensation", prompt: "Which friendly rewrite is correct?", equation: "$593 + 198$", choices: ["$593 + 200 - 2$", "$600 + 198 - 7$", "$593 + 190 + 8$"], answer: "$593 + 200 - 2$", explanation: "$198$ becomes $200$, so subtract the extra $2$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "add-dot-method-1", trickId: "add-dot-method", prompt: "Keep the ones and count the tens.", equation: "$7 + 6 + 5 + 8$", choices: ["$24$", "$26$", "$28$"], answer: "$26$", explanation: "Two tens and $6$ ones make $26$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-dot-method-2", trickId: "add-dot-method", prompt: "How many tens and ones are in the column?", equation: "$9 + 8 + 7 + 6$", choices: ["$28$", "$30$", "$32$"], answer: "$30$", explanation: "The column makes three tens exactly: $30$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "add-partial-sums-1", trickId: "add-partial-sums", prompt: "Combine the independent column sums.", equation: "$687 + 549$", choices: ["$1226$", "$1236$", "$1246$"], answer: "$1236$", explanation: "$16 + 120 + 1100 = 1236$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-partial-sums-2", trickId: "add-partial-sums", prompt: "Add the hundreds, tens, and ones separately.", equation: "$432 + 257$", choices: ["$679$", "$689$", "$699$"], answer: "$689$", explanation: "$400 + 200$, $30 + 50$, and $2 + 7$ make $689$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "add-column-splitting-1", trickId: "add-column-splitting", prompt: "Add the two-digit blocks.", equation: "$4235 + 1824$", choices: ["$5959$", "$6059$", "$6159$"], answer: "$6059$", explanation: "$42 + 18 = 60$ and $35 + 24 = 59$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-column-splitting-2", trickId: "add-column-splitting", prompt: "Split into blocks before adding.", equation: "$5618 + 2437$", choices: ["$7955$", "$8055$", "$8155$"], answer: "$8055$", explanation: "$56 + 24 = 80$ and $18 + 37 = 55$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "add-double-adjust-1", trickId: "add-double-adjust", prompt: "Double the smaller number and adjust.", equation: "$68 + 71$", choices: ["$129$", "$139$", "$149$"], answer: "$139$", explanation: "$(68 \\times 2) + 3 = 139$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-double-adjust-2", trickId: "add-double-adjust", prompt: "Spot the near double.", equation: "$75 + 77$", choices: ["$142$", "$152$", "$162$"], answer: "$152$", explanation: "$(75 \\times 2) + 2 = 152$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "add-cast-nines-1", trickId: "add-cast-nines", prompt: "Use digit roots to verify the sum.", equation: "$432 + 516$", choices: ["$938$", "$948$", "$958$"], answer: "$948$", explanation: "The digit roots are $0 + 3 = 3$, and $948$ also reduces to $3$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-cast-nines-2", trickId: "add-cast-nines", prompt: "Which answer has the matching digit root?", equation: "$267 + 384$", choices: ["$641$", "$651$", "$661$"], answer: "$651$", explanation: "$267 \\to 6$ and $384 \\to 6$; $6 + 6 \\to 3$, matching $651$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "add-fractions-1", trickId: "add-fractions", prompt: "Align the fractions and simplify.", equation: "$4\\dfrac{2}{3} + 2\\dfrac{1}{2}$", choices: ["$6\\dfrac{5}{6}$", "$7\\dfrac{1}{6}$", "$7\\dfrac{5}{6}$"], answer: "$7\\dfrac{1}{6}$", explanation: "$\\dfrac{2}{3} + \\dfrac{1}{2} = \\dfrac{7}{6} = 1\\dfrac{1}{6}$, so total is $7\\dfrac{1}{6}$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-fractions-2", trickId: "add-fractions", prompt: "Find a common denominator.", equation: "$2\\dfrac{3}{4} + 1\\dfrac{2}{3}$", choices: ["$4\\dfrac{1}{12}$", "$4\\dfrac{5}{12}$", "$3\\dfrac{5}{12}$"], answer: "$4\\dfrac{5}{12}$", explanation: "$\\dfrac{3}{4} + \\dfrac{2}{3} = \\dfrac{17}{12} = 1\\dfrac{5}{12}$, so total is $4\\dfrac{5}{12}$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "add-balanced-1", trickId: "add-balanced", prompt: "Shift value without changing the total.", equation: "$57 + 38$", choices: ["$85$", "$95$", "$105$"], answer: "$95$", explanation: "$57 + 38 = 55 + 40 = 95$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "add-balanced-2", trickId: "add-balanced", prompt: "Make the second addend a tidy ten.", equation: "$76 + 29$", choices: ["$95$", "$105$", "$115$"], answer: "$105$", explanation: "Move $1$ from $76$ to $29$: $75 + 30 = 105$.", difficulty: "stretch", sortOrder: 2 },

	// Subtraction
	{ id: "sub-base-1", trickId: "sub-base", prompt: "Use $9$s and then $10$.", equation: "$10000 - 4637$", choices: ["$5263$", "$5363$", "$5463$"], answer: "$5363$", explanation: "$9-4$, $9-6$, $9-3$, and $10-7$ give $5363$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-base-2", trickId: "sub-base", prompt: "Subtract directly from the power of $10$.", equation: "$1000 - 286$", choices: ["$704$", "$714$", "$724$"], answer: "$714$", explanation: "$9-2$, $9-8$, and $10-6$ give $714$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "sub-equal-addition-1", trickId: "sub-equal-addition", prompt: "Add the same amount to both numbers.", equation: "$83 - 38$", choices: ["$35$", "$45$", "$55$"], answer: "$45$", explanation: "Add $2$ to both: $85 - 40 = 45$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-equal-addition-2", trickId: "sub-equal-addition", prompt: "Round the bottom number to a ten.", equation: "$92 - 47$", choices: ["$35$", "$45$", "$55$"], answer: "$45$", explanation: "Add $3$ to both: $95 - 50 = 45$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "sub-left-right-1", trickId: "sub-left-right", prompt: "Work from the left and use complements.", equation: "$734 - 482$", choices: ["$242$", "$252$", "$262$"], answer: "$252$", explanation: "The left-to-right complement steps lead to $252$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-left-right-2", trickId: "sub-left-right", prompt: "Look ahead before subtracting each column.", equation: "$865 - 327$", choices: ["$528$", "$538$", "$548$"], answer: "$538$", explanation: "Hundreds, then the adjusted tens and ones, give $538$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "sub-nines-complement-1", trickId: "sub-nines-complement", prompt: "Use the $9$s complement and end-around carry.", equation: "$62 - 37$", choices: ["$15$", "$25$", "$35$"], answer: "$25$", explanation: "The complement of $37$ is $62$; $62 + 62 = 124$, then $24 + 1 = 25$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-nines-complement-2", trickId: "sub-nines-complement", prompt: "Turn the subtraction into an addition.", equation: "$74 - 28$", choices: ["$36$", "$46$", "$56$"], answer: "$46$", explanation: "The $9$s complement of $28$ is $71$; $74 + 71 = 145$, then $45 + 1 = 46$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "sub-column-split-1", trickId: "sub-column-split", prompt: "Subtract the blocks independently.", equation: "$8542 - 2118$", choices: ["$6324$", "$6424$", "$6524$"], answer: "$6424$", explanation: "$85 - 21 = 64$ and $42 - 18 = 24$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-column-split-2", trickId: "sub-column-split", prompt: "Use two-digit chunks.", equation: "$9736 - 4521$", choices: ["$5115$", "$5215$", "$5315$"], answer: "$5215$", explanation: "$97 - 45 = 52$ and $36 - 21 = 15$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "sub-near-benchmark-1", trickId: "sub-near-benchmark", prompt: "Round the subtrahend and return the difference.", equation: "$546 - 298$", choices: ["$238$", "$248$", "$258$"], answer: "$248$", explanation: "$546 - 300 + 2 = 248$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-near-benchmark-2", trickId: "sub-near-benchmark", prompt: "Use the nearby benchmark.", equation: "$803 - 397$", choices: ["$396$", "$406$", "$416$"], answer: "$406$", explanation: "$803 - 400 + 3 = 406$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "sub-reversing-1", trickId: "sub-reversing", prompt: "Find the digit difference and multiply by $9$.", equation: "$92 - 29$", choices: ["$53$", "$63$", "$73$"], answer: "$63$", explanation: "$\\left|9 - 2\\right| \\times 9 = 7 \\times 9 = 63$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-reversing-2", trickId: "sub-reversing", prompt: "Use the reverse-digit shortcut.", equation: "$83 - 38$", choices: ["$35$", "$45$", "$55$"], answer: "$45$", explanation: "$\\left|8 - 3\\right| \\times 9 = 5 \\times 9 = 45$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "sub-dot-chain-1", trickId: "sub-dot-chain", prompt: "Use dots to track each borrow.", equation: "$824 - 368$", choices: ["$446$", "$456$", "$466$"], answer: "$456$", explanation: "The dot-guided columns are $14 - 8$, $11 - 6$, and $8 - 4$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-dot-chain-2", trickId: "sub-dot-chain", prompt: "Borrow cleanly down the columns.", equation: "$932 - 487$", choices: ["$435$", "$445$", "$455$"], answer: "$445$", explanation: "The borrowed columns give $12 - 7 = 5$, $12 - 8 = 4$, and $8 - 4 = 4$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "sub-fractions-1", trickId: "sub-fractions", prompt: "Borrow one whole before subtracting.", equation: "$7\\dfrac{1}{4} - 3\\dfrac{3}{4}$", choices: ["$3\\dfrac{1}{2}$", "$4\\dfrac{1}{2}$", "$4\\dfrac{3}{4}$"], answer: "$3\\dfrac{1}{2}$", explanation: "$7\\dfrac{1}{4} = 6\\dfrac{5}{4}$; subtracting gives $3\\dfrac{2}{4} = 3\\dfrac{1}{2}$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-fractions-2", trickId: "sub-fractions", prompt: "Align the fractional parts.", equation: "$5\\dfrac{1}{3} - 2\\dfrac{5}{6}$", choices: ["$2\\dfrac{1}{2}$", "$3\\dfrac{1}{2}$", "$3\\dfrac{2}{3}$"], answer: "$2\\dfrac{1}{2}$", explanation: "Borrow to make $4\\dfrac{7}{6}$, then subtract $2\\dfrac{5}{6} = 2\\dfrac{1}{2}$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "sub-add-up-1", trickId: "sub-add-up", prompt: "Count up in friendly jumps.", equation: "$100 - 64$", choices: ["$26$", "$36$", "$46$"], answer: "$36$", explanation: "$6$ to $70$ and $30$ to $100$ make $36$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "sub-add-up-2", trickId: "sub-add-up", prompt: "Add the jumps from the smaller number.", equation: "$500 - 278$", choices: ["$212$", "$222$", "$232$"], answer: "$222$", explanation: "$22$ to $300$, then $200$ to $500$, makes $222$.", difficulty: "stretch", sortOrder: 2 },

	// Multiplication (20)
	{ id: "mul-by-11-1", trickId: "mul-by-11", prompt: "Sandwich the sum of the digits in the middle.", equation: "$35 \\times 11$", choices: ["$375$", "$385$", "$395$"], answer: "$385$", explanation: "$3 + 5 = 8$ goes between $3$ and $5$ to make $385$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-by-11-2", trickId: "mul-by-11", prompt: "Don't forget to carry the extra ten!", equation: "$57 \\times 11$", choices: ["$617$", "$627$", "$5127$"], answer: "$627$", explanation: "$5 + 7 = 12$; write $2$ in the middle and carry $1$ to $5 \\to 627$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "mul-square-5-1", trickId: "mul-square-5", prompt: "Multiply $3$ by the next whole number and attach $25$.", equation: "$35 \\times 35$", choices: ["$1125$", "$1225$", "$1325$"], answer: "$1225$", explanation: "$3 \\times 4 = 12$, then attach $25$ to get $1225$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-square-5-2", trickId: "mul-square-5", prompt: "Use the square-ending-in-$5$ pattern.", equation: "$75^{2}$", choices: ["$5425$", "$5625$", "$5825$"], answer: "$5625$", explanation: "$7 \\times 8 = 56$, then attach $25$ to get $5625$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "mul-by-9-1", trickId: "mul-by-9", prompt: "Multiply by $10$, then subtract the original number.", equation: "$46 \\times 9$", choices: ["$404$", "$414$", "$424$"], answer: "$414$", explanation: "$460 - 46 = 414$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-by-9-2", trickId: "mul-by-9", prompt: "Use $\\times 100$ and subtract once.", equation: "$24 \\times 99$", choices: ["$2356$", "$2376$", "$2386$"], answer: "$2376$", explanation: "$2400 - 24 = 2376$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "mul-by-5-25-1", trickId: "mul-by-5-25", prompt: "Divide by $4$ and multiply by $100$.", equation: "$48 \\times 25$", choices: ["$1100$", "$1200$", "$1400$"], answer: "$1200$", explanation: "$48 \\div 4 = 12$, then $12 \\times 100 = 1200$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-by-5-25-2", trickId: "mul-by-5-25", prompt: "Halve the number and multiply by $10$.", equation: "$68 \\times 5$", choices: ["$320$", "$340$", "$360$"], answer: "$340$", explanation: "$68 \\div 2 = 34$, then $34 \\times 10 = 340$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "mul-break-apart-1", trickId: "mul-break-apart", prompt: "Split $16$ into $10 + 6$ and add both products.", equation: "$14 \\times 16$", choices: ["$214$", "$224$", "$234$"], answer: "$224$", explanation: "$(14 \\times 10) + (14 \\times 6) = 140 + 84 = 224$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-break-apart-2", trickId: "mul-break-apart", prompt: "Break $13$ into friendly chunks.", equation: "$27 \\times 13$", choices: ["$341$", "$351$", "$361$"], answer: "$351$", explanation: "$(27 \\times 10) + (27 \\times 3) = 270 + 81 = 351$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "mul-doubling-halving-1", trickId: "mul-doubling-halving", prompt: "Halve $16$ and double $35$.", equation: "$16 \\times 35$", choices: ["$520$", "$560$", "$580$"], answer: "$560$", explanation: "$8 \\times 70 = 560$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-doubling-halving-2", trickId: "mul-doubling-halving", prompt: "Trade a factor of $2$ to make a tidy zero.", equation: "$18 \\times 15$", choices: ["$250$", "$270$", "$290$"], answer: "$270$", explanation: "$9 \\times 30 = 270$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "mul-near-100-1", trickId: "mul-near-100", prompt: "Cross-subtract deficits from $100$ and multiply them.", equation: "$97 \\times 96$", choices: ["$9212$", "$9312$", "$9412$"], answer: "$9312$", explanation: "Deficits are $-3$ and $-4$: $97 - 4 = 93$ and $3 \\times 4 = 12 \\therefore 9312$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-near-100-2", trickId: "mul-near-100", prompt: "Use base $100$ with deficits $-2$ and $-5$.", equation: "$98 \\times 95$", choices: ["$9210$", "$9310$", "$9410$"], answer: "$9310$", explanation: "$98 - 5 = 93$ and $2 \\times 5 = 10 \\therefore 9310$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "mul-difference-squares-1", trickId: "mul-difference-squares", prompt: "Square the midpoint $30$ and subtract $2^{2}$.", equation: "$28 \\times 32$", choices: ["$886$", "$896$", "$904$"], answer: "$896$", explanation: "$30^{2} - 2^{2} = 900 - 4 = 896$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-difference-squares-2", trickId: "mul-difference-squares", prompt: "Spot the midpoint and use $m^{2} - d^{2}$.", equation: "$19 \\times 21$", choices: ["$398$", "$399$", "$401$"], answer: "$399$", explanation: "$20^{2} - 1^{2} = 400 - 1 = 399$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "mul-by-4-8-1", trickId: "mul-by-4-8", prompt: "Double $23$ three times.", equation: "$23 \\times 8$", choices: ["$174$", "$184$", "$194$"], answer: "$184$", explanation: "$23 \\to 46 \\to 92 \\to 184$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-by-4-8-2", trickId: "mul-by-4-8", prompt: "Double $37$ twice for $\\times 4$.", equation: "$37 \\times 4$", choices: ["$138$", "$148$", "$158$"], answer: "$148$", explanation: "$37 \\to 74 \\to 148$.", difficulty: "stretch", sortOrder: 2 },
	{ id: "mul-crosswise-1", trickId: "mul-crosswise", prompt: "Use vertical and crosswise products.", equation: "$23 \\times 14$", choices: ["$312$", "$322$", "$332$"], answer: "$322$", explanation: "$2 \\times 1 = 2$, crosswise $8 + 3 = 11$ (+carry $1 = 12$), ones $12 \\therefore 322$.", difficulty: "warm-up", sortOrder: 1 },
	{ id: "mul-crosswise-2", trickId: "mul-crosswise", prompt: "Multiply ones, crosswise tens, and tens.", equation: "$31 \\times 22$", choices: ["$672$", "$682$", "$692$"], answer: "$682$", explanation: "Ones $2$, crosswise $6 + 2 = 8$, tens $6 \\therefore 682$.", difficulty: "stretch", sortOrder: 2 },
];

export const DEFAULT_SITE_SETTINGS = {
	announcement: "",
	announcementTone: "info",
	announcementLink: "",
	announcementLinkLabel: "Learn more",
	siteTitle: "Trick-Ninza",
	brandTagline: "math, made friendly, faster & easy, a webapp made by Nishan",
	heroEyebrow: "Your friendly pocket practice space",
	heroHeadline: "Think in shortcuts.",
	heroSubtitle:
		"Trick-Ninza turns fast math methods into small, friendly moves you can actually remember. Master addition, subtraction, and multiplication shortcuts.",
	ctaLabel: "Get started",
	routineTitle: "A tiny routine that sticks",
	routineText: "4 min to learn a trick, 3 min to try it, 3 min to play with it. Stop while it still feels good.",
	footerText: "Made for curious minds",
	featuredSubject: "addition",
	themePreset: "ocean",
	showGrainTexture: true,
	compactMode: false,
	defaultSidebarCollapsed: false,
	enableTutorial: true,
	enableVideoSection: true,
	enablePuzzleRoom: true,
	enableHintHelper: true,
	enableLocalStorage: true,
	enableHistoryTab: true,
	enableMasteryBadges: true,
	showStreakWidget: true,
	showWarmupCard: true,
	showFeatureRow: true,
	autoExpandFirstTrick: true,
	showRoutineByDefault: false,
	shuffleChoices: false,
	dailyGoal: 5,
	defaultDifficulty: "all",
	hintRotationSeconds: 60,
	maintenanceMode: false,
	maintenanceMessage: "We are adding new mental-math tricks. Check back in a few minutes!",
	allowGuestPractice: true,
	allowGoogleSignIn: true,
	githubUrl: "https://github.com/Nishan-the-Developer-Coder/trick-ninza",
	supportEmail: "",
};

export const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export function isValidId(value) {
	return typeof value === "string" && value.length >= 1 && value.length <= 128 && ID_REGEX.test(value);
}

export function slugifySubjectId(text) {
	return String(text || "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 48);
}

export function slugId(prefix, text) {
	const base = slugifySubjectId(text);
	const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
	return `${prefix}-${base || "item"}-${suffix}`.slice(0, 128);
}

function clampString(val, maxLen) {
	return String(val ?? "").trim().slice(0, maxLen);
}

function clampInt(val, minVal, maxVal, fallback) {
	const n = Math.round(Number(val));
	if (!Number.isFinite(n)) return fallback;
	return Math.max(minVal, Math.min(maxVal, n));
}

function toBool(val, fallback) {
	if (typeof val === "boolean") return val;
	if (val === "true" || val === "on" || val === "1") return true;
	if (val === "false" || val === "off" || val === "0") return false;
	return fallback;
}

export function sanitizeHttpUrl(val, maxLen = 500, label = "URL") {
	const raw = clampString(val || "", maxLen);
	if (!raw) return "";
	let parsed;
	try {
		parsed = new URL(raw);
	} catch {
		throw new Error(`${label} must be a valid http:// or https:// address.`);
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		throw new Error(`${label} must start with http:// or https://.`);
	}
	return parsed.toString().slice(0, maxLen);
}

export function sanitizeVideoUrl(val) {
	return sanitizeHttpUrl(val, 1000, "Video URL");
}

export function parseVideoSource(rawUrl) {
	const originalUrl = String(rawUrl || "").trim();
	if (!originalUrl) return { type: "none", embedUrl: "", originalUrl: "", label: "" };

	let parsed;
	try {
		parsed = new URL(originalUrl);
	} catch {
		return { type: "none", embedUrl: "", originalUrl: "", label: "" };
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		return { type: "none", embedUrl: "", originalUrl: "", label: "" };
	}

	const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
	const path = parsed.pathname;

	// YouTube (watch, youtu.be, shorts, embed, live)
	if (host === "youtu.be") {
		const id = path.replace(/^\/+/, "").split("/")[0];
		if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
			return { type: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}`, originalUrl, label: "YouTube" };
		}
	}
	if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
		let id = "";
		if (path === "/watch") id = parsed.searchParams.get("v") || "";
		else if (path.startsWith("/shorts/")) id = path.split("/shorts/")[1]?.split("/")[0] || "";
		else if (path.startsWith("/embed/")) id = path.split("/embed/")[1]?.split("/")[0] || "";
		else if (path.startsWith("/live/")) id = path.split("/live/")[1]?.split("/")[0] || "";
		if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
			return { type: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}`, originalUrl, label: "YouTube" };
		}
	}

	// Vimeo
	if (host === "vimeo.com" || host === "player.vimeo.com") {
		const m = path.match(/\/(?:video\/)?(\d{5,15})/);
		if (m) {
			return { type: "vimeo", embedUrl: `https://player.vimeo.com/video/${m[1]}`, originalUrl, label: "Vimeo" };
		}
	}

	// Loom
	if (host === "loom.com" || host.endsWith(".loom.com")) {
		const m = path.match(/\/(?:share|embed)\/([a-zA-Z0-9]+)/);
		if (m) {
			return { type: "loom", embedUrl: `https://www.loom.com/embed/${m[1]}`, originalUrl, label: "Loom" };
		}
	}

	// Google Drive video preview
	if (host === "drive.google.com") {
		const m = path.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
		if (m) {
			return { type: "drive", embedUrl: `https://drive.google.com/file/d/${m[1]}/preview`, originalUrl, label: "Google Drive" };
		}
	}

	// Direct video files (.mp4, .webm, .ogg, .m4v)
	if (/\.(mp4|webm|ogg|m4v)(\?|#|$)/i.test(path)) {
		return { type: "video", embedUrl: originalUrl, originalUrl, label: "Video file" };
	}

	// Generic HTTPS/HTTP embed URL fallback
	return { type: "iframe", embedUrl: originalUrl, originalUrl, label: host || "External video" };
}

export function sanitizeSubjectPayload(input, id) {
	const cleanId = clampString(id || input.id, 128);
	if (!isValidId(cleanId)) throw new Error("Subject ID must use letters, numbers, hyphens, or underscores.");
	const label = clampString(input.label, 80);
	const kicker = clampString(input.kicker, 120);
	const copy = clampString(input.copy, 500);
	const sortOrder = Math.max(0, Math.min(1000, Number(input.sortOrder) || 0));
	if (!label || !kicker || !copy) throw new Error("Subject label, kicker, and description are required.");
	return { id: cleanId, label, kicker, copy, sortOrder };
}

export function sanitizeTrickPayload(input, id) {
	const cleanId = clampString(id || input.id, 128);
	if (!isValidId(cleanId)) throw new Error("Trick ID must use letters, numbers, hyphens, or underscores.");
	const candidateSubject = clampString(input.subjectId, 128);
	const subjectId = isValidId(candidateSubject) ? candidateSubject : "addition";
	const title = clampString(input.title, 120);
	const label = clampString(input.label || "Shortcut", 60);
	const duration = clampString(input.duration || "4 min", 40);
	const tint = VALID_TINTS.includes(input.tint) ? input.tint : "saffron";
	const description = clampString(input.description, 1000);
	const formula = clampString(input.formula || "", 300);
	const videoUrl = sanitizeVideoUrl(input.videoUrl || "");
	const rawSteps = Array.isArray(input.steps)
		? input.steps
		: String(input.steps || "")
				.split("\n")
				.map((s) => s.trim())
				.filter(Boolean);
	const steps = rawSteps.map((s) => clampString(s, 400)).filter(Boolean).slice(0, 12);
	const sortOrder = Math.max(0, Math.min(1000, Number(input.sortOrder) || 0));
	if (!title || !description) throw new Error("Trick title and description are required.");
	return { id: cleanId, subjectId, title, label, duration, tint, description, formula, videoUrl, steps, sortOrder };
}

export function sanitizeQuestionPayload(input, id) {
	const cleanId = clampString(id || input.id, 128);
	if (!isValidId(cleanId)) throw new Error("Question ID must use letters, numbers, hyphens, or underscores.");
	const trickId = clampString(input.trickId, 128);
	if (!isValidId(trickId)) throw new Error("Please select a valid trick.");
	const prompt = clampString(input.prompt, 300);
	const equation = clampString(input.equation || "", 200);
	const rawChoices = Array.isArray(input.choices) ? input.choices : [];
	const choices = [...new Set(rawChoices.map((c) => clampString(c, 200)).filter(Boolean))].slice(0, 6);
	if (choices.length < 2) throw new Error("Add at least two distinct answer choices.");
	const answer = clampString(input.answer, 200);
	if (!answer || !choices.includes(answer)) throw new Error("Mark one of the choices as the correct answer.");
	const explanation = clampString(input.explanation || "", 500);
	const difficulty = VALID_DIFFICULTIES.includes(input.difficulty) ? input.difficulty : "warm-up";
	const sortOrder = Math.max(0, Math.min(1000, Number(input.sortOrder) || 0));
	if (!prompt) throw new Error("Question prompt is required.");
	return { id: cleanId, trickId, prompt, equation, choices, answer, explanation, difficulty, sortOrder };
}

export function sanitizeSettingsPayload(input) {
	const d = DEFAULT_SITE_SETTINGS;
	const announcement = clampString(input.announcement ?? "", 240);
	const announcementTone = VALID_ANNOUNCEMENT_TONES.includes(input.announcementTone) ? input.announcementTone : d.announcementTone;
	const announcementLink = sanitizeHttpUrl(input.announcementLink || "", 500, "Announcement link");
	const announcementLinkLabel = clampString(input.announcementLinkLabel ?? d.announcementLinkLabel, 50) || d.announcementLinkLabel;
	const siteTitle = clampString(input.siteTitle || d.siteTitle, 80);
	const brandTagline = clampString(input.brandTagline ?? d.brandTagline, 140);
	const heroEyebrow = clampString(input.heroEyebrow ?? d.heroEyebrow, 120);
	const heroHeadline = clampString(input.heroHeadline || d.heroHeadline, 80);
	const heroSubtitle = clampString(input.heroSubtitle || d.heroSubtitle, 400);
	const ctaLabel = clampString(input.ctaLabel || d.ctaLabel, 40);
	const routineTitle = clampString(input.routineTitle || d.routineTitle, 100);
	const routineText = clampString(input.routineText || d.routineText, 300);
	const footerText = clampString(input.footerText ?? d.footerText, 120);
	const candidateFeatured = clampString(input.featuredSubject, 128);
	const featuredSubject = isValidId(candidateFeatured) ? candidateFeatured : d.featuredSubject;
	const themePreset = VALID_THEMES.includes(input.themePreset) ? input.themePreset : d.themePreset;
	const defaultDifficulty = VALID_DEFAULT_DIFFICULTIES.includes(input.defaultDifficulty) ? input.defaultDifficulty : d.defaultDifficulty;
	const maintenanceMessage = clampString(input.maintenanceMessage || d.maintenanceMessage, 300);
	const githubUrl = sanitizeHttpUrl(input.githubUrl || "", 500, "GitHub URL");
	const supportEmail = clampString(input.supportEmail || "", 254);

	return {
		announcement,
		announcementTone,
		announcementLink,
		announcementLinkLabel,
		siteTitle,
		brandTagline,
		heroEyebrow,
		heroHeadline,
		heroSubtitle,
		ctaLabel,
		routineTitle,
		routineText,
		footerText,
		featuredSubject,
		themePreset,
		showGrainTexture: toBool(input.showGrainTexture, d.showGrainTexture),
		compactMode: toBool(input.compactMode, d.compactMode),
		defaultSidebarCollapsed: toBool(input.defaultSidebarCollapsed, d.defaultSidebarCollapsed),
		enableTutorial: toBool(input.enableTutorial, d.enableTutorial),
		enableVideoSection: toBool(input.enableVideoSection, d.enableVideoSection),
		enablePuzzleRoom: toBool(input.enablePuzzleRoom, d.enablePuzzleRoom),
		enableHintHelper: toBool(input.enableHintHelper, d.enableHintHelper),
		enableLocalStorage: toBool(input.enableLocalStorage, d.enableLocalStorage),
		enableHistoryTab: toBool(input.enableHistoryTab, d.enableHistoryTab),
		enableMasteryBadges: toBool(input.enableMasteryBadges, d.enableMasteryBadges),
		showStreakWidget: toBool(input.showStreakWidget, d.showStreakWidget),
		showWarmupCard: toBool(input.showWarmupCard, d.showWarmupCard),
		showFeatureRow: toBool(input.showFeatureRow, d.showFeatureRow),
		autoExpandFirstTrick: toBool(input.autoExpandFirstTrick, d.autoExpandFirstTrick),
		showRoutineByDefault: toBool(input.showRoutineByDefault, d.showRoutineByDefault),
		shuffleChoices: toBool(input.shuffleChoices, d.shuffleChoices),
		dailyGoal: clampInt(input.dailyGoal, 1, 200, d.dailyGoal),
		defaultDifficulty,
		hintRotationSeconds: clampInt(input.hintRotationSeconds, 0, 300, d.hintRotationSeconds),
		maintenanceMode: toBool(input.maintenanceMode, d.maintenanceMode),
		maintenanceMessage,
		allowGuestPractice: toBool(input.allowGuestPractice, d.allowGuestPractice),
		allowGoogleSignIn: toBool(input.allowGoogleSignIn, d.allowGoogleSignIn),
		githubUrl,
		supportEmail,
	};
}
