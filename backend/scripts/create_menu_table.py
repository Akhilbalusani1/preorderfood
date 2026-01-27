from app.database.base import Base
from app.database.database import engine
from app.models.menu_item import MenuItem

Base.metadata.create_all(bind=engine)

print("menu_items table created successfully")

# import sqlite3

# conn = sqlite3.connect("restaurant_preorder.db")
# cursor = conn.cursor()

# cursor.execute("PRAGMA table_info(menu_items);")
# for row in cursor.fetchall():
#     print(row)

# conn.close()
