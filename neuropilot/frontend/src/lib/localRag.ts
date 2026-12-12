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
  topic_hits: number;
}

const RAG_STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "but", "by", "can", "could",
  "did", "do", "does", "for", "from", "had", "has", "have", "how", "i", "if", "in",
  "into", "is", "it", "its", "me", "my", "no", "not", "of", "on", "or", "our", "so",
  "than", "that", "the", "their", "them", "then", "there", "these", "they", "this",
  "to", "was", "we", "were", "what", "when", "where", "which", "who", "why", "will",
  "with", "would", "you", "your",
]);

export const DOC_META_WORDS = new Set([
  "doc", "docs", "document", "documents", "pdf", "pdfs", "file", "files", "uploaded",
  "upload", "page", "pages", "mentioned", "mention", "mentions", "according", "tell",
  "explain", "give", "find", "show", "read", "answer", "question", "based", "content",
  "contents", "information", "details", "detail", "point", "points",
]);

const ABBREV_RE = /\b(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr|St|Fig|Eq|No|Vol|Ch|vs|etc|e\.g|i\.e)\./gi;

export function splitSentencesSmart(text: string): string[] {
  const masked = text
    .trim()
    .replace(ABBREV_RE, (m) => m.replace(/\./g, "<DOT>"))
    .replace(/(\d)\.(\d)/g, "$1<DOT>$2");
  return masked
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/<DOT>/g, ".").trim())
    .filter(Boolean);
}

export function tokenizeRag(text: string): string[] {
  const matches = text
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-zA-Z])/g, "$1 $2")
    .toLowerCase()
    .match(/[a-z0-9_]+/g);
  if (!matches) return [];
  return matches.filter((t) => t.length > 1 && !RAG_STOP_WORDS.has(t));
}

export function extractTopicTokens(query: string): string[] {
  return tokenizeRag(query).filter((t) => !DOC_META_WORDS.has(t));
}

/**
 * Compute a deterministic 128-dim L2-normalized embedding using hashed word + character 3-gram projections.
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
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let offset = 0;
  let foundZipSignature = false;

  while (offset + 30 < bytes.length) {
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    foundZipSignature = true;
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

  if (!foundZipSignature) {
    throw new Error("Corrupted or invalid DOCX archive.");
  }
  return "";
}

/**
 * Extract readable text page-by-page from PDF, DOCX, or text/code files inside the browser.
 * Validates against empty, corrupted, or password-protected PDFs.
 */
export async function extractDocumentPages(file: File): Promise<ExtractedPage[]> {
  if (!file || file.size === 0) {
    throw new Error(`Empty file: "${file?.name || "document"}" contains 0 bytes.`);
  }

  const ext = (file.name.split(".").pop() || "").toLowerCase();

  if (ext === "pdf") {
    const [pdfjsLib, { default: PdfJsWorker }] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?worker"),
    ]);
    const workerInstance = new PdfJsWorker();
    const pdfWorker = new pdfjsLib.PDFWorker({ port: workerInstance as any });

    const buffer = await file.arrayBuffer();
    let pdf: any = null;
    try {
      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        worker: pdfWorker,
      });
      pdf = await loadingTask.promise;
    } catch (err: any) {
      workerInstance.terminate();
      const name = String(err?.name || "");
      const msg = String(err?.message || "");
      if (name === "PasswordException" || /password/i.test(msg)) {
        throw new Error(
          `Password-protected PDF: "${file.name}" requires a password. Unlock it before uploading.`
        );
      }
      if (name === "InvalidPDFException" || name === "FormatError" || /invalid pdf/i.test(msg)) {
        throw new Error(
          `Corrupted or invalid PDF: "${file.name}" could not be parsed as a valid PDF.`
        );
      }
      throw new Error(`PDF extraction failed for "${file.name}": ${msg || "Unreadable file"}`);
    }

    if (!pdf?.numPages) {
      await pdf?.destroy?.().catch(() => {});
      workerInstance.terminate();
      throw new Error(`Empty PDF: "${file.name}" contains 0 pages.`);
    }

    const pages: ExtractedPage[] = [];
    try {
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
    } finally {
      await pdf?.destroy?.().catch(() => {});
      pdfWorker.destroy();
      workerInstance.terminate();
    }

    if (!pages.length) {
      throw new Error(
        `No readable text found in "${file.name}". It appears blank or is a scanned image-only PDF without an OCR text layer.`
      );
    }
    return pages;
  }

  if (ext === "docx") {
    const buf = await file.arrayBuffer();
    const extracted = await extractDocxText(buf);
    if (!extracted.trim()) {
      throw new Error(`Document "${file.name}" contains no extractable text.`);
    }
    return [{ page: 1, text: extracted }];
  }

  if (["png", "jpg", "jpeg", "webp"].includes(ext)) {
    return [{ page: 1, text: `[Image file ${file.name}: Uploaded for inspection]` }];
  }

  const rawText = await file.text();
  const cleaned = rawText.replace(/\r\n/g, "\n").trim();
  if (!cleaned) {
    throw new Error(`File "${file.name}" is empty or contains no readable text.`);
  }
  return [{ page: 1, text: cleaned }];
}

