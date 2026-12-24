import io
import uuid
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from PIL import Image, UnidentifiedImageError

from db import get_connection
from src.controllers.auth import require_admin

router = APIRouter(prefix="/products", tags=["products"])

IMAGES_DIR = Path(__file__).resolve().parents[2] / "images"
MAX_IMAGE_SIZE = (300, 200)

SORT_FIELDS = {
    "name": "p.name",
    "price": "p.price",
    "amount": "p.amount",
    "discount": "p.discount",
}


@router.get("")
@router.get("/", include_in_schema=False)
async def get_products(
    field: Literal["name", "price", "amount", "discount"] = Query("name"),
    order: Literal["asc", "desc"] = Query("asc"),
    search: Optional[str] = Query(None),
    supplier_id: Optional[int] = Query(None),
    category_id: Optional[int] = Query(None),
):
    return fetch_products(field, order, search, supplier_id, category_id)


@router.get("/filters")
async def get_product_filters():
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute("SELECT id, name FROM supplier ORDER BY name ASC")
        suppliers = cursor.fetchall()
        cursor.execute("SELECT id, name FROM category ORDER BY name ASC")
        categories = cursor.fetchall()
        return {"suppliers": suppliers, "categories": categories}
    finally:
        conn.close()


@router.get("/references")
async def get_product_references():
    """Справочники для выпадающих списков формы добавления и редактирования товара."""
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute("SELECT id, name FROM category ORDER BY name ASC")
        categories = cursor.fetchall()
        cursor.execute("SELECT id, name FROM producer ORDER BY name ASC")
        producers = cursor.fetchall()
        cursor.execute("SELECT id, name FROM supplier ORDER BY name ASC")
        suppliers = cursor.fetchall()
        cursor.execute("SELECT id, value AS name FROM units ORDER BY value ASC")
        units = cursor.fetchall()
        return {
            "categories": categories,
            "producers": producers,
            "suppliers": suppliers,
            "units": units,
        }
    finally:
        conn.close()


@router.get("/{article}")
async def get_product_by_article(article: str):
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute(
            """
            SELECT
                p.article,
                p.image,
                p.name,
                p.category_id,
                category.name AS category,
                p.price,
                p.description,
                p.producer_id,
                producer.name AS producer,
                p.supplier_id,
                supplier.name AS supplier,
                p.unit_id,
                units.value AS unit,
                p.amount,
                p.discount
            FROM products p
            JOIN units ON units.id = p.unit_id
            JOIN supplier ON supplier.id = p.supplier_id
            JOIN producer ON producer.id = p.producer_id
            JOIN category ON category.id = p.category_id
            WHERE p.article = %s
            """,
            (article,),
        )
        product = cursor.fetchone()
    finally:
        conn.close()

    if not product:
        raise HTTPException(status_code=404, detail=f"Товар с ID «{article}» не найден.")

    return product


