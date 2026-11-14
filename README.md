# CUA Exam Simulator

Personal mock-exam simulator and knowledge base for the HFI Certified Usability Analyst track
(UXF, UCA, DES, UT) plus the AI for UX primer.

## Run

Open `index.html` in a browser. No server, no install.

## What it does

- **Landing page** – "Which examination would you like to take?" with six cards (five courses + comprehensive mock).
- **Exam engine** – 50 questions, 4 options, 1 correct. ~70% factual / 30% scenario. Question order and option order shuffled every attempt.
- **Fresh questions each attempt** – bank holds ~150 per course (748 total). Each attempt picks the questions you have seen least, so 3 attempts at one course never repeat a question; old ones return only after the whole bank is used. "Reset question history" on the landing page starts over. History is per browser (localStorage).
- **Comprehensive mock** – 5 UXF (10%), 13 UCA (26%), 19 DES (38%), 13 UT (26%).
- **Navigation** – Previous / Next, Flag for Review, numbered question palette, keyboard shortcuts (1–4 or A–D, ← →, F).
- **Timer** – optional 75-minute countdown, auto-submits at zero. Untimed mode shows elapsed time.
- **Grading** – 1 mark each, no negative marking, pass at 70% (35/50). Shows marks, percentage, PASS/FAIL, breakdown by module, section and question type.
- **Review Incorrect Answers** – question, your option, correct option, why the correct one is right, why yours is wrong, page reference to the manual.
- **Study Materials / Knowledge Base** – per-course concepts, principles, methods and glossary, searchable.
- Progress survives a page refresh (localStorage). A timed exam keeps counting down while the tab is closed.

## Files

| File | Purpose |
|---|---|
| `index.html`, `styles.css`, `app.js` | UI, state management, timer, grading, review, knowledge base |
| `data/questions/*.json` | Question bank – `<course>.json` (first 50) and `<course>-2.json` (next ~100) |
| `data/kb/*.json` | Knowledge base – one file per course |
| `data/question.schema.json` | JSON Schema for a question |
| `build.js` | Validates the JSON and bundles it into `data/bank.js` |
| `data/bank.js` | Generated bundle the page loads. Do not edit by hand |

## Adding questions

1. Append objects to the right file in `data/questions/` (see `data/question.schema.json`).
2. Run `node build.js`. It rejects malformed questions and prints counts per module.
3. Reload the page.

With more than 50 questions in a module, each attempt draws a different random 50.

## Question shape

```json
{
  "id": "DES-017",
  "module": "DES",
  "section": "Section 2: Navigation",
  "type": "scenario",
  "question": "…",
  "options": ["…", "…", "…", "…"],
  "answer": 2,
  "explanation": "Why the correct option is right.",
  "distractorNotes": ["Why option 1 is wrong", "Why option 2 is wrong", "", "Why option 4 is wrong"],
  "source": { "doc": "Design Participant Manual", "pages": "61-63" }
}
```

## Note on content

Questions, explanations and notes are written in original wording and point back to page numbers in
your licensed HFI manuals. The manuals themselves are not copied here. Keep this for personal study.
