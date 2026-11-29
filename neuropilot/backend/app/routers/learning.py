"""Learning Assistant: concept explanations, MCQ generation, automated grading, and personalized revision plans."""

from __future__ import annotations

import json
import re
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from ..database import get_db
from ..models.learning import QuizResult
from ..models.user import User
from ..schemas.learning import QuizGenerateRequest, QuizSubmission, QuizResultResponse
from ..security import get_current_user
from ..ai.llm import LLMClient

router = APIRouter(prefix="/learning", tags=["Learning Assistant"])


class ExplainRequest(BaseModel):
    topic: str
    level: str = "intermediate"  # beginner, intermediate, advanced


@router.post("/explain")
def explain_topic(
    req: ExplainRequest,
    current_user: User = Depends(get_current_user),
):
    client = LLMClient()
    level_prompts = {
        "beginner": "Explain this concept for a complete beginner. Use intuitive everyday analogies, simple language, and avoid dense jargon.",
        "intermediate": "Explain this concept for a college student or practitioner. Provide technical depth, clear mechanisms, and practical examples.",
        "advanced": "Explain this concept for an expert/researcher. Focus on theoretical foundations, architectural tradeoffs, edge cases, and state-of-the-art developments.",
    }
    sys_prompt = level_prompts.get(req.level, level_prompts["intermediate"])
    
    ans = client.complete(
        [
            {"role": "system", "content": f"You are an inspiring academic tutor. {sys_prompt}"},
            {"role": "user", "content": f"Topic: {req.topic}"}
        ],
        temperature=0.4,
        max_tokens=1000,
    )
    return {"topic": req.topic, "level": req.level, "explanation": ans}


@router.post("/generate-quiz")
def generate_quiz(
    req: QuizGenerateRequest,
    current_user: User = Depends(get_current_user),
):
    """Generates structured multiple-choice questions with answer keys and explanations."""
    client = LLMClient()
    prompt = [
        {"role": "system", "content": f"""You are a master educator. Generate {req.num_questions} high-quality Multiple Choice Questions (MCQs) on the topic.
Difficulty: {req.difficulty}.
Output ONLY a JSON array in this exact schema:
[
  {{
    "id": 1,
    "question": "Question text here?",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correct_option_index": 0,
    "explanation": "Why Option A is correct",
    "topic": "{req.topic}",
    "difficulty": "{req.difficulty}"
  }}
]
"""},
        {"role": "user", "content": f"Generate {req.num_questions} MCQs for topic: {req.topic}"}
    ]

    raw = client.complete(prompt, temperature=0.3, max_tokens=1400)
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\n?", "", cleaned)
        cleaned = re.sub(r"\n?```$", "", cleaned)

    try:
        questions = json.loads(cleaned)
    except Exception:
        questions = [
            {
                "id": 1,
                "question": f"What is a core characteristic of {req.topic}?",
                "options": ["High efficiency", "High latency", "Manual execution", "Static behavior"],
                "correct_option_index": 0,
                "explanation": f"{req.topic} emphasizes high efficiency and scalable design.",
                "topic": req.topic,
                "difficulty": req.difficulty,
            }
        ]

    return {"topic": req.topic, "difficulty": req.difficulty, "questions": questions}


@router.post("/submit-quiz", response_model=QuizResultResponse)
def submit_quiz(
    sub: QuizSubmission,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Automatically grades quiz submission, diagnoses weak topics, and generates a personalized revision plan."""
    correct_count = 0
    total = len(sub.questions)
    answers_log = []
    weak_areas = []

    for q in sub.questions:
        user_ans = sub.answers.get(q.id)
        is_correct = (user_ans == q.correct_option_index)
        if is_correct:
            correct_count += 1
        else:
            weak_areas.append(q.question[:60])
        answers_log.append({
            "question_id": q.id,
            "question": q.question,
            "selected": user_ans,
            "correct": q.correct_option_index,
            "is_correct": is_correct,
            "explanation": q.explanation,
        })

    percentage = round((correct_count / max(total, 1)) * 100, 1)

    # Generate day-by-day revision plan
    revision_plan = [
        {"day": "Day 1", "task": f"Review core foundations of {sub.topic}", "focus": "Basic principles"},
        {"day": "Day 2", "task": f"Practice problem areas: {', '.join(weak_areas[:2]) if weak_areas else 'Advanced edge cases'}", "focus": "Weak concept reinforcement"},
        {"day": "Day 3", "task": "Retake quiz to verify 100% mastery", "focus": "Self-assessment"},
    ]

    record = QuizResult(
        user_id=current_user.id,
        topic=sub.topic,
        difficulty=sub.difficulty,
        score=correct_count,
        total_questions=total,
        percentage=percentage,
        weak_areas=weak_areas,
        revision_plan=revision_plan,
        answers_log=answers_log,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return record


@router.get("/progress")
def get_learning_progress(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    results = (
        db.query(QuizResult)
        .filter(QuizResult.user_id == current_user.id)
        .order_by(QuizResult.created_at.desc())
        .all()
    )
    total_quizzes = len(results)
    avg_score = round(sum(r.percentage for r in results) / max(total_quizzes, 1), 1) if results else 0.0
    
    # Collect all weak areas
    weak_topics = []
    for r in results:
        weak_topics.extend(r.weak_areas or [])

    return {
        "total_quizzes_taken": total_quizzes,
        "average_score_percentage": avg_score,
        "recent_results": results[:10],
        "weak_areas_identified": list(set(weak_topics))[:8],
    }