/**
 * Split extracted pages into overlapping chunks while preserving sentence boundaries.
 */
export function chunkExtractedPages(
  pages: ExtractedPage[],
  chunkWords = 160,
  overlapWords = 35
): DocumentChunkItem[] {
  const chunks: DocumentChunkItem[] = [];
  let idx = 0;
  const step = Math.max(1, chunkWords - overlapWords);

  const pushSlice = (words: string[], pageNum: number) => {
    for (let start = 0; start < words.length; start += step) {
      const slice = words.slice(start, start + chunkWords).join(" ").trim();
      if (slice) {
        chunks.push({ id: idx + 1, chunk_index: idx, page_number: pageNum, content: slice });
        idx++;
      }
      if (start + chunkWords >= words.length) break;
    }
  };

  for (const p of pages) {
    const pageNum = p.page || 1;
    const sentences = splitSentencesSmart(p.text);
    let currentSents: string[] = [];
    let currentWordCount = 0;

    for (const sent of sentences) {
      const sWords = sent.split(/\s+/).filter(Boolean);
      if (!sWords.length) continue;

      if (sWords.length > chunkWords) {
        if (currentSents.length) {
          chunks.push({
            id: idx + 1,
            chunk_index: idx,
            page_number: pageNum,
            content: currentSents.join(" ").trim(),
          });
          idx++;
          currentSents = [];
          currentWordCount = 0;
        }
        pushSlice(sWords, pageNum);
        continue;
      }

      if (currentWordCount + sWords.length > chunkWords && currentSents.length) {
        chunks.push({
          id: idx + 1,
          chunk_index: idx,
          page_number: pageNum,
          content: currentSents.join(" ").trim(),
        });
        idx++;
        const kept: string[] = [];
        let keptWords = 0;
        for (let k = currentSents.length - 1; k >= 0; k--) {
          const w = currentSents[k].split(/\s+/).filter(Boolean).length;
          if (keptWords + w <= overlapWords) {
            kept.unshift(currentSents[k]);
            keptWords += w;
          } else {
            break;
          }
        }
        currentSents = kept;
        currentWordCount = keptWords;
      }

      currentSents.push(sent);
      currentWordCount += sWords.length;
    }

    if (currentSents.length) {
      chunks.push({
        id: idx + 1,
        chunk_index: idx,
        page_number: pageNum,
        content: currentSents.join(" ").trim(),
      });
      idx++;
    }
  }
  return chunks;
}

