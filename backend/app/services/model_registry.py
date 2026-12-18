"""Реестр моделей ПрактикУМ.

Реестр описывает кандидатов и уже интегрированные компоненты, но не является
доказательством их качества или лицензионной чистоты. Никакие веса здесь не
скачиваются и не подключаются: для каждого кандидата нужна отдельная проверка
лицензии, доступности, русского языка и оборудования.
"""

from __future__ import annotations

from app.models.schemas import ModelInfo

# Порядок: целевые кандидаты, затем SHOULD-компоненты, затем внутренний mock.
MODEL_REGISTRY: list[ModelInfo] = [
    ModelInfo(
        id="medgemma-2-26b",
        name="MedGemma 2 26B",
        vendor="Google",
        modality="text",
        role=(
            "Основное медицинское рассуждение, сложные реплики пациента, "
            "черновик разбора, работа с учебными изображениями"
        ),
        deployment="server",
        local=True,
        status="candidate",
        description_ru=(
            "Целевая крупная медицинская модель для серверного локального inference. "
            "Может использоваться для текстовых сцен и как основа для учебных изображений."
        ),
        limitations_ru=(
            "Качество на русском языке не подтверждено. Нужны RU benchmark, замер RAM/VRAM, "
            "latency и structured output. Ответы модели не являются источником медицинских фактов."
        ),
        license_note=(
            "Лицензию и условия commercial use/redistribution проверить до пилота. "
            "Веса не скачивать без проверки источника и checksum."
        ),
        source_url=None,
    ),
    ModelInfo(
        id="medgemma-2-e4b",
        name="MedGemma 2 E4B",
        vendor="Google",
        modality="text",
        role="Более лёгкие диалоги и edge/offline режим",
        deployment="edge",
        local=True,
        status="candidate",
        description_ru=(
            "Компактная медицинская модель для ноутбука/edge: подходит для лёгких "
            "пациентских реплик и офлайн-демонстраций."
        ),
        limitations_ru=(
            "Не использовать для Examiner, пока quality gate не пройден. "
            "Качество русского языка и поведение на слабом железе требуют проверки."
        ),
        license_note=(
            "Лицензию и условия распространения проверить до пилота; "
            "веса не включать в git."
        ),
        source_url=None,
    ),
    ModelInfo(
        id="radar-32b",
        name="RaDaR-32B",
        vendor="Исследовательская группа RaDaR (по данным прессы)",
        modality="text",
        role=(
            "Справочно-исследовательский контур по редким заболеваниям; "
            "НЕ автодиагноз и не источник клинического решения"
        ),
        deployment="server",
        local=True,
        status="candidate",
        description_ru=(
            "Модель 32B для редких заболеваний (заявления прессы, не подтверждено "
            "нашим тестированием): обучение заявлено на ~154 тыс. клинических случаев; "
            "в прессе заявлено сравнение с DeepSeek-R1, попадание верного диагноза в топ-5 "
            "раньше врачей и эксперимент с врачами. ТРЕБУЕТ ПРОВЕРКИ по первичным источникам."
        ),
        limitations_ru=(
            "В полном виде не помещается в профиль B (RTX 3050/4060 8 ГБ VRAM): "
            "только профиль C/сервер или сильная квантизация с отдельным замером. "
            "Не медицинское изделие и не автодиагноз; язык, качество, датасет и "
            "воспроизводимость метрик не проверены. ТРЕБУЕТ ПРОВЕРКИ."
        ),
        license_note=(
            "ТРЕБУЕТ ПРОВЕРКИ: лицензия, датасет, ссылка на веса и условия "
            "использования не подтверждены. Не скачивать и не подключать до проверки."
        ),
        source_url=None,
    ),
    ModelInfo(
        id="qwen3.5-2b-medvl",
        name="Qwen3.5-2B-MedVL",
        vendor="OpenMed",
        modality="vision",
        role="Вспомогательный VQA по учебным изображениям (второй сигнал, не источник истины)",
        deployment="edge",
        local=True,
        status="candidate",
        description_ru=(
            "Компактная медицинская vision-language модель для вспомогательных "
            "ответов по учебным изображениям. Рассматривается как второй сигнал."
        ),
        limitations_ru=(
            "Ответ всегда предварительный: только второй сигнал, не факт и не решение. "
            "Не заменяет MedGemma и преподавателя; чувствительна к формулировке вопроса."
        ),
        license_note=(
            "Статус provisional: лицензию, веса и условия использования проверить "
            "до подключения."
        ),
        source_url="https://huggingface.co/OpenMed/Qwen3.5-2B-MedVL",
    ),
    ModelInfo(
        id="qvac-visionpsy2-490m",
        name="QVAC VisionPsy2 490M",
        vendor="Tether AI Research",
        modality="vision",
        role="Вспомогательная general-purpose vision модель для устройств",
        deployment="device",
        local=True,
        status="candidate",
        description_ru=(
            "Компактная vision-модель для работы на устройстве. Кандидат для "
            "локального просмотра и описания учебных изображений."
        ),
        limitations_ru=(
            "General-purpose vision, НЕ медицинская модель. Не использовать для "
            "медицинской интерпретации как источник истины; ответы требуют проверки."
        ),
        license_note=(
            "Apache-2.0 по публичным данным; перед подключением проверить актуальные "
            "условия применения к образовательным и медицинским сценариям."
        ),
        source_url="https://huggingface.co/blog/qvac/visionpsy2-blog",
    ),
    ModelInfo(
        id="qvac-visionpsy2-850m",
        name="QVAC VisionPsy2 850M",
        vendor="Tether AI Research",
        modality="vision",
        role="Вспомогательная general-purpose vision модель для устройств (крупнее)",
        deployment="device",
        local=True,
        status="candidate",
        description_ru=(
            "Более крупный вариант vision-модели для устройств. Кандидат для "
            "локальной работы с учебными изображениями при достаточной памяти."
        ),
        limitations_ru=(
            "General-purpose vision, НЕ медицинская модель. Не использовать для "
            "медицинской интерпретации как источник истины; ответы требуют проверки."
        ),
        license_note=(
            "Apache-2.0 по публичным данным; перед подключением проверить актуальные "
            "условия применения к образовательным и медицинским сценариям."
        ),
        source_url="https://huggingface.co/blog/qvac/visionpsy2-blog",
    ),
    ModelInfo(
        id="bge-m3",
        name="BGE-M3",
        vendor="BAAI",
        modality="embedding",
        role="Эмбеддинги для RAG по учебным материалам (RU/EN)",
        deployment="cpu",
        local=True,
        status="candidate",
        description_ru=(
            "Мультиязычная embedding-модель для поиска по учебным материалам "
            "на русском и английском."
        ),
        limitations_ru=(
            "Нужен benchmark качества и скорости на корпусе колледжа; "
            "не смешивать индекс учебных материалов с доменными таблицами."
        ),
        license_note="Лицензию и условия использования проверить перед включением в RAG.",
        source_url=None,
    ),
    ModelInfo(
        id="embeddinggemma-biomed",
        name="EmbeddingGemma for Biomedicine",
        vendor="Google DeepMind",
        modality="embedding",
        role=(
            "Кандидат для локального RAG/поиска/кластеризации по разрешённым "
            "учебным материалам (НЕ диагноз и не лечение)"
        ),
        deployment="edge",
        local=True,
        status="candidate",
        description_ru=(
            "Мультимодальные биомедицинские эмбеддинги (изображения, клинический текст, "
            "EHR, литература, single-cell) в одном 768-мерном пространстве; 440M active "
            "(text+vision) / 270M text-only, контекст 8192, MRL 512/256. Заявленные "
            "авторами метрики требуют независимой проверки на русскоязычных учебных материалах."
        ),
        limitations_ru=(
            "Лицензия HAI-DEF Terms of Use (не MIT/Apache) — нужна юридическая проверка; "
            "доступ к весам на HF gated. Русский язык и качество на наших кейсах не проверены; "
            "нужен отдельный embedding-провайдер и векторный индекс. Не использовать как "
            "источник медицинских фактов; требуется замер памяти/качества."
        ),
        license_note=(
            "Health AI Developer Foundations Terms of Use: проверить условия для вуза "
            "и пилота до подключения; веса в репозиторий не включать."
        ),
        source_url="https://huggingface.co/google/embeddinggemma-biomed",
    ),
    ModelInfo(
        id="faster-whisper",
        name="faster-whisper",
        vendor="SYSTRAN",
        modality="asr",
        role="Локальное распознавание русской речи (SHOULD)",
        deployment="cpu",
        local=True,
        status="planned",
        description_ru=(
            "Локальный ASR-компонент для учебного диалога. SHOULD-функция, "
            "в текущем MVP не подключена."
        ),
        limitations_ru=(
            "Медицинские термины требуют подтверждения перед обработкой. "
            "Аудио не должно содержать реальных персональных данных."
        ),
        license_note="Проверить лицензию модели и весов Whisper перед использованием.",
        source_url=None,
    ),
    ModelInfo(
        id="silero-tts",
        name="Silero TTS",
        vendor="Silero",
        modality="tts",
        role="Озвучка виртуального пациента (SHOULD)",
        deployment="cpu",
        local=True,
        status="planned",
        description_ru=(
            "Локальный синтез речи для виртуального пациента. SHOULD-функция, "
            "в текущем MVP не подключена."
        ),
        limitations_ru=(
            "Только учебный синтетический голос; не клонировать реальные голоса "
            "и не озвучивать персональные данные."
        ),
        license_note="Проверить лицензию Silero TTS и условия commercial use.",
        source_url=None,
    ),
    ModelInfo(
        id="vision-mock",
        name="Vision Mock",
        vendor="Praktikum (internal)",
        modality="vision",
        role="Детерминированный mock VQA для разработки и тестов",
        deployment="cpu",
        local=True,
        status="integrated_mock",
        description_ru=(
            "Внутренняя заглушка, реализующая контракт VisionProvider без "
            "реального анализа изображения."
        ),
        limitations_ru=(
            "Не выполняет реальный анализ изображения; ответы шаблонные, "
            "учебные и не являются диагнозом."
        ),
        license_note="Внутренняя реализация проекта, внешние веса не используются.",
        source_url=None,
    ),
]


def list_models() -> list[ModelInfo]:
    """Вернуть копию реестра моделей для API."""
    return list(MODEL_REGISTRY)
