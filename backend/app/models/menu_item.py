"""
MenuItem model
Represents individual items in a restaurant's menu
"""
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, CheckConstraint, Index
from sqlalchemy.orm import relationship
from datetime import datetime

from app.database.base import Base


class MenuItem(Base):
    """
    MenuItem model
    
    Design decisions:
    - Each menu item belongs to exactly one restaurant
    - Price stored as Float (for MVP; use Decimal in production for financial accuracy)
    - Price must be positive (enforced by CHECK constraint)
    - Name indexed within restaurant context for fast menu searches
    
    Relationships:
    - Many-to-one: MenuItem -> Restaurant
    - One-to-many: MenuItem -> OrderItem (can appear in multiple orders)
    
    Important:
    - Menu items are NOT deleted when referenced in orders
    - This preserves order history even if menu changes
    """
    __tablename__ = "menu_items"
    
    # Primary key
    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    
    # Foreign key to restaurant
    restaurant_id = Column(
        Integer,
        ForeignKey("restaurants.id", ondelete="CASCADE"),
        nullable=False,
        index=True  # Indexed for menu queries by restaurant
    )
    
    # Menu item details
    name = Column(String(200), nullable=False)
    price = Column(
        Float,
        nullable=False,
        # Price must be positive
        # Note: In production, use Decimal type for exact monetary calculations
    )
    
    # Timestamp
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    
    # Relationships
    # Many-to-one: MenuItem -> Restaurant
    restaurant = relationship(
        "Restaurant",
        back_populates="menu_items",
        lazy="joined"  # Always load restaurant data with menu item
    )
    
    # One-to-many: MenuItem -> OrderItems
    order_items = relationship(
        "OrderItem",
        back_populates="menu_item",
        # NO cascade delete - preserve order history when menu item is removed
        lazy="select"
    )
    
    # Table constraints and indexes
    __table_args__ = (
        # Ensure price is positive
        CheckConstraint('price > 0', name='check_price_positive'),
        
        # Composite index for common query: getting menu by restaurant
        Index('ix_menu_item_restaurant_name', 'restaurant_id', 'name'),
    )
    
    def __repr__(self):
        return f"<MenuItem(id={self.id}, name={self.name}, price={self.price}, restaurant_id={self.restaurant_id})>"