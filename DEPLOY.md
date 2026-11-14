# Deploying to Netlify

The site is static: four files plus `robots.txt`, about 1 MB. No server, database or install step.

## Build

```bash
node build.js --dist
```

This validates the question bank, regenerates `data/bank.js`, and writes a deploy-ready `dist/` folder:

```
dist/
├── index.html
├── styles.css
├── app.js
├── robots.txt          # blocks search engines
└── data/bank.js        # all 748 questions + knowledge base
```

`dist/` and `*.zip` are git-ignored. Netlify rebuilds `dist/` itself when deploying from GitHub (Option B).

---

## Before you deploy: privacy

A Netlify site is **public by default**: anyone with the URL can open it. The questions and notes are
paraphrased from licensed HFI course material, so:

- This project already tells search engines not to index the site (`robots.txt`, a `noindex` meta tag,
  and an `X-Robots-Tag` header in `netlify.toml`). That keeps it out of Google, but it is **not** access control.
- Pick a hard-to-guess site name (step A4 / B7), not something like `cua-exam`.
- Don't share the link publicly.
- For real access control, Netlify offers password protection on paid plans. Check the current plans on
  Netlify's pricing page. On a plan that has it, look under **Site configuration → Access & security**.

---

## Option A – Drag and drop (fastest, no Git)

Good for a one-off deploy. You repeat steps A2–A3 whenever you change questions.

1. **Build.** Run `node build.js --dist` in the project folder. Or use the ready-made
   `cua-exam-simulator-netlify.zip` next to the project folder. It holds the same files as `dist/`.
2. **Sign in.** Go to <https://app.netlify.com> and log in. Signing up with GitHub is easiest.
3. **Drop the folder.** Open <https://app.netlify.com/drop>. Drag the **`dist` folder** (or the zip)
   onto the page. Drag the folder itself, not the project root: the root also has `data/questions/`
   and the build script.
4. **Rename the site.** Netlify gives a random name like `jolly-otter-12345.netlify.app`.
   Go to **Site configuration → General → Site details → Change site name** and choose something
   hard to guess.
5. **Open the URL** and run a short exam to check it works.

**To update later:** run `node build.js --dist`, open your site in Netlify, go to the **Deploys** tab,
and drag the new `dist` folder onto the "drag and drop your site output folder here" area.

---

## Option B – Deploy from GitHub (auto-redeploys on every push)

Best if you will keep adding questions. The repo already contains `netlify.toml`, so Netlify
knows how to build it.

1. **Push the latest code** (including `netlify.toml`) to `main`:
   ```bash
   git add -A && git commit -m "Add Netlify build" && git push
   ```
2. Go to <https://app.netlify.com> and sign in with **GitHub**.
3. Click **Add new site → Import an existing project**.
4. Choose **GitHub**. Netlify asks to install its GitHub app. When it asks which repositories to
   allow, choose **Only select repositories** and pick **`suhail369/CUA-examination`**. This works with
   private repos.
5. Select the repo. Netlify reads `netlify.toml` and fills in:
   - **Branch to deploy:** `main`
   - **Build command:** `node build.js --dist`
   - **Publish directory:** `dist`

   Leave the base directory empty, and don't change the other fields.
6. Click **Deploy**. The first build takes about a minute. The log should end with
   `Wrote dist/ – 5 files … Deploy this folder.` followed by "Site is live".
7. **Rename the site:** go to **Site configuration → General → Site details → Change site name**.
8. Open the URL and run a short exam to check it works.

**To update later:** edit the JSON in `data/questions/` or `data/kb/` and push. Netlify rebuilds
and redeploys automatically. If a question file is malformed, `build.js` fails the build and the
previous version stays live. The build log names the bad question.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Page says "Question bank not built yet" | `data/bank.js` is missing from the upload. Deploy `dist/` after running `node build.js --dist`. |
| "Page not found" on the site root | The upload went in one folder level too deep. Drop the contents of `dist`, so that `index.html` is at the top. |
| Netlify build fails with `ERROR …` lines | A question in `data/questions/*.json` is invalid. Fix the one named in the log, run `node build.js --check` locally, and push. |
| Old questions still showing after an update | Hard-refresh the page (Cmd+Shift+R). |
| Exam progress missing on another device | Progress and question history are stored per browser (localStorage). They don't sync between devices. |

## Custom domain (optional)

Go to **Domain management → Add a domain** and follow Netlify's DNS steps. HTTPS is set up automatically.
