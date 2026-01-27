"""
Order model
Represents customer orders placed at restaurants
"""
from sqlalchemy import Column, Integer, Float, Boolean, ForeignKey, DateTime, String, CheckConstraint, Index
from sqlalchemy.orm import relationship
from datetime import datetime

from app.database.base import Base


class Order(Base):
    """
    Order model
    
    Design decisions:
    - Each order belongs to one user (customer) and one restaurant
    - Total amount stored as Float (use Decimal in production)
    - advance_paid tracks if advance payment was made (boolean)
    - arrival_time stores when customer plans to arrive/pickup
    - status tracks order lifecycle (pending -> confirmed -> cancelled/completed)
    - created_at is order placement time
    
    Order lifecycle:
    1. pending - Order just placed, awaiting restaurant confirmation
    2. confirmed - Restaurant confirmed the order
    3. preparing - Restaurant is preparing the order (future state)
    4. ready - Order ready for pickup (future state)
    5. completed - Order fulfilled successfully
    6. cancelled - Order cancelled by user or restaurant
    
    Relationships:
    - Many-to-one: Order -> User (customer)
    - Many-to-one: Order -> Restaurant
    - One-to-many: Order -> OrderItem (order line items)
    
    Cascade behavior:
    - Deleting order deletes all order_items (preserve order integrity)
    - Deleting user/restaurant deletes their orders (cleanup)
    """
    __tablename__ = "orders"
    
    # Primary key
    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    
    # Foreign keys
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True  # Indexed for user's order history queries
    )
    
    restaurant_id = Column(
        Integer,
        ForeignKey("restaurants.id", ondelete="CASCADE"),
        nullable=False,
        index=True  # Indexed for restaurant's order queries
    )
    
    # Order details
    total_amount = Column(
        Float,
        nullable=False,
        # Total must be non-negative (can be 0 for promotional orders)
    )
    
    advance_paid = Column(
        Boolean,
        nullable=False,
        default=False,
        index=True  # Indexed for payment status queries
    )
    
    arrival_time = Column(
        DateTime,
        nullable=False,
        # When customer plans to arrive at restaurant
    )
    
    status = Column(
        String(20),
        nullable=False,
        default="pending",
        index=True  # Indexed for status-based filtering
        # Valid values: pending, confirmed, preparing, ready, completed, cancelled
    )
    
    # Timestamps
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    
    # Relationships
    # Many-to-one: Order -> User
    user = relationship(
        "User",
        back_populates="orders",
        lazy="joined"  # Load user data with order for display
    )
    
    # Many-to-one: Order -> Restaurant
    restaurant = relationship(
        "Restaurant",
        back_populates="orders",
        lazy="joined"  # Load restaurant data with order
    )
    
    # One-to-many: Order -> OrderItems
    order_items = relationship(
        "OrderItem",
        back_populates="order",
        cascade="all, delete-orphan",  # Delete items when order is deleted
        lazy="select"  # Load items separately (can be many)
    )
    
    # Table constraints and indexes
    __table_args__ = (
        # Ensure total_amount is non-negative
        CheckConstraint('total_amount >= 0', name='check_total_amount_non_negative'),
        
        # Composite indexes for common queries
        Index('ix_order_user_created', 'user_id', 'created_at'),
        Index('ix_order_restaurant_created', 'restaurant_id', 'created_at'),
        Index('ix_order_restaurant_status', 'restaurant_id', 'status'),
    )
    
    def __repr__(self):
        return f"<Order(id={self.id}, user_id={self.user_id}, restaurant_id={self.restaurant_id}, status={self.status}, total={self.total_amount})>"