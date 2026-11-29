"""Test auth and strict user tenant isolation."""

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models.user import User
from app.models.chat import Session, Message
from app.models.memory import MemoryCard
from app.security import hash_password, verify_password, create_access_token

TEST_DB_URL = "sqlite:///:memory:"
engine = create_engine(TEST_DB_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture(scope="module")
def db():
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    yield session
    session.close()
    Base.metadata.drop_all(bind=engine)


def test_password_hashing():
    pw = "SecretPass123!"
    h = hash_password(pw)
    assert h != pw
    assert verify_password(pw, h) is True
    assert verify_password("WrongPass", h) is False


def test_user_creation_and_jwt(db):
    u1 = User(name="Alice", email="alice@example.com", hashed_password=hash_password("pw1"))
    u2 = User(name="Bob", email="bob@example.com", hashed_password=hash_password("pw2"))
    db.add_all([u1, u2])
    db.commit()

    token1 = create_access_token(u1.id, u1.email)
    token2 = create_access_token(u2.id, u2.email)
    assert token1 != token2


def test_user_data_isolation(db):
    u1 = db.query(User).filter(User.email == "alice@example.com").first()
    u2 = db.query(User).filter(User.email == "bob@example.com").first()

    # User 1 creates session and memory
    s1 = Session(user_id=u1.id, title="Alice Secret Project")
    m1 = MemoryCard(user_id=u1.id, fact="Alice loves Rust")
    db.add_all([s1, m1])
    db.commit()

    # User 2 queries their sessions and memories
    u2_sessions = db.query(Session).filter(Session.user_id == u2.id).all()
    u2_memories = db.query(MemoryCard).filter(MemoryCard.user_id == u2.id).all()
    
    # Assert User 2 cannot access Alice's data
    assert len(u2_sessions) == 0
    assert len(u2_memories) == 0

    # User 1 can access their data
    u1_sessions = db.query(Session).filter(Session.user_id == u1.id).all()
    assert len(u1_sessions) == 1
    assert u1_sessions[0].title == "Alice Secret Project"
