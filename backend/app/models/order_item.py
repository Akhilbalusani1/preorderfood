"""
OrderItem model
Represents individual line items in an order (junction table with quantity)
"""
from sqlalchemy import Column, Integer, ForeignKey, DateTime, CheckConstraint, Index
from sqlalchemy.orm import relationship
from datetime import datetime

from app.database.base import Base


class OrderItem(Base):
    """
    OrderItem model (Order-MenuItem association with quantity)
    
    Design decisions:
    - Junction table between Order and MenuItem with additional data (quantity)
    - Each order item represents one menu item in an order
    - Quantity must be positive
    - created_at tracks when item was added to order
    
    Why not delete menu_items on cascade:
    - Menu items are referenced for historical purposes
    - Even if a menu item is removed from restaurant's current menu,
      we need to preserve what was ordered in past orders
    - This maintains order history integrity
    
    Relationships:
    - Many-to-one: OrderItem -> Order
    - Many-to-one: OrderItem -> MenuItem
    
    Cascade behavior:
    - Deleting order deletes all its order_items (CASCADE from order)
    - Deleting menu_item does NOT delete order_items (preserve history)
    - This is enforced at database level via foreign key constraints
    """
    __tablename__ = "order_items"
    
    # Primary key
    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    
    # Foreign keys
    order_id = Column(
        Integer,
        ForeignKey("orders.id", ondelete="CASCADE"),  # Delete items when order is deleted
        nullable=False,
        index=True  # Indexed for fetching all items in an order
    )
    
    menu_item_id = Column(
        Integer,
        ForeignKey("menu_items.id", ondelete="RESTRICT"),  # Prevent deletion of menu items in active orders
        nullable=False,
        index=True  # Indexed for menu item lookup
    )
    
    # Order item details
    quantity = Column(
        Integer,
        nullable=False,
        # Quantity must be at least 1
    )
    
    # Timestamp
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    
    # Relationships
    # Many-to-one: OrderItem -> Order
    order = relationship(
        "Order",
        back_populates="order_items",
        lazy="joined"  # Load order data with order item
    )
    
    # Many-to-one: OrderItem -> MenuItem
    menu_item = relationship(
        "MenuItem",
        back_populates="order_items",
        lazy="joined"  # Load menu item details (name, price) with order item
    )
    
    # Table constraints and indexes
    __table_args__ = (
        # Ensure quantity is positive
        CheckConstraint('quantity > 0', name='check_quantity_positive'),
        
        # Composite index for fetching order items with menu details
        Index('ix_order_item_order_menu', 'order_id', 'menu_item_id'),
        
        # Prevent duplicate menu items in same order
        # If user wants more quantity, they should update existing order_item
        Index('ix_unique_order_menu_item', 'order_id', 'menu_item_id', unique=True),
    )
    
    def __repr__(self):
        return f"<OrderItem(id={self.id}, order_id={self.order_id}, menu_item_id={self.menu_item_id}, quantity={self.quantity})>"