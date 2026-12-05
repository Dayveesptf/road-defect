import { useEffect, useRef, useState } from "react";
import {
  Activity, AlertCircle, ArrowRight, CheckCircle2, Clock3, CloudUpload,
  FileImage, Gauge, History, Image as ImageIcon, LoaderCircle,
  ShieldCheck, Trash2, Upload, X
} from "lucide-react";
import type { ChangeEvent, DragEvent } from "react";
import type { PredictionResponse, ScanRecord } from "./types";

const API_URL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const CLASS_LABELS: Record<string, string> = {
  cracks: "Cracks",
  normal_road: "Normal road",
  potholes: "Potholes",
  "uneven surfaces": "Uneven surfaces"
};

function prettyClass(value: string) {
  return CLASS_LABELS[value] || value.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
}

function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [history, setHistory] = useState<ScanRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("roadvision-history");
      if (saved) setHistory(JSON.parse(saved) as ScanRecord[]);
    } catch {
      localStorage.removeItem("roadvision-history");
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("roadvision-history", JSON.stringify(history.slice(0, 12)));
  }, [history]);

  useEffect(() => {
    let active = true;
    fetch(`${API_URL}/health`)
      .then(r => { if (!r.ok) throw new Error("API unavailable"); return r.json(); })
      .then(() => { if (active) setApiOnline(true); })
      .catch(() => { if (active) setApiOnline(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview); };
  }, [preview]);

  function chooseFile(next: File | undefined) {
    if (!next) return;
    setError("");
    setResult(null);
    if (!next.type.startsWith("image/")) {
      setError("Please choose an image file such as JPG, JPEG or PNG.");
      return;
    }
    if (next.size > MAX_FILE_SIZE) {
      setError("The image is larger than 10 MB. Choose a smaller image.");
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files?.[0]);
  }

  async function analyseImage() {
    if (!file) {
      setError("Choose a road image before starting the analysis.");
      return;
    }
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch(`${API_URL}/predict`, { method: "POST", body });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.detail || "The image could not be analysed.");
      }
      const data = payload as PredictionResponse;
      setResult(data);
      setHistory(previous => [
        { ...data, id: crypto.randomUUID(), createdAt: new Date().toISOString() },
        ...previous
      ].slice(0, 12));
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  }

  function resetAnalysis() {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview("");
    setResult(null);
    setError("");
  }

  function clearHistory() {
    setHistory([]);
  }

  function downloadReport() {
    if (!result) return;
    const lines = [
      "ROADVISION - ROAD SURFACE CLASSIFICATION REPORT",
      `Image: ${result.filename}`,
      `Date: ${new Date().toLocaleString()}`,
      `Predicted category: ${prettyClass(result.prediction)}`,
      `Model confidence: ${result.confidence.toFixed(2)}%`,
      "",
      "CLASS PROBABILITIES",
      ...Object.entries(result.probabilities).map(([name, value]) => `${prettyClass(name)}: ${value.toFixed(2)}%`),
      "",
      "Note: This is an automated image-classification result for preliminary decision support. It is not a substitute for professional road inspection."
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "roadvision-prediction-report.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const sortedProbabilities = result
    ? Object.entries(result.probabilities).sort((a, b) => b[1] - a[1])
    : [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 lg:px-8">
          <a href="#" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Activity size={22} />
            </div>
            <div>
              <p className="text-lg font-bold tracking-tight">RoadVision</p>
              <p className="text-xs text-slate-500">Road surface intelligence</p>
            </div>
          </a>
          <div className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-2 text-xs font-medium">
            <span className={`h-2 w-2 rounded-full ${apiOnline === true ? "bg-emerald-500" : apiOnline === false ? "bg-rose-500" : "bg-amber-400"}`} />
            {apiOnline === true ? "AI service connected" : apiOnline === false ? "AI service offline" : "Checking AI service"}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-8 lg:px-8 lg:py-10">
        <section className="mb-8 grid gap-6 lg:grid-cols-[1.5fr_1fr] lg:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
              <ShieldCheck size={14} /> COMPUTER VISION CLASSIFICATION
            </div>
            <h1 className="max-w-2xl text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              Understand road conditions from an image.
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
              Upload a road photograph and the trained MobileNetV2 model will classify it as cracks, potholes, uneven surfaces or normal road.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Model</p>
              <p className="mt-1 font-semibold">MobileNetV2</p>
              <p className="mt-1 text-xs text-slate-500">Transfer learning</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Categories</p>
              <p className="mt-1 font-semibold">4 classes</p>
              <p className="mt-1 text-xs text-slate-500">Road surface types</p>
            </div>
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,0.85fr)]">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="font-semibold">Analyse a road image</h2>
                <p className="mt-1 text-xs text-slate-500">JPG, JPEG or PNG · Maximum 10 MB</p>
              </div>
              <div className="rounded-lg bg-blue-50 p-2 text-blue-700"><FileImage size={19} /></div>
            </div>

            <div className="p-5">
              {!preview ? (
                <div
                  onDragOver={e => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  className={`flex min-h-72 flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-10 text-center transition ${dragging ? "border-blue-500 bg-blue-50" : "border-slate-300 bg-slate-50 hover:border-slate-400"}`}
                >
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-blue-700 shadow-sm">
                    <CloudUpload size={27} />
                  </div>
                  <h3 className="font-semibold">Drop your road image here</h3>
                  <p className="mt-2 text-sm text-slate-500">or browse files from your device</p>
                  <button onClick={() => inputRef.current?.click()} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700">
                    <Upload size={16} /> Choose image
                  </button>
                  <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onFileChange} />
                </div>
              ) : (
                <div>
                  <div className="relative overflow-hidden rounded-2xl bg-slate-100">
                    <img src={preview} alt="Selected road for classification" className="max-h-[430px] w-full object-contain" />
                    <button onClick={resetAnalysis} aria-label="Remove selected image" className="absolute right-3 top-3 rounded-full bg-white/95 p-2 text-slate-700 shadow hover:bg-white">
                      <X size={18} />
                    </button>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                    <div className="flex min-w-0 items-center gap-2 text-slate-600">
                      <ImageIcon size={16} className="shrink-0" />
                      <span className="truncate">{file?.name}</span>
                    </div>
                    <span className="shrink-0 text-xs text-slate-400">{file ? (file.size / 1024 / 1024).toFixed(2) + " MB" : ""}</span>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button disabled={loading || apiOnline === false} onClick={analyseImage} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300">
                      {loading ? <><LoaderCircle size={17} className="animate-spin" /> Analysing image...</> : <>Analyse road image <ArrowRight size={17} /></>}
                    </button>
                    <button onClick={() => inputRef.current?.click()} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Change image</button>
                    <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onFileChange} />
                  </div>
                </div>
              )}

              {error && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                  <AlertCircle size={18} className="mt-0.5 shrink-0" /> <span>{error}</span>
                </div>
              )}
              {apiOnline === false && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  The Python API is not responding. Start it in your terminal using the Uvicorn command, then refresh this page.
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-semibold">Classification result</h2>
              <p className="mt-1 text-xs text-slate-500">Prediction generated by your trained model</p>
            </div>
            <div className="p-5">
              {!result ? (
                <div className="flex min-h-64 flex-col items-center justify-center text-center">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                    <Gauge size={27} />
                  </div>
                  <p className="font-medium text-slate-700">No analysis yet</p>
                  <p className="mt-2 max-w-xs text-sm leading-6 text-slate-500">Choose a road image and select Analyse to view its predicted category and confidence scores.</p>
                </div>
              ) : (
                <div>
                  <div className="rounded-2xl bg-emerald-50 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                      <CheckCircle2 size={15} /> Prediction complete
                    </div>
                    <p className="mt-3 text-2xl font-bold text-slate-950">{prettyClass(result.prediction)}</p>
                    <p className="mt-1 text-sm text-slate-600">Highest model probability</p>
                    <div className="mt-4 flex items-end justify-between">
                      <span className="text-xs text-slate-500">Confidence score</span>
                      <span className="text-2xl font-bold tabular-nums text-emerald-700">{result.confidence.toFixed(2)}%</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-100">
                      <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, Math.max(0, result.confidence))}%` }} />
                    </div>
                  </div>

                  <div className="mt-6">
                    <h3 className="text-sm font-semibold">Class probability breakdown</h3>
                    <p className="mt-1 text-xs text-slate-500">Scores returned by the classification model</p>
                    <div className="mt-4 space-y-4">
                      {sortedProbabilities.map(([name, value]) => (
                        <div key={name}>
                          <div className="mb-1.5 flex justify-between gap-3 text-sm">
                            <span className="font-medium text-slate-700">{prettyClass(name)}</span>
                            <span className="tabular-nums text-slate-500">{value.toFixed(2)}%</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                            <div className={`h-full rounded-full ${name === result.prediction ? "bg-blue-700" : "bg-slate-400"}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-2">
                    <button onClick={downloadReport} className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Download report</button>
                    <button onClick={resetAnalysis} className="flex-1 rounded-xl bg-slate-900 px-3 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">New analysis</button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <History size={18} className="text-slate-500" />
              <div>
                <h2 className="font-semibold">Recent analyses</h2>
                <p className="mt-1 text-xs text-slate-500">Saved in this browser on this device</p>
              </div>
            </div>
            <button onClick={clearHistory} disabled={history.length === 0} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40">
              <Trash2 size={14} /> Clear history
            </button>
          </div>
          {history.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">Your completed predictions will appear here.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.map(item => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{prettyClass(item.prediction)}</p>
                    <p className="mt-1 truncate text-xs text-slate-500">{item.filename}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">{item.confidence.toFixed(2)}%</span>
                    <span className="hidden items-center gap-1 text-xs text-slate-400 sm:flex"><Clock3 size={13} /> {new Date(item.createdAt).toLocaleString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-semibold">Supported road categories</h3>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              {["cracks", "normal_road", "potholes", "uneven surfaces"].map(name => (
                <div key={name} className="flex items-center gap-2 rounded-xl bg-slate-50 p-3">
                  <span className="h-2 w-2 rounded-full bg-blue-600" />
                  <span className="font-medium text-slate-700">{prettyClass(name)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex items-center gap-2 font-semibold text-amber-900"><AlertCircle size={18} /> Important limitation</div>
            <p className="mt-2 text-sm leading-6 text-amber-900/80">
              This system classifies the overall road image into one of four categories. It does not locate defects, measure their size or severity, or replace a professional road inspection. Predictions depend on image quality and the training data.
            </p>
          </div>
        </section>

        <footer className="py-8 text-center text-xs text-slate-400">
          RoadVision · Computer Vision-Based Road Surface Defect Classification · Academic prototype
        </footer>
      </main>
    </div>
  );
}

export default App;
