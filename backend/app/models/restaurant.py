"""
Restaurant model
Represents restaurant entities owned by users with 'restaurant' role
"""
from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Index
from sqlalchemy.orm import relationship
from datetime import datetime

from app.database.base import Base


class Restaurant(Base):
    """
    Restaurant model
    
    Design decisions:
    - Each restaurant is owned by exactly one user (owner_id FK)
    - Restaurant can have multiple menu items and receive multiple orders
    - Name is indexed for search functionality
    - Contact number stored as string to preserve formatting (e.g., +1-555-0100)
    
    Business rules (enforced at application layer):
    - Only users with role='restaurant' can own restaurants
    - One user can own only one restaurant (MVP constraint)
    
    Relationships:
    - Many-to-one: Restaurant -> User (owner)
    - One-to-many: Restaurant -> MenuItem
    - One-to-many: Restaurant -> Order
    """
    __tablename__ = "restaurants"
    
    # Primary key
    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    
    # Restaurant details
    name = Column(String(200), nullable=False, index=True)
    contact_number = Column(String(20), nullable=False)
    address = Column(String(255), nullable=True)   # ✅ ADD THIS

    
    # Foreign key to user (restaurant owner)
    owner_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True  # Indexed for owner lookups
    )
    
    # Timestamp
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    
    # Relationships
    # Many-to-one: Restaurant -> User
    owner = relationship(
        "User",
        back_populates="restaurant",
        lazy="joined"  # Always load owner data with restaurant
    )
    
    # One-to-many: Restaurant -> MenuItems
    menu_items = relationship(
        "MenuItem",
        back_populates="restaurant",
        cascade="all, delete-orphan",  # Delete menu items when restaurant is deleted
        lazy="select"
    )
    
    # One-to-many: Restaurant -> Orders
    orders = relationship(
        "Order",
        back_populates="restaurant",
        cascade="all, delete-orphan",  # Delete orders when restaurant is deleted
        lazy="select"
    )
    
    # Composite index for common query pattern: searching restaurants by owner
    __table_args__ = (
        Index('ix_restaurant_owner_name', 'owner_id', 'name'),
    )
    
    def __repr__(self):
        return f"<Restaurant(id={self.id}, name={self.name}, owner_id={self.owner_id})>"