/**
 * Hybrid RAG retrieval (BM25 lexical + Cosine Vector similarity fused via RRF k=60).
 * Supports multi-PDF diversity and summary/main-topic queries cleanly.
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
    tokenSet: Set<string>;
    vec: number[];
  }> = [];

  for (const doc of documents) {
    for (const chunk of doc.chunks || []) {
      const content = String(chunk.content || "").trim();
      if (!content) continue;
      const tokens = tokenizeRag(content);
      passages.push({
        document_id: String(doc.id),
        filename: String(doc.filename || "Document"),
        page_number: Number(chunk.page_number || 1),
        chunk_index: Number(chunk.chunk_index || 0),
        content,
        tokens,
        tokenSet: new Set(tokens),
        vec: computeLocalEmbedding(content),
      });
    }
  }

  if (!passages.length) return [];

  const qTokens = tokenizeRag(query);
  const topicTokens = extractTopicTokens(query);
  const effectiveTokens = topicTokens.length ? topicTokens : qTokens;
  const qVec = computeLocalEmbedding(effectiveTokens.join(" ") || query);
  const nDocs = passages.length;
  const avgDl = passages.reduce((acc, p) => acc + p.tokens.length, 0) / Math.max(nDocs, 1);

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
    let topicHits = 0;
    const dl = p.tokens.length;
    const tfMap = tfList[i];
    for (const qt of effectiveTokens) {
      if (topicTokens.includes(qt) && p.tokenSet.has(qt)) topicHits++;
      const tf = tfMap.get(qt) || 0;
      if (!tf) continue;
      const df = dfMap.get(qt) || 0;
      const idf = Math.log((nDocs - df + 0.5) / (df + 0.5) + 1.0);
      const denom = tf + k1 * (1 - b + b * (dl / Math.max(avgDl, 1e-6)));
      bm25 += idf * ((tf * (k1 + 1)) / denom);
    }
    const vectorScore = cosineSimilarity(qVec, p.vec);
    return { index: i, bm25, vectorScore, topicHits };
  });

  const bm25Order = [...scored]
    .filter((s) => s.bm25 > 0)
    .sort((a, b) => b.bm25 - a.bm25);
  const vecOrder = [...scored]
    .filter((s) => s.vectorScore > 0.06)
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
      const matchStrength = Math.min(
        1,
        s.vectorScore * 1.35 + (s.topicHits > 0 ? 0.35 : s.bm25 > 0 ? 0.2 : 0)
      );
      return { ...s, rrf, matchStrength };
    })
    .filter(Boolean) as Array<{
    index: number;
    bm25: number;
    vectorScore: number;
    topicHits: number;
    rrf: number;
    matchStrength: number;
  }>;

  const isOverviewQuery =
    /\b(main topic|main subject|summarize|summary|overview|what is this|all|contents|explain.*doc|explain.*pdf)\b/i.test(
      query
    );
  const isCompareQuery =
    documents.length > 1 &&
    /\b(compare|comparison|difference|differences|between|both|all docs|all pdfs|versus|vs)\b/i.test(
      query
    );

  if (!fused.length && isOverviewQuery) {
    return passages.slice(0, Math.max(topK, documents.length * 2)).map((p, idx) => ({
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
      topic_hits: 0,
    }));
  }

  fused.sort((a, b) => b.rrf - a.rrf);

  let selectedIndices = fused.slice(0, isCompareQuery ? Math.max(topK, 6) : topK);

  // Guarantee Page 1 opening context on main-topic / summary queries
  if (isOverviewQuery) {
    const picked = new Set(selectedIndices.map((s) => s.index));
    const earlyIdx = passages
      .map((p, idx) => ({ p, idx }))
      .filter(({ p, idx }) => p.page_number === 1 && !picked.has(idx))
      .slice(0, 2);
    for (const { idx } of earlyIdx) {
      selectedIndices.unshift({
        index: idx,
        bm25: 0,
        vectorScore: 0.35,
        topicHits: 1,
        rrf: 0.02,
        matchStrength: 0.55,
      });
    }
    selectedIndices = selectedIndices.slice(0, Math.max(topK, 6));
  }

  // Ensure multi-PDF diversity when comparing or querying multiple docs
  if (documents.length > 1 && (isCompareQuery || isOverviewQuery)) {
    const representedDocs = new Set(selectedIndices.map((s) => passages[s.index].document_id));
    for (const doc of documents) {
      const docIdStr = String(doc.id);
      if (representedDocs.has(docIdStr)) continue;
      const bestForDoc =
        fused.find((s) => passages[s.index].document_id === docIdStr) ||
        (() => {
          const fallbackIdx = passages.findIndex((p) => p.document_id === docIdStr);
          return fallbackIdx >= 0
            ? { index: fallbackIdx, bm25: 0, vectorScore: 0.2, topicHits: 0, rrf: 0.014, matchStrength: 0.4 }
            : null;
        })();
      if (bestForDoc) {
        selectedIndices.push(bestForDoc);
        representedDocs.add(docIdStr);
      }
    }
  }

  return selectedIndices.map((item, idx) => {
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
      topic_hits: item.topicHits,
    };
  });
}

/**
 * Produce a focused extractive answer directly from retrieved PDF/document passages when keyless in browser.
 */
