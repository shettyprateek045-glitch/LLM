/**
 * Client-side PDF/Document Processing, Vector Embedding, and Hybrid RAG (BM25 + Cosine + RRF) Engine.
 * Mirrors the backend RAG pipeline cleanly in browser-only deployments.
 */

export interface ExtractedPage {
  page: number;
  text: string;
}

export interface DocumentChunkItem {
  id?: number;
  chunk_index: number;
  page_number: number;
  content: string;
}

export interface RetrievedPassage {
  tag: string;
  document_id: string;
  filename: string;
  page_number: number;
  chunk_index: number;
  content: string;
  rrf_score: number;
  bm25_score: number;
  vector_score: number;
  match_strength: number;
}

const RAG_STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "but", "by", "can", "could",
  "did", "do", "does", "for", "from", "had", "has", "have", "how", "i", "if", "in",
  "into", "is", "it", "its", "me", "my", "no", "not", "of", "on", "or", "our", "so",
  "than", "that", "the", "their", "them", "then", "there", "these", "they", "this",
  "to", "was", "we", "were", "what", "when", "where", "which", "who", "why", "will",
  "with", "would", "you", "your",
]);

export function tokenizeRag(text: string): string[] {
  const matches = text
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-zA-Z])/g, "$1 $2")
    .toLowerCase()
    .match(/[a-z0-9_]+/g);
  if (!matches) return [];
  return matches.filter((t) => t.length > 1 && !RAG_STOP_WORDS.has(t));
}

/**
 * Compute a deterministic 128-dim L2-normalized embedding using hashed word + character 3-gram projections.
 * Enables fast sub-word cosine semantic similarity locally in the browser without external weights.
 */
export function computeLocalEmbedding(text: string): number[] {
  const dims = 128;
  const vec = new Float32Array(dims);
  const tokens = tokenizeRag(text);

  const hashAdd = (str: string, weight: number) => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (const tok of tokens) {
    hashAdd(`w:${tok}`, 1.0);
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i++) {
        hashAdd(`g:${tok.slice(i, i + 3)}`, 0.45);
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < dims; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < dims; i++) vec[i] /= norm;
  }
  return Array.from(vec);
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return dot;
}

/**
 * Lightweight browser DOCX text extractor (reads word/document.xml from ZIP archive).
 */
async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  try {
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    let offset = 0;

    while (offset + 30 < bytes.length) {
      if (view.getUint32(offset, true) !== 0x04034b50) break;
      const compression = view.getUint16(offset + 8, true);
      const compSize = view.getUint32(offset + 18, true);
      const nameLen = view.getUint16(offset + 26, true);
      const extraLen = view.getUint16(offset + 28, true);
      const fileName = new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLen));
      const dataStart = offset + 30 + nameLen + extraLen;
      const fileData = bytes.slice(dataStart, dataStart + compSize);

      if (fileName === "word/document.xml") {
        let xmlText = "";
        if (compression === 0) {
          xmlText = new TextDecoder().decode(fileData);
        } else if (compression === 8 && typeof DecompressionStream !== "undefined") {
          const ds = new DecompressionStream("deflate-raw");
          const writer = ds.writable.getWriter();
          writer.write(fileData);
          writer.close();
          xmlText = await new Response(ds.readable).text();
        }
        if (xmlText) {
          const matches = xmlText.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) || [];
          return matches
            .map((m) => m.replace(/<[^>]+>/g, ""))
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();
        }
      }
      offset = dataStart + compSize;
    }
  } catch {}
  return "";
}

/**
 * Extract readable text page-by-page from PDF, DOCX, or text/code files inside the browser.
 * Lazily imports pdfjs-dist only when a .pdf file is uploaded so initial load stays untouched.
 */
