"""Утилиты безопасности: хеширование паролей и выпуск токенов.

Почему scrypt из стандартной библиотеки, а не argon2/bcrypt:
установка air-gapped, внешние wheel'ы недоступны, а hashlib.scrypt
есть в stdlib Python 3.12 и не тянет зависимостей.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets

# Параметры scrypt подобраны так, чтобы проверка занимала десятки миллисекунд
# на типовом CPU: достаточно для замедления перебора, но не блокирует запрос.
# n=2**14, r=8, p=1 — рекомендуемый интерактивный профиль из RFC 7914.
_SCRYPT_N = 2**14
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32
_SALT_BYTES = 16

_SCHEME = "scrypt"

# Верхняя граница параметров: защищает от DoS строкой с огромным n/r/p.
_MAX_N = 2**20
_MAX_RP = 2**20


def hash_password(password: str) -> str:
    """Хеширует пароль и возвращает строку формата scrypt$n$r$p$salt$hash.

    Соль генерируется через secrets.token_bytes на каждый вызов, поэтому
    два хеша одного пароля различаются и радужные таблицы бесполезны.
    """
    salt = secrets.token_bytes(_SALT_BYTES)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    hash_b64 = base64.b64encode(derived).decode("ascii")
    return f"{_SCHEME}${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt_b64}${hash_b64}"


def verify_password(password: str, stored: str) -> bool:
    """Проверяет пароль по сохранённой строке формата scrypt$...

    Возвращает False на любой битой/неподдерживаемой строке, а не бросает
    исключение: ошибка валидации не должна превращаться в 500 на логине.
    Параметры n/r/p берутся из строки, чтобы старые хеши оставались
    проверяемыми после смены параметров по умолчанию.
    """
    try:
        parts = stored.split("$")
        if len(parts) != 6:
            return False
        scheme, n_s, r_s, p_s, salt_b64, hash_b64 = parts
        if scheme != _SCHEME:
            return False

        n = int(n_s)
        r = int(r_s)
        p = int(p_s)
        if n < 2 or n > _MAX_N or r < 1 or p < 1:
            return False
        # scrypt требует степень двойки для n.
        if n & (n - 1) != 0:
            return False
        # Ограничиваем объём работы, чтобы строка с огромными параметрами
        # не превращала проверку в DoS.
        if r * p > _MAX_RP:
            return False

        salt = base64.b64decode(salt_b64.encode("ascii"), validate=True)
        expected = base64.b64decode(hash_b64.encode("ascii"), validate=True)
        if len(expected) < 16 or len(expected) > 128:
            return False

        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=n,
            r=r,
            p=p,
            dklen=len(expected),
        )
    except Exception:
        # Любая битая строка (плохой base64, нечисловые/опасные параметры,
        # некорректный n) не должна ронять проверку пароля.
        return False

    # compare_digest не выдаёт результат по таймингу сравнения.
    return hmac.compare_digest(derived, expected)


def new_token() -> str:
    """Возвращает криптографически случайный токен сессии.

    32 байта энтропии в urlsafe-кодировке дают устойчивость к подбору;
    в cookie уходит сам токен, а в БД — только его SHA-256 хеш.
    """
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    """Возвращает SHA-256 хеш токена в hex.

    В БД хранится только хеш: утечка базы не даёт готовые сессионные токены.
    """
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_csrf_token() -> str:
    """Возвращает случайный CSRF-токен для схемы double-submit.

    Отдельный от сессионного токена, чтобы компрометация одного значения
    не раскрывала другое.
    """
    return secrets.token_urlsafe(24)
