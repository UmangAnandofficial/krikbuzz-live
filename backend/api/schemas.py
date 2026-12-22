from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=256)


class Signup(Credentials):
    name: str = Field(min_length=1, max_length=36)
    password: str = Field(min_length=8, max_length=256)


class CleanText(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class Prediction(BaseModel):
    innings: int = Field(strict=True, ge=1, le=2**53 - 1)
    over: int = Field(strict=True, ge=1, le=20)
    bucket: Literal["0-5", "6-10", "11+"]


class Chat(CleanText):
    text: str = Field(min_length=1, max_length=280)


class Question(CleanText):
    question: str = Field(min_length=1, max_length=220)


class PushKeys(BaseModel):
    p256dh: str = Field(pattern=r"^[A-Za-z0-9_-]{87}=?$")
    auth: str = Field(pattern=r"^[A-Za-z0-9_-]{22}(==)?$")


class Subscription(BaseModel):
    endpoint: str = Field(min_length=1, max_length=2048)
    keys: PushKeys
