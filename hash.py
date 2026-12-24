from passlib.context import CryptContext
from db import get_connection

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_existing_passwords():
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute("SELECT id, pass FROM users")
        users = cursor.fetchall()

        for user in users:
            raw_pass = user["pass"] or ""
            if raw_pass.startswith("$2a$") or raw_pass.startswith("$2b$") or raw_pass.startswith("$2y$"):
                continue
            hashed_pass = pwd_context.hash(raw_pass)
            cursor.execute(
                "UPDATE users SET pass = %s WHERE id = %s",
                (hashed_pass, user["id"]),
            )
        conn.commit()
        print("Пароли успешно захэшированы.")
    finally:
        conn.close()


if __name__ == "__main__":
    hash_existing_passwords()
