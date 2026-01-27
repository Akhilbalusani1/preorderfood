"""
OrderItem Pydantic schemas for request/response validation
"""
from pydantic import BaseModel, Field
from datetime import datetime


class OrderItemBase(BaseModel):
    """Base order item schema"""
    menu_item_id: int = Field(..., gt=0)
    quantity: int = Field(..., gt=0, description="Quantity must be positive")


class OrderItemCreate(OrderItemBase):
    """Schema for order item creation"""
    pass


class OrderItemResponse(OrderItemBase):
    """Schema for order item response"""
    id: int
    order_id: int
    created_at: datetime
    
    class Config:
        from_attributes = True  # Replaces orm_mode in Pydantic v2