export async function extractDocumentPages(file: File): Promise<ExtractedPage[]> {
  const ext = (file.name.split(".").pop() || "").toLowerCase();

  if (ext === "pdf") {
    const pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url
    ).href;

    const buffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const pages: ExtractedPage[] = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const raw = textContent.items
        .map((item: any) => (typeof item?.str === "string" ? item.str : ""))
        .join(" ");
      const cleaned = raw
        .replace(/(\w+)-\s+(\w+)/g, "$1$2")
        .replace(/\s+/g, " ")
        .trim();
      if (cleaned) {
        pages.push({ page: p, text: cleaned });
      }
    }

    if (!pages.length) {
      pages.push({ page: 1, text: `[Scanned PDF: No extractable text layer found in ${file.name}]` });
    }
    return pages;
  }

  if (ext === "docx") {
    const buf = await file.arrayBuffer();
    const extracted = await extractDocxText(buf);
    return [{ page: 1, text: extracted || `[DOCX file: ${file.name} (${file.size} bytes)]` }];
  }

  if (["png", "jpg", "jpeg", "webp"].includes(ext)) {
    return [{ page: 1, text: `[Image file ${file.name}: Uploaded for inspection]` }];
  }

  const rawText = await file.text();
  const cleaned = rawText.replace(/\r\n/g, "\n").trim();
  return [{ page: 1, text: cleaned || `Uploaded file: ${file.name}` }];
}

export function chunkExtractedPages(
  pages: ExtractedPage[],
  chunkWords = 160,
  overlapWords = 35
): DocumentChunkItem[] {
  const chunks: DocumentChunkItem[] = [];
  let idx = 0;
  const step = Math.max(1, chunkWords - overlapWords);

  for (const p of pages) {
    const words = p.text.split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    for (let start = 0; start < words.length; start += step) {
      const slice = words.slice(start, start + chunkWords).join(" ").trim();
      if (slice) {
        chunks.push({
          id: idx + 1,
          chunk_index: idx,
          page_number: p.page || 1,
          content: slice,
        });
        idx++;
      }
      if (start + chunkWords >= words.length) break;
    }
  }
  return chunks;
}

/**
 * Hybrid RAG retrieval (BM25 lexical + Cosine Vector similarity fused via RRF k=60).
 */
