from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.models.messaging import Message
from app.models.user import User
from app.realtime.ws_manager import ws_manager
from app.schemas.common import MessageResponse, PaginatedResponse
from app.schemas.messaging import (
    ConversationOut,
    CreateDirectConversationRequest,
    CreateGroupConversationRequest,
    EditMessageRequest,
    ForwardMessageRequest,
    MarkReadRequest,
    MessageOut,
    PinMuteRequest,
    SendMessageRequest,
    ToggleReactionRequest,
    TranslateMessageRequest,
    TranslateMessageResponse,
)
from app.services import messaging_service, translation_service

router = APIRouter(prefix="/conversations", tags=["Private Messaging"])


@router.get("", response_model=PaginatedResponse[ConversationOut])
async def list_conversations(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[ConversationOut]:
    """List the authenticated user's private 1:1 and group conversations."""
    items, total = await messaging_service.list_conversations_detailed(
        db, current_user, limit=limit, offset=offset
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("/direct", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
async def create_or_get_direct(
    payload: CreateDirectConversationRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    """Create or resume a private 1:1 conversation."""
    return await messaging_service.create_or_get_direct_conversation(
        db, current_user, payload.peer_user_id
    )


@router.post("/group", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
async def create_private_group(
    payload: CreateGroupConversationRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    """Create an exclusively private invited group chat."""
    return await messaging_service.create_private_group_conversation(
        db, current_user, payload.title, payload.member_ids
    )


@router.get("/{conversation_id}", response_model=ConversationOut)
async def get_conversation(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    """Fetch conversation metadata and member states."""
    return await messaging_service.get_conversation_detail(db, current_user, conversation_id)


@router.patch("/{conversation_id}/pin", response_model=ConversationOut)
async def pin_conversation(
    conversation_id: uuid.UUID,
    payload: PinMuteRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    """Pin or unpin a private conversation."""
    return await messaging_service.set_conversation_pin(
        db, current_user, conversation_id, payload.enabled
    )


@router.patch("/{conversation_id}/mute", response_model=ConversationOut)
async def mute_conversation(
    conversation_id: uuid.UUID,
    payload: PinMuteRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationOut:
    """Mute or unmute notifications for a private conversation."""
    return await messaging_service.set_conversation_mute(
        db, current_user, conversation_id, payload.enabled
    )


@router.get("/{conversation_id}/messages", response_model=PaginatedResponse[MessageOut])
async def get_messages(
    conversation_id: uuid.UUID,
    limit: int = Query(default=40, ge=1, le=100),
    before_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[MessageOut]:
    """Fetch paginated messages with separate original and translated content."""
    items, total = await messaging_service.list_messages(
        db, current_user, conversation_id, limit=limit, before_id=before_id
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=0)


@router.get("/{conversation_id}/messages/search", response_model=list[MessageOut])
async def search_conversation_messages(
    conversation_id: uuid.UUID,
    q: str = Query(min_length=1, max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MessageOut]:
    """Search original and translated message text inside a private conversation."""
    return await messaging_service.search_messages(
        db, current_user, conversation_id, q, limit=limit
    )


@router.post(
    "/{conversation_id}/messages",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("send_message", 60, 60))],
)
async def send_message(
    conversation_id: uuid.UUID,
    payload: SendMessageRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    """Send a text message with optional reply and automatic recipient translation."""
    return await messaging_service.send_text_message(
        db,
        current_user,
        conversation_id,
        original_text=payload.original_text,
        reply_to_id=payload.reply_to_id,
        client_message_id=payload.client_message_id,
    )


@router.post(
    "/{conversation_id}/attachments",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("upload_attachment", 20, 60))],
)
async def upload_attachment_message(
    conversation_id: uuid.UUID,
    attachment_type: str = Form(...),
    caption: str | None = Form(default=None),
    duration_ms: int | None = Form(default=None),
    reply_to_id: uuid.UUID | None = Form(default=None),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    """Upload an image, video, voice note, or document attachment to a conversation."""
    return await messaging_service.send_attachment_message(
        db,
        current_user,
        conversation_id,
        attachment_type=attachment_type,
        file=file,
        caption=caption,
        duration_ms=duration_ms,
        reply_to_id=reply_to_id,
    )


@router.patch("/{conversation_id}/messages/{message_id}", response_model=MessageOut)
async def edit_message(
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    payload: EditMessageRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    """Edit the sender's own text message."""
    return await messaging_service.edit_message(
        db, current_user, conversation_id, message_id, payload.original_text
    )


@router.delete("/{conversation_id}/messages/{message_id}", response_model=MessageOut)
async def delete_message(
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    """Soft-delete the sender's own message."""
    return await messaging_service.delete_message(db, current_user, conversation_id, message_id)


@router.post(
    "/{conversation_id}/messages/{message_id}/forward",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
)
async def forward_message(
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    payload: ForwardMessageRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    """Forward a message to another private conversation."""
    return await messaging_service.forward_message(
        db, current_user, conversation_id, message_id, payload.target_conversation_id
    )


@router.post("/{conversation_id}/messages/{message_id}/reactions", response_model=MessageOut)
async def react_to_message(
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    payload: ToggleReactionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    """Toggle an emoji reaction on a message."""
    return await messaging_service.toggle_reaction(
        db, current_user, conversation_id, message_id, payload.emoji
    )


@router.post(
    "/{conversation_id}/messages/{message_id}/translate",
    response_model=TranslateMessageResponse,
    dependencies=[Depends(rate_limit("translate_message", 40, 60))],
)
async def translate_message(
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    payload: TranslateMessageRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TranslateMessageResponse:
    """Translate a message on demand using real AI inference without altering original_text."""
    await messaging_service._require_membership(db, conversation_id, current_user.id)
    msg = (
        await db.execute(
            select(Message).where(
                Message.id == message_id,
                Message.conversation_id == conversation_id,
                Message.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if msg is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")

    status_label, translation, error_detail = await translation_service.translate_and_persist_message(
        db,
        message=msg,
        target_language=payload.target_language,
        source_language=payload.source_language,
    )
    if translation is not None:
        await ws_manager.send_to_user(
            current_user.id,
            {
                "type": "message.translated",
                "conversation_id": str(conversation_id),
                "message_id": str(message_id),
                "translation": translation.model_dump(mode="json"),
            },
        )
    return TranslateMessageResponse(
        message_id=message_id,
        status=status_label,  # type: ignore[arg-type]
        translation=translation,
        error_detail=error_detail,
    )


@router.post("/{conversation_id}/read", response_model=MessageResponse)
async def mark_read(
    conversation_id: uuid.UUID,
    payload: MarkReadRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Mark messages as read and notify conversation peers if read receipts are enabled."""
    await messaging_service.mark_conversation_read(
        db, current_user, conversation_id, payload.last_read_message_id
    )
    return MessageResponse(message="Conversation marked as read.")
