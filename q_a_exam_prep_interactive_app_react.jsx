import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Download, FileQuestion, LineChart, Play, Upload, Wand2, Undo2, Check, X, RefreshCw, Plus, Filter, Search } from "lucide-react";
import { motion } from "framer-motion";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

/**
 * Q&A Exam Prep — single‑file React app
 * Features
 * - Import questions from CSV or JSON (or paste)
 * - Quiz mode with Reveal Answer + mark Correct / Incorrect
 * - Tracks attempts, corrects, streaks, and mastered status per question
 * - Tags & filtering, search, and progress dashboard
 * - Local persistence (localStorage)
 * - Export your progress
 *
 * CSV expected headers: question,answer,tags  (tags are comma-separated)
 * JSON expected shape: [{ id?, question, answer, tags?: string[] }]
 */

// ---- Types ----
const VERSION = "1.0.0";
const LS_KEY = "qa-prep-bank-v1";
const LS_STATE_KEY = "qa-prep-state-v1";

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function parseCSV(text) {
  // Lightweight CSV parser handling quotes and commas
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const qIdx = header.indexOf("question");
  const aIdx = header.indexOf("answer");
  const tIdx = header.indexOf("tags");
  if (qIdx === -1 || aIdx === -1) return [];
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const row = smartSplit(lines[i]);
    const question = (row[qIdx] || "").trim();
    const answer = (row[aIdx] || "").trim();
    const tags = ((row[tIdx] || "").trim() || "")
      .split(/\s*,\s*/)
      .filter(Boolean);
    if (question && answer) rows.push({ id: uid(), question, answer, tags });
  }
  return rows;
}

function smartSplit(line) {
  const out = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++; // skip escaped quote
      } else {
        inQ = !inQ;
      }
    } else if (ch === "," && !inQ) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

// ---- Storage helpers ----
function loadBank() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveBank(bank) {
  localStorage.setItem(LS_KEY, JSON.stringify(bank));
}

