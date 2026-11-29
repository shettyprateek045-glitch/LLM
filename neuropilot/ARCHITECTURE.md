# NeuroPilot: Architecture & System Design Document

**Application Name:** NeuroPilot – Intelligent AI Workspace  
**System Target:** Enterprise-grade Unified AI Workspace featuring Multi-Agent Orchestration, Self-Verification, Hybrid RAG, Privacy Shield, Model Council, and Personalized Memory.

---

## 1. High-Level Architecture Overview

```
                      ┌──────────────────────────────────────────┐
                      │          React 18 + TypeScript           │
                      │    (Tailwind CSS, TanStack, Lucide)      │
                      └────────────────────┬─────────────────────┘
                                           │ HTTP / SSE Stream
                                           ▼
                      ┌──────────────────────────────────────────┐
                      │          FastAPI Application             │
                      │   (SlowAPI Rate Limiter, JWT Auth, CORS) │
                      └────────────┬─────────────────────────────┘
                                   │
      ┌────────────────────────────┼────────────────────────────┐
      ▼                            ▼                            ▼
┌──────────────┐         ┌────────────────────┐       ┌────────────────────┐
│ Smart Router │         │ Multi-Agent Engine │       │ Hybrid RAG Engine  │
│ (Classify &  │         │ (Coordinator,      │       │ (BM25 Keyword +    │
│  Auto-Tune)  │         │  Research, Coder,  │       │  Vector Embeddings │
└──────┬───────┘         │  Analyst, Verifier)│       │  RRF Fusion)       │
       │                 └─────────┬──────────┘       └─────────┬──────────┘
       ▼                           ▼                            ▼
┌──────────────┐         ┌────────────────────┐       ┌────────────────────┐
│Privacy Shield│────────►│  Model Council &   │◄──────┤ SQLite / ChromaDB  │
│(PII Redact/  │         │  LLM Client Layer  │       │ Knowledge Index    │
│ Restore Map) │         │(Gemini, Groq, Oll) │       └────────────────────┘
└──────────────┘         └────────────────────┘
```

---

## 2. Core Subsystems

### 2.1 Smart Question Router
- Instant classification into categories: `math`, `document`, `current_events`, `code`, `research`, `learning`, `creative`, `casual`, `sensitive`.
- Deterministic regex/keyword fast-path with fallback to LLM classification.
- Automatically selects model size, temperature, system persona, and tool activation.

### 2.2 Privacy Shield
- Pre-flight PII redaction (email, Indian phone numbers, Aadhaar, PAN, IP addresses, custom names).
- Volatile in-memory mapping that replaces placeholders before streaming back to the client.

### 2.3 Hybrid RAG Pipeline
- Document extraction: PDF, DOCX, TXT, Markdown, and source code.
- Chunking: Semantic heading & paragraph preservation with sliding token windows.
- Dual retrieval: Dense vector search (ChromaDB / Sentence-Transformers) + Sparse BM25 keyword search.
- Rank Fusion: Reciprocal Rank Fusion (RRF) with exact source citations `[S1]`.

### 2.4 Multi-Agent State Graph
- **Coordinator Agent**: Task decomposition into milestone sub-plans.
- **Research Agent**: Web search & knowledge retrieval.
- **Analysis Agent**: Synthesizes tradeoffs, tables, and comparative logic.
- **Coding Agent**: Generates verified code, explanations, and unit tests.
- **Verification Agent**: Evidence-based claim-checking with unsupported assertion flags.

### 2.5 Model Council
- Simultaneous multi-model dispatch (e.g., Gemini vs Groq vs OpenAI).
- Consensus judge step highlighting agreements, divergences, and unified answers.

### 2.6 User-Controlled Memory
- Fact extraction into granular memory cards with explicit user confirmation.
- Filtered retrieval injected into prompts for persistent context without hallucination.

### 2.7 Database Schema & User Isolation
- SQLite / PostgreSQL ready schema with foreign key `user_id` enforced on every model:
  - `users`: ID, email, hashed_password, settings
  - `sessions`: ID, user_id, title, persona, summary, branch tree
  - `messages`: ID, session_id, parent_id (branching tree), role, content, meta (tokens, cost, latency, router, tools)
  - `documents`: ID, user_id, filename, file_type, size, chunk_count
  - `document_chunks`: ID, document_id, chunk_index, content, embedding_id
  - `memories`: ID, user_id, fact, category, pinned, is_approved
  - `task_runs`: ID, user_id, template, status, plan, result
  - `learning_progress`: ID, user_id, topic, score, attempts, weak_areas
