# 🤖 GenAI Assistant — a production-style LLM application

A real-world AI assistant built for **Week 1: Generative AI & LLM Application Development**, extended well beyond a basic chatbot:
chat with your documents, let the model use tools, keep long-term memory, and integrate it into other apps through a REST API.

![screenshot](docs/screenshot.png)

## ✨ Features

| Area | What it does |
|---|---|
| **LLM integration** | One client for **Groq, Gemini, OpenAI or local Ollama** (all OpenAI-compatible). Streaming replies, automatic retries on rate limits/timeouts, readable error messages. |
| **Chat interface** | Streamlit web app: multiple chats in a sidebar, auto-titles, rename/delete, example prompts, Markdown export. |
| **Conversation history** | Every chat is saved in **SQLite** and survives restarts. Recent messages are sent verbatim; older ones are **summarised into long-term memory** so long chats stay within the context window and cost. |
| **Chat with documents (RAG)** | Upload **PDF, DOCX, TXT, MD, CSV, code**. Text is chunked and ranked with **BM25** (no embedding API or GPU needed). Answers cite passages as `[S1]` with file and page. |
| **Tools / function calling** | `calculator` (safe AST evaluator), `current_datetime`, `web_search` (DuckDuckGo), `fetch_url` (reads a web page, blocks private/internal addresses), `search_documents`. Tool steps are shown in the UI. |
| **Prompt engineering** | 6 personas (General, Document Analyst, Coding Assistant, Study Tutor, Career Coach, Writing Assistant) + **Custom** system prompt per chat; shared base rules (accuracy, clarification, tool policy, citing sources). |
| **REST API** | FastAPI with sessions, document upload, chat (JSON or **streaming SSE**), export. Optional `X-API-Key` auth. Interactive docs at `/docs`. |
| **Engineering** | 30 pytest tests (fake LLM, no API key needed), Dockerfile + docker-compose, GitHub Actions CI, `.env` config. |

## 🏗️ Architecture

```
            ┌──────────────┐     ┌──────────────┐
  Browser ─►│  app.py (UI) │     │ api.py (REST)│◄─ Mobile / web / bots
            └──────┬───────┘     └──────┬───────┘
                   └──────────┬─────────┘
                    core/assistant.py  ── builds context, runs tool loop, saves turns
           ┌────────────┬─────┴──────┬───────────────┐
      core/llm.py   core/rag.py   core/tools.py   core/storage.py
   (Groq/Gemini/   (extract,     (calculator,    (SQLite: sessions,
    OpenAI/Ollama)  chunk, BM25)  web, docs…)     messages, docs)
```

**How one message is answered**

1. Load the session and its history from SQLite.
2. Retrieve the top passages from the chat's documents (BM25).
3. Build the prompt: persona + rules + long-term summary + retrieved passages + recent messages + new message.
4. Stream the model's reply. If it calls tools, run them, feed the results back and continue (max 4 rounds).
5. Save the turn (with sources and tool calls). If history is long, fold older messages into the summary.

## 🚀 Quick start

```bash
python -m venv venv
venv\Scripts\activate            # Windows   (Mac/Linux: source venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env           # Mac/Linux: cp .env.example .env
```

Put a **free** key in `.env`: Groq → https://console.groq.com/keys or Gemini → https://aistudio.google.com/apikey, and set `LLM_PROVIDER` to match.

```bash
streamlit run app.py                    # Web app  → http://localhost:8501
uvicorn api:app --reload --port 8000    # REST API → http://localhost:8000/docs
pytest                                  # Run the test suite
```

**Docker:** `docker compose up --build` (web on 8501, API on 8000, data kept in `./data`).

**Fully offline:** install [Ollama](https://ollama.com), run `ollama pull llama3.2`, set `LLM_PROVIDER=ollama`.

## 🔌 API examples

```bash
# create a chat
curl -X POST localhost:8000/sessions -H "Content-Type: application/json" -d '{"persona":"Document Analyst"}'
# upload a document
curl -X POST localhost:8000/sessions/<id>/documents -F "file=@policy.pdf"
# ask a question
curl -X POST localhost:8000/sessions/<id>/chat -H "Content-Type: application/json" \
     -d '{"message":"What is the leave policy?"}'
# streaming (Server-Sent Events)
curl -N -X POST localhost:8000/sessions/<id>/chat -H "Content-Type: application/json" \
     -d '{"message":"Summarise it","stream":true}'
```

## 🧪 Demo script (for evaluation)

1. **Memory:** "My name is Prateek and I'm learning GenAI." → later: "What's my name and what am I learning?"
2. **Tools:** "Calculate the EMI for a ₹5,00,000 loan at 9% for 5 years." (watch the calculator run)
3. **Real-time info:** "What's today's date?" / "Search the web for the latest news on small language models."
4. **Documents:** upload a PDF (syllabus, policy, research paper) → "Summarise this in 5 bullets", "What does it say about X?" (see `[S1]` citations and the Sources panel)
5. **Personas:** switch to *Coding Assistant* → "Write a function to validate an email address", or *Custom* → "You are a strict technical interviewer".
6. **Persistence:** restart the app — your chats are still there. Export one as Markdown.

## 🧠 Concepts demonstrated

- **Chat Completions API** — `system` / `user` / `assistant` / `tool` roles; temperature; max tokens; streaming.
- **Prompt engineering** — persona + rules + context injection; grounding answers in sources and citing them.
- **Memory** — LLMs are stateless; history is resent each turn. A sliding window plus summarisation keeps long chats affordable.
- **RAG** — retrieve relevant chunks, then generate; reduces hallucination on private data.
- **Function calling / agents** — the model chooses tools; the app runs them safely and loops, with a round limit.
- **Production concerns** — retries, error handling, input limits, SSRF protection, safe evaluation, auth, tests, containers, CI.

## 📁 Project structure

```
app.py                Streamlit web app
api.py                FastAPI REST API
core/
  config.py           providers, settings, env vars
  llm.py              LLM client (streaming, tool-call assembly, retries, errors)
  prompts.py          personas and prompt templates
  assistant.py        orchestration: context, RAG, tool loop, memory
  rag.py              document extraction, chunking, BM25 search
  tools.py            calculator, datetime, web search, fetch URL, doc search
  storage.py          SQLite persistence + Markdown export
tests/                30 pytest tests (fake LLM — no key needed)
Dockerfile, docker-compose.yml, .github/workflows/tests.yml
```

## 🛣️ Possible next steps

Vector embeddings (hybrid BM25 + semantic search) · user login · voice input/output · OCR for scanned PDFs · usage/cost dashboard · WhatsApp or Telegram bot on top of the API.