export function retrieveHybridChunks(
  query: string,
  documents: any[],
  topK = 5
): RetrievedPassage[] {
  if (!documents?.length) return [];

  const passages: Array<{
    document_id: string;
    filename: string;
    page_number: number;
    chunk_index: number;
    content: string;
    tokens: string[];
    vec: number[];
  }> = [];

  for (const doc of documents) {
    for (const chunk of doc.chunks || []) {
      const content = String(chunk.content || "").trim();
      if (!content) continue;
      passages.push({
        document_id: String(doc.id),
        filename: String(doc.filename || "Document"),
        page_number: Number(chunk.page_number || 1),
        chunk_index: Number(chunk.chunk_index || 0),
        content,
        tokens: tokenizeRag(content),
        vec: computeLocalEmbedding(content),
      });
    }
  }

  if (!passages.length) return [];

  const qTokens = tokenizeRag(query);
  const qVec = computeLocalEmbedding(query);
  const nDocs = passages.length;
  const avgDl = passages.reduce((acc, p) => acc + p.tokens.length, 0) / Math.max(nDocs, 1);

  // Document frequency for BM25
  const dfMap = new Map<string, number>();
  const tfList = passages.map((p) => {
    const tf = new Map<string, number>();
    for (const tok of p.tokens) tf.set(tok, (tf.get(tok) || 0) + 1);
    for (const tok of tf.keys()) dfMap.set(tok, (dfMap.get(tok) || 0) + 1);
    return tf;
  });

  const k1 = 1.5;
  const b = 0.75;

  const scored = passages.map((p, i) => {
    let bm25 = 0;
    const dl = p.tokens.length;
    const tfMap = tfList[i];
    for (const qt of qTokens) {
      const tf = tfMap.get(qt) || 0;
      if (!tf) continue;
      const df = dfMap.get(qt) || 0;
      const idf = Math.log((nDocs - df + 0.5) / (df + 0.5) + 1.0);
      const denom = tf + k1 * (1 - b + b * (dl / Math.max(avgDl, 1e-6)));
      bm25 += idf * ((tf * (k1 + 1)) / denom);
    }
    const vectorScore = cosineSimilarity(qVec, p.vec);
    return { index: i, bm25, vectorScore };
  });

  const bm25Order = [...scored]
    .filter((s) => s.bm25 > 0)
    .sort((a, b) => b.bm25 - a.bm25);
  const vecOrder = [...scored]
    .filter((s) => s.vectorScore > 0.05)
    .sort((a, b) => b.vectorScore - a.vectorScore);

  const bm25RankMap = new Map<number, number>();
  bm25Order.forEach((s, r) => bm25RankMap.set(s.index, r + 1));
  const vecRankMap = new Map<number, number>();
  vecOrder.forEach((s, r) => vecRankMap.set(s.index, r + 1));

  const kRrf = 60;
  const fused = scored
    .map((s) => {
      const rBm = bm25RankMap.get(s.index);
      const rVec = vecRankMap.get(s.index);
      if (!rBm && !rVec) return null;
      const rrf = (rBm ? 1 / (kRrf + rBm) : 0) + (rVec ? 1 / (kRrf + rVec) : 0);
      const matchStrength = Math.min(1, s.vectorScore * 1.4 + (s.bm25 > 0 ? 0.35 : 0));
      return { ...s, rrf, matchStrength };
    })
    .filter(Boolean) as Array<{
    index: number;
    bm25: number;
    vectorScore: number;
    rrf: number;
    matchStrength: number;
  }>;

  // For explicit summary/overview queries when no exact token overlapped, return top sequential chunks
  if (!fused.length && /\b(summarize|summary|overview|what is this|all|contents|explain.*doc|explain.*pdf)\b/i.test(query)) {
    return passages.slice(0, topK).map((p, idx) => ({
      tag: `S${idx + 1}`,
      document_id: p.document_id,
      filename: p.filename,
      page_number: p.page_number,
      chunk_index: p.chunk_index,
      content: p.content,
      rrf_score: Number((1 / (kRrf + idx + 1)).toFixed(5)),
      bm25_score: 0,
      vector_score: 0.25,
      match_strength: 0.5,
    }));
  }

  fused.sort((a, b) => b.rrf - a.rrf);

  return fused.slice(0, topK).map((item, idx) => {
    const p = passages[item.index];
    return {
      tag: `S${idx + 1}`,
      document_id: p.document_id,
      filename: p.filename,
      page_number: p.page_number,
      chunk_index: p.chunk_index,
      content: p.content,
      rrf_score: Number(item.rrf.toFixed(5)),
      bm25_score: Number(item.bm25.toFixed(3)),
      vector_score: Number(item.vectorScore.toFixed(3)),
      match_strength: Number(item.matchStrength.toFixed(3)),
    };
  });
}

/**
 * Produce a focused extractive answer directly from retrieved PDF/document passages when keyless in browser.
 */
export function buildExtractiveDocumentAnswer(query: string, sources: RetrievedPassage[]): string {
  const qTokens = new Set(tokenizeRag(query));
  const scoredSentences: Array<{ score: number; text: string; tag: string; filename: string; page: number }> = [];

  for (const s of sources) {
    const sentences = s.content.split(/(?<=[.!?])\s+/).filter((x) => x.trim().length > 12);
    for (const sent of sentences.length ? sentences : [s.content]) {
      const sTokens = tokenizeRag(sent);
      const overlap = sTokens.filter((t) => qTokens.has(t)).length;
      scoredSentences.push({
        score: overlap + s.vector_score,
        text: sent.trim(),
        tag: s.tag,
        filename: s.filename,
        page: s.page_number,
      });
    }
  }

  scoredSentences.sort((a, b) => b.score - a.score);
  const topFacts = scoredSentences.slice(0, 4);

  const summaryBlock = topFacts.length
    ? topFacts.map((f) => `- ${f.text} **[${f.tag}]**`).join("\n")
    : sources.map((s) => `- ${s.content.slice(0, 260)}... **[${s.tag}]**`).join("\n");

  const sourcesList = sources
    .map((s) => `- **[${s.tag}] ${s.filename} (Page ${s.page_number}):** RRF \`${s.rrf_score}\` · Cosine \`${s.vector_score}\``)
    .join("\n");

  return (
    `### Document-Grounded Answer\n` +
    `Based on your uploaded document(s) for **"${query}"**:\n\n` +
    `${summaryBlock}\n\n` +
    `#### Retrieved Chunks (Hybrid BM25 + Vector RRF)\n` +
    `${sourcesList}`
  );
}
