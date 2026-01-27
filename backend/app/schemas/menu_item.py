"""
Pydantic schemas for menu item API responses.

These schemas define the shape of data returned by menu endpoints.
Read-only schemas only - no request schemas needed for this MVP.
"""

from pydantic import BaseModel, ConfigDict, Field
from decimal import Decimal

# from pydantic import BaseModel, Field

class MenuItemCreate(BaseModel):
    name: str = Field(..., min_length=2)
    price: float = Field(..., gt=0)


class MenuItemResponse(BaseModel):
    """
    Schema for menu item in responses.
    
    Returns essential information needed to display menu items.
    Price is returned as a number for easy frontend consumption.
    """
    id: int
    name: str
    price: Decimal
    
    model_config = ConfigDict(
        from_attributes=True,  # Enable ORM mode for SQLAlchemy models
        json_schema_extra={
            "example": {
                "id": 1,
                "name": "Margherita Pizza",
                "price": 299.99
            }
        }
    )


class MenuItemDetailResponse(BaseModel):
    """
    Schema for detailed menu item view.
    
    Can be extended later with:
    - description
    - image_url
    - category
    - is_available
    - preparation_time
    
    For now, keeping it minimal for MVP.
    """
    id: int
    name: str
    price: Decimal
    
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "name": "Margherita Pizza",
                "price": 299.99
            }
        }
    )