export function buildExtractiveDocumentAnswer(
  query: string,
  sources: RetrievedPassage[],
  totalDocs = 1
): string {
  const qTopics = extractTopicTokens(query);
  const qTokens = new Set(qTopics.length ? qTopics : tokenizeRag(query));
  const scoredSentences: Array<{
    score: number;
    overlap: number;
    text: string;
    tag: string;
    filename: string;
    page: number;
  }> = [];

  for (const s of sources) {
    const sentences = splitSentencesSmart(s.content).filter((x) => x.trim().length > 10);
    for (const sent of sentences.length ? sentences : [s.content]) {
      const sTokens = tokenizeRag(sent);
      const overlap = sTokens.filter((t) => qTokens.has(t)).length;
      scoredSentences.push({
        score: overlap * 1.5 + s.vector_score + (s.topic_hits > 0 ? 0.4 : 0),
        overlap,
        text: sent.trim(),
        tag: s.tag,
        filename: s.filename,
        page: s.page_number,
      });
    }
  }

  scoredSentences.sort((a, b) => b.score - a.score);

  const distinctFiles = Array.from(new Set(sources.map((s) => s.filename)));
  const isCompare =
    (totalDocs > 1 || distinctFiles.length > 1) &&
    /\b(compare|comparison|difference|differences|between|both|versus|vs)\b/i.test(query);
  const isPageQuestion = /\b(which\s+page|what\s+page|page\s+number|on\s+page)\b/i.test(query);

  let leadLine = "";
  if (isPageQuestion && scoredSentences.length) {
    const best = scoredSentences[0];
    leadLine = `> 📍 **Page Reference:** Found on **Page ${best.page}** of **${best.filename}** [${best.tag}].\n\n`;
  }

  let bodyBlock = "";
  if (isCompare && distinctFiles.length > 1) {
    const grouped = distinctFiles.map((fname) => {
      const items = scoredSentences.filter((x) => x.filename === fname).slice(0, 3);
      const bullets = items.length
        ? items.map((f) => `- ${f.text} *(Page ${f.page})* **[${f.tag}]**`).join("\n")
        : sources
            .filter((s) => s.filename === fname)
            .slice(0, 2)
            .map((s) => `- ${s.content.slice(0, 220)} *(Page ${s.page_number})* **[${s.tag}]**`)
            .join("\n");
      return `#### Document: \`${fname}\`\n${bullets}`;
    });
    bodyBlock = grouped.join("\n\n");
  } else {
    const topFacts = scoredSentences.slice(0, 4);
    bodyBlock = topFacts.length
      ? topFacts.map((f) => `- ${f.text} *(p.${f.page})* **[${f.tag}]**`).join("\n")
      : sources.map((s) => `- ${s.content.slice(0, 260)}... *(p.${s.page_number})* **[${s.tag}]**`).join("\n");
  }

  const sourcesList = sources
    .map(
      (s) =>
        `- **[${s.tag}] ${s.filename} (Page ${s.page_number}):** RRF \`${s.rrf_score}\` · Cosine \`${s.vector_score}\``
    )
    .join("\n");

  return (
    `### Document-Grounded Answer\n` +
    `Based on your uploaded document(s) for **"${query}"**:\n\n` +
    leadLine +
    `${bodyBlock}\n\n` +
    `#### Retrieved Chunks (Hybrid BM25 + Vector RRF)\n` +
    `${sourcesList}`
  );
}

