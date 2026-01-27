# backend/scripts/create_admin.py

from app.database.session import SessionLocal
from app.models.user import User, UserRole

def create_admin_user():
    db = SessionLocal()

    try:
        # Check if admin already exists
        existing_admin = db.query(User).filter(User.email == "admin@example.com").first()
        if existing_admin:
            print("Admin user already exists")
            return

        admin = User(
            name="Admin",
            email="admin@gmail.com",
            mobile="9999999999",
            role=UserRole.ADMIN
        )

        db.add(admin)
        db.commit()
        db.refresh(admin)

        print("Admin user created successfully")
        print(f"Admin ID: {admin.id}")

    except Exception as e:
        db.rollback()
        print("Error creating admin:", e)

    finally:
        db.close()


if __name__ == "__main__":
    create_admin_user()
