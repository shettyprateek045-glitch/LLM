"""Personalized memory cards management."""

from __future__ import annotations

from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.memory import MemoryCard
from ..models.user import User
from ..schemas.memory import MemoryCreate, MemoryResponse, MemoryUpdate
from ..security import get_current_user

router = APIRouter(prefix="/memory", tags=["Memory Management"])


@router.post("/cards", response_model=MemoryResponse)
def create_memory_card(
    data: MemoryCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = MemoryCard(
        user_id=current_user.id,
        fact=data.fact.strip(),
        category=data.category or "preference",
        pinned=data.pinned,
        scope=data.scope or "global",
        source_session_id=data.source_session_id,
        is_approved=True,
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return card


@router.get("/cards", response_model=List[MemoryResponse])
def list_memory_cards(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(MemoryCard)
        .filter(MemoryCard.user_id == current_user.id)
        .order_by(MemoryCard.pinned.desc(), MemoryCard.created_at.desc())
        .all()
    )


@router.put("/cards/{card_id}", response_model=MemoryResponse)
def update_memory_card(
    card_id: int,
    data: MemoryUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = db.query(MemoryCard).filter(MemoryCard.id == card_id, MemoryCard.user_id == current_user.id).first()
    if not card:
        raise HTTPException(status_code=404, detail="Memory card not found")

    if data.fact is not None:
        card.fact = data.fact.strip()
    if data.category is not None:
        card.category = data.category
    if data.pinned is not None:
        card.pinned = data.pinned
    if data.is_approved is not None:
        card.is_approved = data.is_approved

    db.commit()
    db.refresh(card)
    return card


@router.delete("/cards/{card_id}")
def delete_memory_card(
    card_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = db.query(MemoryCard).filter(MemoryCard.id == card_id, MemoryCard.user_id == current_user.id).first()
    if not card:
        raise HTTPException(status_code=404, detail="Memory card not found")
    db.delete(card)
    db.commit()
    return {"message": "Memory card deleted"}


@router.delete("/cards")
def delete_all_memories(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(MemoryCard).filter(MemoryCard.user_id == current_user.id).delete()
    db.commit()
    return {"message": "All memories deleted"}
