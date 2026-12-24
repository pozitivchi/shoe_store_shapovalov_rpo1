import random
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from db import get_connection
from src.controllers.auth import require_admin, require_manager_or_admin

router = APIRouter(prefix="/orders", tags=["orders"])


class OrderItemPayload(BaseModel):
    article: str
    amount: int = Field(default=1, ge=1, le=255)


class OrderPayload(BaseModel):
    status_id: int
    dp_id: Optional[int] = None
    order_date: date
    delivery_date: Optional[date] = None
    client_id: Optional[int] = None
    items: List[OrderItemPayload] = Field(..., min_length=1)


@router.get("/references")
async def get_order_references(_user=Depends(require_manager_or_admin)):
    """Справочники для формы добавления и редактирования заказа."""
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute("SELECT id, name FROM status ORDER BY id ASC")
        statuses = cursor.fetchall()
        cursor.execute("SELECT id, address FROM delivery_points ORDER BY address ASC")
        delivery_points = cursor.fetchall()
        cursor.execute("SELECT article, name FROM products ORDER BY article ASC")
        products = cursor.fetchall()
        cursor.execute(
            """
            SELECT u.id, u.surname, u.name, u.patronymic
            FROM users u
            ORDER BY u.surname ASC, u.name ASC
            """
        )
        users_raw = cursor.fetchall()
        clients = [
            {
                "id": u["id"],
                "full_name": " ".join(
                    part for part in [u["surname"], u["name"], u["patronymic"] or ""] if part
                ),
            }
            for u in users_raw
        ]
        return {
            "statuses": statuses,
            "delivery_points": delivery_points,
            "products": products,
            "clients": clients,
        }
    finally:
        conn.close()


@router.get("")
@router.get("/", include_in_schema=False)
async def get_orders(_user=Depends(require_manager_or_admin)):
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute(
            """
            SELECT
                o.order_number,
                o.order_date,
                o.delivery_date,
                o.dp_id,
                dp.address AS delivery_address,
                o.client_id,
                u.surname,
                u.name,
                u.patronymic,
                o.code,
                o.status_id,
                s.name AS status_name
            FROM orders o
            JOIN status s ON s.id = o.status_id
            LEFT JOIN delivery_points dp ON dp.id = o.dp_id
            JOIN users u ON u.id = o.client_id
            ORDER BY o.order_number DESC
            """
        )
        orders = cursor.fetchall()

        cursor.execute(
            """
            SELECT oi.order_number, oi.article, oi.amount, p.name AS product_name
            FROM order_items oi
            LEFT JOIN products p ON p.article = oi.article
            ORDER BY oi.id ASC
            """
        )
        items_rows = cursor.fetchall()
    finally:
        conn.close()

    items_by_order = {}
    for row in items_rows:
        items_by_order.setdefault(row["order_number"], []).append(
            {
                "article": row["article"],
                "amount": row["amount"],
                "product_name": row["product_name"] or "",
            }
        )

    result = []
    for order in orders:
        order_items = items_by_order.get(order["order_number"], [])
        articles_display = ", ".join(
            f"{it['article']} ({it['amount']} шт.)" for it in order_items
        )
        client_name = " ".join(
            part
            for part in [order["surname"], order["name"], order["patronymic"] or ""]
            if part
        )
        result.append(
            {
                "order_number": order["order_number"],
                "order_date": str(order["order_date"]) if order["order_date"] else None,
                "delivery_date": str(order["delivery_date"]) if order["delivery_date"] else None,
                "dp_id": order["dp_id"],
                "delivery_address": order["delivery_address"] or "Не указан",
                "client_id": order["client_id"],
                "client_name": client_name,
                "code": order["code"],
                "status_id": order["status_id"],
                "status_name": order["status_name"],
                "articles_display": articles_display or "—",
                "items": order_items,
            }
        )
    return result


@router.get("/{order_number}")
async def get_order_by_number(order_number: int, _user=Depends(require_manager_or_admin)):
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute(
            """
            SELECT
                o.order_number,
                o.order_date,
                o.delivery_date,
                o.dp_id,
                dp.address AS delivery_address,
                o.client_id,
                o.code,
                o.status_id,
                s.name AS status_name
            FROM orders o
            JOIN status s ON s.id = o.status_id
            LEFT JOIN delivery_points dp ON dp.id = o.dp_id
            WHERE o.order_number = %s
            """,
            (order_number,),
        )
        order = cursor.fetchone()
        if not order:
            raise HTTPException(status_code=404, detail=f"Заказ № {order_number} не найден.")

        cursor.execute(
            """
            SELECT id, article, amount
            FROM order_items
            WHERE order_number = %s
            ORDER BY id ASC
            """,
            (order_number,),
        )
        items = cursor.fetchall()
    finally:
        conn.close()

    return {
        "order_number": order["order_number"],
        "order_date": str(order["order_date"]) if order["order_date"] else "",
        "delivery_date": str(order["delivery_date"]) if order["delivery_date"] else "",
        "dp_id": order["dp_id"],
        "delivery_address": order["delivery_address"] or "",
        "client_id": order["client_id"],
        "code": order["code"],
        "status_id": order["status_id"],
        "status_name": order["status_name"],
        "items": [{"article": it["article"], "amount": it["amount"]} for it in items],
    }


