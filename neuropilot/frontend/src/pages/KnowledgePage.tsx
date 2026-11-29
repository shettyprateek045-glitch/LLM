import React, { useState, useEffect } from "react";
import { Upload, FileText, Trash2, Layers, Search, CheckCircle, AlertCircle } from "lucide-react";
import { apiFetch } from "../lib/api";

export const KnowledgePage: React.FC = () => {
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    loadDocuments();
  }, []);

  const loadDocuments = async () => {
    try {
      setLoading(true);
      const docs = await apiFetch("/knowledge/documents");
      setDocuments(docs || []);
      if (docs && docs.length > 0 && !selectedDoc) {
        loadDocDetails(docs[0].id);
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
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError("");
    setSuccess("");

    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", "General");

    try {
      await apiFetch("/knowledge/upload", {
        method: "POST",
        body: formData,
      });
      setSuccess(`✅ ${file.name} successfully indexed into Hybrid RAG.`);
      loadDocuments();
    } catch (err: any) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this document and its embeddings?")) return;
    try {
      await apiFetch(`/knowledge/documents/${id}`, { method: "DELETE" });
      setSelectedDoc(null);
      loadDocuments();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <div className="flex-1 flex overflow-hidden p-6 gap-6 max-w-7xl mx-auto w-full">
      {/* Document Library Left Sidebar */}
      <div className="w-80 bg-navy-900 border border-slate-800 rounded-2xl flex flex-col p-4 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Layers size={18} className="text-brand-cyan" /> Knowledge Files
          </h2>
          <span className="text-xs text-slate-400 bg-navy-800 px-2 py-0.5 rounded-full border border-slate-700">
            {documents.length}
          </span>
        </div>

        {/* Upload Button */}
        <label className="w-full py-2.5 px-3 mb-4 bg-brand-blue/20 hover:bg-brand-blue/30 border border-brand-blue/40 text-brand-cyan rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm">
          <Upload size={14} /> {uploading ? "Ingesting & Chunking..." : "Upload Document"}
          <input
            type="file"
            accept=".pdf,.docx,.txt,.md,.py,.json,.png,.jpg"
            onChange={handleFileUpload}
            disabled={uploading}
            className="hidden"
          />
        </label>

        {error && (
          <div className="mb-3 p-2.5 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span className="truncate">{error}</span>
          </div>
        )}

        {success && (
          <div className="mb-3 p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400 text-xs flex items-center gap-2">
            <CheckCircle size={14} className="shrink-0" />
            <span className="truncate">{success}</span>
          </div>
        )}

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
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(d.id);
                }}
                className="text-slate-500 hover:text-rose-400 p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                title="Delete Document"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Document Chunks Inspector Right Canvas */}
      <div className="flex-1 bg-navy-900 border border-slate-800 rounded-2xl flex flex-col p-6 shadow-sm overflow-hidden">
        {selectedDoc ? (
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
  );
};