@router.post("", status_code=201)
@router.post("/", status_code=201, include_in_schema=False)
async def create_product(
    name: str = Form(...),
    category_id: int = Form(...),
    description: str = Form(...),
    producer_id: int = Form(...),
    supplier_id: int = Form(...),
    price: str = Form(...),
    unit_id: int = Form(...),
    amount: int = Form(...),
    discount: int = Form(0),
    image_file: Optional[UploadFile] = File(None),
    _admin=Depends(require_admin),
):
    validated_price = validate_product_fields(name, description, price, amount, discount)

    conn = get_connection()
    saved_filename = None
    try:
        cursor = conn.cursor(as_dict=True)
        new_article = generate_next_article(cursor)

        if image_file and image_file.filename:
            saved_filename = await save_resized_image(image_file, new_article)

        cursor.execute(
            """
            INSERT INTO products (
                article, name, unit_id, price, supplier_id,
                producer_id, category_id, discount, amount, description, image
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                new_article,
                name.strip(),
                unit_id,
                validated_price,
                supplier_id,
                producer_id,
                category_id,
                discount,
                amount,
                description.strip(),
                saved_filename,
            ),
        )
        conn.commit()
    except HTTPException:
        delete_image_file(saved_filename)
        raise
    except Exception as exc:
        conn.rollback()
        delete_image_file(saved_filename)
        raise HTTPException(
            status_code=400,
            detail=f"Не удалось добавить товар в базу данных. Проверьте корректность заполнения полей ({exc}).",
        )
    finally:
        conn.close()

    return {"article": new_article, "message": "Товар успешно добавлен."}


@router.put("/{article}")
async def update_product(
    article: str,
    name: str = Form(...),
    category_id: int = Form(...),
    description: str = Form(...),
    producer_id: int = Form(...),
    supplier_id: int = Form(...),
    price: str = Form(...),
    unit_id: int = Form(...),
    amount: int = Form(...),
    discount: int = Form(0),
    image_file: Optional[UploadFile] = File(None),
    _admin=Depends(require_admin),
):
    validated_price = validate_product_fields(name, description, price, amount, discount)

    conn = get_connection()
    new_filename = None
    old_filename = None
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute("SELECT image FROM products WHERE article = %s", (article,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Товар с ID «{article}» не найден.")

        old_filename = existing["image"]
        image_to_store = old_filename

        if image_file and image_file.filename:
            new_filename = await save_resized_image(image_file, article)
            image_to_store = new_filename

        cursor.execute(
            """
            UPDATE products
            SET name = %s,
                unit_id = %s,
                price = %s,
                supplier_id = %s,
                producer_id = %s,
                category_id = %s,
                discount = %s,
                amount = %s,
                description = %s,
                image = %s
            WHERE article = %s
            """,
            (
                name.strip(),
                unit_id,
                validated_price,
                supplier_id,
                producer_id,
                category_id,
                discount,
                amount,
                description.strip(),
                image_to_store,
                article,
            ),
        )
        conn.commit()
    except HTTPException:
        delete_image_file(new_filename)
        raise
    except Exception as exc:
        conn.rollback()
        delete_image_file(new_filename)
        raise HTTPException(
            status_code=400,
            detail=f"Не удалось сохранить изменения товара. Проверьте введённые данные ({exc}).",
        )
    finally:
        conn.close()

    # Удаляем старое изображение с диска только после успешной фиксации транзакции в БД
    if new_filename and old_filename and old_filename != new_filename:
        delete_image_if_unused(old_filename)

    return {"article": article, "message": "Изменения товара успешно сохранены."}


@router.delete("/{article}")
async def delete_product(article: str, _admin=Depends(require_admin)):
    conn = get_connection()
    old_filename = None
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute("SELECT image FROM products WHERE article = %s", (article,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail=f"Товар с ID «{article}» не найден.")

        # Товар, присутствующий в заказах, удалять запрещено по условию задания
        cursor.execute(
            "SELECT COUNT(*) AS cnt FROM order_items WHERE article = %s",
            (article,),
        )
        in_orders = cursor.fetchone()["cnt"]
        if in_orders > 0:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Невозможно удалить товар «{article}», так как он присутствует в заказах "
                    f"({in_orders} поз.). Сначала удалите связанные записи заказов."
                ),
            )

        old_filename = existing["image"]
        cursor.execute("DELETE FROM products WHERE article = %s", (article,))
        conn.commit()
    except HTTPException:
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(
            status_code=400,
            detail=f"Ошибка при удалении товара: {exc}",
        )
    finally:
        conn.close()

    if old_filename:
        delete_image_if_unused(old_filename)

    return {"message": f"Товар «{article}» успешно удалён."}


def validate_product_fields(
    name: str,
    description: str,
    price_raw: str,
    amount: int,
    discount: int,
) -> Decimal:
    if not name or not name.strip():
        raise HTTPException(status_code=422, detail="Поле «Наименование товара» не может быть пустым.")
    if len(name.strip()) > 50:
        raise HTTPException(status_code=422, detail="Наименование товара не должно превышать 50 символов.")
    if not description or not description.strip():
        raise HTTPException(status_code=422, detail="Поле «Описание товара» не может быть пустым.")
    if len(description.strip()) > 100:
        raise HTTPException(status_code=422, detail="Описание товара не должно превышать 100 символов.")

    try:
        price_val = Decimal(price_raw.replace(",", ".").strip()).quantize(Decimal("0.01"))
    except (InvalidOperation, AttributeError):
        raise HTTPException(
            status_code=422,
            detail="Некорректный формат цены. Укажите число (допускаются сотые доли, например 4590.50).",
        )

    if price_val < 0:
        raise HTTPException(status_code=422, detail="Цена товара не может быть отрицательной.")
    if amount < 0 or amount > 255:
        raise HTTPException(
            status_code=422,
            detail="Количество на складе должно быть целым числом от 0 до 255.",
        )
    if discount < 0 or discount > 100:
        raise HTTPException(
            status_code=422,
            detail="Действующая скидка должна быть целым числом от 0 до 100%.",
        )

    return price_val


def generate_next_article(cursor) -> str:
    """Автоматически вычисляет следующий ID (+1 к максимальному числовому ID/количеству в БД)."""
    cursor.execute("SELECT article FROM products")
    rows = cursor.fetchall()
    existing_articles = {str(row["article"]) for row in rows}

    numeric_ids = [int(a) for a in existing_articles if a.isdigit()]
    next_num = max(numeric_ids) + 1 if numeric_ids else len(existing_articles) + 1

    while str(next_num) in existing_articles:
        next_num += 1

    return str(next_num)


async def save_resized_image(upload_file: UploadFile, article: str) -> str:
    """Сохраняет загруженное фото в папку images/ с ограничением размера до 300x200 пикселей."""
    raw_bytes = await upload_file.read()
    try:
        image = Image.open(io.BytesIO(raw_bytes))
        image.verify()
        image = Image.open(io.BytesIO(raw_bytes))
    except (UnidentifiedImageError, OSError):
        raise HTTPException(
            status_code=422,
            detail="Загруженный файл не является корректным изображением. Выберите файл JPG или PNG.",
        )

    # Ограничиваем размер до 300x200 с сохранением пропорций
    image.thumbnail(MAX_IMAGE_SIZE, Image.Resampling.LANCZOS)

    IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    safe_article = "".join(ch for ch in article if ch.isalnum() or ch in ("-", "_")) or "item"
    filename = f"{safe_article}_{uuid.uuid4().hex[:8]}.jpg"
    target_path = IMAGES_DIR / filename

    if image.mode in ("RGBA", "P"):
        background = Image.new("RGB", image.size, (255, 255, 255))
        background.paste(image, mask=image.split()[-1] if image.mode == "RGBA" else None)
        image = background
    elif image.mode != "RGB":
        image = image.convert("RGB")

    image.save(target_path, format="JPEG", quality=90)
    return filename


def delete_image_file(filename: Optional[str]):
    if not filename:
        return
    candidate = (IMAGES_DIR / Path(filename).name).resolve()
    # Защита от выхода за пределы директории images/
    if candidate.parent == IMAGES_DIR.resolve() and candidate.is_file():
        candidate.unlink(missing_ok=True)


def delete_image_if_unused(filename: str):
    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute("SELECT COUNT(*) AS cnt FROM products WHERE image = %s", (filename,))
        count = cursor.fetchone()["cnt"]
    finally:
        conn.close()

    if count == 0:
        delete_image_file(filename)


def fetch_products(
    field: str,
    order: str,
    search: Optional[str] = None,
    supplier_id: Optional[int] = None,
    category_id: Optional[int] = None,
):
    order_column = SORT_FIELDS.get(field, "p.name")
    order_direction = "DESC" if order.lower() == "desc" else "ASC"

    conditions = []
    params = []

    # Разбиваем поисковый запрос на слова, чтобы искать по нескольким текстовым атрибутам одновременно
    if search and search.strip():
        tokens = search.strip().split()
        for token in tokens:
            like_value = f"%{token}%"
            conditions.append(
                "(p.article LIKE %s OR p.name LIKE %s OR p.description LIKE %s "
                "OR category.name LIKE %s OR producer.name LIKE %s "
                "OR supplier.name LIKE %s OR units.value LIKE %s)"
            )
            params.extend([like_value] * 7)

    if supplier_id is not None:
        conditions.append("p.supplier_id = %s")
        params.append(supplier_id)

    if category_id is not None:
        conditions.append("p.category_id = %s")
        params.append(category_id)

    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    query = f"""
        SELECT
            p.article,
            p.image,
            p.name,
            category.name AS category,
            p.price,
            p.description,
            producer.name AS producer,
            supplier.name AS supplier,
            units.value AS unit,
            p.amount,
            p.discount
        FROM products p
        JOIN units ON units.id = p.unit_id
        JOIN supplier ON supplier.id = p.supplier_id
        JOIN producer ON producer.id = p.producer_id
        JOIN category ON category.id = p.category_id
        {where_clause}
        ORDER BY {order_column} {order_direction}
    """

    conn = get_connection()
    try:
        cursor = conn.cursor(as_dict=True)
        cursor.execute(query, tuple(params))
        return cursor.fetchall()
    finally:
        conn.close()