@router.post("", status_code=201)
@router.post("/", status_code=201, include_in_schema=False)
async def create_order(body: OrderPayload, admin_user=Depends(require_admin)):
    validate_order_dates(body.order_date, body.delivery_date)

    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        client_id = body.client_id or admin_user["id"]
        pickup_code = random.randint(100, 999)

        # Определяем, является ли order_number автоинкрементным IDENTITY-столбцом
        is_order_identity = is_column_identity(cursor, "orders", "order_number")
        if is_order_identity:
            cursor.execute(
                """
                INSERT INTO orders (order_date, delivery_date, dp_id, client_id, code, status_id)
                VALUES (%s, %s, %s, %s, %s, %s);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS new_number;
                """,
                (
                    body.order_date,
                    body.delivery_date,
                    body.dp_id,
                    client_id,
                    pickup_code,
                    body.status_id,
                ),
            )
            cursor.nextset()
            new_order_number = cursor.fetchone()["new_number"]
        else:
            cursor.execute("SELECT ISNULL(MAX(order_number), 0) + 1 AS next_num FROM orders")
            new_order_number = cursor.fetchone()["next_num"]
            cursor.execute(
                """
                INSERT INTO orders (order_number, order_date, delivery_date, dp_id, client_id, code, status_id)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    new_order_number,
                    body.order_date,
                    body.delivery_date,
                    body.dp_id,
                    client_id,
                    pickup_code,
                    body.status_id,
                ),
            )

        insert_order_items(cursor, new_order_number, body.items)
        conn.commit()
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(
            status_code=400,
            detail=f"Не удалось создать заказ. Проверьте корректность заполнения полей ({exc}).",
        )
    finally:
        conn.close()

    return {"order_number": new_order_number, "message": f"Заказ № {new_order_number} успешно добавлен."}


@router.put("/{order_number}")
async def update_order(
    order_number: int,
    body: OrderPayload,
    admin_user=Depends(require_admin),
):
    validate_order_dates(body.order_date, body.delivery_date)

    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute(
            "SELECT order_number, client_id FROM orders WHERE order_number = %s",
            (order_number,),
        )
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Заказ № {order_number} не найден.")

        client_id = body.client_id or existing["client_id"] or admin_user["id"]

        cursor.execute(
            """
            UPDATE orders
            SET order_date = %s,
                delivery_date = %s,
                dp_id = %s,
                client_id = %s,
                status_id = %s
            WHERE order_number = %s
            """,
            (
                body.order_date,
                body.delivery_date,
                body.dp_id,
                client_id,
                body.status_id,
                order_number,
            ),
        )

        # Полностью обновляем состав заказа в таблице order_items в рамках одной транзакции
        cursor.execute("DELETE FROM order_items WHERE order_number = %s", (order_number,))
        insert_order_items(cursor, order_number, body.items)
        conn.commit()
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(
            status_code=400,
            detail=f"Не удалось сохранить изменения заказа ({exc}).",
        )
    finally:
        conn.close()

    return {"order_number": order_number, "message": f"Заказ № {order_number} успешно обновлён."}


@router.delete("/{order_number}")
async def delete_order(order_number: int, _admin=Depends(require_admin)):
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute("SELECT order_number FROM orders WHERE order_number = %s", (order_number,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail=f"Заказ № {order_number} не найден.")

        # Сначала удаляем позиции заказа из-за ограничения FK_order_items_orders (ON DELETE NO ACTION)
        cursor.execute("DELETE FROM order_items WHERE order_number = %s", (order_number,))
        cursor.execute("DELETE FROM orders WHERE order_number = %s", (order_number,))
        conn.commit()
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=400, detail=f"Не удалось удалить заказ ({exc}).")
    finally:
        conn.close()

    return {"message": f"Заказ № {order_number} успешно удалён."}


def validate_order_dates(order_date: date, delivery_date: Optional[date]):
    if delivery_date and delivery_date < order_date:
        raise HTTPException(
            status_code=422,
            detail="Дата выдачи не может быть раньше даты заказа. Выберите корректную дату.",
        )


def is_column_identity(cursor, table_name: str, column_name: str) -> bool:
    cursor.execute(
        "SELECT COLUMNPROPERTY(OBJECT_ID(%s), %s, 'IsIdentity') AS is_id",
        (table_name, column_name),
    )
    row = cursor.fetchone()
    return bool(row and row["is_id"] == 1)


def insert_order_items(cursor, order_number: int, items: List[OrderItemPayload]):
    is_item_identity = is_column_identity(cursor, "order_items", "id")
    next_item_id = None
    if not is_item_identity:
        cursor.execute("SELECT ISNULL(MAX(id), 0) + 1 AS next_id FROM order_items")
        next_item_id = cursor.fetchone()["next_id"]

    for item in items:
        article = item.article.strip()
        cursor.execute("SELECT article FROM products WHERE article = %s", (article,))
        if not cursor.fetchone():
            raise HTTPException(
                status_code=422,
                detail=f"Товар с артикулом «{article}» не найден в базе данных.",
            )

        if is_item_identity:
            cursor.execute(
                """
                INSERT INTO order_items (order_number, article, amount)
                VALUES (%s, %s, %s)
                """,
                (order_number, article, item.amount),
            )
        else:
            cursor.execute(
                """
                INSERT INTO order_items (id, order_number, article, amount)
                VALUES (%s, %s, %s, %s)
                """,
                (next_item_id, order_number, article, item.amount),
            )
            next_item_id += 1
