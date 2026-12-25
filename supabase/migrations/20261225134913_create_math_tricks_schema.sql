/*
# Create math trick content and practice tracking tables

1. Plain-English summary
This migration creates the database for the Trick-Ninza math practice app.
It stores the learning content (subjects, tricks, quiz questions) and records
every quiz answer a visitor gives, so progress can be tracked later.

2. New Tables
- `subjects` — one row per learning topic (addition, subtraction, multiplication),
  with the display label, kicker text, and description shown in the app.
- `tricks` — one row per mental-math trick. Each trick belongs to a subject and
  holds its title, label, duration, colour tint, description, formula, and
  step-by-step instructions (stored as a JSON list).
- `quiz_questions` — fixed quiz questions attached to a trick: prompt, equation,
  answer choices (JSON list), the correct answer, an explanation, and difficulty.
- `practice_attempts` — one row per answer a visitor submits: which question,
  which choice they picked, whether it was correct, and when.

3. Seed data
- 3 subjects (addition, subtraction, multiplication).
- 20 tricks (10 addition, 10 subtraction) matching the content currently
  hard-coded in the app.
- 40 quiz questions (2 per trick) matching the same content.

4. Security
- Row Level Security is enabled on all four tables.
- The app has no sign-in, so content tables are readable by everyone
  (policies TO anon, authenticated, USING (true)) — this data is intentionally public.
- `practice_attempts` allows anonymous inserts (logging answers) and reads,
  but no updates or deletes, so logged history cannot be tampered with.
- Explicit GRANTs are added for the Data API: SELECT on content tables,
  INSERT + SELECT on practice_attempts.
*/

