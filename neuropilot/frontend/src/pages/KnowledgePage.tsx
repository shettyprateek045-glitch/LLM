import React, { useState, useEffect, useRef } from "react";
import {
  Upload,
  FileText,
  Trash2,
  RefreshCw,
  Layers,
  Search,
  CheckCircle,
  AlertCircle,
  GitCompare,
  Sparkles,
  Copy,
  Check,
  ArrowRight,
  BookOpen,
} from "lucide-react";
import { apiFetch } from "../lib/api";

interface KnowledgePageProps {
  onAskInChat?: () => void;
  ragRevision?: number;
  onDocumentsChanged?: () => void;
}

export const KnowledgePage: React.FC<KnowledgePageProps> = ({
  onAskInChat,
  ragRevision = 0,
  onDocumentsChanged,
}) => {
  const [activeTab, setActiveTab] = useState<"library" | "compare">("library");
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState("");
  const [replacingDocId, setReplacingDocId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const replaceInputRef = useRef<HTMLInputElement>(null);

  // RAG Retrieval Preview States
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<any[] | null>(null);

  // Document Compare States
  const [doc1Id, setDoc1Id] = useState("");
  const [doc2Id, setDoc2Id] = useState("");
  const [focusTopic, setFocusTopic] = useState("");
  const [comparing, setComparing] = useState(false);
  const [compareResult, setCompareResult] = useState<{
    doc1_name: string;
    doc2_name: string;
    report_markdown: string;
  } | null>(null);
  const [copiedCompare, setCopiedCompare] = useState(false);

  useEffect(() => {
    loadDocuments();
  }, [ragRevision]);

  const loadDocuments = async () => {
    try {
      setLoading(true);
      const docs = await apiFetch("/knowledge/documents");
      setDocuments(docs || []);
      if (docs && docs.length > 0) {
        if (!selectedDoc) loadDocDetails(docs[0].id);
        if (!doc1Id && docs.length >= 1) setDoc1Id(docs[0].id);
        if (!doc2Id && docs.length >= 2) setDoc2Id(docs[1].id);
      }
    } catch (e: any) {
      setError(e.message || "Failed to load knowledge base");
    } finally {
      setLoading(false);
    }
  };

  const loadDocDetails = async (id: string) => {
    try {
      const details = await apiFetch(`/knowledge/documents/${id}`);
      setSelectedDoc(details);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;

    setUploading(true);
    setError("");
    setSuccess("");

    let uploadedCount = 0;
    let totalChunks = 0;
    const errors: string[] = [];
    let lastUploadedDoc: any = null;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setUploadProgressText(
        files.length > 1
          ? `Processing file ${i + 1}/${files.length}: ${file.name}...`
          : `Extracting text & generating embeddings for ${file.name}...`
      );
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "General");
      try {
        const doc = await apiFetch("/knowledge/upload", {
          method: "POST",
          body: formData,
        });
        uploadedCount++;
        totalChunks += Number(doc?.chunk_count || 0);
        lastUploadedDoc = doc;
      } catch (err: any) {
        errors.push(`${file.name}: ${err.message || "Upload failed"}`);
      }
    }

    if (uploadedCount > 0) {
      setSuccess(
        uploadedCount === 1 && lastUploadedDoc
          ? `✅ ${lastUploadedDoc.filename} successfully indexed (${lastUploadedDoc.chunk_count} chunk(s)) into Hybrid RAG.`
          : `✅ Indexed ${uploadedCount} documents (${totalChunks} total chunks) into Hybrid RAG.`
      );
      if (lastUploadedDoc?.id) {
        loadDocDetails(lastUploadedDoc.id);
      }
      await loadDocuments();
      onDocumentsChanged?.();
    }
    if (errors.length) {
      setError(errors.join(" | "));
    }

    setUploadProgressText("");
    setUploading(false);
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const targetDocId = replacingDocId;
    setReplacingDocId(null);
    if (!file || !targetDocId) return;

    setUploading(true);
    setUploadProgressText(`Replacing document with ${file.name}...`);
    setError("");
    setSuccess("");

    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", "General");
    formData.append("replace_doc_id", targetDocId);

    try {
      const doc = await apiFetch("/knowledge/upload", {
        method: "POST",
        body: formData,
      });
      setSuccess(`✅ Replaced document cleanly with ${doc.filename} (${doc.chunk_count} chunks).`);
      setSelectedDoc(null);
      if (doc?.id) loadDocDetails(doc.id);
      await loadDocuments();
      onDocumentsChanged?.();
    } catch (err: any) {
      setError(err.message || "Document replacement failed");
    } finally {
      setUploadProgressText("");
      setUploading(false);
    }
  };

  const handleDelete = async (id: string, filename?: string) => {
    try {
      await apiFetch(`/knowledge/documents/${id}`, { method: "DELETE" });
      if (selectedDoc?.id === id) setSelectedDoc(null);
      if (doc1Id === id) setDoc1Id("");
      if (doc2Id === id) setDoc2Id("");
      setSuccess(`🗑️ Removed ${filename || "document"} and its vector embeddings.`);
      await loadDocuments();
      onDocumentsChanged?.();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleRunComparison = async () => {
    if (!doc1Id || !doc2Id) {
      setError("Please select two distinct documents to compare.");
      return;
    }
    if (doc1Id === doc2Id) {
      setError("Please select two different documents for comparative synthesis.");
      return;
    }

    setComparing(true);
    setError("");
    setCompareResult(null);

    try {
      const res = await apiFetch("/knowledge/compare", {
        method: "POST",
        body: JSON.stringify({
          doc_id_1: doc1Id,
          doc_id_2: doc2Id,
          focus_topic: focusTopic.trim() || undefined,
        }),
      });
      setCompareResult(res);
    } catch (err: any) {
      setError(err.message || "Comparison failed");
    } finally {
      setComparing(false);
    }
  };

  const handleCopyReport = () => {
    if (!compareResult?.report_markdown) return;
    navigator.clipboard.writeText(compareResult.report_markdown);
    setCopiedCompare(true);
    setTimeout(() => setCopiedCompare(false), 2000);
  };

  const handleRetrieveSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    setError("");
    try {
      const res = await apiFetch("/knowledge/retrieve", {
        method: "POST",
        body: JSON.stringify({ query: q, top_k: 6 }),
      });
      setSearchResults(res.results || []);
    } catch (err: any) {
      setError(err.message || "Retrieval search failed");
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden p-6 gap-4 max-w-7xl mx-auto w-full">
      {/* Top Navigation Mode Bar */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab("library")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === "library"
                ? "bg-brand-blue text-white shadow-sm shadow-brand-blue/30"
                : "bg-navy-900 text-slate-400 hover:text-white border border-slate-800"
            }`}
          >
            <BookOpen size={13} /> Document Library & Chunks ({documents.length})
          </button>
          <button
            onClick={() => setActiveTab("compare")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === "compare"
                ? "bg-purple-600 text-white shadow-sm shadow-purple-600/30"
                : "bg-navy-900 text-slate-400 hover:text-white border border-slate-800"
            }`}
          >
            <GitCompare size={13} /> Cross-Document Diff Synthesis
          </button>
        </div>

        {uploading && (
          <span className="text-xs text-brand-cyan animate-pulse flex items-center gap-1">
            <Sparkles size={13} /> {uploadProgressText || "Indexing vector embeddings..."}
          </span>
        )}
      </div>

      {/* Hidden Replace Input */}
      <input
        ref={replaceInputRef}
        type="file"
        accept=".pdf,.docx,.txt,.md,.csv,.py,.json,.png,.jpg"
        onChange={handleReplaceFile}
        disabled={uploading}
        className="hidden"
      />

      {error && (
        <div className="p-2.5 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs flex items-center gap-2">
          <AlertCircle size={14} className="shrink-0" />
          <span className="truncate">{error}</span>
        </div>
      )}

      {success && (
        <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400 text-xs flex items-center gap-2">
          <CheckCircle size={14} className="shrink-0" />
          <span className="truncate">{success}</span>
        </div>
      )}

      {/* VIEW 1: Document Library & Ingestion */}
      {activeTab === "library" && (
        <div className="flex-1 flex overflow-hidden gap-6">
          {/* Document Library Left Sidebar */}
          <div className="w-80 bg-navy-900 border border-slate-800 rounded-2xl flex flex-col p-4 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Layers size={18} className="text-brand-cyan" /> Indexed Knowledge
              </h2>
              <span className="text-xs text-slate-400 bg-navy-800 px-2 py-0.5 rounded-full border border-slate-700">
                {documents.length}
              </span>
            </div>

            {/* Upload Button (Single or Multiple PDFs) */}
            <label className="w-full py-2.5 px-3 mb-4 bg-brand-blue/20 hover:bg-brand-blue/30 border border-brand-blue/40 text-brand-cyan rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm">
              <Upload size={14} /> {uploading ? "Processing PDF(s)..." : "Upload PDF / Document(s)"}
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.csv,.py,.json,.png,.jpg"
                onChange={handleFileUpload}
                disabled={uploading}
                className="hidden"
              />
            </label>

            {/* Document List */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {documents.map((d) => (
                <div
                  key={d.id}
                  onClick={() => loadDocDetails(d.id)}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-all flex items-center justify-between group ${
                    selectedDoc?.id === d.id
                      ? "bg-navy-800 border-brand-blue/50 text-white shadow-sm"
                      : "bg-navy-950/60 border-slate-800/80 text-slate-300 hover:bg-navy-800 hover:text-white"
                  }`}
                >
                  <div className="truncate flex-1 pr-2">
                    <p className="text-xs font-medium truncate flex items-center gap-1.5">
                      <FileText size={13} className="text-brand-blue shrink-0" /> {d.filename}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {d.chunk_count} chunks · {(d.size_bytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setReplacingDocId(String(d.id));
                        replaceInputRef.current?.click();
                      }}
                      className="text-slate-400 hover:text-brand-cyan p-1 rounded"
                      title="Replace Document"
                    >
                      <RefreshCw size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(d.id, d.filename);
                      }}
                      className="text-slate-400 hover:text-rose-400 p-1 rounded"
                      title="Delete Document"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Document Chunks Inspector & Hybrid RAG Retriever Right Canvas */}
          <div className="flex-1 min-w-0 bg-navy-900 border border-slate-800 rounded-2xl flex flex-col p-6 shadow-sm overflow-hidden gap-4">
            {/* Interactive RAG Retrieval Bar */}
            <form onSubmit={handleRetrieveSearch} className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[200px] flex items-center gap-2 bg-navy-950/90 border border-slate-700/80 rounded-xl px-3 py-2 focus-within:border-brand-blue">
                <Search size={14} className="text-brand-cyan shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (!e.target.value.trim()) setSearchResults(null);
                  }}
                  placeholder="Test RAG retrieval: search across your uploaded PDFs & documents..."
                  className="flex-1 bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !searchQuery.trim()}
                className="px-3.5 py-2 bg-brand-blue hover:bg-blue-600 disabled:opacity-40 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                <Sparkles size={13} /> {searching ? "Searching..." : "Retrieve"}
              </button>
              {onAskInChat && (
                <button
                  type="button"
                  onClick={onAskInChat}
                  className="px-3 py-2 bg-navy-800 hover:bg-slate-800 border border-slate-700 text-brand-cyan rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0"
                  title="Ask questions grounded on your documents in AI Chat"
                >
                  Ask in Chat <ArrowRight size={13} />
                </button>
              )}
            </form>

            {searchResults !== null ? (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Layers size={16} className="text-brand-cyan" /> Hybrid RAG Retrieved Passages ({searchResults.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSearchResults(null)}
                    className="text-xs text-brand-blue hover:underline"
                  >
                    Back to Document Chunks
                  </button>
                </div>
                <div className="mt-3 flex-1 overflow-y-auto space-y-3 pr-2">
                  {searchResults.length > 0 ? (
                    searchResults.map((hit: any, idx: number) => (
                      <div
                        key={idx}
                        className="p-3.5 bg-navy-950/80 border border-slate-800/80 rounded-xl space-y-1.5 shadow-sm"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span className="font-semibold text-brand-blue">
                            [{hit.tag || `S${idx + 1}`}] {hit.filename || "Document"}
                          </span>
                          <div className="flex items-center gap-2">
                            {hit.rrf_score !== undefined && (
                              <span className="text-[10px] text-emerald-400 font-medium">
                                RRF {hit.rrf_score}
                              </span>
                            )}
                            <span className="bg-slate-800 px-1.5 py-0.5 rounded text-[10px]">
                              Page {hit.page_number || 1}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {hit.content}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-12 text-slate-500 text-xs">
                      No matching passages found in your uploaded documents for "{searchQuery}".
                    </div>
                  )}
                </div>
              </div>
            ) : selectedDoc ? (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                  <div>
                    <h3 className="text-lg font-bold text-white flex items-center gap-2">
                      <FileText size={20} className="text-brand-blue" /> {selectedDoc.filename}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Format: <span className="uppercase text-slate-300 font-semibold">{selectedDoc.file_type}</span> ·
                      Total Chunks: <span className="text-brand-cyan font-semibold">{selectedDoc.chunk_count}</span> ·
                      Folder: {selectedDoc.folder}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex-1 overflow-y-auto space-y-3 pr-2">
                  <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    Indexed Passage Chunks (BM25 & Vector Grounded)
                  </h4>
                  {selectedDoc.chunks && selectedDoc.chunks.length > 0 ? (
                    selectedDoc.chunks.map((c: any) => (
                      <div
                        key={c.id}
                        className="p-3.5 bg-navy-950/80 border border-slate-800/80 rounded-xl space-y-1.5 shadow-sm"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span className="font-semibold text-brand-blue">Chunk #{c.chunk_index + 1}</span>
                          {c.page_number && (
                            <span className="bg-slate-800 px-1.5 py-0.5 rounded text-[10px]">
                              Page {c.page_number}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed font-mono whitespace-pre-wrap">
                          {c.content}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-12 text-slate-500 text-xs">No chunks extracted.</div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500">
                <Layers size={36} className="text-slate-600 mb-3" />
                <p className="text-sm">Select a document on the left or upload a file to preview its indexed chunks.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: Cross-Document Diff Synthesis */}
      {activeTab === "compare" && (
        <div className="flex-1 flex flex-col overflow-hidden bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
          {/* Control Bar: Select Doc A, Doc B, and Focus Area */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-navy-950/80 p-4 rounded-xl border border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Document A (Baseline)
              </label>
              <select
                value={doc1Id}
                onChange={(e) => setDoc1Id(e.target.value)}
                className="w-full bg-navy-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
              >
                <option value="">Select Document A...</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    📄 {d.filename} ({d.chunk_count} chunks)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Document B (Comparison Target)
              </label>
              <select
                value={doc2Id}
                onChange={(e) => setDoc2Id(e.target.value)}
                className="w-full bg-navy-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
              >
                <option value="">Select Document B...</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    📄 {d.filename} ({d.chunk_count} chunks)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col justify-between">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Focus Area / Research Query (Optional)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={focusTopic}
                  onChange={(e) => setFocusTopic(e.target.value)}
                  placeholder="e.g. SLA terms, architecture, pricing"
                  className="flex-1 min-w-0 bg-navy-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500 placeholder-slate-500"
                />
                <button
                  onClick={handleRunComparison}
                  disabled={comparing || !doc1Id || !doc2Id}
                  className="px-3.5 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm shrink-0"
                >
                  <Sparkles size={13} />
                  {comparing ? "Synthesizing..." : "Run Diff"}
                </button>
              </div>
            </div>
          </div>

          {/* Results Area */}
          <div className="flex-1 overflow-y-auto pr-2">
            {comparing ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-12 space-y-3">
                <div className="w-10 h-10 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm font-semibold text-slate-200">
                  Synthesizing side-by-side comparative analysis with Gemini 3.5...
                </p>
                <p className="text-xs text-slate-400 max-w-sm">
                  Extracting core principles, detecting critical contradictions, and building a structured Markdown comparison matrix.
                </p>
              </div>
            ) : compareResult ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <span className="font-semibold text-purple-400">Comparing:</span>
                    <span className="bg-navy-950 px-2 py-0.5 rounded border border-slate-800 text-white">
                      {compareResult.doc1_name}
                    </span>
                    <span>vs</span>
                    <span className="bg-navy-950 px-2 py-0.5 rounded border border-slate-800 text-white">
                      {compareResult.doc2_name}
                    </span>
                  </div>
                  <button
                    onClick={handleCopyReport}
                    className="px-3 py-1 bg-navy-800 hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg border border-slate-700 text-xs font-medium flex items-center gap-1.5 transition-all"
                  >
                    {copiedCompare ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    {copiedCompare ? "Copied" : "Copy Report"}
                  </button>
                </div>

                <div className="p-5 bg-navy-950/70 border border-slate-800 rounded-xl leading-relaxed text-sm text-slate-200 font-sans space-y-2">
                  {(() => {
                    const renderInline = (txt: string) =>
                      txt.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).map((tok, tIdx) => {
                        if (tok.startsWith("**") && tok.endsWith("**")) {
                          return <strong key={tIdx} className="font-semibold text-white">{tok.slice(2, -2)}</strong>;
                        }
                        if (tok.startsWith("`") && tok.endsWith("`")) {
                          return (
                            <code key={tIdx} className="px-1.5 py-0.5 rounded bg-navy-900 border border-slate-700/70 text-brand-cyan text-xs font-mono">
                              {tok.slice(1, -1)}
                            </code>
                          );
                        }
                        if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
                          return <em key={tIdx} className="italic text-slate-300">{tok.slice(1, -1)}</em>;
                        }
                        return tok;
                      });

                    const lines = compareResult.report_markdown.split("\n");
                    const nodes: React.ReactNode[] = [];
                    let idx = 0;
                    while (idx < lines.length) {
                      const line = lines[idx];
                      if (
                        line.trim().startsWith("|") &&
                        line.trim().endsWith("|") &&
                        idx + 1 < lines.length &&
                        /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[idx + 1])
                      ) {
                        const splitRow = (r: string) => r.trim().slice(1, -1).split("|").map((c) => c.trim());
                        const headers = splitRow(line);
                        idx += 2;
                        const rows: string[][] = [];
                        while (idx < lines.length && lines[idx].trim().startsWith("|") && lines[idx].trim().endsWith("|")) {
                          rows.push(splitRow(lines[idx]));
                          idx++;
                        }
                        nodes.push(
                          <div key={`tbl-${idx}`} className="my-3 overflow-x-auto rounded-lg border border-slate-700/60">
                            <table className="w-full text-xs text-left border-collapse">
                              <thead className="bg-navy-900 border-b border-slate-700/60">
                                <tr>
                                  {headers.map((h, hIdx) => (
                                    <th key={hIdx} className="px-3 py-2 font-semibold text-white">
                                      {renderInline(h)}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {rows.map((cells, rIdx) => (
                                  <tr key={rIdx} className="border-t border-slate-800 bg-navy-950/50">
                                    {cells.map((cell, cIdx) => (
                                      <td key={cIdx} className="px-3 py-2 text-slate-300 align-top">
                                        {renderInline(cell)}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                        continue;
                      }
                      const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
                      if (hMatch) {
                        const level = hMatch[1].length;
                        nodes.push(
                          <div
                            key={`h-${idx}`}
                            className={
                              level === 1
                                ? "text-base font-bold text-white pt-1 pb-1 border-b border-slate-800"
                                : level === 2
                                ? "text-sm font-bold text-brand-cyan pt-2"
                                : "text-xs font-bold uppercase tracking-wider text-slate-300 pt-1.5"
                            }
                          >
                            {renderInline(hMatch[2])}
                          </div>
                        );
                      } else if (/^[-*]\s+/.test(line.trim())) {
                        nodes.push(
                          <div key={`li-${idx}`} className="flex items-start gap-2 text-xs text-slate-300 pl-2">
                            <span className="text-brand-cyan mt-0.5">•</span>
                            <span className="flex-1">{renderInline(line.trim().slice(2))}</span>
                          </div>
                        );
                      } else if (line.trim().startsWith(">")) {
                        nodes.push(
                          <div key={`bq-${idx}`} className="pl-3 border-l-2 border-brand-blue/50 text-xs text-slate-300 italic">
                            {renderInline(line.trim().slice(1).trim())}
                          </div>
                        );
                      } else if (line.trim()) {
                        nodes.push(
                          <p key={`p-${idx}`} className="text-xs text-slate-300 leading-relaxed">
                            {renderInline(line)}
                          </p>
                        );
                      }
                      idx++;
                    }
                    return nodes;
                  })()}
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-12 text-slate-500 space-y-2">
                <GitCompare size={40} className="text-slate-600 mb-2" />
                <p className="text-sm font-medium text-slate-300">No comparative report generated yet</p>
                <p className="text-xs max-w-sm">
                  Choose Document A and Document B above, then click "Run Diff" to synthesize agreements, conflicts, and comparative matrices.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
