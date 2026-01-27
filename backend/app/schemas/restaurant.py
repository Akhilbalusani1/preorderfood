from pydantic import BaseModel, ConfigDict, Field


class RestaurantListResponse(BaseModel):
    id: int
    name: str
    contact_number: str

    model_config = ConfigDict(from_attributes=True)


class RestaurantDetailResponse(BaseModel):
    id: int
    name: str
    contact_number: str

    model_config = ConfigDict(from_attributes=True)


class RestaurantCreate(BaseModel):
    name: str = Field(..., min_length=2)
    address: str
    phone: str