CREATE TABLE IF NOT EXISTS subjects (
	id text PRIMARY KEY,
	label text NOT NULL,
	kicker text NOT NULL,
	copy text NOT NULL,
	sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tricks (
	id text PRIMARY KEY,
	subject_id text NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
	title text NOT NULL,
	label text NOT NULL,
	duration text NOT NULL,
	tint text NOT NULL DEFAULT 'saffron',
	description text NOT NULL,
	formula text NOT NULL,
	steps jsonb NOT NULL DEFAULT '[]'::jsonb,
	sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS quiz_questions (
	id text PRIMARY KEY,
	trick_id text NOT NULL REFERENCES tricks(id) ON DELETE CASCADE,
	prompt text NOT NULL,
	equation text NOT NULL,
	choices jsonb NOT NULL,
	answer text NOT NULL,
	explanation text NOT NULL,
	difficulty text NOT NULL DEFAULT 'warm-up'
);

CREATE TABLE IF NOT EXISTS practice_attempts (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	question_id text NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
	selected_choice text NOT NULL,
	is_correct boolean NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tricks_subject_idx ON tricks(subject_id);
CREATE INDEX IF NOT EXISTS quiz_questions_trick_idx ON quiz_questions(trick_id);
CREATE INDEX IF NOT EXISTS practice_attempts_question_idx ON practice_attempts(question_id);

ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE tricks ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE practice_attempts ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON subjects, tricks, quiz_questions TO anon, authenticated;
GRANT INSERT, SELECT ON practice_attempts TO anon, authenticated;

DROP POLICY IF EXISTS "content_select_subjects" ON subjects;
CREATE POLICY "content_select_subjects" ON subjects FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "content_select_tricks" ON tricks;
CREATE POLICY "content_select_tricks" ON tricks FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "content_select_quiz_questions" ON quiz_questions;
CREATE POLICY "content_select_quiz_questions" ON quiz_questions FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "attempts_insert" ON practice_attempts;
CREATE POLICY "attempts_insert" ON practice_attempts FOR INSERT
TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "attempts_select" ON practice_attempts;
CREATE POLICY "attempts_select" ON practice_attempts FOR SELECT
TO anon, authenticated USING (true);

INSERT INTO subjects (id, label, kicker, copy, sort_order) VALUES
	('addition', 'Addition', 'Addition foundations', 'Fast addition is knowing which place-value move to look for first.', 1),
	('subtraction', 'Subtraction', 'Subtraction foundations', 'Subtract with less borrowing by rounding, complementing, and working in friendly chunks.', 2),
	('multiplication', 'Multiplication', 'Multiplication foundations', 'Multiplication shortcuts are on their way.', 3)
ON CONFLICT (id) DO NOTHING;

INSERT INTO tricks (id, subject_id, title, label, duration, tint, description, formula, steps, sort_order) VALUES
	('add-left-right', 'addition', 'Left-to-right addition', 'Start here', '4 min', 'saffron', 'Process numbers from left to right to match how your mind reads digits. Add the highest place values first, then finish with the ones.', '456 + 328 = 700 + 70 + 14 = 784', '["Add the hundreds: 400 + 300 = 700.", "Add the tens: 50 + 20 = 70.", "Add the ones and combine: 6 + 8 = 14, so 700 + 70 + 14 = 784."]'::jsonb, 1),
	('add-making-tens', 'addition', 'Making tens', 'Friendly pairs', '4 min', 'coral', 'Scan a vertical column for pairs that make 10. Count each pair as one clean ten, then add any digits left over.', '7 + 4 + 3 + 6 = (7+3) + (4+6) = 20', '["Look for friendly pairs: 7 + 3 and 4 + 6.", "Treat each pair as 10.", "Combine the tens: 10 + 10 = 20."]'::jsonb, 2),
	('add-compensation', 'addition', 'Compensation method', 'Round and adjust', '5 min', 'blue', 'Round a number to a nearby multiple of 10 or 100, add the easy number, then subtract the extra amount you added.', '464 + 298 = 464 + 300 - 2 = 762', '["Round 298 up to 300.", "Add 464 + 300 = 764.", "Subtract the extra 2: 764 - 2 = 762."]'::jsonb, 3),
	('add-dot-method', 'addition', 'Dot method for multi-row addition', 'Tall columns', '5 min', 'saffron', 'When a vertical column has many single digits, keep only the ones digit in the column and mark a dot whenever a new ten is formed.', '7 + 6 + 5 + 8 = 26', '["Add down the column and mark a dot after each group of ten.", "Keep the remaining ones digit visible as you continue.", "Two dots mean two tens; the remaining 6 makes 26."]'::jsonb, 4),
	('add-partial-sums', 'addition', 'Partial sums method', 'No instant carrying', '5 min', 'coral', 'Add each place-value column independently, write the partial sums below the line, and combine them in one final step.', '687 + 549 = 16 + 120 + 1100 = 1236', '["Add ones: 7 + 9 = 16.", "Add tens: 80 + 40 = 120; add hundreds: 600 + 500 = 1100.", "Combine the partial sums: 16 + 120 + 1100 = 1236."]'::jsonb, 5),
	('add-column-splitting', 'addition', 'Column splitting', 'Two-digit blocks', '5 min', 'blue', 'Treat four- or six-digit numbers as two-digit blocks. Add the right block first, then the left block and any block carry.', '42|35 + 18|24 = 60|59 = 6059', '["Split each number into two-digit blocks: 42|35 and 18|24.", "Add the right blocks: 35 + 24 = 59.", "Add the left blocks: 42 + 18 = 60, giving 60|59 = 6059."]'::jsonb, 6),
	('add-double-adjust', 'addition', 'Double and adjust', 'Near doubles', '4 min', 'saffron', 'For adjacent or nearly equal numbers, double the smaller number and add the small difference.', '68 + 71 = (68 × 2) + 3 = 139', '["Notice that 71 is 3 more than 68.", "Double the smaller number: 68 × 2 = 136.", "Add the difference: 136 + 3 = 139."]'::jsonb, 7),
	('add-cast-nines', 'addition', 'Cast out nines', 'Check your work', '4 min', 'coral', 'Verify an addition without repeating it. Reduce each number to its digit root, add those roots, and compare the result''s root.', '432 → 9 → 0   |   516 → 12 → 3   |   948 → 21 → 3', '["Reduce each addend to a single digit by adding its digits.", "Add the reduced digits: 0 + 3 = 3.", "Reduce the answer too: 9 + 4 + 8 = 21 → 3. The roots match."]'::jsonb, 8),
	('add-fractions', 'addition', 'Vertical fractional addition', 'Mixed numbers', '6 min', 'blue', 'Align whole numbers on the left and fractions on the right. Find a common denominator, then carry a whole if the fraction becomes improper.', '4 2/3 + 2 1/2 = 6 7/6 = 7 1/6', '["Add the whole numbers: 4 + 2 = 6.", "Use sixths: 2/3 + 1/2 = 4/6 + 3/6 = 7/6.", "Carry one whole from 7/6: 6 + 1 = 7, leaving 1/6."]'::jsonb, 9),
	('add-balanced', 'addition', 'Base-10 complement', 'Balanced add', '5 min', 'saffron', 'Shift a small value between addends so the second number becomes a tidy multiple of 10, without changing the total.', '57 + 38 = 54 + 40 = 94', '["Take 3 from 57, making 54.", "Give that 3 to 38, making 40.", "Add the tidy numbers: 54 + 40 = 94."]'::jsonb, 10),
	('sub-base', 'subtraction', 'All from 9 and the last from 10', 'Base subtraction', '5 min', 'blue', 'For subtraction from a power of 10, subtract every digit from 9 except the rightmost non-zero digit, which comes from 10.', '10000 - 4637 = 5363', '["Subtract the first digits from 9: 9 - 4 = 5, 9 - 6 = 3, 9 - 3 = 6.", "Use 10 for the last non-zero digit: 10 - 7 = 3.", "Read the result directly: 5363, with no chain borrowing."]'::jsonb, 1),
	('sub-equal-addition', 'subtraction', 'Equal addition method', 'Constant difference', '5 min', 'saffron', 'Add the same small amount to the top and bottom numbers so the bottom becomes a clean multiple of 10.', '83 - 38 = 85 - 40 = 45', '["38 needs 2 to become 40.", "Add 2 to both numbers: 83 + 2 = 85 and 38 + 2 = 40.", "Subtract the friendly numbers: 85 - 40 = 45."]'::jsonb, 2),
	('sub-left-right', 'subtraction', 'Left-to-right subtraction', 'Vedic method', '5 min', 'coral', 'Work through the columns from left to right. Look ahead when a top digit is smaller and use the complement to finish the next column.', '734 - 482 = 252', '["Start with hundreds: 7 - 4 = 3, then look ahead to the tens.", "Because 3 is less than 8, adjust the running result to 2.", "Use complements in the remaining columns: 13 - 8 = 5 and 4 - 2 = 2."]'::jsonb, 3),
	('sub-nines-complement', 'subtraction', 'Nines complement method', 'Turn it into add', '5 min', 'blue', 'Convert subtraction into addition with the 9s complement, then apply the end-around carry.', '62 - 37 → 62 + 62 = 124 → 24 + 1 = 25', '["Find the 9s complement of 37: 62.", "Add it to the top number: 62 + 62 = 124.", "Drop the leading 1 and add it back to the ones: 24 + 1 = 25."]'::jsonb, 4),
	('sub-column-split', 'subtraction', 'Subtraction by parts', 'Column split', '5 min', 'saffron', 'Split a multi-digit subtraction into two-digit blocks and subtract each block independently.', '85|42 - 21|18 = 64|24 = 6424', '["Partition the numbers into 85|42 and 21|18.", "Subtract each block: 85 - 21 = 64 and 42 - 18 = 24.", "Join the blocks to get 64|24 = 6424."]'::jsonb, 5),
	('sub-near-benchmark', 'subtraction', 'Near benchmark adjustment', 'Round and return', '4 min', 'coral', 'Round a number ending in 8 or 9 up to the nearest multiple of 10, subtract the clean number, then return the difference.', '546 - 298 = 546 - 300 + 2 = 248', '["Round 298 up to 300.", "Subtract 300 from 546: 546 - 300 = 246.", "Add back the 2 you rounded away: 246 + 2 = 248."]'::jsonb, 6),
	('sub-reversing', 'subtraction', 'Reversing digits', 'Two-digit difference', '4 min', 'blue', 'When subtracting a two-digit number from its reverse, find the difference between the digits and multiply it by 9.', '92 - 29 = |9 - 2| × 9 = 63', '["Find the positive digit difference: |9 - 2| = 7.", "Multiply that difference by 9.", "7 × 9 = 63, so 92 - 29 = 63."]'::jsonb, 7),
	('sub-dot-chain', 'subtraction', 'Dot method for chain subtraction', 'Borrowing guide', '6 min', 'saffron', 'For several stacked numbers, place a dot on the adjacent left digit whenever borrowing is needed. Each dot increases that digit''s effective value by 1.', '824 - 368 = 456', '["Work column by column and mark a dot beside a digit that lends a ten.", "Ones: 14 - 8 = 6; tens: 11 - 6 = 5.", "Hundreds finish the result: 8 - 4 = 4, giving 456."]'::jsonb, 8),
	('sub-fractions', 'subtraction', 'Vertical fractional subtraction', 'Mixed numbers', '6 min', 'coral', 'Align the whole numbers and fractions. If the top fraction is smaller, borrow one whole and convert it into fractional parts.', '7 1/4 - 3 3/4 = 3 2/4 = 3 1/2', '["Borrow one whole from 7 1/4, making 6 5/4.", "Subtract the fractions: 5/4 - 3/4 = 2/4.", "Subtract the wholes: 6 - 3 = 3, so the answer is 3 1/2."]'::jsonb, 9),
	('sub-add-up', 'subtraction', 'Add-up method', 'Shopkeeper''s algorithm', '5 min', 'blue', 'Count up from the bottom number to the top number in friendly jumps, then add those jumps to find the difference.', '100 - 64 = +6 (to 70) + 30 = 36', '["Start at 64 and add 6 to reach 70.", "Add 30 more to reach 100.", "Combine the jumps: 6 + 30 = 36."]'::jsonb, 10)
ON CONFLICT (id) DO NOTHING;

INSERT INTO quiz_questions (id, trick_id, prompt, equation, choices, answer, explanation, difficulty) VALUES
	('add-left-right-1', 'add-left-right', 'Add from the highest place value first.', '456 + 328', '["774", "784", "794"]'::jsonb, '784', '400 + 300, 50 + 20, and 6 + 8 make 784.', 'warm-up'),
	('add-left-right-2', 'add-left-right', 'Use the left-to-right move.', '623 + 248', '["861", "871", "881"]'::jsonb, '871', '600 + 200, 20 + 40, and 3 + 8 make 871.', 'stretch'),
	('add-making-tens-1', 'add-making-tens', 'Find the friendly pairs.', '7 + 4 + 3 + 6', '["18", "20", "22"]'::jsonb, '20', '7 + 3 and 4 + 6 are two tens.', 'warm-up'),
	('add-making-tens-2', 'add-making-tens', 'Group the digits into pairs that make 10.', '8 + 5 + 2 + 5', '["18", "20", "22"]'::jsonb, '20', '8 + 2 and 5 + 5 make 20.', 'stretch'),
	('add-compensation-1', 'add-compensation', 'Round, add, then adjust.', '464 + 298', '["752", "762", "772"]'::jsonb, '762', '464 + 300 - 2 = 762.', 'warm-up'),
	('add-compensation-2', 'add-compensation', 'Which friendly rewrite is correct?', '593 + 198', '["593 + 200 - 2", "600 + 198 - 7", "593 + 190 + 8"]'::jsonb, '593 + 200 - 2', '198 becomes 200, so subtract the extra 2.', 'stretch'),
	('add-dot-method-1', 'add-dot-method', 'Keep the ones and count the tens.', '7 + 6 + 5 + 8', '["24", "26", "28"]'::jsonb, '26', 'Two tens and 6 ones make 26.', 'warm-up'),
	('add-dot-method-2', 'add-dot-method', 'How many tens and ones are in the column?', '9 + 8 + 7 + 6', '["28", "30", "32"]'::jsonb, '30', 'The column makes three tens exactly.', 'stretch'),
	('add-partial-sums-1', 'add-partial-sums', 'Combine the independent column sums.', '687 + 549', '["1226", "1236", "1246"]'::jsonb, '1236', '16 + 120 + 1100 = 1236.', 'warm-up'),
	('add-partial-sums-2', 'add-partial-sums', 'Add the hundreds, tens, and ones separately.', '432 + 257', '["679", "689", "699"]'::jsonb, '689', '400 + 200, 30 + 50, and 2 + 7 make 689.', 'stretch'),
	('add-column-splitting-1', 'add-column-splitting', 'Add the two-digit blocks.', '4235 + 1824', '["5959", "6059", "6159"]'::jsonb, '6059', '42 + 18 = 60 and 35 + 24 = 59.', 'warm-up'),
	('add-column-splitting-2', 'add-column-splitting', 'Split into blocks before adding.', '5618 + 2437', '["7955", "8055", "8155"]'::jsonb, '8055', '56 + 24 = 80 and 18 + 37 = 55.', 'stretch'),
	('add-double-adjust-1', 'add-double-adjust', 'Double the smaller number and adjust.', '68 + 71', '["129", "139", "149"]'::jsonb, '139', '68 × 2 + 3 = 139.', 'warm-up'),
	('add-double-adjust-2', 'add-double-adjust', 'Spot the near double.', '75 + 77', '["142", "152", "162"]'::jsonb, '152', '75 × 2 + 2 = 152.', 'stretch'),
	('add-cast-nines-1', 'add-cast-nines', 'Use digit roots to verify the sum.', '432 + 516', '["938", "948", "958"]'::jsonb, '948', 'The digit roots are 0 + 3 = 3, and 948 also reduces to 3.', 'warm-up'),
	('add-cast-nines-2', 'add-cast-nines', 'Which answer has the matching digit root?', '267 + 384', '["641", "651", "661"]'::jsonb, '651', '267 reduces to 6 and 384 to 6; 6 + 6 reduces to 3, as does 651.', 'stretch'),
	('add-fractions-1', 'add-fractions', 'Align the fractions and simplify.', '4 2/3 + 2 1/2', '["6 5/6", "7 1/6", "7 5/6"]'::jsonb, '7 1/6', '2/3 + 1/2 = 7/6, which carries one whole.', 'warm-up'),
	('add-fractions-2', 'add-fractions', 'Find a common denominator.', '2 3/4 + 1 2/3', '["4 1/12", "4 5/12", "3 5/12"]'::jsonb, '4 5/12', '3/4 + 2/3 = 17/12, so the total is 4 5/12.', 'stretch'),
	('add-balanced-1', 'add-balanced', 'Shift value without changing the total.', '57 + 38', '["84", "94", "104"]'::jsonb, '94', '57 + 38 becomes 54 + 40 = 94.', 'warm-up'),
	('add-balanced-2', 'add-balanced', 'Make the second addend a tidy ten.', '76 + 29', '["95", "105", "115"]'::jsonb, '105', 'Move 1 from 76 to 29: 75 + 30 = 105.', 'stretch'),
	('sub-base-1', 'sub-base', 'Use 9s and then 10.', '10000 - 4637', '["5263", "5363", "5463"]'::jsonb, '5363', '9-4, 9-6, 9-3, and 10-7 give 5363.', 'warm-up'),
	('sub-base-2', 'sub-base', 'Subtract directly from the power of 10.', '1000 - 286', '["704", "714", "724"]'::jsonb, '714', '9-2, 9-8, and 10-6 give 714.', 'stretch'),
	('sub-equal-addition-1', 'sub-equal-addition', 'Add the same amount to both numbers.', '83 - 38', '["35", "45", "55"]'::jsonb, '45', 'Add 2: 85 - 40 = 45.', 'warm-up'),
	('sub-equal-addition-2', 'sub-equal-addition', 'Round the bottom number to a ten.', '92 - 47', '["35", "45", "55"]'::jsonb, '45', 'Add 3: 95 - 50 = 45.', 'stretch'),
	('sub-left-right-1', 'sub-left-right', 'Work from the left and use complements.', '734 - 482', '["242", "252", "262"]'::jsonb, '252', 'The left-to-right complement steps lead to 252.', 'warm-up'),
	('sub-left-right-2', 'sub-left-right', 'Look ahead before subtracting each column.', '865 - 327', '["528", "538", "548"]'::jsonb, '538', 'Hundreds, then the adjusted tens and ones, give 538.', 'stretch'),
	('sub-nines-complement-1', 'sub-nines-complement', 'Use the 9s complement and end-around carry.', '62 - 37', '["15", "25", "35"]'::jsonb, '25', 'The complement of 37 is 62; 62 + 62 = 124, then 24 + 1 = 25.', 'warm-up'),
	('sub-nines-complement-2', 'sub-nines-complement', 'Turn the subtraction into an addition.', '74 - 28', '["36", "46", "56"]'::jsonb, '46', 'The 9s complement of 28 is 71; 74 + 71 = 145, then 45 + 1 = 46.', 'stretch'),
	('sub-column-split-1', 'sub-column-split', 'Subtract the blocks independently.', '8542 - 2118', '["6324", "6424", "6524"]'::jsonb, '6424', '85 - 21 = 64 and 42 - 18 = 24.', 'warm-up'),
	('sub-column-split-2', 'sub-column-split', 'Use two-digit chunks.', '9736 - 4521', '["5115", "5215", "5315"]'::jsonb, '5215', '97 - 45 = 52 and 36 - 21 = 15.', 'stretch'),
	('sub-near-benchmark-1', 'sub-near-benchmark', 'Round the subtrahend and return the difference.', '546 - 298', '["238", "248", "258"]'::jsonb, '248', '546 - 300 + 2 = 248.', 'warm-up'),
	('sub-near-benchmark-2', 'sub-near-benchmark', 'Use the nearby benchmark.', '803 - 397', '["396", "406", "416"]'::jsonb, '406', '803 - 400 + 3 = 406.', 'stretch'),
	('sub-reversing-1', 'sub-reversing', 'Find the digit difference and multiply by 9.', '92 - 29', '["53", "63", "73"]'::jsonb, '63', '|9 - 2| × 9 = 7 × 9 = 63.', 'warm-up'),
	('sub-reversing-2', 'sub-reversing', 'Use the reverse-digit shortcut.', '83 - 38', '["35", "45", "55"]'::jsonb, '45', '|8 - 3| × 9 = 5 × 9 = 45.', 'stretch'),
	('sub-dot-chain-1', 'sub-dot-chain', 'Use dots to track each borrow.', '824 - 368', '["446", "456", "466"]'::jsonb, '456', 'The dot-guided columns are 14-8, 11-6, and 8-4.', 'warm-up'),
	('sub-dot-chain-2', 'sub-dot-chain', 'Borrow cleanly down the columns.', '932 - 487', '["435", "445", "455"]'::jsonb, '445', 'The borrowed columns give 12-7 = 5, 12-8 = 4, and 8-4 = 4.', 'stretch'),
	('sub-fractions-1', 'sub-fractions', 'Borrow one whole before subtracting.', '7 1/4 - 3 3/4', '["3 1/2", "4 1/2", "4 3/4"]'::jsonb, '3 1/2', '7 1/4 becomes 6 5/4; subtracting gives 3 2/4 = 3 1/2.', 'warm-up'),
	('sub-fractions-2', 'sub-fractions', 'Align the fractional parts.', '5 1/3 - 2 5/6', '["2 1/2", "3 1/2", "3 2/3"]'::jsonb, '2 1/2', 'Borrow to make 4 7/6, then subtract 2 5/6.', 'stretch'),
	('sub-add-up-1', 'sub-add-up', 'Count up in friendly jumps.', '100 - 64', '["26", "36", "46"]'::jsonb, '36', '6 to 70 and 30 to 100 make 36.', 'warm-up'),
	('sub-add-up-2', 'sub-add-up', 'Add the jumps from the smaller number.', '500 - 278', '["212", "222", "232"]'::jsonb, '222', '22 to 300, then 200 to 500, makes 222.', 'stretch')
ON CONFLICT (id) DO NOTHING;
