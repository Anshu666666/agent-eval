"""Load the 9 Olist Brazilian E-Commerce CSVs from archive/ into data/olist.duckdb."""

from pathlib import Path
import duckdb

ROOT = Path(__file__).resolve().parent.parent
ARCHIVE_DIR = ROOT / "archive"
DB_PATH = ROOT / "data" / "olist.duckdb"

TABLES = {
    "customers": "olist_customers_dataset.csv",
    "geolocation": "olist_geolocation_dataset.csv",
    "orders": "olist_orders_dataset.csv",
    "order_items": "olist_order_items_dataset.csv",
    "order_payments": "olist_order_payments_dataset.csv",
    "order_reviews": "olist_order_reviews_dataset.csv",
    "products": "olist_products_dataset.csv",
    "sellers": "olist_sellers_dataset.csv",
    "category_translation": "product_category_name_translation.csv",
}


def load_olist() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    if DB_PATH.exists():
        DB_PATH.unlink()

    con = duckdb.connect(str(DB_PATH))
    try:
        for table_name, filename in TABLES.items():
            csv_path = ARCHIVE_DIR / filename
            if not csv_path.exists():
                raise FileNotFoundError(f"Missing CSV: {csv_path}")
            con.execute(
                f"CREATE TABLE {table_name} AS SELECT * FROM read_csv_auto(?, header=true)",
                [str(csv_path)],
            )
            count = con.execute(f"SELECT COUNT(*) FROM {table_name}").fetchone()[0]
            cols = con.execute(f"DESCRIBE {table_name}").fetchall()
            col_str = ", ".join(f"{c[0]}:{c[1]}" for c in cols)
            print(f"{table_name} ({count:,} rows): {col_str}")
    finally:
        con.close()

    # Verify read-only connection works
    ro = duckdb.connect(str(DB_PATH), read_only=True)
    try:
        tables = ro.execute("SHOW TABLES").fetchall()
        print(f"\nVerified read-only connection. Tables: {[t[0] for t in tables]}")
    finally:
        ro.close()


if __name__ == "__main__":
    load_olist()