/**
 * Generate a full semantic & lexical Cross-Document Diff Matrix completely locally in the browser.
 */
export function buildLocalDocumentComparison(d1: any, d2: any, focusTopic?: string): string {
  const chunks1 = d1?.chunks || [];
  const chunks2 = d2?.chunks || [];
  const text1 = chunks1.map((c: any) => String(c.content || "")).join(" ").trim();
  const text2 = chunks2.map((c: any) => String(c.content || "")).join(" ").trim();

  const vec1 = computeLocalEmbedding(text1);
  const vec2 = computeLocalEmbedding(text2);
  const simPct = Math.max(0, Math.min(100, Math.round(cosineSimilarity(vec1, vec2) * 100)));

  const countWords = (txt: string) => txt.split(/\s+/).filter(Boolean).length;
  const maxPage = (chunks: any[], doc: any) =>
    doc?.page_count ||
    chunks.reduce((m: number, c: any) => Math.max(m, Number(c.page_number || 1)), 1);

  const pages1 = maxPage(chunks1, d1);
  const pages2 = maxPage(chunks2, d2);
  const words1 = countWords(text1);
  const words2 = countWords(text2);

  const termCounts = (txt: string) => {
    const map = new Map<string, number>();
    for (const tok of tokenizeRag(txt)) {
      if (!DOC_META_WORDS.has(tok) && tok.length > 2) {
        map.set(tok, (map.get(tok) || 0) + 1);
      }
    }
    return map;
  };

  const tf1 = termCounts(text1);
  const tf2 = termCounts(text2);

  const sharedTerms = Array.from(tf1.keys())
    .filter((k) => tf2.has(k))
    .sort((a, b) => (tf1.get(b)! + tf2.get(b)!) - (tf1.get(a)! + tf2.get(a)!))
    .slice(0, 8);

  const unique1 = Array.from(tf1.keys())
    .filter((k) => !tf2.has(k))
    .sort((a, b) => tf1.get(b)! - tf1.get(a)!)
    .slice(0, 8);

  const unique2 = Array.from(tf2.keys())
    .filter((k) => !tf1.has(k))
    .sort((a, b) => tf2.get(b)! - tf1.get(a)!)
    .slice(0, 8);

  const focusTokens = new Set(focusTopic ? extractTopicTokens(focusTopic) : []);
  const pickKeySentences = (chunks: any[], ownUnique: Set<string>, docVec: number[]) => {
    const scored: Array<{ score: number; text: string; page: number }> = [];
    for (const c of chunks) {
      const page = Number(c.page_number || 1);
      for (const sent of splitSentencesSmart(String(c.content || ""))) {
        if (sent.length < 24) continue;
        const toks = tokenizeRag(sent);
        let score = cosineSimilarity(computeLocalEmbedding(sent), docVec);
        for (const t of toks) {
          if (focusTokens.has(t)) score += 2.0;
          if (ownUnique.has(t)) score += 0.35;
        }
        if (/\d/.test(sent)) score += 0.25;
        scored.push({ score, text: sent.trim(), page });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    const seen = new Set<string>();
    const out: Array<{ text: string; page: number }> = [];
    for (const item of scored) {
      if (!seen.has(item.text)) {
        seen.add(item.text);
        out.push({ text: item.text, page: item.page });
        if (out.length >= 3) break;
      }
    }
    return out;
  };

  const highlights1 = pickKeySentences(chunks1, new Set(unique1), vec1);
  const highlights2 = pickKeySentences(chunks2, new Set(unique2), vec2);

  const sharedSet = new Set(sharedTerms);
  const agreementSents1 = pickKeySentences(chunks1, sharedSet, vec2).slice(0, 2);
  const agreementSents2 = pickKeySentences(chunks2, sharedSet, vec1).slice(0, 2);

  const sanitizeCell = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ").trim();

  const f1Name = String(d1.filename || "Document A");
  const f2Name = String(d2.filename || "Document B");

  return (
    `# Cross-Document Diff Matrix: ${f1Name} vs ${f2Name}\n\n` +
    `## 1. Executive Summary & Semantic Alignment\n` +
    `- **Cosine Semantic Similarity:** **${simPct}%** (${simPct >= 55 ? "High conceptual alignment" : simPct >= 25 ? "Moderate thematic overlap with complementary focus" : "Distinct domains & complementary coverage"})\n` +
    `- **Scope Evaluated:** \`${f1Name}\` (${pages1} page(s), ${chunks1.length} chunk(s), ${words1} words) vs \`${f2Name}\` (${pages2} page(s), ${chunks2.length} chunk(s), ${words2} words)\n` +
    `${focusTopic ? `- **Focus Lens:** ${focusTopic}\n` : ""}` +
    `- **Shared Core Vocabulary (${sharedTerms.length}):** ${sharedTerms.length ? sharedTerms.map((t) => `\`${t}\``).join(", ") : "Limited direct lexical overlap; distinct terminology sets"}\n\n` +
    `## 2. Key Points of Agreement & Common Ground\n` +
    (agreementSents1.length || agreementSents2.length
      ? `${agreementSents1.map((x) => `- **${f1Name} (p.${x.page}):** ${x.text}`).join("\n")}\n` +
        `${agreementSents2.map((x) => `- **${f2Name} (p.${x.page}):** ${x.text}`).join("\n")}\n\n`
      : `- Both documents operate in complementary technical scopes without conflicting assertions.\n\n`) +
    `## 3. Critical Divergences & Unique Document Coverage\n` +
    `### Exclusive to \`${f1Name}\`\n` +
    `- **Distinct Topics:** ${unique1.length ? unique1.map((t) => `\`${t}\``).join(", ") : "Shares primary vocabulary with Document B"}\n` +
    `${highlights1.map((h) => `- *(p.${h.page})* ${h.text}`).join("\n")}\n\n` +
    `### Exclusive to \`${f2Name}\`\n` +
    `- **Distinct Topics:** ${unique2.length ? unique2.map((t) => `\`${t}\``).join(", ") : "Shares primary vocabulary with Document A"}\n` +
    `${highlights2.map((h) => `- *(p.${h.page})* ${h.text}`).join("\n")}\n\n` +
    `## 4. Side-by-Side Comparative Matrix\n` +
    `| Dimension | ${sanitizeCell(f1Name)} | ${sanitizeCell(f2Name)} |\n` +
    `|---|---|---|\n` +
    `| **Document Size** | ${pages1} page(s), ${chunks1.length} chunks, ${words1} words | ${pages2} page(s), ${chunks2.length} chunks, ${words2} words |\n` +
    `| **Shared Themes** | ${sanitizeCell(sharedTerms.slice(0, 4).join(", ") || "Conceptual reference")} | ${sanitizeCell(sharedTerms.slice(0, 4).join(", ") || "Conceptual reference")} |\n` +
    `| **Unique Specialization** | ${sanitizeCell(unique1.slice(0, 5).join(", ") || "General overlap")} | ${sanitizeCell(unique2.slice(0, 5).join(", ") || "General overlap")} |\n` +
    `| **Primary Takeaway** | ${sanitizeCell(highlights1[0]?.text.slice(0, 140) || "Core foundational definitions")} | ${sanitizeCell(highlights2[0]?.text.slice(0, 140) || "Specialized architecture & metrics")} |\n\n` +
    `## 5. Strategic Synthesis\n` +
    `Together, \`${f1Name}\` and \`${f2Name}\` complement each other cleanly (**${simPct}%** semantic overlap): \`${f1Name}\` anchors **${unique1.slice(0, 3).join(", ") || "core concepts"}**, while \`${f2Name}\` contributes **${unique2.slice(0, 3).join(", ") || "supplementary specifications"}**.`
  );
}
