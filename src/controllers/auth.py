from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Header, HTTPException
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel

from db import get_connection

router = APIRouter(prefix="/auth", tags=["auth"])

SECRET_KEY = "random_string"
ALGORITHM = "HS256"
TOKEN_EXPIRE_MINUTES = 60

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


class TokenRequest(BaseModel):
    token: str


class LoginRequest(BaseModel):
    login: str
    password: str


class LoginResponse(BaseModel):
    id: int
    surname: str
    name: str
    patronymic: Optional[str] = ""
    full_name: str
    role_id: int
    role: str
    token: str


@router.post("", response_model=LoginResponse)
@router.post("/", response_model=LoginResponse, include_in_schema=False)
async def login_user(body: LoginRequest):
    return verify_credentials(body)


@router.post("/check-token")
@router.post("/checkToken", include_in_schema=False)
async def check_token_endpoint(body: TokenRequest):
    return verify_token(body.token)


def is_password_valid(plain_password: str, stored_password: str) -> bool:
    if not stored_password:
        return False
    if stored_password.startswith("$2a$") or stored_password.startswith("$2b$") or stored_password.startswith("$2y$"):
        return pwd_context.verify(plain_password, stored_password)
    return plain_password == stored_password


def verify_credentials(body: LoginRequest) -> LoginResponse:
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute(
            """
            SELECT u.id, u.login, u.pass, u.surname, u.name, u.patronymic,
                   u.role_id, r.name AS role_name
            FROM users u
            JOIN roles r ON r.id = u.role_id
            WHERE u.login = %s
            """,
            (body.login,),
        )
        user = cursor.fetchone()
    finally:
        conn.close()

    if not user or not is_password_valid(body.password, user["pass"]):
        raise HTTPException(
            status_code=401,
            detail="Неверный логин или пароль. Проверьте раскладку клавиатуры и правильность введённых данных.",
        )

    patronymic = user["patronymic"] or ""
    full_name_parts = [user["surname"], user["name"], patronymic]
    full_name = " ".join(part for part in full_name_parts if part)

    return LoginResponse(
        id=user["id"],
        surname=user["surname"],
        name=user["name"],
        patronymic=patronymic,
        full_name=full_name,
        role_id=user["role_id"],
        role=user["role_name"],
        token=create_access_token(user["login"], user["role_name"]),
    )


def create_access_token(login: str, role: str) -> str:
    expired = datetime.now(timezone.utc) + timedelta(minutes=TOKEN_EXPIRE_MINUTES)
    payload = {"sub": login, "role": role, "exp": expired}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def verify_token(token: str):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        login = payload.get("sub")
        if not login:
            raise HTTPException(status_code=401, detail="Недействительный токен авторизации.")
    except JWTError:
        raise HTTPException(
            status_code=401,
            detail="Сессия истекла или токен недействителен. Войдите в систему повторно.",
        )

    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute(
            """
            SELECT u.id, u.login, u.surname, u.name, u.patronymic,
                   u.role_id, r.name AS role
            FROM users u
            JOIN roles r ON r.id = u.role_id
            WHERE u.login = %s
            """,
            (login,),
        )
        user = cursor.fetchone()
    finally:
        conn.close()

    if not user:
        raise HTTPException(status_code=401, detail="Пользователь не найден в базе данных.")

    return user


def extract_current_user(authorization: Optional[str]):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Требуется авторизация. Войдите в систему.",
        )
    token = authorization.split(" ", 1)[1].strip()
    return verify_token(token)


def require_admin(authorization: Optional[str] = Header(None)):
    """Зависимость FastAPI: допускает к изменению данных только администратора."""
    user = extract_current_user(authorization)
    role_name = (user.get("role") or "").lower()
    if "админ" not in role_name and "admin" not in role_name:
        raise HTTPException(
            status_code=403,
            detail="Доступ запрещён: выполнять это действие может только администратор.",
        )
    return user


def require_manager_or_admin(authorization: Optional[str] = Header(None)):
    """Зависимость FastAPI: допускает к просмотру заказов менеджера и администратора."""
    user = extract_current_user(authorization)
    role_name = (user.get("role") or "").lower()
    is_allowed = (
        "админ" in role_name
        or "admin" in role_name
        or "менедж" in role_name
        or "manager" in role_name
    )
    if not is_allowed:
        raise HTTPException(
            status_code=403,
            detail="Доступ запрещён: просматривать заказы могут только менеджер и администратор.",
        )
    return user
