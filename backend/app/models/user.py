"""
User model
Represents system users including both customers and restaurant owners
"""
from sqlalchemy import Column, Integer, String, DateTime, Enum as SQLEnum
from sqlalchemy.orm import relationship
from datetime import datetime
import enum

from app.database.base import Base


class UserRole(str, enum.Enum):
    """
    User role enumeration
    - USER: Regular customer who places orders
    - RESTAURANT: Restaurant owner who manages restaurant and receives orders
    """
    USER = "user"
    RESTAURANT = "restaurant"
    ADMIN = "admin"


class User(Base):
    """
    User model for authentication and profile management
    
    Design decisions:
    - Single user table for both customers and restaurant owners (role-based)
    - Email and mobile are unique and indexed for fast lookups during auth
    - No password field in MVP (auth handled separately)
    - created_at tracks account creation time
    
    Relationships:
    - One user can place many orders (as customer)
    - One user can own one restaurant (as restaurant owner)
    """
    __tablename__ = "users"
    
    # Primary key
    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    
    # User details
    name = Column(String(100), nullable=False)
    mobile = Column(String(15), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    
    # Role determines user type and permissions
    role = Column(
        SQLEnum(UserRole),
        nullable=False,
        default=UserRole.USER,
        index=True  # Indexed for role-based queries
    )
    
    # Timestamp
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    
    # Relationships
    # One-to-many: User -> Orders (as customer)
    orders = relationship(
        "Order",
        back_populates="user",
        cascade="all, delete-orphan",  # Delete orders when user is deleted
        lazy="select"  # Load orders only when accessed
    )
    
    # One-to-one: User -> Restaurant (as owner)
    # uselist=False makes this a one-to-one relationship
    restaurant = relationship(
        "Restaurant",
        back_populates="owner",
        uselist=False,  # Single restaurant per user
        cascade="all, delete-orphan",  # Delete restaurant when owner is deleted
        lazy="select"
    )
    
    def __repr__(self):
        return f"<User(id={self.id}, email={self.email}, role={self.role})>"