function loadState() {
  try {
    const raw = localStorage.getItem(LS_STATE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function saveState(state) {
  localStorage.setItem(LS_STATE_KEY, JSON.stringify(state));
}

// ---- App ----
export default function App() {
  const [bank, setBank] = useState(() => {
    const existing = loadBank();
    if (existing.length) return existing;
    // Starter sample if nothing imported yet
    return [
      {
        id: uid(),
        question: "What is the Big-O time of binary search on a sorted array?",
        answer: "O(log n)",
        tags: ["algorithms"],
      },
      {
        id: uid(),
        question: "Name the three states of matter at standard conditions.",
        answer: "Solid, liquid, gas.",
        tags: ["science"],
      },
      {
        id: uid(),
        question: "What year did the French Revolution begin?",
        answer: "1789.",
        tags: ["history"],
      },
    ];
  });

  const [progress, setProgress] = useState(() => loadState());
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("all");
  const [onlyNew, setOnlyNew] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [view, setView] = useState("dashboard"); // dashboard | study | bank
  const [activeSet, setActiveSet] = useState([]); // question ids selected to study
  const [currentIdx, setCurrentIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);

  // Derived stats
  const tags = useMemo(() => {
    const s = new Set();
    bank.forEach((q) => q.tags?.forEach((t) => s.add(t)));
    return Array.from(s);
  }, [bank]);

  const bankWithStats = useMemo(() => {
    return bank.map((q) => ({
      ...q,
      stats: progress[q.id] || { attempts: 0, correct: 0, streak: 0, mastered: false, last: null },
    }));
  }, [bank, progress]);

  const filtered = useMemo(() => {
    const ql = query.trim().toLowerCase();
    return bankWithStats.filter((q) => {
      const inQuery = !ql || q.question.toLowerCase().includes(ql) || q.answer.toLowerCase().includes(ql);
      const inTag = tagFilter === "all" || q.tags?.includes(tagFilter);
      const isNew = (q.stats?.attempts || 0) === 0;
      return inQuery && inTag && (!onlyNew || isNew);
    });
  }, [bankWithStats, query, tagFilter, onlyNew]);

  const totals = useMemo(() => {
    const total = bank.length;
    let mastered = 0, learning = 0, unseen = 0;
    bankWithStats.forEach((q) => {
      if (q.stats.mastered) mastered++;
      else if (q.stats.attempts > 0) learning++;
      else unseen++;
    });
    return { total, mastered, learning, unseen };
  }, [bankWithStats, bank.length]);

  useEffect(() => saveBank(bank), [bank]);
  useEffect(() => saveState(progress), [progress]);

  function startStudy(ids) {
    const set = ids && ids.length ? ids : filtered.map((q) => q.id);
    setActiveSet(shuffle([...set]));
    setCurrentIdx(0);
    setRevealed(false);
    setView("study");
  }

  function currentQuestion() {
    const id = activeSet[currentIdx];
    return bankWithStats.find((q) => q.id === id) || null;
  }

  function mark(correct) {
    const q = currentQuestion();
    if (!q) return;
    const prev = progress[q.id] || { attempts: 0, correct: 0, streak: 0, mastered: false, last: null };
    const attempts = prev.attempts + 1;
    const newCorrect = prev.correct + (correct ? 1 : 0);
    const streak = correct ? (prev.streak + 1) : 0;
    const mastered = prev.mastered || streak >= 3 || (newCorrect >= 5 && newCorrect / attempts >= 0.8);
    const next = { attempts, correct: newCorrect, streak, mastered, last: new Date().toISOString() };
    setProgress((p) => ({ ...p, [q.id]: next }));
    // Advance
    if (currentIdx < activeSet.length - 1) {
      setCurrentIdx((i) => i + 1);
    } else {
      setView("dashboard");
    }
    setRevealed(false);
  }

  function addManual(question, answer, tags = []) {
    const item = { id: uid(), question, answer, tags };
    setBank((b) => [...b, item]);
  }

  function importText(text) {
    // Try JSON first
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) {
        const rows = arr.map((r) => ({ id: r.id || uid(), question: r.question, answer: r.answer, tags: r.tags || [] })).filter((r) => r.question && r.answer);
        if (rows.length) setBank((b) => dedupe([...b, ...rows]));
        return;
      }
    } catch {}
    // Fallback CSV
    const rows = parseCSV(text);
    if (rows.length) setBank((b) => dedupe([...b, ...rows]));
  }

  function dedupe(items) {
    const seen = new Set();
    const out = [];
    for (const it of items) {
      const key = (it.question + "\u0000" + it.answer).toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(it);
      }
    }
    return out;
  }

  function resetProgress(ids) {
    setProgress((p) => {
      const copy = { ...p };
      (ids || Object.keys(copy)).forEach((id) => delete copy[id]);
      return copy;
    });
  }

  function exportAll() {
    const data = { version: VERSION, bank, progress };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "qa-exam-prep-export.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  const selectedQuestions = filtered;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white text-slate-800">
      <header className="sticky top-0 z-10 backdrop-blur bg-white/70 border-b">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <FileQuestion className="w-6 h-6" />
            <h1 className="text-xl sm:text-2xl font-semibold">Q&A Exam Prep</h1>
            <Badge className="rounded-2xl">Interactive</Badge>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setView("dashboard")}>Dashboard</Button>
            <Button variant="secondary" onClick={() => setView("bank")}>Question Bank</Button>
            <Button onClick={() => startStudy()} className="gap-2"><Play className="w-4 h-4"/>Study</Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6">
        {view === "dashboard" && (
          <Dashboard totals={totals} onImport={() => setShowImport(true)} onExport={exportAll} />
        )}

        {view === "bank" && (
          <BankView
            bank={bankWithStats}
            tags={tags}
            query={query}
            setQuery={setQuery}
            tagFilter={tagFilter}
            setTagFilter={setTagFilter}
            onlyNew={onlyNew}
            setOnlyNew={setOnlyNew}
            startStudy={() => startStudy(selectedQuestions.map((q) => q.id))}
            addManual={addManual}
            resetProgress={resetProgress}
          />
        )}

        {view === "study" && (
          <StudyView
            activeSet={activeSet}
            currentIdx={currentIdx}
            question={currentQuestion()}
            revealed={revealed}
            setRevealed={setRevealed}
            mark={mark}
            totals={totals}
            onQuit={() => setView("dashboard")}
          />
        )}
      </main>

      <ImportDialog open={showImport} setOpen={setShowImport} onImport={importText} />
    </div>
  );
}

