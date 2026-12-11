# 🧠 NeuroPilot – Intelligent AI Workspace

[![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-009688.svg?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-18.3-61DAFB.svg?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.2-3178C6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-5.0-646CFF.svg?logo=vite&logoColor=white)](https://vitejs.dev)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-3.4-38B2AC.svg?logo=tailwind-css&logoColor=white)](https://tailwindcss.com)
[![Tests](https://img.shields.io/badge/Tests-26%20Passed%20(100%25)-success)](https://pytest.org)

NeuroPilot is an enterprise-grade, multi-model AI workspace engineered for deep research, collaborative problem-solving, code execution, knowledge synthesis, and automated task workflows. It integrates next-generation LLMs (Google Gemini 3.5, OpenAI, Groq, Ollama) with deterministic routing, verifiable retrieval, and strict privacy protection.

---

## 🏛️ System Architecture

```mermaid
flowchart TD
    subgraph UI ["Frontend (React 18 + TS + Tailwind + Lucide)"]
        Dashboard["Dashboard & Metrics"]
        Chat["Chat & Branching Tree"]
        Council["Model Council Deliberation"]
        Knowledge["Hybrid RAG Vault"]
        Agents["Multi-Agent Graph"]
        Coding["Sandboxed Code Studio"]
        Learning["Quiz & Knowledge Test"]
        Tasks["Human Approval Queue"]
    end

    subgraph Core ["FastAPI Gateway & Security Layer"]
        Auth["JWT Multi-User Isolation"]
        Shield["Privacy Shield (PII Masking & Ephemeral Restoration)"]
        Router["Smart Question Classifier (9 Intents)"]
        Cost["Cost & Token Meter (INR ₹)"]
    end

    subgraph Engines ["Specialized AI Engines"]
        AgentGraph["LangGraph State Graph\n(Coordinator, Researcher, Analyst, Coder, Verifier)"]
        CouncilEngine["Concurrent Multi-LLM Deliberation Engine"]
        HybridRAG["Hybrid RAG\n(BM25 + ChromaDB Vector RRF)"]
        VerifyEngine["Self-Verification Engine\n(Claim Extraction & Evidence Auditing)"]
    end

    subgraph Providers ["AI Providers & Data Stores"]
        Gemini["Google Gemini (SSE Streaming + Native Rest)"]
        Groq["Groq Llama 3"]
        OpenAI["OpenAI GPT-4o"]
        Ollama["Local Ollama"]
        SQLite[("Relational SQLite / Postgres")]
        Chroma[("ChromaDB Vector Store")]
    end

    UI --> Core
    Core --> Shield
    Shield --> Router
    Router --> Engines
    Engines --> Providers
    Engines --> SQLite
    Engines --> Chroma
```

---

## ✨ Key Differentiating Features

### 1. 🛡️ Privacy Shield with Ephemeral In-Memory Restoration
- **PII Redaction**: Real-time identification and redaction of **Email addresses**, **Indian Phone numbers**, **Aadhaar IDs**, **PAN card numbers**, **Credit Card numbers**, **IPv4 addresses**, and custom names.
- **In-Memory Vault**: Replaces sensitive data with cryptographically randomized tokens before transmitting prompts to external AI providers.
- **Ephemeral Unmasking**: Restores redacted content strictly in-memory within the user's secure browser session without ever storing raw PII on disk or server logs.

### 2. 🔀 Smart Question Router
- Automatically classifies incoming prompts into 9 distinct archetypes: `math`, `code`, `document_analysis`, `creative`, `casual`, `factual`, `current_events`, `planning`, and `complex_reasoning`.
- Dynamically assigns an optimal model, temperature setting, reasoning effort, and visual category badge in the user interface.

### 3. 🌲 Conversation Branching & Tree Rewind
- Users can edit any previous prompt in a conversation history to branch off an alternate timeline (`parent_id` hierarchy).
- Supports seamless switching between timeline variations without losing context or historical discussion threads.

### 4. 🏛️ Model Council Deliberation
- Dispatches complex prompts concurrently to multiple distinct LLMs (e.g., Gemini 3.5 Flash, Groq Llama 3, OpenAI).
- An AI Judge analyzes each individual perspective, cross-checks arguments, and synthesizes a balanced, consensus-driven final response with complete deliberative logs.

### 5. 🔍 Hybrid RAG (Reciprocal Rank Fusion)
- Combines semantic dense vector embeddings in ChromaDB with lexical BM25 keyword matching.
- Merges ranked lists via Reciprocal Rank Fusion ($RRF(d) = \sum \frac{1}{60 + r_i}$), resolving edge-case acronyms and exact keyword matches alongside semantic meaning.

### 6. 🤖 LangGraph-Style Multi-Agent Orchestrator
- Autonomous multi-agent pipeline streaming real-time status events:
  - **Coordinator Node**: Breaks objectives into actionable steps.
  - **Researcher Node**: Gathers facts and references.
  - **Analyst Node**: Synthesizes insights and structured summaries.
  - **Coder Node**: Generates implementations and scripts.
  - **Verifier Node**: Performs quality audit and factual verification.

### 7. ⚖️ Self-Verification Evidence Engine
- Extracts factual claims from generated responses.
- Audits each claim against retrieved document chunks and classifies status as `Supported`, `Contradicted`, or `Unverified`.
- Displays real-time status count badges (e.g., `4 supported, 0 contradicted, 1 unverified`).

### 8. 🛡️ Sandboxed Code Execution Studio
- Executes Python scripts inside an isolated local sub-process sandbox with timeout protection (10s), standard output/error capture, and execution timing metrics.

### 9. 🎓 Interactive Learning & Auto-Graded Quizzes
- Generates 4-option multiple choice questions on any topic and difficulty level.
- Provides real-time auto-grading, detailed explanations, and persistent tracking of cumulative accuracy and mastery.

### 10. 📋 Human-in-the-Loop Task Approval Queue
- AI models plan multi-step operational tasks that remain in `pending_approval` state until explicitly reviewed, approved, or rejected by human operators.

---

## 🚀 Quickstart & Setup

### Prerequisites
- Python 3.10+ (Tested on Python 3.11, 3.12, 3.14)
- Node.js 18+ & npm
- (Optional) Docker & Docker Compose

---

### Option A: Local Development Run

#### 1. Backend Setup
```bash
cd neuropilot/backend

# Create virtual environment (optional)
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux/macOS:
source .venv/bin/activate

# Install requirements
pip install -r requirements.txt

# Start FastAPI server
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
API Documentation will be live at: `http://localhost:8000/docs`

#### 2. Frontend Setup
```bash
cd neuropilot/frontend

# Install dependencies
npm install

# Start Vite dev server
npm run dev
```
Open your browser at: `http://localhost:5173`

---

### Option B: Docker Compose Deployment

```bash
cd neuropilot

# Build and start all services
docker-compose up --build
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:8000`
- API Docs: `http://localhost:8000/docs`

---

## 🧪 Automated Test Suite & Week 3 PDF RAG Pipeline

NeuroPilot includes a **26-test automated backend suite** covering JWT auth isolation, empty/corrupted/password-protected PDF validation, multi-PDF replacement & strict RAG grounding, Smart Router classification, Privacy Shield, Hybrid RAG (`ChromaDB` + `BM25` + `RRF`), Multi-Agent Graph, and Self-Verification Engine.

- **Week 3 PDF RAG Capabilities**:
  - **Backend Pipeline**: `pypdf` page-preserving extraction ([extractor.py](backend/app/ai/rag/extractor.py)), sentence-boundary overlapping chunking ([chunker.py](backend/app/ai/rag/chunker.py)), ChromaDB persistent vector store ([vector_store.py](backend/app/ai/rag/vector_store.py)), BM25 lexical scoring ([bm25.py](backend/app/ai/rag/bm25.py)), and Reciprocal Rank Fusion (`k=60`, [hybrid.py](backend/app/ai/rag/hybrid.py)).
  - **Static Browser Pipeline**: Lazy-loaded `pdfjs-dist` worker extraction, 128-dim hashed cosine vector embeddings, BM25 + RRF ranking, and extractive citations ([localRag.ts](frontend/src/lib/localRag.ts)).
  - **Chat & Knowledge UI**: Single/multi-PDF upload, document Replace & Remove controls, interactive `Retrieve` passage preview, Active PDFs strip in Chat, and `PDF-Only On` strict grounding mode (refusing unavailable outside facts cleanly).
  - **Sample PDFs & Test Report**: Sample PDFs in [neuropilot/data/](data/) (`ai_handbook_sample.pdf`, `rag_architecture_notes.pdf`) and guidance test log in [backend/tests/test_questions.md](backend/tests/test_questions.md).

Run the tests:
```bash
python -m pytest neuropilot/backend/tests -v
```

**Latest Suite Summary (`26 passed`):** Covers `test_agents_graph.py`, `test_auth_isolation.py`, `test_full_suite.py` (including `test_pdf_upload_and_retrieve_rag`, `test_pdf_error_handling_empty_corrupted_encrypted`, and `test_strict_rag_multi_doc_chat_grounding`), `test_privacy.py`, `test_rag_hybrid.py`, `test_router.py`, and `test_verifier.py`.

---

## 📋 Demonstration Script (Feature Walkthrough)

1. **Authentication**: Register or log in to generate an isolated JWT profile. All data (chats, files, memories, quizzes) is strictly partitioned by `user_id`.
2. **Dashboard**: Observe real-time statistics: active models, total sessions, token usage, and cumulative cost formatted in INR (₹).
3. **Chat & Smart Router**:
   - Send: `"Write a Python script to calculate Fibonacci"` -> Notice the `code` badge and auto-selected low temperature.
   - Send: `"What is 42 * 987?"` -> Notice the `math` badge and selected reasoning model.
4. **Conversation Branching**: Click the `Branch` icon on any user message in chat. Modify the prompt to explore a divergent timeline.
5. **Model Council**: Enter a multi-faceted debate topic (e.g., *"What is the best distributed database architecture for financial transactions?"*). Watch all models respond concurrently and read the Judge's synthesis.
6. **Privacy Shield**: Type a message containing an email (`john@example.com`) and Indian mobile (`+91 98765 43210`). The Privacy Shield badges will appear showing real-time token redaction.
7. **Knowledge Base (Hybrid RAG)**: Upload a document (`.txt`, `.pdf`, `.md`). Ask questions about the content; observe BM25 + Chroma reciprocal rank fusion context retrieval.
8. **Multi-Agent Workspace**: Trigger a complex research objective. Watch the step-by-step state graph execute through Coordinator -> Researcher -> Analyst -> Coder -> Verifier.
9. **Code Sandbox**: Run Python scripts with one click and see output, execution time, and error logs.
10. **Learning Center**: Generate an interactive 5-question quiz on Machine Learning, select answers, submit, and view real-time grading with instant feedback.
11. **Task Automation Queue**: Propose an automated synthesis task. Review the generated plan in the Human Approval Queue and click `Approve` to trigger execution.
12. **Settings**: Switch default AI models or toggle custom providers at any time.

---

## 📄 License
MIT License. Built for modern, transparent, and auditable enterprise AI workflows.
