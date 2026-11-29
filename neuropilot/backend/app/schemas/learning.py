"""Learning assistant schemas."""

from __future__ import annotations

import datetime
from typing import List, Dict, Any, Optional
from pydantic import BaseModel


class QuizQuestion(BaseModel):
    id: int
    question: str
    options: List[str]
    correct_option_index: int
    explanation: str
    topic: str
    difficulty: str


class QuizGenerateRequest(BaseModel):
    topic: str
    num_questions: int = 5
    difficulty: str = "intermediate"
    use_documents: bool = False


class QuizSubmission(BaseModel):
    topic: str
    difficulty: str
    answers: Dict[int, int]  # question_id -> selected_option_index
    questions: List[QuizQuestion]


class QuizResultResponse(BaseModel):
    id: int
    topic: str
    difficulty: str
    score: int
    total_questions: int
    percentage: float
    weak_areas: List[str]
    revision_plan: List[Dict[str, Any]]
    created_at: datetime.datetime

    class Config:
        from_attributes = True
