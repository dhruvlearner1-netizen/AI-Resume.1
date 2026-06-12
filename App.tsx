import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import * as mammoth from "mammoth";
import * as pdfjsLib from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.mjs",
  import.meta.url,
).toString();

type CategoryName =
  | "Contact and basics"
  | "Role fit"
  | "Impact evidence"
  | "Experience structure"
  | "ATS readability"
  | "Writing clarity";

type Category = {
  name: CategoryName;
  score: number;
  weight: number;
  signal: string;
  details: string[];
};

type ResumeStats = {
  words: number;
  bullets: number;
  sections: number;
  metrics: number;
  actionVerbs: number;
};

type Analysis = {
  overall: number;
  verdict: string;
  categories: Category[];
  improvements: string[];
  strengths: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  stats: ResumeStats;
};

const ACTION_VERBS = [
  "accelerated",
  "achieved",
  "analyzed",
  "architected",
  "automated",
  "built",
  "collaborated",
  "created",
  "delivered",
  "designed",
  "directed",
  "drove",
  "enabled",
  "engineered",
  "executed",
  "improved",
  "increased",
  "launched",
  "led",
  "managed",
  "optimized",
  "owned",
  "reduced",
  "resolved",
  "shipped",
  "streamlined",
  "transformed",
];

const SKILL_TERMS = [
  "analytics",
  "api",
  "aws",
  "azure",
  "budgeting",
  "campaigns",
  "crm",
  "css",
  "customer success",
  "data analysis",
  "excel",
  "figma",
  "forecasting",
  "governance",
  "html",
  "javascript",
  "leadership",
  "machine learning",
  "marketing",
  "node",
  "operations",
  "python",
  "react",
  "reporting",
  "salesforce",
  "sql",
  "stakeholder",
  "strategy",
  "typescript",
];

const STOP_WORDS = new Set([
  "about",
  "after",
  "also",
  "and",
  "are",
  "can",
  "for",
  "from",
  "have",
  "into",
  "job",
  "our",
  "role",
  "that",
  "the",
  "their",
  "this",
  "with",
  "will",
  "work",
  "you",
  "your",
]);

const SECTION_PATTERNS = [
  /\b(professional experience|work experience|employment|experience)\b/i,
  /\b(skills|technical skills|core competencies)\b/i,
  /\b(education|certifications|licenses)\b/i,
  /\b(projects|portfolio|selected work)\b/i,
  /\b(summary|profile|objective)\b/i,
];

const SAMPLE_RESUME = `Jordan Carter
Product Operations Manager
jordan.carter@email.com | 415-555-0148 | linkedin.com/in/jordancarter

SUMMARY
Product operations leader with 7 years improving SaaS launch quality, revenue operations, and customer feedback loops.

EXPERIENCE
Senior Product Operations Manager, Northstar Labs, 2021-2025
- Led launch readiness process for 9 enterprise releases, reducing support escalations by 34% in two quarters.
- Built SQL and Salesforce dashboards that cut weekly reporting time from 8 hours to 90 minutes.
- Partnered with product, sales, and customer success teams to prioritize roadmap requests worth $2.4M in pipeline.
- Designed beta program with 120 customers and increased feature adoption by 27%.

Operations Analyst, BrightDesk, 2018-2021
- Automated renewal forecast process in Excel and SQL, improving forecast accuracy by 18%.
- Created executive reporting pack used by 6 department heads for quarterly planning.

SKILLS
Product operations, SQL, Salesforce, Excel, data analysis, stakeholder management, customer success, reporting, go-to-market launches

EDUCATION
B.A. Business Administration, University of California`;

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const hasTerm = (text: string, term: string) =>
  new RegExp(`\\b${escapeRegExp(term)}\\b`, "i").test(text);

const pluralize = (count: number, singular: string, plural = `${singular}s`) =>
  `${count} ${count === 1 ? singular : plural}`;

