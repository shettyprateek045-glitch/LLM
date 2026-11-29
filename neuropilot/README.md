# 🧠 NeuroPilot – Intelligent AI Workspace

[![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-009688.svg?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-18.3-61DAFB.svg?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.2-3178C6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-5.0-646CFF.svg?logo=vite&logoColor=white)](https://vitejs.dev)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-3.4-38B2AC.svg?logo=tailwind-css&logoColor=white)](https://tailwindcss.com)
[![Tests](https://img.shields.io/badge/Tests-20%20Passed%20(100%25)-success)](https://pytest.org)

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

## 🧪 Automated Test Suite

NeuroPilot includes a 20-test automated test suite covering authentication isolation, the Smart Router, Privacy Shield, Hybrid RAG, Multi-Agent Graph, Self-Verification Engine, and API endpoints.

Run the tests:
```bash
cd neuropilot/backend
python -m pytest tests -v
```

**Test Results:**
```text
tests/test_agents_graph.py::test_multi_agent_graph_execution PASSED      [  5%]
tests/test_auth_isolation.py::test_password_hashing PASSED               [ 10%]
tests/test_auth_isolation.py::test_user_creation_and_jwt PASSED          [ 15%]
tests/test_auth_isolation.py::test_user_data_isolation PASSED            [ 20%]
tests/test_full_suite.py::test_health_endpoint PASSED                    [ 25%]
tests/test_full_suite.py::test_models_catalog PASSED                     [ 30%]
tests/test_full_suite.py::test_chat_session_lifecycle PASSED             [ 35%]
tests/test_memory_lifecycle PASSED                                       [ 40%]
tests/test_task_automation_approval_flow PASSED                          [ 45%]
tests/test_learning_quiz_and_progress PASSED                             [ 50%]
tests/test_privacy.py::test_privacy_shield_redaction PASSED              [ 55%]
tests/test_rag_hybrid.py::test_chunking PASSED                           [ 60%]
tests/test_rag_hybrid.py::test_bm25_search PASSED                        [ 65%]
tests/test_rag_hybrid.py::test_reciprocal_rank_fusion PASSED             [ 70%]
tests/test_router.py::test_router_math PASSED                            [ 75%]
tests/test_router.py::test_router_code PASSED                            [ 80%]
tests/test_router.py::test_router_document PASSED                        [ 85%]
tests/test_router.py::test_router_current_events PASSED                  [ 90%]
tests/test_router.py::test_router_casual PASSED                          [ 95%]
tests/test_verifier.py::test_verifier_engine_with_fake_llm PASSED        [100%]

======================= 20 passed in 9.73s =======================
```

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
