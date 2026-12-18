from contextlib import contextmanager
from datetime import datetime, timezone
import json
from uuid import uuid4

from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
    event,
    func,
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

from backend.config import DATABASE_DIR, DATABASE_URL


def utcnow():
    return datetime.now(timezone.utc)


def _format_dt(value):
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


Base = declarative_base()

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
    future=True,
)


if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
    bind=engine,
)


class Conversation(Base):
    """Represents a persisted DHARON AI conversation thread."""

    __tablename__ = "conversations"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    title = Column(String(200), nullable=False, default="New Chat")
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    messages = relationship(
        "Message",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="Message.id.asc()",
    )


class Message(Base):
    """Represents a single user or assistant message in a conversation."""

    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    conversation_id = Column(
        String(36),
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role = Column(String(20), nullable=False)
    content = Column(Text, nullable=False, default="")
    message_type = Column(String(30), nullable=False, default="text")
    image_url = Column(String(500), nullable=True)
    attachments_json = Column(Text, nullable=True)
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    conversation = relationship("Conversation", back_populates="messages")


def init_db():
    """Initialize database directory and create tables without dropping existing data."""
    DATABASE_DIR.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)


@contextmanager
def get_db():
    """Provide a transactional SQLAlchemy session scope."""
    session = SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def _safe_json_loads(raw, default):
    if not raw:
        return default
    try:
        return json.loads(raw)
    except (ValueError, TypeError):
        return default


def _serialize_message(msg):
    return {
        "id": msg.id,
        "conversation_id": msg.conversation_id,
        "role": msg.role,
        "content": msg.content,
        "message_type": msg.message_type,
        "image_url": msg.image_url,
        "attachments": _safe_json_loads(msg.attachments_json, []),
        "metadata": _safe_json_loads(msg.metadata_json, {}),
        "created_at": _format_dt(msg.created_at),
    }


def _derive_title(text, fallback="New Chat"):
    cleaned = " ".join((text or "").strip().split())
    if not cleaned:
        return fallback
    if len(cleaned) <= 56:
        return cleaned
    return cleaned[:53].rstrip() + "..."


def create_conversation(title="New Chat", metadata=None):
    """Create and persist a new conversation."""
    with get_db() as db:
        conv = Conversation(
            id=str(uuid4()),
            title=(title or "New Chat").strip()[:200] or "New Chat",
            metadata_json=json.dumps(metadata) if metadata else None,
        )
        db.add(conv)
        db.flush()
        return {
            "id": conv.id,
            "title": conv.title,
            "metadata": metadata or {},
            "created_at": _format_dt(conv.created_at),
            "updated_at": _format_dt(conv.updated_at),
            "message_count": 0,
            "preview": "",
        }


def list_conversations(limit=50):
    """Return recent conversations ordered by most recently updated."""
    with get_db() as db:
        rows = (
            db.query(Conversation)
            .order_by(Conversation.updated_at.desc(), Conversation.created_at.desc())
            .limit(limit)
            .all()
        )
        result = []
        for conv in rows:
            msg_count = (
                db.query(func.count(Message.id))
                .filter(Message.conversation_id == conv.id)
                .scalar()
                or 0
            )
            last_msg = (
                db.query(Message)
                .filter(Message.conversation_id == conv.id)
                .order_by(Message.id.desc())
                .first()
            )
            preview = ""
            if last_msg and last_msg.content:
                preview = " ".join(last_msg.content.split())[:80]
            result.append({
                "id": conv.id,
                "title": conv.title,
                "metadata": _safe_json_loads(conv.metadata_json, {}),
                "created_at": _format_dt(conv.created_at),
                "updated_at": _format_dt(conv.updated_at),
                "message_count": msg_count,
                "preview": preview,
            })
        return result


def get_conversation(conversation_id):
    """Return a conversation with all of its messages, or None if missing."""
    if not conversation_id:
        return None
    with get_db() as db:
        conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
        if not conv:
            return None
        return {
            "id": conv.id,
            "title": conv.title,
            "metadata": _safe_json_loads(conv.metadata_json, {}),
            "created_at": _format_dt(conv.created_at),
            "updated_at": _format_dt(conv.updated_at),
            "messages": [_serialize_message(m) for m in conv.messages],
        }


def ensure_conversation(conversation_id=None, title="New Chat"):
    """Fetch an existing conversation ID or create a new conversation if omitted/missing."""
    if conversation_id:
        with get_db() as db:
            existing = db.query(Conversation).filter(Conversation.id == conversation_id).first()
            if existing:
                return existing.id
    created = create_conversation(title=title)
    return created["id"]


def update_conversation_title(conversation_id, title):
    """Rename a conversation safely."""
    clean_title = " ".join((title or "").strip().split())[:200]
    if not clean_title:
        raise ValueError("Conversation title cannot be empty.")
    with get_db() as db:
        conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
        if not conv:
            return None
        conv.title = clean_title
        conv.updated_at = utcnow()
        db.flush()
        return {
            "id": conv.id,
            "title": conv.title,
            "updated_at": _format_dt(conv.updated_at),
        }


def delete_conversation(conversation_id):
    """Delete a conversation and cascade-delete its messages."""
    with get_db() as db:
        conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
        if not conv:
            return False
        db.delete(conv)
        return True


def add_message(
    conversation_id,
    role,
    content,
    message_type="text",
    image_url=None,
    attachments=None,
    metadata=None,
):
    """Persist a message inside a conversation and refresh conversation metadata."""
    with get_db() as db:
        conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
        if not conv:
            conv = Conversation(id=conversation_id, title="New Chat")
            db.add(conv)
            db.flush()

        msg = Message(
            conversation_id=conv.id,
            role=role,
            content=content or "",
            message_type=message_type or "text",
            image_url=image_url,
            attachments_json=json.dumps(attachments) if attachments else None,
            metadata_json=json.dumps(metadata) if metadata else None,
        )
        db.add(msg)

        if conv.title == "New Chat" and role == "user":
            title_source = content
            if not title_source and attachments:
                first_name = attachments[0].get("name") if isinstance(attachments[0], dict) else str(attachments[0])
                title_source = f"File: {first_name}"
            conv.title = _derive_title(title_source, fallback="New Chat")

        conv.updated_at = utcnow()
        db.flush()
        return _serialize_message(msg)


def get_recent_history(conversation_id, limit=16):
    """Return the latest conversation turns as simple role/content dictionaries."""
    if not conversation_id:
        return []
    with get_db() as db:
        rows = (
            db.query(Message)
            .filter(Message.conversation_id == conversation_id)
            .order_by(Message.id.desc())
            .limit(limit)
            .all()
        )
        rows.reverse()
        history = []
        for row in rows:
            if row.role not in ("user", "assistant"):
                continue
            text = (row.content or "").strip()
            if not text and row.image_url:
                text = "[Generated or analyzed an image]"
            if text:
                history.append({"role": row.role, "content": text})
        return history