function Dashboard({ totals, onImport, onExport }) {
  const data = useMemo(() => [
    { name: "Mastered", value: totals.mastered },
    { name: "Learning", value: totals.learning },
    { name: "Unseen", value: totals.unseen },
  ], [totals]);

  const sum = totals.total || 1;
  const masteredPct = Math.round((totals.mastered / sum) * 100);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <Card className="col-span-1 lg:col-span-2 rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><LineChart className="w-5 h-5"/>Progress Overview</CardTitle>
          <CardDescription>Total questions: {totals.total}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data} dataKey="value" nameKey="name" outerRadius={100} label />
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium">Mastery</span>
                  <span className="text-sm font-semibold">{masteredPct}%</span>
                </div>
                <Progress value={masteredPct} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Mastered" value={totals.mastered} />
                <Stat label="Learning" value={totals.learning} />
                <Stat label="Unseen" value={totals.unseen} />
              </div>
              <div className="flex gap-2 pt-2">
                <Button onClick={onImport} className="gap-2"><Upload className="w-4 h-4"/>Import</Button>
                <Button variant="secondary" onClick={onExport} className="gap-2"><Download className="w-4 h-4"/>Export</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle>Quick Start</CardTitle>
          <CardDescription>Jump into a study session using all filtered questions.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal pl-5 space-y-2 text-sm">
            <li>Click <strong>Import</strong> to load your book as CSV or JSON.</li>
            <li>Use filters in <strong>Question Bank</strong> to focus a subset.</li>
            <li>Press <strong>Study</strong> and track your progress.</li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="p-4 rounded-xl border bg-white/60">
      <div className="text-2xl font-semibold">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}

