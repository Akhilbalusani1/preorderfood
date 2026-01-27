import sqlite3

conn = sqlite3.connect("restaurant_preorder.db")
cursor = conn.cursor()

cursor.execute("PRAGMA table_info(restaurants);")
columns = cursor.fetchall()

print("Restaurants table columns:")
for col in columns:
    print(col)

conn.close()
