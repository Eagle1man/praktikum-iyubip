from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app.config import Settings, get_settings
from app.models.schemas import VisionResult
from app.providers.vision_factory import get_vision_provider

router = APIRouter()

MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})
MAX_QUESTION_LENGTH = 500
VISION_DISCLAIMER = "Предварительный ответ ИИ. Требует проверки специалистом."


@router.post("/vision/analyze", response_model=VisionResult)
async def analyze_image(
    file: Annotated[UploadFile, File(description="Учебное изображение")],
    question: Annotated[str, Form(description="Вопрос по изображению")],
    settings: Annotated[Settings, Depends(get_settings)],
) -> VisionResult:
    """Предварительный VQA-анализ учебного изображения.

    Изображение читается в память и не сохраняется на диск. Ответ всегда
    помечен как предварительный и требует проверки специалистом.
    """
    provider = get_vision_provider(settings)

    mime_type = (file.content_type or "").lower()
    if mime_type not in ALLOWED_IMAGE_TYPES:
        allowed = ", ".join(sorted(ALLOWED_IMAGE_TYPES))
        raise HTTPException(
            status_code=415,
            detail=f"Неподдерживаемый тип файла {mime_type or 'unknown'!r}. Допустимо: {allowed}.",
        )

    cleaned_question = question.strip()
    if not cleaned_question:
        raise HTTPException(status_code=422, detail="Вопрос не должен быть пустым")
    if len(cleaned_question) > MAX_QUESTION_LENGTH:
        raise HTTPException(
            status_code=422,
            detail=f"Вопрос слишком длинный (максимум {MAX_QUESTION_LENGTH} символов)",
        )

    # Читаем на один байт больше лимита, чтобы отличить «ровно 5 MB» от превышения.
    content = await file.read(MAX_IMAGE_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="Файл изображения пуст")
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Размер изображения превышает {MAX_IMAGE_BYTES} байт",
        )

    answer = provider.answer_about_image(
        image=content,
        mime_type=mime_type,
        question=cleaned_question,
        context={"source": "vision_api"},
    )
    return VisionResult(
        provider=provider.name,
        model=answer.model,
        answer=answer.answer,
        limitations=answer.limitations,
        disclaimer=VISION_DISCLAIMER,
    )