function BankView({ bank, tags, query, setQuery, tagFilter, setTagFilter, onlyNew, setOnlyNew, startStudy, addManual, resetProgress }) {
  const [qText, setQText] = useState("");
  const [aText, setAText] = useState("");
  const [tText, setTText] = useState("");

  const filtered = bank.filter((q) => {
    const okQ = !query || q.question.toLowerCase().includes(query.toLowerCase()) || q.answer.toLowerCase().includes(query.toLowerCase());
    const okT = tagFilter === "all" || q.tags?.includes(tagFilter);
    const okN = !onlyNew || (q.stats?.attempts || 0) === 0;
    return okQ && okT && okN;
  });

  return (
    <div className="space-y-6">
      <Card className="rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Filter className="w-4 h-4"/>Filters</CardTitle>
          <CardDescription>Search and narrow down what you want to study.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 items-center">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400"/>
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search question or answer..." className="pl-9"/>
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor="tag">Tag</Label>
              <select id="tag" className="border rounded-xl p-2" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                <option value="all">All</option>
                {tags.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="onlynew" checked={onlyNew} onCheckedChange={setOnlyNew} />
              <Label htmlFor="onlynew">Only unseen</Label>
            </div>
            <Button onClick={startStudy} className="gap-2"><Play className="w-4 h-4"/>Study filtered ({filtered.length})</Button>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Plus className="w-4 h-4"/>Add a Question</CardTitle>
          <CardDescription>Quickly add single questions by hand.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input placeholder="Question" value={qText} onChange={(e) => setQText(e.target.value)} />
          <Textarea placeholder="Answer" value={aText} onChange={(e) => setAText(e.target.value)} />
          <Input placeholder="Tags (comma-separated)" value={tText} onChange={(e) => setTText(e.target.value)} />
          <div className="flex gap-2">
            <Button onClick={() => {
              if (!qText.trim() || !aText.trim()) return;
              addManual(qText.trim(), aText.trim(), tText.split(/\s*,\s*/).filter(Boolean));
              setQText(""); setAText(""); setTText("");
            }} className="gap-2"><Wand2 className="w-4 h-4"/>Add</Button>
            <Button variant="secondary" onClick={() => { setQText(""); setAText(""); setTText(""); }} className="gap-2"><Undo2 className="w-4 h-4"/>Clear</Button>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle>Question Bank ({filtered.length})</CardTitle>
          <CardDescription>Click a tag to filter; reset any question's progress when needed.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {filtered.map((q) => (
            <div key={q.id} className="p-4 rounded-xl border bg-white/60">
              <div className="flex items-center justify-between gap-4">
                <div className="flex-1">
                  <div className="font-medium">{q.question}</div>
                  <div className="text-sm text-slate-600 mt-1">{q.answer}</div>
                  <div className="flex gap-2 mt-2 flex-wrap">
                    {(q.tags || []).map((t) => (
                      <Badge key={t} onClick={() => setTagFilter(t)} className="cursor-pointer">{t}</Badge>
                    ))}
                  </div>
                </div>
                <div className="w-56">
                  <div className="text-xs text-slate-500 mb-1">Attempts: {q.stats.attempts} • Correct: {q.stats.correct} • Streak: {q.stats.streak}</div>
                  <Progress value={q.stats.mastered ? 100 : Math.min(99, (q.stats.correct / Math.max(1, q.stats.attempts)) * 100)} />
                  <div className="text-xs mt-1">{q.stats.mastered ? "Mastered" : "Learning"}</div>
                </div>
                <div className="flex flex-col gap-2">
                  <Button variant="secondary" size="sm" onClick={() => resetProgress([q.id])}><RefreshCw className="w-4 h-4"/></Button>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function StudyView({ activeSet, currentIdx, question, revealed, setRevealed, mark, totals, onQuit }) {
  if (!question) {
    return (
      <Card className="rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle>No questions selected</CardTitle>
          <CardDescription>Import or add questions, then start a study session.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const remaining = activeSet.length - currentIdx - 1;

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <Card className="rounded-2xl shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Study Session</span>
            <span className="text-sm font-normal text-slate-500">{currentIdx + 1} / {activeSet.length}</span>
          </CardTitle>
          <CardDescription>Mastered: {totals.mastered} • Learning: {totals.learning} • Unseen: {totals.unseen}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid md:grid-cols-3 gap-6">
            <div className="md:col-span-2 space-y-4">
              <div className="p-4 rounded-xl border bg-white/70">
                <div className="text-sm uppercase tracking-wide text-slate-500">Question</div>
                <div className="text-lg mt-1">{question.question}</div>
                <div className="flex gap-2 mt-3 flex-wrap">{(question.tags || []).map((t) => <Badge key={t}>{t}</Badge>)}</div>
              </div>

              {!revealed ? (
                <Button onClick={() => setRevealed(true)} className="gap-2"><Wand2 className="w-4 h-4"/>Reveal Answer</Button>
              ) : (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
                  <div className="p-4 rounded-xl border bg-emerald-50">
                    <div className="text-sm uppercase tracking-wide text-slate-500">Answer</div>
                    <div className="text-lg mt-1">{question.answer}</div>
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={() => mark(true)} className="gap-2"><Check className="w-4 h-4"/>I was Correct</Button>
                    <Button variant="secondary" onClick={() => mark(false)} className="gap-2"><X className="w-4 h-4"/>I was Incorrect</Button>
                  </div>
                </motion.div>
              )}
            </div>

            <div className="space-y-3">
              <Card className="rounded-xl">
                <CardHeader>
                  <CardTitle className="text-base">Session Info</CardTitle>
                  <CardDescription>Keep going — {remaining} left in this set.</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-sm text-slate-600">After 3 correct in a row, a question is marked <strong>Mastered</strong>. You can tweak logic in code.</div>
                </CardContent>
              </Card>

              <Button variant="ghost" onClick={onQuit} className="w-full">Quit session</Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

function ImportDialog({ open, setOpen, onImport }) {
  const [text, setText] = useState("");
  const fileRef = useRef(null);

  function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result || ""));
    reader.readAsText(file);
  }

  function doImport() {
    if (!text.trim()) return;
    onImport(text);
    setText("");
    setOpen(false);
  }

  const sampleCSV = "question,answer,tags\nWhat is 2+2?,4,math\nCapital of France,Paris,geography";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <span />
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import Questions</DialogTitle>
          <DialogDescription>Upload a CSV/JSON file or paste content directly. Your data stays in your browser.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Input type="file" accept=".csv,.json,.txt" ref={fileRef} onChange={handleFile} />
            <Button variant="secondary" onClick={() => setText(sampleCSV)}>Load sample</Button>
          </div>
          <Textarea rows={10} placeholder="Paste CSV or JSON here..." value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex justify-between items-center">
            <div className="text-xs text-slate-500">CSV headers: question, answer, tags</div>
            <div className="flex gap-2">
              <Button onClick={doImport} className="gap-2"><Upload className="w-4 h-4"/>Import</Button>
              <Button variant="secondary" onClick={() => setOpen(false)}>Close</Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