const uniqueWordsFrom = (source: string) => {
  const words = source
    .toLowerCase()
    .match(/[a-z][a-z0-9+#.-]{2,}/g);

  return Array.from(new Set(words ?? []))
    .filter((word) => !STOP_WORDS.has(word) && word.length > 2)
    .slice(0, 18);
};

const buildDetails = (items: Array<[boolean, string]>) =>
  items.filter(([condition]) => condition).map(([, text]) => text);

const analyzeResume = (resumeText: string, targetRole: string, jobDescription: string): Analysis => {
  const normalized = resumeText.replace(/\s+/g, " ").trim();
  const lower = normalized.toLowerCase();
  const lines = resumeText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const words = normalized.match(/\b[\w'+.-]+\b/g) ?? [];
  const sentences = normalized.split(/[.!?]+\s+/).filter((sentence) => sentence.trim().length > 20);
  const bullets = lines.filter((line) => /^([*\-\u2022]|\d+[.)])\s+/.test(line)).length;
  const email = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(resumeText);
  const phone = /(\+?\d[\d\s().-]{7,}\d)/.test(resumeText);
  const link = /\b(linkedin|github|portfolio|behance|dribbble|https?:\/\/|www\.)\b/i.test(resumeText);
  const firstLineLooksLikeName = /^[a-z ,.'-]{4,60}$/i.test(lines[0] ?? "");
  const sectionHits = SECTION_PATTERNS.filter((pattern) => pattern.test(resumeText)).length;
  const metrics = normalized.match(/(\b\d+(\.\d+)?%|\$\s?\d|\b\d+(\.\d+)?\s?(k|m|million|billion|users|customers|clients|accounts|revenue|sales|team|people|projects|tickets|hours|days|weeks|months)\b)/gi) ?? [];
  const actionVerbHits = ACTION_VERBS.filter((verb) => hasTerm(lower, verb)).length;
  const skillHits = SKILL_TERMS.filter((skill) => hasTerm(lower, skill));
  const years = normalized.match(/\b(19|20)\d{2}\b/g) ?? [];
  const avgSentenceLength = sentences.length ? words.length / sentences.length : words.length;
  const longLines = lines.filter((line) => line.split(/\s+/).length > 28).length;
  const weakPhraseHits = (lower.match(/\b(responsible for|helped with|worked on|assisted with|duties included|various)\b/g) ?? []).length;
  const tableSignals = (resumeText.match(/[|]{2,}|_{4,}|\t{2,}/g) ?? []).length;

  const keywordSource = `${targetRole} ${jobDescription}`.trim();
  const targetKeywords = uniqueWordsFrom(keywordSource);
  const matchedKeywords = targetKeywords.filter((keyword) => hasTerm(lower, keyword));
  const missingKeywords = targetKeywords.filter((keyword) => !hasTerm(lower, keyword)).slice(0, 8);
  const roleWords = uniqueWordsFrom(targetRole);
  const roleWordMatches = roleWords.filter((word) => hasTerm(lower, word)).length;

  const basicsScore = clamp(
    (email ? 23 : 0) +
      (phone ? 20 : 0) +
      (link ? 17 : 0) +
      (firstLineLooksLikeName ? 12 : 0) +
      (hasTerm(lower, "skills") ? 14 : 0) +
      (/\b(education|certification|degree|university|college)\b/i.test(resumeText) ? 14 : 0),
  );

  const roleFitScore = targetKeywords.length
    ? clamp((matchedKeywords.length / targetKeywords.length) * 72 + Math.min(skillHits.length * 3, 18) + Math.min(roleWordMatches * 5, 10))
    : clamp(38 + Math.min(skillHits.length * 5, 42) + (hasTerm(lower, "summary") ? 8 : 0) + (sectionHits >= 3 ? 12 : 0));

  const impactScore = clamp(
    18 + Math.min(metrics.length * 7, 34) + Math.min(actionVerbHits * 4, 32) + (bullets >= 6 ? 16 : bullets * 2),
  );

  const structureScore = clamp(
    sectionHits * 14 +
      (bullets >= 5 ? 20 : bullets * 4) +
      (years.length >= 2 ? 16 : years.length * 6) +
      (words.length >= 300 && words.length <= 950 ? 18 : words.length >= 180 ? 10 : 2),
  );

  const atsScore = clamp(
    84 +
      (sectionHits >= 3 ? 8 : 0) +
      (words.length >= 250 ? 8 : -10) -
      tableSignals * 10 -
      (normalized.length > 10000 ? 12 : 0) -
      (link ? 0 : 4),
  );

  const clarityScore = clamp(
    86 -
      weakPhraseHits * 9 -
      longLines * 3 -
      (avgSentenceLength > 28 ? 12 : 0) -
      (words.length < 220 ? 16 : 0) -
      (words.length > 1000 ? 12 : 0) +
      (bullets >= 6 ? 8 : 0),
  );

  const categories: Category[] = [
    {
      name: "Contact and basics",
      score: Math.round(basicsScore),
      weight: 0.15,
      signal: email && phone ? "Recruiters can reach you quickly." : "Add complete contact details at the top.",
      details: buildDetails([
        [email, "Email found"],
        [phone, "Phone number found"],
        [link, "Professional link found"],
        [hasTerm(lower, "skills"), "Skills section found"],
        [/\b(education|certification|degree|university|college)\b/i.test(resumeText), "Education or certification signal found"],
      ]),
    },
    {
      name: "Role fit",
      score: Math.round(roleFitScore),
      weight: 0.22,
      signal: targetKeywords.length
        ? `${matchedKeywords.length} of ${targetKeywords.length} target keywords appear in the resume.`
        : "Add a target role or job description for sharper matching.",
      details: buildDetails([
        [skillHits.length > 0, `${pluralize(skillHits.length, "relevant skill")} detected`],
        [matchedKeywords.length > 0, `Matched: ${matchedKeywords.slice(0, 6).join(", ")}`],
        [missingKeywords.length > 0, `Missing: ${missingKeywords.slice(0, 6).join(", ")}`],
      ]),
    },
    {
      name: "Impact evidence",
      score: Math.round(impactScore),
      weight: 0.22,
      signal: metrics.length ? "Your accomplishments include measurable proof." : "Most bullets need numbers or business outcomes.",
      details: buildDetails([
        [metrics.length > 0, `${pluralize(metrics.length, "metric")} found`],
        [actionVerbHits > 0, `${pluralize(actionVerbHits, "strong action verb")} found`],
        [bullets > 0, `${pluralize(bullets, "bullet")} detected`],
      ]),
    },
    {
      name: "Experience structure",
      score: Math.round(structureScore),
      weight: 0.16,
      signal: sectionHits >= 3 ? "The resume has a recognizable section hierarchy." : "Use standard headers so a reviewer can scan faster.",
      details: buildDetails([
        [sectionHits > 0, `${pluralize(sectionHits, "major section")} detected`],
        [years.length > 0, `${pluralize(new Set(years).size, "year")} found in timeline`],
        [words.length >= 300 && words.length <= 950, "Length is in the recommended range"],
      ]),
    },
    {
      name: "ATS readability",
      score: Math.round(atsScore),
      weight: 0.13,
      signal: tableSignals ? "Potential tables or heavy separators may hurt parsing." : "The text looks friendly for applicant tracking systems.",
      details: buildDetails([
        [tableSignals === 0, "No heavy table separators detected"],
        [sectionHits >= 3, "Standard section headers support ATS parsing"],
        [normalized.length <= 10000, "Document length is manageable"],
      ]),
    },
    {
      name: "Writing clarity",
      score: Math.round(clarityScore),
      weight: 0.12,
      signal: weakPhraseHits ? "Some bullets use passive or vague phrasing." : "Writing is direct and easy to skim.",
      details: buildDetails([
        [weakPhraseHits === 0, "No weak responsibility phrases detected"],
        [avgSentenceLength <= 28, "Sentence length is scannable"],
        [longLines === 0, "Lines are not overloaded"],
      ]),
    },
  ];

  const totalWeight = categories.reduce((sum, category) => sum + category.weight, 0);
  const overall = Math.round(categories.reduce((sum, category) => sum + category.score * category.weight, 0) / totalWeight);
  const lowCategories = [...categories].sort((a, b) => a.score - b.score).slice(0, 3);
  const improvements = [
    ...(missingKeywords.length
      ? [`Mirror the target role by adding truthful keywords such as ${missingKeywords.slice(0, 5).join(", ")}.`]
      : []),
    ...(metrics.length < 5
      ? ["Rewrite top bullets with measurable outcomes, such as revenue, time saved, quality gains, volume, or customer impact."]
      : []),
    ...(actionVerbHits < 8
      ? ["Start more bullets with strong verbs like led, built, improved, launched, reduced, or automated."]
      : []),
    ...(bullets < 6 ? ["Use concise bullets under each role so achievements are easier to scan."] : []),
    ...(basicsScore < 80 ? ["Place email, phone, LinkedIn or portfolio, skills, and education in clear top-level sections."] : []),
    ...(sectionHits < 3 ? ["Use standard headings: Summary, Experience, Skills, Education, Projects, and Certifications."] : []),
    ...(weakPhraseHits > 0 ? ["Replace vague phrases like responsible for or worked on with ownership and outcome language."] : []),
    ...(tableSignals > 0 ? ["Avoid tables, text boxes, and heavy separators before submitting to applicant tracking systems."] : []),
  ].slice(0, 7);

  const strengths = categories
    .filter((category) => category.score >= 78)
    .slice(0, 3)
    .map((category) => `${category.name}: ${category.signal}`);

  return {
    overall,
    verdict:
      overall >= 85
        ? "Interview-ready with a few polish opportunities."
        : overall >= 70
          ? "Competitive, but targeted edits can lift the score."
          : overall >= 55
            ? "Promising foundation. Focus on proof, keywords, and structure."
            : "Needs a focused rewrite before applying.",
    categories,
    improvements: improvements.length
      ? improvements
      : lowCategories.map((category) => `Improve ${category.name.toLowerCase()}: ${category.signal}`),
    strengths: strengths.length ? strengths : ["The resume has enough content to produce a focused improvement plan."],
    matchedKeywords: matchedKeywords.slice(0, 10),
    missingKeywords,
    stats: {
      words: words.length,
      bullets,
      sections: sectionHits,
      metrics: metrics.length,
      actionVerbs: actionVerbHits,
    },
  };
};

const extractPdfText = async (file: File) => {
  const arrayBuffer = await file.arrayBuffer();
  const document = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  const pages = await Promise.all(
    Array.from({ length: document.numPages }, async (_, index) => {
      const page = await document.getPage(index + 1);
      const content = await page.getTextContent();
      return content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
    }),
  );

  return pages.join("\n");
};

const extractDocxText = async (file: File) => {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value;
};

const extractResumeText = async (file: File) => {
  const lowerName = file.name.toLowerCase();

  if (file.type === "application/pdf" || lowerName.endsWith(".pdf")) {
    return extractPdfText(file);
  }

  if (
    file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    lowerName.endsWith(".docx")
  ) {
    return extractDocxText(file);
  }

  return file.text();
};

export default function App() {
  const [resumeText, setResumeText] = useState("");
  const [targetRole, setTargetRole] = useState("Product operations manager");
  const [jobDescription, setJobDescription] = useState("");
  const [fileName, setFileName] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const analysis = useMemo(
    () => (resumeText.trim().length > 60 ? analyzeResume(resumeText, targetRole, jobDescription) : null),
    [jobDescription, resumeText, targetRole],
  );

  const handleFile = async (file: File) => {
    setIsProcessing(true);
    setError("");
    setFileName(file.name);

    try {
      const extractedText = (await extractResumeText(file)).trim();

      if (extractedText.length < 80) {
        setError("We could not extract enough readable text. Paste the resume text below and the scorer will run instantly.");
      }

      setResumeText(extractedText);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? `Could not read this file: ${caughtError.message}`
          : "Could not read this file. Paste the resume text below instead.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);

    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const loadSample = () => {
    setResumeText(SAMPLE_RESUME);
    setFileName("sample-product-operations-resume.txt");
    setError("");
  };

  const clearResume = () => {
    setResumeText("");
    setFileName("");
    setError("");

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  return (
    <main className="min-h-screen overflow-hidden bg-[#071015] text-slate-50">
      <section className="relative min-h-screen px-5 py-6 sm:px-8 lg:px-12">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(20,184,166,0.32),transparent_28%),radial-gradient(circle_at_82%_24%,rgba(59,130,246,0.24),transparent_34%),linear-gradient(135deg,#071015_0%,#0d1b22_48%,#10251f_100%)]" />
        <div className="aurora-field absolute inset-x-0 top-0 h-72 opacity-70" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:72px_72px] opacity-20" />

        <div className="relative mx-auto flex min-h-[calc(100vh-3rem)] max-w-7xl flex-col">
          <header className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center border border-cyan-200/35 bg-cyan-300/10">
                <svg className="h-5 w-5 text-cyan-200" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M7 3h7l4 4v14H7V3Z" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M14 3v5h4" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M9.5 13h5M9.5 17h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </div>
              <span className="text-lg font-semibold tracking-[0.28em] text-cyan-50">RESUMEIQ</span>
            </div>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="hidden border border-white/20 px-4 py-2 text-sm font-medium text-cyan-50 transition hover:border-cyan-200/60 hover:bg-white/10 sm:inline-flex"
            >
              Upload resume
            </button>
          </header>

          <div className="grid flex-1 items-center gap-10 py-12 lg:grid-cols-[0.93fr_1.07fr] lg:py-8">
            <div className="max-w-2xl space-y-7">
              <div className="space-y-4">
                <p className="text-sm font-semibold uppercase tracking-[0.44em] text-cyan-200/80">AI resume scorer</p>
                <h1 className="text-6xl font-black uppercase leading-[0.86] tracking-[-0.08em] text-white sm:text-7xl lg:text-8xl">
                  ResumeIQ
                </h1>
                <p className="max-w-xl text-2xl font-semibold leading-tight text-cyan-50 sm:text-3xl">
                  Upload your resume, get a scored breakdown, and leave with the exact edits to make it stronger.
                </p>
              </div>
              <p className="max-w-xl text-base leading-7 text-slate-300">
                The analysis runs in your browser and checks role fit, measurable impact, ATS readability, structure,
                writing clarity, and missing keywords.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="bg-cyan-200 px-5 py-3 text-sm font-bold uppercase tracking-[0.22em] text-slate-950 transition hover:bg-white"
                >
                  Score my resume
                </button>
                <button
                  type="button"
                  onClick={loadSample}
                  className="border border-white/20 px-5 py-3 text-sm font-bold uppercase tracking-[0.22em] text-cyan-50 transition hover:border-cyan-200/70 hover:bg-white/10"
                >
                  Try sample
                </button>
              </div>
            </div>

            <div className="workspace-panel relative border border-white/12 bg-slate-950/38 p-4 shadow-2xl shadow-cyan-950/40 backdrop-blur-xl sm:p-6">
              <div className="scan-line absolute inset-x-0 top-0 h-px bg-cyan-200/80" />
              <div className="mb-5 flex items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.28em] text-cyan-200/70">Resume workspace</p>
                  <p className="mt-1 text-sm text-slate-400">PDF, DOCX, TXT, or paste text</p>
                </div>
                {analysis ? (
                  <div className="text-right">
                    <p className="text-3xl font-black text-white">{analysis.overall}</p>
                    <p className="text-xs uppercase tracking-[0.24em] text-cyan-200/70">Score</p>
                  </div>
                ) : null}
              </div>

              <div className="grid gap-4 xl:grid-cols-[0.92fr_1.08fr]">
                <div className="space-y-4">
                  <input
                    ref={inputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.rtf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <label
                    onDragOver={(event) => {
                      event.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={`group relative flex min-h-48 cursor-pointer flex-col justify-between overflow-hidden border border-dashed p-5 transition ${
                      isDragging ? "border-cyan-200 bg-cyan-200/10" : "border-white/20 bg-white/[0.03] hover:border-cyan-200/60"
                    }`}
                  >
                    <span className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-cyan-200/70 to-transparent opacity-0 transition group-hover:opacity-100" />
                    <span className="grid h-12 w-12 place-items-center border border-cyan-200/30 bg-cyan-200/10 text-cyan-100">
                      <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M12 16V4m0 0 4.5 4.5M12 4 7.5 8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M5 16v3h14v-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                      </svg>
                    </span>
                    <span>
                      <span className="block text-xl font-semibold text-white">
                        {isProcessing ? "Reading resume..." : fileName || "Drop resume here"}
                      </span>
                      <span className="mt-2 block text-sm leading-6 text-slate-400">
                        {fileName ? "Upload another file or refine the extracted text below." : "Click to browse or drag a file into this area."}
                      </span>
                    </span>
                  </label>

                  <div className="space-y-2">
                    <label htmlFor="target-role" className="text-xs font-semibold uppercase tracking-[0.24em] text-cyan-200/70">
                      Target role
                    </label>
                    <input
                      id="target-role"
                      value={targetRole}
                      onChange={(event) => setTargetRole(event.target.value)}
                      placeholder="Example: Senior frontend engineer"
                      className="w-full border border-white/15 bg-white/[0.04] px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-200/70"
                    />
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="job-description" className="text-xs font-semibold uppercase tracking-[0.24em] text-cyan-200/70">
                      Job keywords
                    </label>
                    <textarea
                      id="job-description"
                      value={jobDescription}
                      onChange={(event) => setJobDescription(event.target.value)}
                      placeholder="Paste job description keywords for a more precise role-fit score."
                      rows={4}
                      className="w-full resize-none border border-white/15 bg-white/[0.04] px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-200/70"
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <label htmlFor="resume-text" className="text-xs font-semibold uppercase tracking-[0.24em] text-cyan-200/70">
                        Extracted resume text
                      </label>
                      {resumeText ? (
                        <button type="button" onClick={clearResume} className="text-xs font-medium text-slate-400 transition hover:text-cyan-100">
                          Clear
                        </button>
                      ) : null}
                    </div>
                    <textarea
                      id="resume-text"
                      value={resumeText}
                      onChange={(event) => {
                        setResumeText(event.target.value);
                        setError("");
                      }}
                      placeholder="Paste resume text here if you do not have a file ready."
                      rows={12}
                      className="min-h-80 w-full resize-none border border-white/15 bg-[#061015]/70 px-4 py-3 font-mono text-sm leading-6 text-cyan-50 outline-none transition placeholder:text-slate-600 focus:border-cyan-200/70"
                    />
                  </div>

                  {error ? <p className="border border-amber-200/30 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">{error}</p> : null}

                  {!analysis ? (
                    <div className="border border-white/10 bg-white/[0.03] p-4 text-sm leading-6 text-slate-400">
                      Add at least a few resume sections and the score will appear automatically. Files are processed locally in the browser.
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="relative bg-[#f3f8f7] px-5 py-16 text-slate-950 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          {analysis ? (
            <div className="grid gap-10 lg:grid-cols-[0.88fr_1.12fr]">
              <div className="space-y-8">
                <div className="space-y-5">
                  <p className="text-sm font-bold uppercase tracking-[0.34em] text-teal-700">Resume report</p>
                  <h2 className="max-w-xl text-4xl font-black tracking-[-0.05em] text-slate-950 sm:text-5xl">{analysis.verdict}</h2>
                </div>

                <div className="flex items-end gap-6">
                  <div
                    className="score-orb grid h-44 w-44 place-items-center rounded-full"
                    style={{ background: `conic-gradient(#0f766e ${analysis.overall * 3.6}deg, #d7e4e1 0deg)` }}
                    aria-label={`Overall resume score ${analysis.overall} out of 100`}
                  >
                    <div className="grid h-32 w-32 place-items-center rounded-full bg-[#f3f8f7] text-center">
                      <span className="block text-5xl font-black tracking-[-0.08em]">{analysis.overall}</span>
                      <span className="block text-xs font-bold uppercase tracking-[0.24em] text-teal-700">of 100</span>
                    </div>
                  </div>
                  <div className="pb-4">
                    <p className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-500">Snapshot</p>
                    <p className="mt-2 max-w-xs text-base leading-7 text-slate-700">
                      {pluralize(analysis.stats.words, "word")}, {pluralize(analysis.stats.bullets, "bullet")}, {pluralize(analysis.stats.metrics, "metric")}, and {pluralize(analysis.stats.actionVerbs, "action verb")} detected.
                    </p>
                  </div>
                </div>

                <div className="space-y-4 border-t border-slate-300 pt-6">
                  <h3 className="text-xl font-black tracking-[-0.03em]">Strong signals</h3>
                  <ul className="space-y-3 text-sm leading-6 text-slate-700">
                    {analysis.strengths.map((strength) => (
                      <li key={strength} className="flex gap-3">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-700" />
                        <span>{strength}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="space-y-10">
                <div>
                  <div className="mb-5 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-sm font-bold uppercase tracking-[0.28em] text-teal-700">Breakdown</p>
                      <h3 className="mt-2 text-3xl font-black tracking-[-0.04em]">Scores by resume part</h3>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-300 border-y border-slate-300">
                    {analysis.categories.map((category, index) => (
                      <article key={category.name} className="grid gap-4 py-5 sm:grid-cols-[11rem_1fr]">
                        <div>
                          <p className="font-bold tracking-[-0.02em]">{category.name}</p>
                          <p className="mt-1 text-sm text-slate-500">Weight {Math.round(category.weight * 100)}%</p>
                        </div>
                        <div className="space-y-3">
                          <div className="flex items-center gap-4">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-300">
                              <div
                                className="h-full rounded-full bg-slate-950 transition-all duration-700 ease-out"
                                style={{ width: `${category.score}%`, transitionDelay: `${index * 80}ms` }}
                              />
                            </div>
                            <span className="w-10 text-right text-lg font-black">{category.score}</span>
                          </div>
                          <p className="text-sm leading-6 text-slate-700">{category.signal}</p>
                          {category.details.length ? (
                            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">{category.details.join(" / ")}</p>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>

                <div className="grid gap-8 md:grid-cols-2">
                  <div className="space-y-4">
                    <h3 className="text-2xl font-black tracking-[-0.04em]">How to improve</h3>
                    <ol className="space-y-4 text-sm leading-6 text-slate-700">
                      {analysis.improvements.map((improvement, index) => (
                        <li key={improvement} className="grid grid-cols-[2rem_1fr] gap-3">
                          <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white">{index + 1}</span>
                          <span>{improvement}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div className="space-y-4 border-t border-slate-300 pt-6 md:border-l md:border-t-0 md:pl-8 md:pt-0">
                    <h3 className="text-2xl font-black tracking-[-0.04em]">Keyword check</h3>
                    <div className="space-y-4 text-sm leading-6 text-slate-700">
                      <div>
                        <p className="font-bold text-slate-950">Matched keywords</p>
                        <p>{analysis.matchedKeywords.length ? analysis.matchedKeywords.join(", ") : "Add a job description to see target keyword matches."}</p>
                      </div>
                      <div>
                        <p className="font-bold text-slate-950">Missing keywords</p>
                        <p>{analysis.missingKeywords.length ? analysis.missingKeywords.join(", ") : "No major missing keywords from the current target input."}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-sm font-bold uppercase tracking-[0.34em] text-teal-700">Waiting for resume</p>
              <h2 className="mt-4 text-4xl font-black tracking-[-0.05em] text-slate-950 sm:text-5xl">Your score report will appear here.</h2>
              <p className="mt-5 text-base leading-7 text-slate-700">
                Upload a resume above or paste text into the workspace to score contact basics, fit, impact, structure, ATS readability, and writing clarity.
              </p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}