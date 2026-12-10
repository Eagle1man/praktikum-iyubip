from __future__ import annotations

from app.models.schemas import ChatMessage


class MockLLMProvider:
    """Детерминированный mock-провайдер для работы без моделей и сети.

    Ответы строятся по роли из context["role"] и простым правилам,
    чтобы тесты и демо были воспроизводимыми.
    """

    @property
    def name(self) -> str:
        return "mock"

    def generate(self, messages: list[ChatMessage], context: dict[str, object]) -> str:
        role = str(context.get("role", "patient"))
        case_title = str(context.get("case_title", "учебный кейс"))
        last_user = self._last_user_message(messages)
        lower = last_user.lower()

        if role == "patient":
            return self._patient_reply(lower, case_title)
        if role == "tutor":
            return self._tutor_reply(lower, context)
        if role == "examiner":
            return self._examiner_reply(context)
        return "Режим mock: роль не распознана, уточните контекст сцены."

    @staticmethod
    def _last_user_message(messages: list[ChatMessage]) -> str:
        for message in reversed(messages):
            if message.role == "student":
                return message.content
        return ""

    def _patient_reply(self, lower: str, case_title: str) -> str:
        if any(token in lower for token in ("жалоб", "беспокоит", "что случилось", "что у вас")):
            return (
                "У меня давящая боль за грудиной, началась около получаса назад, "
                "когда я поднималась по лестнице. Немного отдает в левую руку. "
                "Мне тревожно и не хватает воздуха."
            )
        if any(token in lower for token in ("боль", "где болит", "характер")):
            return "Боль давящая, сильная, примерно 7 из 10. За грудиной, отдает в левую руку."
        if any(token in lower for token in ("сколько", "когда", "давно", "начал")):
            return "Началось около 30 минут назад, на фоне физической нагрузки."
        if any(token in lower for token in ("одышк", "дыш", "воздух")):
            return "Да, стало труднее дышать, особенно когда боль усилилась."
        if any(token in lower for token in ("тошнот", "рвот", "пот")):
            return "Есть лёгкая тошнота и холодный пот."
        if any(token in lower for token in ("аллерг", "лекарств")):
            return (
                "Аллергию на лекарства отрицаю. "
                "Обычно принимаю эналаприл, но сегодня утром не пила."
            )
        if any(token in lower for token in ("хроничес", "заболев", "анамнез", "давлен")):
            return (
                "У меня гипертоническая болезнь, давление иногда поднимается. "
                "Сахарного диабета нет."
            )
        if any(token in lower for token in ("помощ", "что делать")):
            return "Мне очень плохо, пожалуйста, помогите. Боль не проходит."
        return (
            f"(Пациент, кейс: {case_title}) Я вас слышу. Мне тяжело говорить, "
            "боль за грудиной сохраняется."
        )

    def _tutor_reply(self, lower: str, context: dict[str, object]) -> str:
        red_flags = context.get("red_flags", [])
        if any(token in lower for token in ("подсказ", "помоги", "что дальше", "не знаю")):
            return (
                "Подсказка: при боли в груди сначала оцените ABC, витальные показатели "
                "и признаки жизнеугрожаемого состояния. Не забудьте про ЭКГ и вызов врача."
            )
        if isinstance(red_flags, list) and red_flags:
            flags = ", ".join(str(flag) for flag in red_flags[:2])
            return (
                "Обратите внимание на тревожные признаки: "
                f"{flags}. Сформулируйте приоритеты сестринских действий."
            )
        return (
            "Сохраняйте структурированный подход: оценка состояния, приоритеты безопасности, "
            "сообщение врачу, документация."
        )

    def _examiner_reply(self, context: dict[str, object]) -> str:
        checklist = context.get("checklist", [])
        total = len(checklist) if isinstance(checklist, list) else 0
        return (
            "Сессия завершена. Оценка сформирована по чек-листу из "
            f"{total} пунктов. Проверьте пропущенные критические действия и качество коммуникации."
        )
