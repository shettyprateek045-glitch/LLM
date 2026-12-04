"""Model Council: concurrent multi-model deliberation and consensus judge."""

from __future__ import annotations

import concurrent.futures
from typing import List, Dict, Any
from ..config import settings
from .llm import LLMClient


JUDGE_SYSTEM = """You are the Supreme Judge of the AI Model Council.
Several distinct AI models answered the same user query.
Your objective is to:
1. Identify key points of AGREEMENT across all models.
2. Identify any DISAGREEMENTS, divergent suggestions, or contrasting views.
3. Formulate the COMBINED CONSENSUS ANSWER that takes the best aspects of each model's response while correcting any flaws.

Format clearly with markdown headers:
### 🤝 Points of Agreement
...
### ⚖️ Notable Disagreements or Nuances
...
### 🏆 Combined Consensus Answer
...
"""


class ModelCouncil:
    def __init__(self, models: List[str] | None = None) -> None:
        if models:
            self.models = models
        else:
            selected = ["gemini-3.5-flash"]
            selected.append("llama-3.3-70b-versatile" if settings.GROQ_API_KEY else "gemini-3.1-flash-lite")
            selected.append("gpt-4o-mini" if settings.OPENAI_API_KEY else "gemini-3.1-flash-lite-preview")
            self.models = selected

    def deliberate(self, prompt: str) -> Dict[str, Any]:
        """Query multiple models concurrently, handle failures gracefully, and synthesize consensus."""
        results: Dict[str, str] = {}

        def fetch_model_answer(model_name: str) -> tuple[str, str]:
            try:
                client = LLMClient(model=model_name)
                # Check if provider has key (skip if missing)
                if client.api_key == "none" or not client.api_key:
                    return model_name, "[Skipped: API key not configured for provider]"
                ans = client.complete([{"role": "user", "content": prompt}], temperature=0.4, max_tokens=600)
                return model_name, ans
            except Exception as e:
                return model_name, f"[Model failed: {type(e).__name__}: {str(e)[:150]}]"

        # Concurrently fetch replies
        with concurrent.futures.ThreadPoolExecutor(max_workers=len(self.models)) as executor:
            future_to_model = {executor.submit(fetch_model_answer, m): m for m in self.models}
            for future in concurrent.futures.as_completed(future_to_model):
                m_name, text = future.result()
                results[m_name] = text

        # Synthesis Judge Step using default working client
        judge_client = LLMClient()
        council_brief = "\n\n".join(f"=== Model: {m} ===\n{text}" for m, text in results.items())
        
        judge_prompt = [
            {"role": "system", "content": JUDGE_SYSTEM},
            {"role": "user", "content": f"User Prompt: {prompt}\n\nModel Responses:\n{council_brief}"}
        ]
        try:
            synthesis = judge_client.complete(judge_prompt, temperature=0.3, max_tokens=900)
        except Exception:
            synthesis = "Consensus synthesis unavailable. Please review individual model replies."

        return {
            "prompt": prompt,
            "models_queried": self.models,
            "individual_responses": results,
            "synthesis": synthesis,
        }
