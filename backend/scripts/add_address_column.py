import sqlite3

conn = sqlite3.connect("restaurant_preorder.db")
cursor = conn.cursor()

cursor.execute("ALTER TABLE restaurants ADD COLUMN address VARCHAR;")
conn.commit()

print("Address column added successfully")

conn.close()
